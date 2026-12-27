# UAS AI Chat Platform (Web & Mobile)

Platform **AI Chat lintas perangkat** berbasis **Ollama (`qwen3.5:9b`)** lokal yang dijembatani oleh **Laravel 11 REST API + Sanctum + MySQL**, dengan dua klien:
- **Website:** Vue 3 + Vite + Pinia + Vue Router + Axios (`web/`)
- **Mobile:** Framework7 v9 Core + Vite + Cordova Android (`mobile/`)

Seluruh sesi dan riwayat percakapan disimpan di **MySQL** per `user_id` sehingga langsung tersinkron antara Website dan Mobile.

---

## Arsitektur Sistem

```text
Website (Vue 3) ──────┐
                      ├── HTTPS + Bearer Token ──► Laravel 11 API ◄──► MySQL (uas_ai_chat)
Mobile (F7 v9 + APK) ─┘                                  │
                                                         ▼
                                            Ollama Lokal (qwen3.5:9b)
                                            POST /api/chat (think: false)
```

> **Catatan keamanan:** Ollama **tidak pernah** diekspos langsung ke internet. Hanya **Laravel API** yang di-tunneling ke URL publik `https://...` (Cloudflare Tunnel atau ngrok).

---

## Struktur Direktori

```text
uas-ai-chat/
├── spec.md              # Single source of truth spesifikasi proyek
├── README.md            # Panduan menjalankan stack & demo UAS
├── backend/             # Laravel 11 REST API + Sanctum + MySQL + OllamaService
├── web/                 # Website SPA (Vue 3 + Vite + Pinia + Router + Axios)
└── mobile/              # Framework7 v9 Core + Vite + Cordova Android
    └── cordova/         # Project Cordova Android (output build: cordova/www)
```

---

## Prasyarat

- **PHP 8.2+** (di mesin ini: Laragon PHP 8.3.30 di `C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64`)
- **Composer 2.x**
- **MySQL 8.x** (default: host `127.0.0.1`, port `3306`, user `root`, database `uas_ai_chat`)
- **Ollama** dengan model `qwen3.5:9b`
- **Node.js 18+** & **npm**
- **Cloudflare Tunnel (`cloudflared`)** atau **ngrok** untuk ekspos HTTPS publik saat demo
- **Untuk build APK Android:** Cordova CLI, **JDK 17** (`JAVA_HOME`), dan **Android SDK** (`ANDROID_HOME`)

---

## Cara Cepat Demo 1 Perintah (Otomatis Online Semua)

Saat demo ke dosen, Anda **tidak perlu membuka 5 terminal**. Cukup jalankan **1 perintah** dari root proyek:

```powershell
.\start-demo.ps1
```

*(Atau cukup **double-click `start-demo.bat`** dari File Explorer.)*

Script ini otomatis menjalankan **MySQL → Ollama → Backend (`node server.mjs`) → Tunnel API (`8000`) → update `web/.env` & `npm run build` → Web Server (`5173`) → Tunnel Website (`5173`)**, lalu menampilkan:
- **Website Online:** `https://xxxx.trycloudflare.com` (langsung disalin ke clipboard)
- **API URL (untuk Mobile APK `Atur URL API`):** `https://yyyy.trycloudflare.com/api`

Tekan `Ctrl + C` di jendela tersebut setelah demo selesai untuk mematikan semua layanan sekaligus.

---

## Panduan Menjalankan Full Stack (Manual per Terminal)

### 1. Jalankan Ollama Lokal

Pastikan model `qwen3.5:9b` sudah terunduh, lalu jalankan server Ollama:

```powershell
ollama pull qwen3.5:9b
ollama serve
```

Cek daftar model:

```powershell
ollama list
```

---

### 2. Jalankan Backend Laravel 11 (`backend/`)

Pastikan MySQL aktif dan database `uas_ai_chat` sudah ada:

```powershell
mysql -u root -e "CREATE DATABASE IF NOT EXISTS uas_ai_chat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

*(Jika menggunakan Laragon di Windows dan `php`/`mysql` belum ada di PATH global, tambahkan dulu pada terminal PowerShell:)*

```powershell
$env:PATH = "C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64;C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin;" + $env:PATH
```

Masuk ke folder `backend/`, siapkan environment (jika baru clone), migrasi, dan jalankan server:

```powershell
cd backend
composer install
Copy-Item .env.example .env -ErrorAction SilentlyContinue
php artisan key:generate
php artisan migrate
# Rekomendasi di Windows (6 worker PHP paralel — tidak macet saat AI streaming!):
node server.mjs
# Alternatif single-worker:
# php artisan serve --host=0.0.0.0 --port=8000
```

Verifikasi endpoint health & daftar route:

```powershell
php artisan route:list --path=api
Invoke-RestMethod http://127.0.0.1:8000/api/health
```

Konfigurasi Ollama di `backend/.env`:

```env
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3.5:9b
OLLAMA_TIMEOUT=0
```

---

### 3. Ekspos Laravel API ke Internet (HTTPS Tunnel)

Buka terminal baru untuk salah satu opsi tunnel berikut:

**Opsi A — Cloudflare Tunnel (direkomendasikan):**

```powershell
cloudflared tunnel --url http://127.0.0.1:8000
```

Catat URL publik yang muncul, misalnya `https://contoh-acak.trycloudflare.com`.

