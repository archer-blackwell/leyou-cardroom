param([string]$Existing, [switch]$ForBuild)
$id = $env:LEYOU_WECHAT_APPID
if (!$id -and $Existing -and $Existing -ne 'touristappid') { $id=$Existing }
$local = Join-Path $PSScriptRoot '../.local/wechat-game-appid'
if (!$id -and (Test-Path -LiteralPath $local)) { $id=(Get-Content -Encoding UTF8 -Raw -LiteralPath $local).Trim() }
if (!$id -and $ForBuild) { return 'touristappid' }
if (!$id -or $id -cnotmatch '^wx[0-9a-fA-F]{16}$') {
  throw '请在微信开发者工具取得小游戏测试号或填写已授权的小游戏 AppID，设置 LEYOU_WECHAT_APPID 后重新运行。'
}
return $id
