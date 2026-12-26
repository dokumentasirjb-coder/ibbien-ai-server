# SPEC.md — UAS AI Chat Platform (Web & Mobile)

Dokumen ini adalah **single source of truth** untuk proyek `uas-ai-chat`. Setiap agen AI atau pengembang yang mengerjakan repo ini wajib mengikuti arsitektur, kontrak API, dan *guardrails* di bawah tanpa penyimpangan.

---

## 1. Tujuan & Ketentuan Soal UAS (Kelas A — NIM 0, 3, 4, 6, 7)

1. **Server AI sendiri yang dapat diakses secara online:** Menggunakan **Ollama** lokal dengan model `qwen3.5:9b`, dijembatani Laravel API, lalu diekspos online menggunakan Cloudflare Tunnel atau ngrok (HTTPS).
2. **Dua platform klien:** **Website** (Vue 3) dan **Mobile** (Framework7 v9 Core + Cordova Android sesuai modul praktikum 1–3).
3. **Session tersimpan & sinkron:** Seluruh sesi dan riwayat percakapan disimpan di **MySQL** dan terikat ke `user_id`, sehingga dapat dibuka kembali kapan saja dan langsung nyambung antara Website dan Mobile.

---

## 2. Arsitektur Sistem

```mermaid
flowchart LR
    W["Website (Vue 3 + Vite)"] -->|"HTTPS + Bearer Token"| API["Laravel 11 REST API"]
    M["Mobile (Framework7 v9 Core + Cordova)"] -->|"HTTPS + Bearer Token"| API
    API <--> DB[("MySQL (users, chat_sessions, chat_messages)")]
    API <-->|"POST /api/chat (think: false)"| AI["Ollama Lokal (qwen3.5:9b)"]
```

* **Ollama tidak pernah diekspos langsung ke internet.** Hanya Laravel API yang di-tunneling ke URL publik `https://...`.
* **Satu sumber kebenaran:** Tidak ada riwayat percakapan yang hanya disimpan di `localStorage`.

---

## 3. Non-Negotiable Guardrails

1. **Autentikasi:** Wajib **Laravel Sanctum Personal Access Token** (`Authorization: Bearer <token>`) yang disimpan di `localStorage`. Jangan gunakan cookie/CSRF Sanctum karena bermasalah di WebView Cordova.
2. **Payload Ollama `/api/chat`:**
   * Wajib gunakan `POST {OLLAMA_BASE_URL}/api/chat` (bukan `/api/generate`).
   * Wajib set `"stream": false`.
   * Wajib set **`"think": false` di level teratas JSON** (jangan taruh di dalam `options`, karena Ollama mengabaikannya untuk `qwen3.5:9b` dan menyebabkan timeout).
   * Wajib set timeout HTTP minimal **120 detik** (`Http::timeout(120)`).
   * Kirim maksimal **15 pesan terakhir** dari `chat_messages` sebagai konteks percakapan.
3. **Anti-IDOR:** Setiap akses ke `sessions/{id}` atau `messages` wajib difilter lewat `$request->user()->chatSessions()->findOrFail($id)`.
4. **Mobile Framework7 v9 Core:** Jangan gunakan Vue, React, Svelte, SCSS, atau Axios di dalam `mobile/`. Gunakan komponen `.f7`, `dom7` (`$`), Vite, plain CSS (`src/css/custom.css`), `f7-icons`, dan native `fetch()`.
5. **Dynamic API URL di Mobile:** Sediakan menu **"Atur URL API"** pada Left Floating Panel yang menyimpan base URL ke `localStorage`, sehingga pergantian URL Cloudflare Tunnel/ngrok saat demo tidak perlu rebuild APK.
6. **CORS & CSP:**
   * Laravel `config/cors.php`: `allowed_origins: ['*']`, `allowed_methods: ['*']`, `allowed_headers: ['*']`, `supports_credentials: false`.
   * Mobile `index.html`: sertakan `<meta http-equiv="Content-Security-Policy">` yang mengizinkan `connect-src 'self' https: http:;`.
7. **Bahasa & UI:** Seluruh teks antarmuka dalam **Bahasa Indonesia**, tampilan bersih minimalis, warna utama `#34495e`. Tidak ada `// TODO` atau mock response.

---

## 4. Struktur Monorepo

