<#
.SYNOPSIS
  Starts SAVORIS locally on Windows: PostgreSQL (Docker) -> database seed -> backend (8080) -> frontend (5173).
.DESCRIPTION
  First run on a new machine: creates .env from .env.example (with a random DB password), starts PostgreSQL via
  docker compose, restores database/seed/savoris_dev_seed.sql into the EMPTY database, creates per-machine JWT keys
  in .local-run/, builds the backend, installs frontend dependencies and starts both servers.
  An existing database is never cleaned or overwritten. Secrets stay in .env and .local-run (both git-ignored).
.PARAMETER Rebuild
  Force a backend rebuild (backend must not be running).
#>
param([switch]$Rebuild)

$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$backendRoot = Join-Path $projectRoot 'savoris_be'
$frontendRoot = Join-Path $projectRoot 'savoris_fe'
$runtimeRoot = Join-Path $projectRoot '.local-run'
. (Join-Path $projectRoot 'database\_common.ps1')

function Test-LocalPort([int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $pending = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $pending.AsyncWaitHandle.WaitOne(500)) { return $false }
        $client.EndConnect($pending)
        return $true
    } catch { return $false }
    finally { $client.Dispose() }
}

function Wait-LocalUrl([string]$Url, [int]$Seconds = 120) {
    for ($attempt = 0; $attempt -lt $Seconds; $attempt++) {
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 10
            if ($response.StatusCode -eq 200) { return }
        } catch { }
        Start-Sleep -Seconds 1
    }
    throw "Service did not become ready: $Url. Check logs in $runtimeRoot."
}

function Test-DockerReady {
    $ErrorActionPreference = 'Continue'
    docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    return ($LASTEXITCODE -eq 0)
}

function New-RandomSecret {
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return ([Convert]::ToBase64String($bytes) -replace '[^A-Za-z0-9]', 'x')
}

# ---- Prerequisites -------------------------------------------------------------------------------------------
foreach ($tool in 'java', 'node', 'npm.cmd', 'docker') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "Missing prerequisite: $tool (see README.md)." }
}
$javaVersionText = (cmd /c 'java -version 2>&1' | Out-String)
if ($javaVersionText -notmatch '"(\d+)') { throw 'Cannot read the Java version (java -version).' }
if ([int]$Matches[1] -lt 25) {
    throw "Java 25+ is required (found $($Matches[1]))."
}
$nodeMajor = [int]((& node -v).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 20) { throw "Node.js 20+ is required (found $(& node -v))." }

New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null

# ---- .env ----------------------------------------------------------------------------------------------------
$envFile = Join-Path $projectRoot '.env'
$examplePath = Join-Path $projectRoot '.env.example'
$envCreated = $false
if (-not (Test-Path -LiteralPath $envFile)) {
    $generated = (Get-Content -LiteralPath $examplePath -Raw) -replace 'DB_PASSWORD=.*', "DB_PASSWORD=$(New-RandomSecret)"
    [System.IO.File]::WriteAllText($envFile, $generated, (New-Object System.Text.UTF8Encoding($false)))
    $envCreated = $true
    Write-Output "Created .env with a random database password (git-ignored)."
}
Import-DotEnv
$container = Get-DbSetting 'DB_CONTAINER' 'savoris-postgres'
$databaseName = Get-DbSetting 'DB_NAME' 'savoris'
$databaseHost = Get-DbSetting 'DB_HOST' '127.0.0.1'
$databasePort = Get-DbSetting 'DB_PORT' '5432'
$databaseUser = Get-DbSetting 'DB_USERNAME' 'savoris'
$databasePassword = Get-DbSetting 'DB_PASSWORD' ''
$backendPort = Get-DbSetting 'BACKEND_PORT' '8080'

