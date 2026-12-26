<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ChatMessageController;
use App\Http\Controllers\Api\ChatSessionController;
use Illuminate\Support\Facades\Route;

Route::get('/health', [ChatMessageController::class, 'health']);
Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);

Route::middleware('auth:sanctum')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::get('/models', [ChatMessageController::class, 'models']);

    Route::get('/sessions', [ChatSessionController::class, 'index']);
    Route::post('/sessions', [ChatSessionController::class, 'store']);
    Route::delete('/sessions/{id}', [ChatSessionController::class, 'destroy']);

    Route::get('/sessions/{id}/messages', [ChatMessageController::class, 'index']);
    Route::post('/sessions/{id}/chat', [ChatMessageController::class, 'chat']);
    Route::post('/sessions/{id}/chat/stream', [ChatMessageController::class, 'stream']);
});
