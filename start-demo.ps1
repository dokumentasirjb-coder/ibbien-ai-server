$ErrorActionPreference = 'Stop'

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RootDir 'backend'
$WebDir = Join-Path $RootDir 'web'
$LogDir = Join-Path $env:TEMP 'ibbien-ai-demo'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

$StartedProcesses = New-Object System.Collections.Generic.List[System.Diagnostics.Process]

function Resolve-Exe {
    param([string[]]$Names, [string[]]$Paths)
    foreach ($name in $Names) {
        $cmd = Get-Command $name -ErrorAction SilentlyContinue
        if ($cmd) { return $cmd.Source }
    }
    foreach ($p in $Paths) {
        if ($p -and (Test-Path $p)) { return $p }
    }
    return $null
}

function Test-TcpPort {
    param([string]$HostName, [int]$Port)
    $client = $null
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect($HostName, $Port, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne(800, $false)
        if ($ok -and $client.Connected) {
            $client.EndConnect($iar)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        if ($client) { $client.Dispose() }
    }
}

function Wait-HttpReady {
    param([string]$Url, [int]$TimeoutSeconds = 25)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $res = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
            if ($res.StatusCode -ge 200 -and $res.StatusCode -lt 500) {
                return $true
            }
        } catch {
            Start-Sleep -Milliseconds 600
        }
    }
    return $false
}

function Start-TrackedProcess {
    param(
        [string]$FilePath,
        [string]$Arguments,
        [string]$WorkingDirectory,
        [string]$OutLog,
        [string]$ErrLog
    )
    $psi = @{
        FilePath         = $FilePath
        WorkingDirectory = $WorkingDirectory
        PassThru         = $true
        WindowStyle      = 'Hidden'
    }
    if ($Arguments) { $psi.ArgumentList = $Arguments }
    if ($OutLog) { $psi.RedirectStandardOutput = $OutLog }
    if ($ErrLog) { $psi.RedirectStandardError = $ErrLog }

    $proc = Start-Process @psi
    $StartedProcesses.Add($proc) | Out-Null
    return $proc
}

function Wait-TunnelUrl {
    param([string]$LogOut, [string]$LogErr, [int]$TimeoutSeconds = 35)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    $pattern = 'https://[a-z0-9-]+\.trycloudflare\.com'
    while ((Get-Date) -lt $deadline) {
        foreach ($file in @($LogOut, $LogErr)) {
            if ($file -and (Test-Path $file)) {
                $content = Get-Content $file -Raw -ErrorAction SilentlyContinue
                if ($content -match $pattern) {
                    return $Matches[0]
                }
            }
        }
        Start-Sleep -Milliseconds 500
    }
    return $null
}

$CloudflaredBin = Resolve-Exe -Names @('cloudflared') -Paths @(
    "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe",
    "$env:ProgramFiles\cloudflared\cloudflared.exe",
    "$env:LOCALAPPDATA\Microsoft\WinGet\Links\cloudflared.exe"
)
$NodeBin = Resolve-Exe -Names @('node') -Paths @("$env:ProgramFiles\nodejs\node.exe")
$OllamaBin = Resolve-Exe -Names @('ollama') -Paths @("$env:LOCALAPPDATA\Programs\Ollama\ollama.exe")

if (-not $NodeBin) { throw 'Node.js tidak ditemukan. Pastikan Node.js sudah terpasang.' }
if (-not $CloudflaredBin) { throw 'cloudflared tidak ditemukan. Pasang cloudflared terlebih dahulu.' }

Write-Host ''
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host '   IBBIEN AI - Launcher Demo 1 Perintah (Online Mode)       ' -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Cyan