# ---- JWT keys (per machine, never committed) -----------------------------------------------------------------
$jwtPrivatePath = Join-Path $runtimeRoot 'jwt-private.pem'
$jwtPublicPath = Join-Path $runtimeRoot 'jwt-public.pem'
if (-not (Test-Path -LiteralPath $jwtPrivatePath) -or -not (Test-Path -LiteralPath $jwtPublicPath)) {
    $openssl = Get-Command openssl -ErrorAction SilentlyContinue
    $opensslPath = if ($openssl) { $openssl.Source } else { $null }
    if (-not $opensslPath) {
        foreach ($candidate in 'C:\Program Files\Git\usr\bin\openssl.exe', 'C:\Program Files\Git\mingw64\bin\openssl.exe') {
            if (Test-Path -LiteralPath $candidate) { $opensslPath = $candidate; break }
        }
    }
    if (-not $opensslPath) { throw 'OpenSSL is required once to create local JWT keys (it ships with Git for Windows).' }
    & $opensslPath genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out $jwtPrivatePath
    if ($LASTEXITCODE -ne 0) { throw 'Cannot create the local JWT private key.' }
    & $opensslPath rsa -pubout -in $jwtPrivatePath -out $jwtPublicPath
    if ($LASTEXITCODE -ne 0) { throw 'Cannot create the local JWT public key.' }
    Write-Output 'Created per-machine JWT keys in .local-run/ (git-ignored).'
}

# ---- Docker + PostgreSQL -------------------------------------------------------------------------------------
if (-not (Test-DockerReady)) {
    $dockerDesktop = 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
    if (Test-Path -LiteralPath $dockerDesktop) { Start-Process -FilePath $dockerDesktop -WindowStyle Hidden }
    for ($attempt = 0; $attempt -lt 90; $attempt++) {
        Start-Sleep -Seconds 1
        if (Test-DockerReady) { break }
    }
    if (-not (Test-DockerReady)) { throw 'Docker Desktop did not become ready.' }
}

$ErrorActionPreference = 'Continue'
$existing = docker inspect $container 2>$null
$containerExists = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = 'Stop'
if ($containerExists) {
    # Re-use the container that is already on this machine; take credentials from it when .env has none.
    $settings = @{}
    foreach ($setting in ((($existing | ConvertFrom-Json)[0]).Config.Env)) {
        $pair = $setting -split '=', 2
        $settings[$pair[0]] = $pair[1]
    }
    if ($settings['POSTGRES_USER']) { $databaseUser = $settings['POSTGRES_USER'] }
    if ($envCreated -and $settings['POSTGRES_PASSWORD']) {
        # Fresh .env but an older container: keep the container's real password instead of the generated one.
        $databasePassword = $settings['POSTGRES_PASSWORD']
        $updated = (Get-Content -LiteralPath $envFile -Raw) -replace 'DB_PASSWORD=.*', "DB_PASSWORD=$databasePassword"
        [System.IO.File]::WriteAllText($envFile, $updated, (New-Object System.Text.UTF8Encoding($false)))
    }
    [Environment]::SetEnvironmentVariable('DB_USERNAME', $databaseUser, 'Process')
} else {
    Push-Location $projectRoot
    try {
        docker compose up -d db
        if ($LASTEXITCODE -ne 0) { throw 'docker compose up -d db failed.' }
    } finally { Pop-Location }
}
Assert-PostgresContainer $container $databaseUser

# Create the database and load the shared seed ONLY when the database is empty (never overwrites existing data).
& (Join-Path $projectRoot 'database\restore-db.ps1') -DbName $databaseName
if (-not $databasePassword) { throw 'DB_PASSWORD is empty. Set it in .env to the password of your PostgreSQL user.' }

