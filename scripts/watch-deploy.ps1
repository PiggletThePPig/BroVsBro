param(
    [int]$DebounceSeconds = 4
)

$ProjectDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$SrcDir = Join-Path $ProjectDir 'src'
$DeployScript = Join-Path $ProjectDir 'scripts\deploy-itch.ps1'

Write-Host "============================================================" -ForegroundColor Yellow
Write-Host " Bro Vs Bro - Auto-Updater (Vite build + butler watcher)" -ForegroundColor Yellow
Write-Host " Watching: $ProjectDir" -ForegroundColor Gray
Write-Host " Target:   pigglettheppig/bro-vs-bro:html5" -ForegroundColor Gray
Write-Host " Debounce: ${DebounceSeconds}s after last save | Press Ctrl+C to stop" -ForegroundColor Gray
Write-Host "============================================================" -ForegroundColor Yellow

& powershell -NoProfile -ExecutionPolicy Bypass -File $DeployScript

$watcher = New-Object System.IO.FileSystemWatcher
$watcher.Path = $SrcDir
$watcher.Filter = '*.*'
$watcher.IncludeSubdirectories = $true
$watcher.NotifyFilter = [System.IO.NotifyFilters]'LastWrite, FileName, Size'
$watcher.EnableRaisingEvents = $true

$state = [hashtable]::Synchronized(@{
    Dirty = $false
    LastChange = [DateTime]::MinValue
    LastFile = ''
})

$action = {
    $name = $Event.SourceEventArgs.Name
    $ext = [System.IO.Path]::GetExtension($name).ToLowerInvariant()
    if ($ext -in @('.js', '.mjs', '.html', '.css', '.json')) {
        $Event.MessageData.Dirty = $true
        $Event.MessageData.LastChange = Get-Date
        $Event.MessageData.LastFile = $name
    }
}

$subs = @(
    Register-ObjectEvent $watcher Changed -Action $action -MessageData $state
    Register-ObjectEvent $watcher Created -Action $action -MessageData $state
    Register-ObjectEvent $watcher Deleted -Action $action -MessageData $state
    Register-ObjectEvent $watcher Renamed -Action $action -MessageData $state
)

try {
    while ($true) {
        Start-Sleep -Milliseconds 500
        if ($state.Dirty) {
            $elapsed = ((Get-Date) - $state.LastChange).TotalSeconds
            if ($elapsed -ge $DebounceSeconds) {
                $changedFile = $state.LastFile
                $state.Dirty = $false
                Write-Host ""
                Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Change detected ($changedFile) - rebuilding & syncing to itch.io..." -ForegroundColor Yellow
                & powershell -NoProfile -ExecutionPolicy Bypass -File $DeployScript
            }
        }
    }
} finally {
    foreach ($s in $subs) {
        Unregister-Event -SubscriptionId $s.Id -ErrorAction SilentlyContinue
    }
    $watcher.Dispose()
    Write-Host "Auto-updater stopped." -ForegroundColor Gray
}
