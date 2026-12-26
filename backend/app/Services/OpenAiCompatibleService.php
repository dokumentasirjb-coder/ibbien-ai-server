<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class OpenAiCompatibleService
{
    private string $baseUrl;
    private string $apiKey;
    private int $timeout;

    public function __construct()
    {
        $this->baseUrl = rtrim((string) config('services.cloud_ai.base_url', ''), '/');
        $this->apiKey = trim((string) config('services.cloud_ai.api_key', ''));
        $this->timeout = max((int) config('services.cloud_ai.timeout', 120), 0);
    }

    public function isConfigured(): bool
    {
        return $this->baseUrl !== ''
            && ! str_contains($this->baseUrl, 'api-provider-kamu')
            && $this->apiKey !== '';
    }

    private function ensureConfigured(): void
    {
        if (! $this->isConfigured()) {
            throw new RuntimeException(
                'Model Cloud AI belum dikonfigurasi. Isi CLOUD_AI_BASE_URL dan CLOUD_AI_API_KEY di file backend/.env.',
                503
            );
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
     * @return array{content: string, prompt_tokens: ?int, completion_tokens: ?int, tokens_per_second: ?float}
     */
    public function chatWithMeta(array $messages, string $modelId): array
    {
        $this->ensureConfigured();

        if (function_exists('set_time_limit')) {
            @set_time_limit(0);
        }

        $startedAt = microtime(true);

        try {
            $response = Http::connectTimeout(15)
                ->timeout($this->timeout)
                ->withOptions(['verify' => app()->isProduction()])
                ->acceptJson()
                ->withToken($this->apiKey)
                ->post("{$this->baseUrl}/chat/completions", [
                    'model' => $modelId,
                    'messages' => $this->buildMessages($messages),
                    'stream' => false,
                ]);
        } catch (ConnectionException $e) {
            if (preg_match('/timed out|cURL error 28/i', $e->getMessage()) === 1) {
                throw new RuntimeException('Permintaan ke Cloud AI melewati batas waktu (timeout).', 504, $e);
            }

            throw new RuntimeException('Server Cloud AI tidak dapat dihubungi. Periksa URL dan koneksi internet.', 503, $e);
        }

        $elapsed = max(microtime(true) - $startedAt, 0.001);

        if (! $response->successful()) {
            $status = $response->status();
            $code = in_array($status, [408, 504], true) ? 504 : 503;
            $errorDetail = data_get($response->json(), 'error.message') ?? data_get($response->json(), 'message');
            $message = is_string($errorDetail) && $errorDetail !== ''
                ? "Cloud AI mengembalikan galat: {$errorDetail}"
                : "Cloud AI mengembalikan status HTTP {$status}.";

            throw new RuntimeException($message, $code);
        }

        $json = $response->json() ?? [];
        $content = trim((string) data_get($json, 'choices.0.message.content', ''));

        if ($content === '') {
            throw new RuntimeException('Cloud AI mengembalikan respons kosong.', 503);
        }

        $promptTokens = data_get($json, 'usage.prompt_tokens');
        $completionTokens = data_get($json, 'usage.completion_tokens');
        $completionInt = $completionTokens !== null ? (int) $completionTokens : null;

        return [
            'content' => $content,
            'prompt_tokens' => $promptTokens !== null ? (int) $promptTokens : null,
            'completion_tokens' => $completionInt,
            'tokens_per_second' => ($completionInt !== null && $completionInt > 0)
                ? round($completionInt / $elapsed, 2)
                : null,
        ];
    }

    /**
     * Stream token-by-token responses from OpenAI-compatible /chat/completions (SSE).
     *
     * @param  array<int, array{role: string, content: string}>  $messages
     * @param  callable(string): void  $onToken
     * @return array{content: string, aborted: bool, prompt_tokens: ?int, completion_tokens: ?int, tokens_per_second: ?float}
     */
    public function streamChat(array $messages, string $modelId, callable $onToken): array
    {
        $this->ensureConfigured();

        if (function_exists('set_time_limit')) {
            @set_time_limit(0);
        }

        $payload = json_encode([
            'model' => $modelId,
            'messages' => $this->buildMessages($messages),
            'stream' => true,
        ], JSON_UNESCAPED_UNICODE);

        if ($payload === false) {
            throw new RuntimeException('Gagal menyusun payload permintaan ke Cloud AI.', 503);
        }

        $ch = curl_init("{$this->baseUrl}/chat/completions");
        if ($ch === false) {
            throw new RuntimeException('Gagal menginisialisasi koneksi ke Cloud AI.', 503);
        }

        $buffer = '';
        $fullContent = '';
        $streamError = null;
        $rawErrorBody = '';
        $clientAborted = false;
        $chunkCount = 0;
        $usage = [];
        $startedAt = microtime(true);
        $verifySsl = app()->isProduction();

        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json',
                'Accept: text/event-stream',
                "Authorization: Bearer {$this->apiKey}",
            ],
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_TIMEOUT => $this->timeout,
            CURLOPT_SSL_VERIFYPEER => $verifySsl,
            CURLOPT_SSL_VERIFYHOST => $verifySsl ? 2 : 0,
            CURLOPT_RETURNTRANSFER => false,
            CURLOPT_WRITEFUNCTION => function ($curl, string $data) use (&$buffer, &$fullContent, &$streamError, &$rawErrorBody, &$clientAborted, &$chunkCount, &$usage, $onToken): int {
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

                    if ($line === '' || ! str_starts_with($line, 'data:')) {
                        continue;
                    }

                    $jsonText = trim(substr($line, 5));
                    if ($jsonText === '' || $jsonText === '[DONE]') {
                        continue;
                    }

                    $chunk = json_decode($jsonText, true);
                    if (! is_array($chunk)) {
                        continue;
                    }

                    if (isset($chunk['error'])) {
                        $errMsg = data_get($chunk, 'error.message');
                        $streamError = is_string($errMsg) && $errMsg !== ''
                            ? $errMsg
                            : 'Terjadi kesalahan dari penyedia Cloud AI.';
                        continue;
                    }

                    if (isset($chunk['usage']) && is_array($chunk['usage'])) {
                        $usage = $chunk['usage'];
                    }

                    $delta = data_get($chunk, 'choices.0.delta.content');
                    if (is_string($delta) && $delta !== '') {
                        $fullContent .= $delta;
                        $chunkCount++;
                        $onToken($delta);

                        if (connection_aborted()) {
                            $clientAborted = true;
                            return 0;
                        }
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

        $elapsed = max(microtime(true) - $startedAt, 0.001);

        if ($clientAborted || connection_aborted()) {
            $promptTokens = isset($usage['prompt_tokens']) ? (int) $usage['prompt_tokens'] : null;
            $completionTokens = isset($usage['completion_tokens']) ? (int) $usage['completion_tokens'] : ($chunkCount > 0 ? $chunkCount : null);

            return [
                'content' => trim($fullContent),
                'aborted' => true,
                'prompt_tokens' => $promptTokens,
                'completion_tokens' => $completionTokens,
                'tokens_per_second' => ($completionTokens !== null && $completionTokens > 0)
                    ? round($completionTokens / $elapsed, 2)
                    : null,
            ];
        }

        if ($curlErrno !== 0) {
            if ($curlErrno === CURLE_OPERATION_TIMEDOUT || $curlErrno === 28) {
                throw new RuntimeException('Permintaan ke Cloud AI melewati batas waktu (timeout).', 504);
            }

            throw new RuntimeException('Server Cloud AI tidak dapat dihubungi: '.$curlError, 503);
        }

        if ($httpStatus >= 400) {
            $code = in_array($httpStatus, [408, 504], true) ? 504 : 503;
            $decoded = json_decode($rawErrorBody, true);
            $detail = is_array($decoded)
                ? (data_get($decoded, 'error.message') ?? data_get($decoded, 'message'))
                : null;
            $message = is_string($detail) && $detail !== ''
                ? "Cloud AI mengembalikan galat: {$detail}"
                : "Cloud AI mengembalikan status HTTP {$httpStatus}.";

            throw new RuntimeException($message, $code);
        }

        if ($streamError !== null) {
            throw new RuntimeException("Cloud AI mengembalikan galat: {$streamError}", 503);
        }

        $trimmed = trim($fullContent);
        if ($trimmed === '') {
            throw new RuntimeException('Cloud AI mengembalikan respons kosong.', 503);
        }

        $promptTokens = isset($usage['prompt_tokens']) ? (int) $usage['prompt_tokens'] : null;
        $completionTokens = isset($usage['completion_tokens']) ? (int) $usage['completion_tokens'] : ($chunkCount > 0 ? $chunkCount : null);

        return [
            'content' => $trimmed,
            'aborted' => false,
            'prompt_tokens' => $promptTokens,
            'completion_tokens' => $completionTokens,
            'tokens_per_second' => ($completionTokens !== null && $completionTokens > 0)
                ? round($completionTokens / $elapsed, 2)
                : null,
        ];
    }
}