**Opsi B — ngrok:**

```powershell
ngrok http 8000
```

Verifikasi tunnel dari browser atau PowerShell:

```powershell
Invoke-RestMethod https://<url-tunnel>/api/health
```

---

### 4. Jalankan Website Vue 3 (`web/`)

Buka terminal baru:

```powershell
cd web
Copy-Item .env.example .env -ErrorAction SilentlyContinue
npm install
npm run dev
```

Untuk mengarah ke URL tunnel saat demo online, ubah `web/.env`:

```env
VITE_API_URL=https://<url-tunnel>/api
```

Lalu restart `npm run dev` (atau build produksi dengan `npm run build`). Website default berjalan di `http://localhost:5173`.

---

### 5. Jalankan & Build Mobile Framework7 v9 Core + Cordova (`mobile/`)

**Mode pengembangan browser (preview cepat):**

```powershell
cd mobile
npm install
npm run dev
```

Preview mobile berjalan di `http://localhost:5174`.

**Build aset web untuk Cordova (`mobile/cordova/www`):**

```powershell
cd mobile
npm run build
```

**Build APK Android dengan Cordova:**

Pastikan `JAVA_HOME` (JDK 17) dan `ANDROID_HOME` (Android SDK) sudah terpasang dan terdaftar di environment variable:

```powershell
cd mobile\cordova
cordova platform add android
cordova build android
```

File APK debug akan dihasilkan di:

```text
mobile/cordova/platforms/android/app/build/outputs/apk/debug/app-debug.apk
```

**Mengubah URL API tanpa rebuild APK:**

1. Buka aplikasi **UAS AI Chat** di HP.
2. Pada halaman Login, tekan tombol **Atur URL API**, **atau** setelah login buka **Left Floating Panel** (ikon titik tiga `⋮` di kiri atas) → pilih **Atur URL API**.
3. Masukkan URL tunnel Laravel: `https://<url-tunnel>/api` (jika lupa menulis `/api`, aplikasi otomatis menambahkannya).
4. Cek status koneksi di tab **Tentang** → pastikan **Laravel API**, **Database MySQL**, dan **Ollama (qwen3.5:9b)** berstatus **Online / Terhubung / Siap**.

---

## Kontrak Endpoint REST API

| Method | Endpoint | Auth | Fungsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Cek status Laravel, MySQL, dan Ollama |
| `POST` | `/api/register` | Public | Registrasi akun baru (`{ user, token }`) |
| `POST` | `/api/login` | Public | Login & buat Sanctum Bearer token |
| `POST` | `/api/logout` | Bearer | Hapus token aktif saat ini |
| `GET` | `/api/me` | Bearer | Info user yang sedang login |
| `GET` | `/api/sessions` | Bearer | Daftar sesi milik user (`updated_at DESC` + `messages_count`) |
| `POST` | `/api/sessions` | Bearer | Buat sesi percakapan baru |
| `DELETE` | `/api/sessions/{id}` | Bearer | Hapus sesi milik user sendiri |
| `GET` | `/api/sessions/{id}/messages` | Bearer | Ambil seluruh pesan dalam sesi (kronologis) |
| `POST` | `/api/sessions/{id}/chat` | Bearer | Kirim pesan, ambil 15 konteks terakhir, panggil Ollama `think: false` |

---

## Skenario Uji Demo UAS (Lintas Perangkat)

1. Jalankan **Ollama** (`ollama serve`), **Laravel** (`php artisan serve --host=0.0.0.0 --port=8000`), dan **Tunnel** (`cloudflared tunnel --url http://127.0.0.1:8000`).
2. Pastikan `GET https://<url-tunnel>/api/health` mengembalikan `"status": "ok"`, `"laravel": "ok"`, `"database": "ok"`, dan `"ollama.ok": true`.
3. Login menggunakan **akun yang sama** di **Website** dan **Mobile** (disarankan Mobile memakai **jaringan paket data HP** untuk membuktikan akses online).
4. Kirim pesan pertama dari **Website**:
   > *"Ingat namaku Budi, saya mahasiswa Informatika"*
5. Buka tab **Riwayat** di **Mobile**, tekan tombol refresh, pilih sesi tersebut (judul otomatis terisi dari 40 karakter pertama), lalu kirim pertanyaan lanjutan:
   > *"Siapa namaku dan apa jurusanku?"*
6. Pastikan riwayat pesan dari Website tampil di Mobile dan AI menjawab sesuai konteks (*Budi*, mahasiswa *Informatika*).
7. Kembali ke **Website** → tunggu sinkronisasi otomatis (maksimal 5 detik) atau klik **Sinkron** → pastikan balasan dari Mobile langsung muncul.