try {
    # 1. MySQL
    Write-Host '[1/6] Memeriksa MySQL (127.0.0.1:3306)...' -ForegroundColor Yellow
    if (-not (Test-TcpPort -HostName '127.0.0.1' -Port 3306)) {
        $laragonExe = 'C:\laragon\laragon.exe'
        if (Test-Path $laragonExe) {
            Start-Process -FilePath $laragonExe -WindowStyle Minimized | Out-Null
            Start-Sleep -Seconds 4
        }
        if (-not (Test-TcpPort -HostName '127.0.0.1' -Port 3306)) {
            throw 'MySQL belum aktif di port 3306. Jalankan Laragon / MySQL terlebih dahulu.'
        }
    }
    Write-Host '      MySQL aktif.' -ForegroundColor Green

    # 2. Ollama
    Write-Host '[2/6] Memeriksa Ollama Lokal (127.0.0.1:11434)...' -ForegroundColor Yellow
    if (-not (Wait-HttpReady -Url 'http://127.0.0.1:11434/api/tags' -TimeoutSeconds 2)) {
        if (-not $OllamaBin) { throw 'Ollama tidak ditemukan.' }
        Start-TrackedProcess -FilePath $OllamaBin -Arguments 'serve' -WorkingDirectory $RootDir `
            -OutLog (Join-Path $LogDir 'ollama.out.log') -ErrLog (Join-Path $LogDir 'ollama.err.log') | Out-Null
        if (-not (Wait-HttpReady -Url 'http://127.0.0.1:11434/api/tags' -TimeoutSeconds 25)) {
            throw 'Ollama gagal merespons di port 11434.'
        }
    }
    Write-Host '      Ollama aktif.' -ForegroundColor Green

    # 3. Backend Laravel (6-worker proxy)
    Write-Host '[3/6] Memeriksa Backend API (127.0.0.1:8000)...' -ForegroundColor Yellow
    if (-not (Wait-HttpReady -Url 'http://127.0.0.1:8000/api/health' -TimeoutSeconds 2)) {
        Start-TrackedProcess -FilePath $NodeBin -Arguments 'server.mjs' -WorkingDirectory $BackendDir `
            -OutLog (Join-Path $LogDir 'backend.out.log') -ErrLog (Join-Path $LogDir 'backend.err.log') | Out-Null
        if (-not (Wait-HttpReady -Url 'http://127.0.0.1:8000/api/health' -TimeoutSeconds 25)) {
            throw 'Backend API gagal berjalan di port 8000.'
        }
    }
    Write-Host '      Backend API aktif (multi-worker).' -ForegroundColor Green

    # 4. Cloudflare Tunnel Backend
    Write-Host '[4/6] Membuka Tunnel HTTPS untuk Backend API...' -ForegroundColor Yellow
    $apiTunOut = Join-Path $LogDir 'tunnel-api.out.log'
    $apiTunErr = Join-Path $LogDir 'tunnel-api.err.log'
    Remove-Item $apiTunOut, $apiTunErr -ErrorAction SilentlyContinue
    Start-TrackedProcess -FilePath $CloudflaredBin -Arguments 'tunnel --url http://127.0.0.1:8000' -WorkingDirectory $RootDir `
        -OutLog $apiTunOut -ErrLog $apiTunErr | Out-Null
    $ApiTunnelOrigin = Wait-TunnelUrl -LogOut $apiTunOut -LogErr $apiTunErr -TimeoutSeconds 35
    if (-not $ApiTunnelOrigin) {
        throw 'Gagal mendapatkan URL Cloudflare Tunnel untuk Backend API.'
    }
    $ApiPublicUrl = "$ApiTunnelOrigin/api"
    Write-Host "      Backend Online: $ApiPublicUrl" -ForegroundColor Green

    # 5. Build & Serve Web
    Write-Host '[5/6] Memperbarui web/.env & build Website produksi...' -ForegroundColor Yellow
    $WebEnvPath = Join-Path $WebDir '.env'
    [System.IO.File]::WriteAllText($WebEnvPath, "VITE_API_URL=$ApiPublicUrl`r`n", [System.Text.UTF8Encoding]::new($false))

    Push-Location $WebDir
    try {
        npm run build | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'npm run build pada web/ gagal.' }
    } finally {
        Pop-Location
    }

    if (-not (Wait-HttpReady -Url 'http://127.0.0.1:5173' -TimeoutSeconds 2)) {
        Start-TrackedProcess -FilePath $NodeBin -Arguments 'serve.mjs' -WorkingDirectory $WebDir `
            -OutLog (Join-Path $LogDir 'web.out.log') -ErrLog (Join-Path $LogDir 'web.err.log') | Out-Null
        if (-not (Wait-HttpReady -Url 'http://127.0.0.1:5173' -TimeoutSeconds 15)) {
            throw 'Web server gagal berjalan di port 5173.'
        }
    }
    Write-Host '      Website server aktif di port 5173.' -ForegroundColor Green

    # 6. Cloudflare Tunnel Web
    Write-Host '[6/6] Membuka Tunnel HTTPS untuk Website...' -ForegroundColor Yellow
    $webTunOut = Join-Path $LogDir 'tunnel-web.out.log'
    $webTunErr = Join-Path $LogDir 'tunnel-web.err.log'
    Remove-Item $webTunOut, $webTunErr -ErrorAction SilentlyContinue
    Start-TrackedProcess -FilePath $CloudflaredBin -Arguments 'tunnel --url http://127.0.0.1:5173' -WorkingDirectory $RootDir `
        -OutLog $webTunOut -ErrLog $webTunErr | Out-Null
    $WebPublicUrl = Wait-TunnelUrl -LogOut $webTunOut -LogErr $webTunErr -TimeoutSeconds 35
    if (-not $WebPublicUrl) {
        throw 'Gagal mendapatkan URL Cloudflare Tunnel untuk Website.'
    }

    try { Set-Clipboard -Value $WebPublicUrl } catch {}

    Write-Host ''
    Write-Host '============================================================' -ForegroundColor Green
    Write-Host '   SEMUA LAYANAN ONLINE & SIAP DEMO DOSEN!                  ' -ForegroundColor Green
    Write-Host '============================================================' -ForegroundColor Green
    Write-Host "  Website Online (Otomatis disalin) : $WebPublicUrl" -ForegroundColor White
    Write-Host "  API URL (Untuk Mobile 'Atur URL API') : $ApiPublicUrl" -ForegroundColor White
    Write-Host '------------------------------------------------------------' -ForegroundColor DarkGray
    Write-Host '  Biarkan jendela ini tetap terbuka selama demo berlangsung.' -ForegroundColor Gray
    Write-Host '  Tekan Ctrl + C untuk menghentikan semua layanan.' -ForegroundColor Gray
    Write-Host '============================================================' -ForegroundColor Green
    Write-Host ''

    while ($true) {
        Start-Sleep -Seconds 2
    }
}
finally {
    Write-Host ''
    Write-Host 'Menghentikan layanan yang dijalankan oleh launcher...' -ForegroundColor Yellow
    foreach ($proc in $StartedProcesses) {
        if ($proc -and -not $proc.HasExited) {
            try {
                & taskkill /PID $proc.Id /T /F 2>$null | Out-Null
            } catch {}
        }
    }
    Write-Host 'Selesai.' -ForegroundColor Cyan
}
