<?php

namespace App\Services;

use App\Models\AiUsageLog;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

class AiRouterService
{
    public function __construct(
        private readonly OllamaService $ollama,
        private readonly OpenAiCompatibleService $cloudAi,
    ) {}

    public function resolveModelKey(?string $modelKey): string
    {
        $models = config('ai_models', []);
        if ($modelKey !== null && $modelKey !== '' && isset($models[$modelKey])) {
            return $modelKey;
        }

        if (isset($models['local_fast'])) {
            return 'local_fast';
        }

        $firstKey = array_key_first($models);
        if (is_string($firstKey)) {
            return $firstKey;
        }

        throw new InvalidArgumentException('Konfigurasi model AI tidak tersedia.');
    }

    /**
     * @return array<string, mixed>
     */
    public function getModelConfig(?string $modelKey): array
    {
        $resolvedKey = $this->resolveModelKey($modelKey);
        return config("ai_models.{$resolvedKey}");
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function getModelsForUser(User $user): array
    {
        $today = now()->toDateString();
        $usageByModel = AiUsageLog::query()
            ->where('user_id', $user->id)
            ->whereDate('usage_date', $today)
            ->pluck('used_count', 'model_key');

        $result = [];

        foreach (config('ai_models', []) as $key => $model) {
            $limit = $model['daily_limit'] ?? null;
            $used = (int) ($usageByModel[$key] ?? 0);
            $remaining = $limit === null ? null : max(0, (int) $limit - $used);

            $result[] = [
                'key' => $model['key'],
                'label' => $model['label'],
                'provider' => $model['provider'],
                'model_id' => $model['model_id'],
                'badge' => $model['badge'] ?? '',
                'description' => $model['description'] ?? '',
                'daily_limit' => $limit !== null ? (int) $limit : null,
                'used_today' => $used,
                'remaining' => $remaining,
            ];
        }

        return $result;
    }

    /**
     * Return quota exceeded payload if user reached daily limit, or null if allowed.
     *
     * @return array<string, mixed>|null
     */
    public function checkQuota(User $user, string $modelKey): ?array
    {
        $resolvedKey = $this->resolveModelKey($modelKey);
        $config = $this->getModelConfig($resolvedKey);
        $limit = $config['daily_limit'] ?? null;

        if ($limit === null) {
            return null;
        }

        $today = now()->toDateString();
        $used = (int) (AiUsageLog::query()
            ->where('user_id', $user->id)
            ->where('model_key', $resolvedKey)
            ->whereDate('usage_date', $today)
            ->value('used_count') ?? 0);

        if ($used >= (int) $limit) {
            return [
                'message' => "Kuota harian untuk {$config['label']} sudah habis. Silakan pilih model lain.",
                'code' => 'QUOTA_EXCEEDED',
                'model' => $resolvedKey,
                'daily_limit' => (int) $limit,
                'used_today' => $used,
                'remaining' => 0,
            ];
        }

        return null;
    }

    /**
     * Atomically increment today's usage count after a successful AI response.
     *
     * @return array<string, mixed>
     */
    public function incrementUsage(User $user, string $modelKey): array
    {
        $resolvedKey = $this->resolveModelKey($modelKey);
        $config = $this->getModelConfig($resolvedKey);
        $limit = $config['daily_limit'] ?? null;
        $today = now()->toDateString();
        $now = now();

        DB::statement(
            'INSERT INTO ai_usage_logs (user_id, model_key, usage_date, used_count, created_at, updated_at)
             VALUES (?, ?, ?, 1, ?, ?)
             ON DUPLICATE KEY UPDATE used_count = used_count + 1, updated_at = VALUES(updated_at)',
            [$user->id, $resolvedKey, $today, $now, $now]
        );

        $used = (int) (AiUsageLog::query()
            ->where('user_id', $user->id)
            ->where('model_key', $resolvedKey)
            ->whereDate('usage_date', $today)
            ->value('used_count') ?? 1);

        $remaining = $limit === null ? null : max(0, (int) $limit - $used);

        return [
            'model_key' => $resolvedKey,
            'label' => $config['label'],
            'daily_limit' => $limit !== null ? (int) $limit : null,
            'used_today' => $used,
            'remaining' => $remaining,
        ];
    }

    /**
     * @param  array<int, array{role: string, content: string}>  $messages
     * @return array{content: string, prompt_tokens: ?int, completion_tokens: ?int, tokens_per_second: ?float}
     */
    public function chat(string $modelKey, array $messages): array
    {
        $config = $this->getModelConfig($modelKey);

        if ($config['provider'] === 'ollama') {
            return $this->ollama->chatWithMeta($messages, $config['model_id']);
        }

        return $this->cloudAi->chatWithMeta($messages, $config['model_id']);
    }

    /**
     * @param  array<int, array{role: string, content: string}>  $messages
     * @param  callable(string): void  $onToken
     * @return array{content: string, aborted: bool, prompt_tokens: ?int, completion_tokens: ?int, tokens_per_second: ?float}
     */
    public function streamChat(string $modelKey, array $messages, callable $onToken): array
    {
        $config = $this->getModelConfig($modelKey);

        if ($config['provider'] === 'ollama') {
            return $this->ollama->streamChat($messages, $onToken, $config['model_id']);
        }

        return $this->cloudAi->streamChat($messages, $config['model_id'], $onToken);
    }
}
