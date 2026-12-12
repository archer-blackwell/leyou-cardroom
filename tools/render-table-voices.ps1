# Render replaceable audition takes locally using installed Mandarin and Cantonese voices.
param([switch]$Force,[string[]]$Events)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  $lines=& node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --input-type=module -e "import {voiceLines,voiceFile} from './client/assets/Sound.ts';console.log(JSON.stringify(Object.entries(voiceLines).flatMap(([k,v])=>(v.mode==='mahjong'?['zh','gd','sc']:['zh','gd']).map(loc=>({event:k,mode:v.mode,file:voiceFile(k,loc),text:v[loc],mood:v.emotion,locale:loc})))));"
  if($LASTEXITCODE -ne 0){throw '无法读取报牌词表'}
  $lines=$lines | ConvertFrom-Json
  $mahjong=@($lines | Where-Object mode -eq mahjong | ForEach-Object event)
  if($Events){$lines=@($lines | Where-Object {$Events -contains $_.event})}
  $speech=New-Object -ComObject SAPI.SpVoice
  $voices=@($speech.GetVoices())
  $cn=@($voices|Where-Object {$_.GetAttribute('Language') -match '^804($|;)'})
  $hk=@($voices|Where-Object {$_.GetAttribute('Language') -match '^C04($|;)'})
  if(!$cn.Count){throw '需要简体中文桌面语音'}
  $directions=@{neutral=@(2,0);warm=@(1,1);excited=@(3,2)}
  $work=New-Item -Force -ItemType Directory -Path '.local/voice-render'
  foreach($line in $lines){
    if($line.locale -eq 'gd' -and !$hk.Count){continue}
    $target=Join-Path 'client/wechat-audio' $line.file
    if(!$Force -and (Test-Path -LiteralPath $target)){continue}
    $null=New-Item -Force -ItemType Directory -Path (Split-Path -Parent $target)
    $speech.Voice=if($line.locale -eq 'gd'){$hk[0]}else{$cn[0]}
    $direction=$directions[$line.mood];$speech.Rate=[int]$direction[0]
    # The Sichuan audition uses regional wording and the installed Mandarin reader.
    # Replace these takes with licensed regional recordings for distribution.
    if($line.locale -eq 'sc'){$speech.Rate++}
    $speech.Volume=94
    $wav=Join-Path $work.FullName ([guid]::NewGuid().ToString()+'.wav')
    try {
      $stream=New-Object -ComObject SAPI.SpFileStream
      $stream.Open($wav,3,$false);$speech.AudioOutputStream=$stream
      $xml='<pitch absmiddle="'+$direction[1]+'">'+[Security.SecurityElement]::Escape($line.text)+'</pitch>'
      try {$null=$speech.Speak($xml,8)} finally {$stream.Close()}
      $filter='highpass=f=85,lowpass=f=7500,silenceremove=start_periods=1:start_threshold=-52dB:start_duration=0.006:start_silence=0.01,areverse,silenceremove=start_periods=1:start_threshold=-52dB:start_duration=0.006:start_silence=0.035,areverse,alimiter=limit=0.76:level=0'
      if($line.event -in $mahjong){
        # Very short spoken tiles are too brief for the integrated LUFS gate.
        # Measure trimmed speech and level it without raising peaks past -2.5 dB.
        $analysis=(& ffmpeg -nostdin -hide_banner -i $wav -af ($filter+',volumedetect') -f null - 2>&1 | Out-String)
        $mean=[regex]::Match($analysis,'mean_volume: (-?[0-9.]+) dB')
        $peak=[regex]::Match($analysis,'max_volume: (-?[0-9.]+) dB')
        if(!$mean.Success -or !$peak.Success){throw ('语音电平读取失败 '+$line.file)}
        $gain=[Math]::Min(8,[Math]::Min(-21-[double]$mean.Groups[1].Value,-2.5-[double]$peak.Groups[1].Value))
        $filter+=',volume='+$gain.ToString('0.0',[Globalization.CultureInfo]::InvariantCulture)+'dB'
      }
      & ffmpeg -nostdin -y -loglevel error -i $wav -af $filter -ar 24000 -ac 1 -b:a 48k $target
      if($LASTEXITCODE){throw ('语音编码失败 '+$line.file)}
    } finally {if(Test-Path -LiteralPath $wav){Remove-Item -LiteralPath $wav}}
  }
} finally {Pop-Location}
