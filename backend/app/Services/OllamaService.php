<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class OllamaService
{
    private string $baseUrl;
    private string $model;
    private int $timeout;

    public function __construct()
    {
        $this->baseUrl = rtrim((string) config('services.ollama.base_url', 'http://127.0.0.1:11434'), '/');
        $this->model = (string) config('services.ollama.model', 'qwen2.5:1.5b');
        $this->timeout = max((int) config('services.ollama.timeout', 120), 0);
    }

    public function health(): array
    {
        try {
            $response = Http::timeout(5)
                ->acceptJson()
                ->get("{$this->baseUrl}/api/tags");

            if (! $response->successful()) {
                return [
                    'ok' => false,
                    'status' => 'error',
                    'model' => $this->model,
                    'model_available' => false,
                    'message' => 'Ollama merespons dengan status HTTP '.$response->status().'.',
                ];
            }

            $models = collect($response->json('models', []))
                ->pluck('name')
                ->filter()
                ->values();

            $modelAvailable = $models->contains(function (string $name) {
                return $name === $this->model || str_starts_with($name, $this->model.':');
            });

            return [
                'ok' => true,
                'status' => 'ok',
                'model' => $this->model,
                'model_available' => $modelAvailable,
                'message' => $modelAvailable
                    ? "Ollama aktif dan model {$this->model} siap digunakan."
                    : "Ollama aktif, tetapi model {$this->model} belum tersedia.",
            ];
        } catch (\Throwable $e) {
            return [
                'ok' => false,
                'status' => 'offline',
                'model' => $this->model,
                'model_available' => false,
                'message' => 'Tidak dapat terhubung ke server Ollama.',
            ];
        }
    }

    /**
     * @param  array<int, array{role: string, content: string}>  $messages
     * @return array<int, array{role: string, content: string}>
     */
    private function buildMessages(array $messages): array
    {
        $messages = array_values($messages);
        array_unshift($messages, [
            'role' => 'system',
            'content' => 'Kamu adalah IBBIEN AI, asisten AI yang ramah, ringkas, cerdas, dan membantu dalam Bahasa Indonesia. Jika ditanya siapa kamu, perkenalkan dirimu sebagai IBBIEN AI.',
        ]);

        return $messages;
    }

    /**
     * @param  array<int, array{role: string, content: string}>  $messages
     * @return array<string, mixed>
     */
    private function buildPayload(array $messages, string $activeModel, bool $stream): array
    {
        $payload = [
            'model' => $activeModel,
            'messages' => $this->buildMessages($messages),
            'keep_alive' => '10m',
            'stream' => $stream,
            'options' => [
                'num_ctx' => 4096,
            ],
        ];

        // Only pass top-level think: false for qwen3.5 models
        if (str_contains(strtolower($activeModel), 'qwen3.5')) {
            $payload['think'] = false;
        }

        return $payload;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{prompt_tokens: ?int, completion_tokens: ?int, tokens_per_second: ?float}
     */
    private function extractStats(array $payload): array
    {
        $promptTokens = isset($payload['prompt_eval_count']) ? (int) $payload['prompt_eval_count'] : null;
        $completionTokens = isset($payload['eval_count']) ? (int) $payload['eval_count'] : null;
        $evalDuration = (int) ($payload['eval_duration'] ?? 0);

        $tokensPerSecond = ($completionTokens !== null && $completionTokens > 0 && $evalDuration > 0)
            ? round($completionTokens / ($evalDuration / 1e9), 2)
            : null;

        return [
            'prompt_tokens' => $promptTokens,
            'completion_tokens' => $completionTokens,
            'tokens_per_second' => $tokensPerSecond,
        ];
    }

    /**
     * @param  array<int, array{role: string, content: string}>  $messages
     * @return array{content: string, prompt_tokens: ?int, completion_tokens: ?int, tokens_per_second: ?float}
     */
    public function chatWithMeta(array $messages, ?string $modelOverride = null): array
    {
        if (function_exists('set_time_limit')) {
            @set_time_limit(0);
        }

        $activeModel = ($modelOverride !== null && trim($modelOverride) !== '')
            ? trim($modelOverride)
            : $this->model;

        try {
            $response = Http::connectTimeout(10)
                ->timeout($this->timeout)
                ->acceptJson()
                ->post("{$this->baseUrl}/api/chat", $this->buildPayload($messages, $activeModel, false));
        } catch (ConnectionException $e) {
            if (preg_match('/timed out|cURL error 28/i', $e->getMessage()) === 1) {
                throw new RuntimeException('Permintaan ke server AI melewati batas waktu (timeout).', 504, $e);
            }

            throw new RuntimeException('Server AI (Ollama) tidak dapat dihubungi. Pastikan Ollama sedang berjalan.', 503, $e);
        }

        if (! $response->successful()) {
            $status = $response->status();
            $code = in_array($status, [408, 504], true) ? 504 : 503;
            $errorDetail = data_get($response->json(), 'error');
            $message = is_string($errorDetail) && $errorDetail !== ''
                ? "Server AI mengembalikan galat: {$errorDetail}"
                : "Server AI mengembalikan status HTTP {$status}.";

            throw new RuntimeException($message, $code);
        }

        $json = $response->json() ?? [];
        $content = trim((string) data_get($json, 'message.content', ''));

        if ($content === '') {
            throw new RuntimeException('Server AI mengembalikan respons kosong.', 503);
        }

        return [
            'content' => $content,
            ...$this->extractStats($json),
        ];
    }

    /**
     * @param  array<int, array{role: string, content: string}>  $messages
     */
    public function chat(array $messages, ?string $modelOverride = null): string
    {
        return $this->chatWithMeta($messages, $modelOverride)['content'];
    }

    /**
     * Stream token-by-token responses from Ollama /api/chat (NDJSON).
     *
     * @param  array<int, array{role: string, content: string}>  $messages
     * @param  callable(string): void  $onToken
     * @return array{content: string, aborted: bool, prompt_tokens: ?int, completion_tokens: ?int, tokens_per_second: ?float}
     */
    public function streamChat(array $messages, callable $onToken, ?string $modelOverride = null): array
    {
        if (function_exists('set_time_limit')) {
            @set_time_limit(0);
        }

        $activeModel = ($modelOverride !== null && trim($modelOverride) !== '')
            ? trim($modelOverride)
            : $this->model;

        $payload = json_encode($this->buildPayload($messages, $activeModel, true), JSON_UNESCAPED_UNICODE);

        if ($payload === false) {
            throw new RuntimeException('Gagal menyusun payload permintaan ke server AI.', 503);
        }

        $ch = curl_init("{$this->baseUrl}/api/chat");
        if ($ch === false) {
            throw new RuntimeException('Gagal menginisialisasi koneksi ke server AI.', 503);
        }

        $buffer = '';
        $fullContent = '';
        $finalChunk = [];
        $streamError = null;
        $rawErrorBody = '';
        $clientAborted = false;

        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json',
                'Accept: application/x-ndjson',
            ],
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT => $this->timeout,
            CURLOPT_RETURNTRANSFER => false,
            CURLOPT_WRITEFUNCTION => function ($curl, string $data) use (&$buffer, &$fullContent, &$finalChunk, &$streamError, &$rawErrorBody, &$clientAborted, $onToken): int {
                if (connection_aborted()) {
                    $clientAborted = true;
                    return 0;
                }

                $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
                if ($status >= 400) {
                    $rawErrorBody .= $data;
                    return strlen($data);
                }

                $buffer .= $data;

                while (($pos = strpos($buffer, "\n")) !== false) {
                    $line = trim(substr($buffer, 0, $pos));
                    $buffer = substr($buffer, $pos + 1);

                    if ($line === '') {
                        continue;
                    }

                    $chunk = json_decode($line, true);
                    if (! is_array($chunk)) {
                        continue;
                    }

                    if (isset($chunk['error']) && is_string($chunk['error']) && $chunk['error'] !== '') {
                        $streamError = $chunk['error'];
                        continue;
                    }

                    $delta = data_get($chunk, 'message.content');
                    if (is_string($delta) && $delta !== '') {
                        $fullContent .= $delta;
                        $onToken($delta);

                        if (connection_aborted()) {
                            $clientAborted = true;
                            return 0;
                        }
                    }

                    if (($chunk['done'] ?? false) === true) {
                        $finalChunk = $chunk;
                    }
                }

                return strlen($data);
            },
        ]);

        curl_exec($ch);
        $curlErrno = curl_errno($ch);
        $curlError = curl_error($ch);
        $httpStatus = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);

        if ($clientAborted || connection_aborted()) {
            return [
                'content' => trim($fullContent),
                'aborted' => true,
                ...$this->extractStats($finalChunk),
            ];
        }

        $trailing = trim($buffer);
        if ($trailing !== '' && $httpStatus < 400) {
            $chunk = json_decode($trailing, true);
            if (is_array($chunk)) {
                if (isset($chunk['error']) && is_string($chunk['error']) && $chunk['error'] !== '') {
                    $streamError = $chunk['error'];
                }
                $delta = data_get($chunk, 'message.content');
                if (is_string($delta) && $delta !== '') {
                    $fullContent .= $delta;
                    $onToken($delta);
                }
                if (($chunk['done'] ?? false) === true) {
                    $finalChunk = $chunk;
                }
            }
        }

        if ($curlErrno !== 0) {
            if ($curlErrno === CURLE_OPERATION_TIMEDOUT || $curlErrno === 28) {
                throw new RuntimeException('Permintaan ke server AI melewati batas waktu (timeout).', 504);
            }

            throw new RuntimeException('Server AI (Ollama) tidak dapat dihubungi: '.$curlError, 503);
        }

        if ($httpStatus >= 400) {
            $code = in_array($httpStatus, [408, 504], true) ? 504 : 503;
            $decoded = json_decode($rawErrorBody, true);
            $detail = is_array($decoded) ? ($decoded['error'] ?? null) : null;
            $message = is_string($detail) && $detail !== ''
                ? "Server AI mengembalikan galat: {$detail}"
                : "Server AI mengembalikan status HTTP {$httpStatus}.";

            throw new RuntimeException($message, $code);
        }

        if ($streamError !== null) {
            throw new RuntimeException("Server AI mengembalikan galat: {$streamError}", 503);
        }

        $trimmed = trim($fullContent);
        if ($trimmed === '') {
            throw new RuntimeException('Server AI mengembalikan respons kosong.', 503);
        }

        return [
            'content' => $trimmed,
            'aborted' => false,
            ...$this->extractStats($finalChunk),
        ];
    }
}