```text
uas-ai-chat/
├── SPEC.md                      # Dokumen spesifikasi ini
├── README.md                    # Panduan menjalankan stack & demo
├── backend/                     # Laravel 11 REST API + MySQL + OllamaService
│   ├── app/
│   │   ├── Http/Controllers/Api/
│   │   │   ├── AuthController.php
│   │   │   ├── ChatSessionController.php
│   │   │   └── ChatMessageController.php
│   │   ├── Models/
│   │   │   ├── User.php
│   │   │   ├── ChatSession.php
│   │   │   └── ChatMessage.php
│   │   └── Services/
│   │       └── OllamaService.php
│   ├── config/
│   │   ├── cors.php
│   │   └── services.php
│   ├── database/migrations/
│   │   ├── xxxx_create_chat_sessions_table.php
│   │   └── xxxx_create_chat_messages_table.php
│   └── routes/api.php
│
├── web/                         # Website SPA (Vue 3 + Vite + Pinia + Router + Axios)
│   ├── .env.example             # VITE_API_URL=http://127.0.0.1:8000/api
│   └── src/
│       ├── api/axios.js
│       ├── stores/              # auth.js, chat.js
│       ├── router/index.js
│       ├── views/               # LoginView.vue, RegisterView.vue, ChatView.vue
│       └── components/          # SessionSidebar.vue, ChatBubble.vue, ChatInput.vue
│
└── mobile/                      # Framework7 v9 Core + Vite + Cordova Android
    ├── cordova/                 # Project Cordova Android
    ├── index.html               # Termasuk CSP meta tag
    └── src/
        ├── css/custom.css       # .warna_dasar_sistem (#34495e) + style bubble chat
        ├── js/
        │   ├── app.js           # Entry point F7
        │   ├── routes.js        # Route /, /riwayat/, /tentang/, /login/
        │   ├── store.js         # State runtime ringan
        │   └── function.js      # waktu_sekarang(), getApiUrl(), setApiUrl(), apiRequest()
        ├── pages/
        │   ├── login.f7
        │   ├── chat.f7          # Tab 1: Chat aktif
        │   ├── riwayat.f7       # Tab 2: Daftar session (skeleton wave)
        │   └── tentang.f7       # Tab 3: Info app, waktu live, status /api/health
        └── app.f7               # Panel kiri floating + bottom tabbar 3 tab
```

---

## 5. Skema Database (MySQL)

### `users`

Gunakan migrasi bawaan Laravel (`id`, `name`, `email`, `password`, `timestamps`). Tambahkan relasi `hasMany(ChatSession::class)`.

### `chat_sessions`

| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `bigint` PK | Auto increment |
| `user_id` | `bigint` FK | `constrained()->cascadeOnDelete()` |
| `title` | `varchar(255)` | Default: `'Percakapan Baru'` |
| `created_at`, `updated_at` | `timestamp` | Diurutkan `updated_at DESC` |

### `chat_messages`

| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `bigint` PK | Auto increment |
| `session_id` | `bigint` FK | `constrained('chat_sessions')->cascadeOnDelete()` |
| `role` | `enum('user','assistant')` | Pengirim pesan |
| `content` | `longText` | Isi pesan teks/Markdown |
| `created_at`, `updated_at` | `timestamp` | Diurutkan `id ASC` / kronologis |

---

## 6. Kontrak REST API (`backend/routes/api.php`)

### Konfigurasi `.env.example` Backend

```env
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3.5:9b
OLLAMA_TIMEOUT=120
```

### Daftar Endpoint

| Method | Path | Auth | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Cek status Laravel & koneksi Ollama (`GET /api/tags`, timeout 5s) |
| `POST` | `/api/register` | Public | Validasi `name`, `email`, `password`; return `{ user, token }` |
| `POST` | `/api/login` | Public | Validasi `email`, `password`; return `{ user, token }` |
| `POST` | `/api/logout` | Bearer | Hapus token aktif saat ini |
| `GET` | `/api/me` | Bearer | Return data user yang sedang login |
| `GET` | `/api/sessions` | Bearer | List sesi milik user (`updated_at DESC`, sertakan `messages_count`) |
| `POST` | `/api/sessions` | Bearer | Buat sesi baru (opsional `title`) |
| `DELETE` | `/api/sessions/{id}` | Bearer | Hapus sesi milik user sendiri |
| `GET` | `/api/sessions/{id}/messages` | Bearer | Ambil seluruh pesan urut kronologis |
| `POST` | `/api/sessions/{id}/chat` | Bearer | Kirim `{ "message": "..." }`, simpan pesan user, kirim 15 pesan terakhir ke Ollama, simpan balasan assistant, auto-title dari 40 karakter pertama jika masih `'Percakapan Baru'`, sentuh `updated_at`, return `{ session, user_message, assistant_message }` |

### Format Payload `OllamaService::chat()`

