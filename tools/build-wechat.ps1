param([string]$Editor=$env:LEYOU_COCOS_EDITOR)
if (!$Editor) { $Editor="E:/Cocos/Creator/3.8.7/CocosCreator.exe" }
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$project = Join-Path $root 'client'
$work = Join-Path $root '.local/build'
[IO.Directory]::CreateDirectory($work) | Out-Null
$rawRoot=Join-Path $work 'raw'
$config = @{ platform='wechatgame'; outputName='wechatgame'; buildPath=$rawRoot
  debug=$false; sourceMaps=$false; md5Cache=$true; packages=@{wechatgame=@{orientation='landscape'}} }
$previous = Join-Path $project 'build/wechatgame/project.config.json'
if (Test-Path -LiteralPath $previous) {
  $previousId = (Get-Content -Encoding UTF8 -Raw -LiteralPath $previous | ConvertFrom-Json).appid
}
$config.packages.wechatgame.appid=& (Join-Path $PSScriptRoot 'wechat-game-id.ps1') -Existing $previousId -ForBuild
$config.scenes = @(foreach ($name in @('Preload','Table')) {
  $asset=Join-Path $project "assets/$name.scene.meta"
  @{uuid=(Get-Content -Encoding UTF8 -Raw -LiteralPath $asset | ConvertFrom-Json).uuid;url="db://assets/$name.scene"}
})
$config.startScene=$config.scenes[0].uuid
$cfg = Join-Path $work 'wechat.json'
[IO.File]::WriteAllText($cfg, ($config | ConvertTo-Json -Depth 8))
$argv = @('--project', ('"'+$project+'"'), ('"--user-data-dir='+$work+'/electron"'), '--disable-crash-reporter','--build',('"configPath='+$cfg+'"'))
$p = Start-Process -FilePath $Editor -ArgumentList $argv -WorkingDirectory $work -WindowStyle Hidden -PassThru -RedirectStandardOutput "$work/stdout.log" -RedirectStandardError "$work/stderr.log"
# Windows PowerShell 5.1 需要在等待前保留句柄，才能读取编辑器退出码。
$null=$p.Handle
$p.WaitForExit()
$target = Join-Path $rawRoot 'wechatgame'
if ($p.ExitCode -notin @(0,36) -or !(Select-String -Quiet -Pattern 'build Task .* Finished' -LiteralPath "$work/stdout.log") -or !(Test-Path "$target/game.js")) {throw "微信构建失败，请检查 $work"}
$files = @(Get-ChildItem -LiteralPath "$target/src" -File -Filter 'settings*.json')
if ($files.Count -ne 1) { throw '构建应有唯一启动配置' }
$settings = Get-Content -Encoding UTF8 -Raw -LiteralPath $files[0].FullName | ConvertFrom-Json
if ($settings.launch.launchScene -ne 'db://assets/Preload.scene') {throw '启动场景不匹配，请在首次导入后重跑构建'}
$settings.splashScreen.totalTime=0
$settings.splashScreen.logo.type='none'
[IO.File]::WriteAllText($files[0].FullName,($settings|ConvertTo-Json -Depth 80 -Compress))
& node (Join-Path $PSScriptRoot 'brand-wechat.mjs') $target $project
if ($LASTEXITCODE) {throw '品牌资源打包失败'}
& node (Join-Path $PSScriptRoot 'pack-audio.mjs') $target
if ($LASTEXITCODE) {throw '玩法音频分包失败'}
$releaseTool = Join-Path (Split-Path $root) 'game-ops-console/tools/wechat-release.py'
& python $releaseTool --activate-game leyou-cardroom --source $target --target (Join-Path $project 'build/wechatgame')
if ($LASTEXITCODE -ne 0) {throw '微信线上工程生成失败'}
Write-Output (Join-Path $project 'build/wechatgame')
