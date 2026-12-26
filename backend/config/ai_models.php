<?php

return [
    'local' => [
        'key' => 'local',
        'label' => 'IBBIEN Lokal',
        'provider' => 'ollama',
        'model_id' => env('OLLAMA_MODEL', 'qwen2.5:1.5b'),
        'daily_limit' => null,
        'badge' => 'Lokal',
        'description' => 'Server AI lokal self-hosted, tanpa batas harian.',
    ],
    'flash' => [
        'key' => 'flash',
        'label' => 'IBBIEN Flash',
        'provider' => 'openai_compatible',
        'model_id' => 'qwen3.7-flash',
        'daily_limit' => 30,
        'badge' => 'Cepat',
        'description' => 'Respons cepat untuk kebutuhan harian.',
    ],
    'pro' => [
        'key' => 'pro',
        'label' => 'IBBIEN Pro',
        'provider' => 'openai_compatible',
        'model_id' => 'qwen4-35b-a3b',
        'daily_limit' => 10,
        'badge' => 'Cerdas',
        'description' => 'Penalaran mendalam untuk tugas kompleks.',
    ],
    'haiku' => [
        'key' => 'haiku',
        'label' => 'Claude Haiku 5.5',
        'provider' => 'openai_compatible',
        'model_id' => 'claude-haiku-5-5',
        'daily_limit' => 10,
        'badge' => 'Ringkas',
        'description' => 'Cepat, rapi, dan akurat untuk coding & tulisan.',
    ],
];
