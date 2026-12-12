param([string]$DevTools=$env:LEYOU_WECHAT_DEVTOOLS)
if (!$DevTools) { $DevTools='D:/开发工具/微信开发者工具/application/微信web开发者工具/微信开发者工具.exe' }
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$target=Join-Path $root 'client/build/wechatgame'
if (!(Test-Path -LiteralPath "$target/game.js")) { & (Join-Path $PSScriptRoot 'build-wechat.ps1') }
$projectFile=Join-Path $target 'project.config.json'
$config=Get-Content -Encoding UTF8 -Raw -LiteralPath $projectFile | ConvertFrom-Json
$appId=& (Join-Path $PSScriptRoot 'wechat-game-id.ps1') -Existing $config.appid
$changedAppId=$config.appid -ne $appId
if ($changedAppId) {
  $config.appid=$appId
  [IO.File]::WriteAllText($projectFile,($config | ConvertTo-Json -Depth 10))
}
$cli=Join-Path (Split-Path -Parent $DevTools) 'cli.bat'
if (!(Test-Path -LiteralPath $cli)) { throw '请用 -DevTools 指定微信开发者工具的安装位置' }
# 微信 CLI 将进度写入 stderr，Windows PowerShell 5.1 会把这些行包装成 ErrorRecord。
try {
  $ErrorActionPreference='Continue'
  $output=(& $cli open --project $target 2>&1 | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine
  $cliExit=$LASTEXITCODE
} finally { $ErrorActionPreference='Stop' }
if ($output -match 'port disabled|端口已关闭') {
  $window=Get-Process | Where-Object { $_.MainWindowTitle -eq $config.projectname -and $_.Path -eq $DevTools.Replace('/','\') } | Select-Object -First 1
  if ($window) {
    (New-Object -ComObject WScript.Shell).AppActivate($window.Id) | Out-Null
    if ($changedAppId) { Write-Output "小游戏 AppID 已更新，请点击开发者工具顶部的「编译」以载入新配置。" }
    Write-Output "已切换到微信小游戏 $($config.projectname)"
  } else {
    Start-Process -FilePath $DevTools
    Write-Output "微信 CLI 服务端口已关闭。在最近项目中打开 $($config.projectname)，或导入 $target。开启开发者工具的「设置 → 安全 → 服务端口」后，本命令可直接打开指定工程。"
  }
} elseif ($output -match '\[error\]' -or $cliExit) { throw $output }
else { Write-Output "已打开 $target" }
