<?php

return [
    'local_fast' => [
        'key' => 'local_fast',
        'label' => 'IBBIEN Cepat',
        'provider' => 'ollama',
        'model_id' => 'qwen2.5:1.5b',
        'daily_limit' => null,
        'badge' => 'Cepat',
        'description' => 'Respons super cepat untuk tanya-jawab ringan.',
    ],
    'local_smart' => [
        'key' => 'local_smart',
        'label' => 'IBBIEN Cerdas',
        'provider' => 'ollama',
        'model_id' => 'gemma3:4b',
        'daily_limit' => null,
        'badge' => 'Cerdas',
        'description' => 'Jawaban lebih mendalam dan bahasa Indonesia lebih natural.',
    ],
];
