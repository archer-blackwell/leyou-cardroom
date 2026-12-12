param([switch]$OpenAdmin)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$port = if ($env:LEYOU_LOCAL_PORT) { [int]$env:LEYOU_LOCAL_PORT } else { 4178 }
$url = "http://127.0.0.1:$port"

function Test-TeaService {
  try { return (Invoke-RestMethod "$url/health" -TimeoutSec 2).ready -eq $true }
  catch { return $false }
}

if (!(Test-TeaService)) {
  $entry = 'dist/server/local.js'
  if (!(Test-Path -LiteralPath (Join-Path $root $entry)) -or !(Test-Path -LiteralPath (Join-Path $root 'dist/server/admin.html'))) {
    Push-Location $root
    try {
      & pnpm run build:server
      if ($LASTEXITCODE) { throw '服务端构建失败' }
    } finally { Pop-Location }
  }
  $logs = Join-Path $root '.local'
  [IO.Directory]::CreateDirectory($logs) | Out-Null
  $proc = Start-Process (Get-Command node.exe).Source -ArgumentList $entry -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput "$logs/preview-$port.log" -RedirectStandardError "$logs/preview-$port.err"
  $until = (Get-Date).AddSeconds(25)
  do {
    if (Test-TeaService) { break }
    if ($proc.HasExited) { throw "服务启动失败，请检查 $logs/preview-$port.err" }
    Start-Sleep -Milliseconds 300
  } while ((Get-Date) -lt $until)
  if (!(Test-TeaService)) { throw "服务尚未就绪，请检查 $logs/preview-$port.err" }
}
Write-Output "服务已就绪 $url/health"
if ($OpenAdmin) {
  Start-Process "$url/admin"
  Write-Output "运营后台 $url/admin"
}