```json
{
  "model": "qwen3.5:9b",
  "messages": [
    { "role": "user", "content": "..." },
    { "role": "assistant", "content": "..." }
  ],
  "think": false,
  "stream": false
}
```

Jika Ollama mati / timeout, kembalikan response JSON ramah dengan status `503` (koneksi gagal) atau `504` (timeout).

---

## 7. Spesifikasi Platform

### Website (`web/` — Vue 3)

* Composition API (`<script setup>`), Pinia (`auth.js`, `chat.js`), Vue Router, Axios (`src/api/axios.js`).
* Interceptor Axios menyisipkan `Authorization: Bearer <token>` dan otomatis redirect ke `/login` saat HTTP `401`.
* `ChatView.vue`: layout 2 kolom responsif (sidebar collapsible di layar kecil).
  * Sidebar kiri: **Chat Baru**, daftar sesi (+ jumlah pesan + hapus), **Sinkron**, **Logout**.
  * Area utama: bubble user & AI (render Markdown aman tanpa celah XSS), indikator loading, textarea (`Enter` kirim, `Shift+Enter` baris baru).
* Sinkronisasi otomatis: refresh saat `visibilitychange` + polling ringan 5 detik ketika tidak ada request chat aktif.

### Mobile (`mobile/` — Framework7 v9 Core + Cordova Android)

* Mengikuti modul praktikum 1–3 (`app.f7`, `routes.js`, `src/js/function.js`, `src/css/custom.css`, `dom7`, `f7-icons`).
* **Left Floating Panel (`app.f7`):** menu **Chat Baru**, **Sinkron Data**, **Atur URL API**, **Logout**, dan **Info**.
* **Bottom Tabbar 3 Tab:**
  1. **Chat** (`/` → `chat.f7`): Navbar `#34495e` teks putih dengan tombol `ellipsis_vertical` (`panel-open data-panel="left"`), bubble percakapan, loading state, input bar bawah. Otomatis membuat sesi baru jika belum ada sesi aktif.
  2. **Riwayat** (`/riwayat/` → `riwayat.f7`): Badge jumlah sesi pada tabbar, tombol `+` & refresh di navbar, **Skeleton effect (`skeleton-text skeleton-effect-wave`)** saat loading, klik item memuat pesan & pindah ke tab Chat, dukung hapus sesi.
  3. **Tentang** (`/tentang/` → `tentang.f7`): Info aplikasi, model `qwen3.5:9b`, waktu real-time (`waktu_sekarang()`), dan status live `/api/health`.
* **`src/js/function.js`:** wajib mengekspor `waktu_sekarang()`, `getApiUrl()`, `setApiUrl()`, `getToken()`, `setToken()`, `clearAuth()`, dan `apiRequest(endpoint, options)`.

---

## 8. Checklist Pengerjaan (Progress Tracker)

* \[x\] **Phase 1 — Backend (`backend/`)**: Migration, Models, `OllamaService`, Controllers, `routes/api.php`, CORS, uji `php artisan migrate`, `route:list`, dan `GET /api/health`.
* \[x\] **Phase 2 — Website (`web/`)**: Setup Vue 3 + Pinia + Axios, Auth views, `ChatView.vue`, auto-sync, uji `npm run build`.
* \[x\] **Phase 3 — Mobile (`mobile/`)**: Struktur F7 v9 Core `.f7`, Left Panel, Tabbar 3 tab, `function.js`, CSP meta tag, uji `npm run build`.
* \[x\] **Phase 4 — Docs (`README.md`)**: Perintah run stack lengkap, Cloudflare Tunnel / ngrok, build APK Cordova, dan skenario uji lintas perangkat.

---

## 9. Skenario Uji Demo UAS

1. Jalankan Ollama (`ollama serve`), Laravel (`php artisan serve`), dan tunnel (`cloudflared tunnel --url http://127.0.0.1:8000`).
2. Pastikan `GET https://<url-tunnel>/api/health` mengembalikan status OK untuk Laravel dan Ollama.
3. Login dengan akun yang sama di **Website** dan **Mobile** (disarankan Mobile memakai jaringan paket data HP).
4. Kirim pertanyaan pertama dari **Website** (misal: *"Ingat namaku Budi, saya mahasiswa Informatika"*).
5. Buka tab **Riwayat** di **Mobile**, refresh, pilih sesi tersebut, lalu kirim pertanyaan lanjutan: *"Siapa namaku dan apa jurusanku?"*.
6. Pastikan **Mobile** menampilkan riwayat pesan dari Website dan AI menjawab dengan konteks yang benar.