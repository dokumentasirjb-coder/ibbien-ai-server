<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\OllamaService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ChatMessageController extends Controller
{
    public function health(OllamaService $ollama): JsonResponse
    {
        $databaseStatus = 'ok';

        try {
            DB::select('SELECT 1');
        } catch (\Throwable $e) {
            $databaseStatus = 'error';
        }

        $ollamaHealth = $ollama->health();
        $overallOk = $databaseStatus === 'ok' && ($ollamaHealth['ok'] ?? false) === true;

        return response()->json([
            'status' => $overallOk ? 'ok' : 'degraded',
            'laravel' => 'ok',
            'database' => $databaseStatus,
            'ollama' => $ollamaHealth,
            'timestamp' => now()->toIso8601String(),
        ]);
    }

    public function index(Request $request, int $id): JsonResponse
    {
        $session = $request->user()->chatSessions()->findOrFail($id);

        $messages = $session->messages()
            ->orderBy('id', 'asc')
            ->get();

        return response()->json([
            'session' => $session->loadCount('messages'),
            'data' => $messages,
        ]);
    }

    public function chat(Request $request, int $id, OllamaService $ollama): JsonResponse
    {
        $session = $request->user()->chatSessions()->findOrFail($id);

        $validated = $request->validate([
            'message' => ['required', 'string', 'max:10000'],
        ], [
            'message.required' => 'Pesan tidak boleh kosong.',
            'message.max' => 'Pesan terlalu panjang (maksimal 10.000 karakter).',
        ]);

        $text = trim($validated['message']);

        if ($text === '') {
            return response()->json([
                'message' => 'Pesan tidak boleh kosong.',
            ], 422);
        }

        $userMessage = $session->messages()->create([
            'role' => 'user',
            'content' => $text,
        ]);

        $context = $session->messages()
            ->orderByDesc('id')
            ->limit(15)
            ->get()
            ->reverse()
            ->values()
            ->map(fn ($message) => [
                'role' => $message->role,
                'content' => $message->content,
            ])
            ->all();

        try {
            $result = $ollama->chatWithMeta($context);
        } catch (RuntimeException $e) {
            $userMessage->delete();
            $statusCode = $e->getCode() === 504 ? 504 : 503;

            return response()->json([
                'message' => $e->getMessage(),
            ], $statusCode);
        }

        $assistantMessage = $session->messages()->create([
            'role' => 'assistant',
            'content' => $result['content'],
            'prompt_tokens' => $result['prompt_tokens'],
            'completion_tokens' => $result['completion_tokens'],
            'tokens_per_second' => $result['tokens_per_second'],
        ]);

        if ($session->title === 'Percakapan Baru') {
            $normalizedTitle = preg_replace('/\s+/', ' ', $text) ?? $text;
            $session->title = mb_substr($normalizedTitle, 0, 40);
            $session->save();
        } else {
            $session->touch();
        }

        $session->loadCount('messages');

        return response()->json([
            'session' => $session,
            'user_message' => $userMessage,
            'assistant_message' => $assistantMessage,
        ]);
    }

    public function stream(Request $request, int $id, OllamaService $ollama): JsonResponse|StreamedResponse
    {
        $session = $request->user()->chatSessions()->findOrFail($id);

        $validated = $request->validate([
            'message' => ['required', 'string', 'max:10000'],
        ], [
            'message.required' => 'Pesan tidak boleh kosong.',
            'message.max' => 'Pesan terlalu panjang (maksimal 10.000 karakter).',
        ]);

        $text = trim($validated['message']);

        if ($text === '') {
            return response()->json([
                'message' => 'Pesan tidak boleh kosong.',
            ], 422);
        }

        $userMessage = $session->messages()->create([
            'role' => 'user',
            'content' => $text,
        ]);

        $context = $session->messages()
            ->orderByDesc('id')
            ->limit(15)
            ->get()
            ->reverse()
            ->values()
            ->map(fn ($message) => [
                'role' => $message->role,
                'content' => $message->content,
            ])
            ->all();

        return response()->stream(function () use ($session, $userMessage, $context, $text, $ollama) {
            if (function_exists('set_time_limit')) {
                @set_time_limit(0);
            }
            ignore_user_abort(false);
            @ini_set('zlib.output_compression', '0');
            @ini_set('implicit_flush', '1');

            while (ob_get_level() > 0) {
                @ob_end_flush();
            }
            ob_implicit_flush(true);

            $sendEvent = function (array $payload): void {
                echo 'data: '.json_encode($payload, JSON_UNESCAPED_UNICODE)."\n\n";
                @flush();
            };

            $sendEvent([
                'type' => 'user_message',
                'user_message' => $userMessage,
            ]);

            $tokenCount = 0;

            try {
                $result = $ollama->streamChat($context, function (string $delta) use (&$tokenCount, $sendEvent): void {
                    $tokenCount++;
                    $sendEvent([
                        'type' => 'token',
                        'token' => $delta,
                        'count' => $tokenCount,
                    ]);
                });
            } catch (RuntimeException $e) {
                $userMessage->delete();
                $sendEvent([
                    'type' => 'error',
                    'message' => $e->getMessage(),
                ]);
                return;
            } catch (\Throwable $e) {
                $userMessage->delete();
                $sendEvent([
                    'type' => 'error',
                    'message' => 'Terjadi galat saat memproses respons AI.',
                ]);
                return;
            }

            if (($result['aborted'] ?? false) === true) {
                if ($result['content'] !== '') {
                    $session->messages()->create([
                        'role' => 'assistant',
                        'content' => $result['content'],
                        'prompt_tokens' => $result['prompt_tokens'],
                        'completion_tokens' => $tokenCount > 0 ? $tokenCount : $result['completion_tokens'],
                        'tokens_per_second' => $result['tokens_per_second'],
                    ]);
                    if ($session->title === 'Percakapan Baru') {
                        $normalizedTitle = preg_replace('/\s+/', ' ', $text) ?? $text;
                        $session->title = mb_substr($normalizedTitle, 0, 40);
                        $session->save();
                    } else {
                        $session->touch();
                    }
                } else {
                    $userMessage->delete();
                }
                return;
            }

            $assistantMessage = $session->messages()->create([
                'role' => 'assistant',
                'content' => $result['content'],
                'prompt_tokens' => $result['prompt_tokens'],
                'completion_tokens' => $result['completion_tokens'],
                'tokens_per_second' => $result['tokens_per_second'],
            ]);

            if ($session->title === 'Percakapan Baru') {
                $normalizedTitle = preg_replace('/\s+/', ' ', $text) ?? $text;
                $session->title = mb_substr($normalizedTitle, 0, 40);
                $session->save();
            } else {
                $session->touch();
            }

            $session->loadCount('messages');

            $sendEvent([
                'type' => 'done',
                'session' => $session,
                'user_message' => $userMessage,
                'assistant_message' => $assistantMessage,
            ]);
        }, 200, [
            'Content-Type' => 'text/event-stream; charset=UTF-8',
            'Cache-Control' => 'no-cache, no-store, must-revalidate',
            'Connection' => 'keep-alive',
            'X-Accel-Buffering' => 'no',
        ]);
    }
}
