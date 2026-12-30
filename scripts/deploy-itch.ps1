param(
    [switch]$Force,
    [switch]$SkipBuild,
    [switch]$SkipTests
)

$ErrorActionPreference = 'Stop'

$ProjectDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$DistDir = Join-Path $ProjectDir 'dist'
$ItchTarget = 'pigglettheppig/bro-vs-bro:html5'

function Find-Butler {
    $cmd = Get-Command butler -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $candidates = @(
        (Join-Path $env:USERPROFILE 'Downloads\butler-windows-amd64\butler.exe')
    )
    $brothDir = Join-Path $env:APPDATA 'itch\broth\butler\versions'
    if (Test-Path $brothDir) {
        $brothExes = Get-ChildItem -Path $brothDir -Recurse -Filter 'butler.exe' -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending
        foreach ($exe in $brothExes) {
            $candidates += $exe.FullName
        }
    }
    foreach ($c in $candidates) {
        if (Test-Path $c) { return $c }
    }
    return $null
}

$ButlerExe = Find-Butler
if (-not $ButlerExe) {
    Write-Error "Could not find butler.exe on PATH, in Downloads, or in AppData\itch\broth."
    exit 1
}

Push-Location $ProjectDir
try {
    if (-not $SkipTests -and (Test-Path (Join-Path $ProjectDir 'tests\determinism.test.mjs'))) {
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Running determinism & rollback tests..." -ForegroundColor Cyan
        & node tests/determinism.test.mjs
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Tests failed - aborting itch.io push."
            exit $LASTEXITCODE
        }
    }

    if (-not $SkipBuild) {
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Building Bro Vs Bro classic IIFE bundle..." -ForegroundColor Cyan
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Build failed - aborting itch.io push."
            exit $LASTEXITCODE
        }
    }

    # Assemble clean self-contained dist/ (index.html + build/) for itch.io HTML5 upload
    if (Test-Path $DistDir) {
        Remove-Item -Recurse -Force $DistDir
    }
    New-Item -ItemType Directory -Force -Path (Join-Path $DistDir 'build') | Out-Null
    Copy-Item -Force (Join-Path $ProjectDir 'index.html') (Join-Path $DistDir 'index.html')
    Copy-Item -Force -Recurse (Join-Path $ProjectDir 'build\*') (Join-Path $DistDir 'build')

    if (-not (Test-Path (Join-Path $DistDir 'index.html'))) {
        Write-Error "Build output index.html not found in: $DistDir"
        exit 1
    }

    $pushArgs = @('push')
    if (-not $Force) {
        $pushArgs += '--if-changed'
    }
    $pushArgs += @(
        $DistDir,
        $ItchTarget
    )

    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Pushing dist/ -> $ItchTarget ..." -ForegroundColor Cyan
    & $ButlerExe @pushArgs
    if ($LASTEXITCODE -ne 0) {
        Write-Error "butler push failed with exit code $LASTEXITCODE"
        exit $LASTEXITCODE
    }

    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Done! Live itch.io channel '$ItchTarget' is up to date." -ForegroundColor Green
} finally {
    Pop-Location
}
