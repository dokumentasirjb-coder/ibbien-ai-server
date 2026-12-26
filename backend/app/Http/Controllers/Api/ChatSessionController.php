<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ChatSessionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $sessions = $request->user()
            ->chatSessions()
            ->withCount('messages')
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->get();

        return response()->json([
            'data' => $sessions,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'title' => ['nullable', 'string', 'max:255'],
        ], [
            'title.max' => 'Judul sesi maksimal 255 karakter.',
        ]);

        $title = trim((string) ($validated['title'] ?? ''));

        $session = $request->user()->chatSessions()->create([
            'title' => $title !== '' ? $title : 'Percakapan Baru',
        ]);

        $session->loadCount('messages');

        return response()->json([
            'data' => $session,
        ], 201);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $session = $request->user()->chatSessions()->findOrFail($id);
        $session->delete();

        return response()->json([
            'message' => 'Sesi percakapan berhasil dihapus.',
        ]);
    }
}