# ---- Backend -------------------------------------------------------------------------------------------------
$backendRunning = Test-LocalPort ([int]$backendPort)
if ($Rebuild -and $backendRunning) { throw "Stop the backend on port $backendPort before using -Rebuild." }
$jarPath = Join-Path $backendRoot 'target\Savoris-0.0.1-SNAPSHOT.jar'
if (-not $backendRunning) {
    $needsBuild = $Rebuild -or -not (Test-Path -LiteralPath $jarPath)
    if (-not $needsBuild) {
        $buildTime = (Get-Item -LiteralPath $jarPath).LastWriteTimeUtc
        $backendInputs = @(Get-ChildItem -LiteralPath (Join-Path $backendRoot 'src\main') -Recurse -File)
        $backendInputs += Get-Item -LiteralPath (Join-Path $backendRoot 'pom.xml')
        $needsBuild = @($backendInputs | Where-Object { $_.LastWriteTimeUtc -gt $buildTime }).Count -gt 0
    }
    if ($needsBuild) {
        $buildTarget = [System.IO.Path]::GetFullPath((Join-Path $backendRoot 'target'))
        if (-not $buildTarget.StartsWith($backendRoot + '\', [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Unexpected build target.' }
        if ((Test-Path -LiteralPath $buildTarget) -and ((Get-Item -LiteralPath $buildTarget -Force).Attributes -band [System.IO.FileAttributes]::ReparsePoint)) { throw 'Build target is a reparse point.' }
        Push-Location $backendRoot
        try {
            & .\mvnw.cmd -B '-Dmaven.test.skip=true' clean package
            if ($LASTEXITCODE -ne 0) { throw 'Backend build failed.' }
        } finally { Pop-Location }
    }

    $runEnvironment = @{
        DB_URL = "jdbc:postgresql://${databaseHost}:${databasePort}/${databaseName}"
        DB_USERNAME = $databaseUser
        DB_PASSWORD = $databasePassword
        JWT_PRIVATE_KEY_PATH = ([System.Uri]::new($jwtPrivatePath)).AbsoluteUri
        JWT_PUBLIC_KEY_PATH = ([System.Uri]::new($jwtPublicPath)).AbsoluteUri
        PORT = $backendPort
        LOG_LEVEL_APP = 'INFO'
    }
    $previousEnvironment = @{}
    try {
        foreach ($name in $runEnvironment.Keys) {
            $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
            [Environment]::SetEnvironmentVariable($name, $runEnvironment[$name], 'Process')
        }
        $backendProcess = Start-Process -FilePath (Get-Command java).Source -ArgumentList @('-Duser.timezone=Asia/Ho_Chi_Minh', '-jar', 'target/Savoris-0.0.1-SNAPSHOT.jar') -WorkingDirectory $backendRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeRoot 'backend.out.log') -RedirectStandardError (Join-Path $runtimeRoot 'backend.err.log') -PassThru
        $backendProcess.Id | Set-Content -LiteralPath (Join-Path $runtimeRoot 'backend.pid')
    } finally {
        foreach ($name in $previousEnvironment.Keys) { [Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name], 'Process') }
    }
}

# ---- Frontend ------------------------------------------------------------------------------------------------
if (-not (Test-LocalPort 5173)) {
    if (-not (Test-Path -LiteralPath (Join-Path $frontendRoot 'node_modules\vite\bin\vite.js'))) {
        Push-Location $frontendRoot
        try {
            npm.cmd ci
            if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }
        } finally { Pop-Location }
    }
    $frontendProcess = Start-Process -FilePath (Get-Command node).Source -ArgumentList @('node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort') -WorkingDirectory $frontendRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeRoot 'frontend.out.log') -RedirectStandardError (Join-Path $runtimeRoot 'frontend.err.log') -PassThru
    $frontendProcess.Id | Set-Content -LiteralPath (Join-Path $runtimeRoot 'frontend.pid')
}

Wait-LocalUrl "http://127.0.0.1:$backendPort/api/v1/v3/api-docs"
Wait-LocalUrl 'http://127.0.0.1:5173/'
Write-Output 'SAVORIS is running: http://localhost:5173'
Write-Output 'Staff login: http://localhost:5173/nha-hang/dang-nhap'
Write-Output "API docs: http://localhost:$backendPort/api/v1/swagger-ui/index.html"
Write-Output "Database: $databaseName on ${databaseHost}:${databasePort}; logs: $runtimeRoot"
