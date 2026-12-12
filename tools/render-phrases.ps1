# Build local preview voices from the same phrase catalog used on the table.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  $lines=(& node --input-type=module -e "import {teaPhrases} from './client/assets/TeaPhrases.ts';console.log(JSON.stringify(['保皇','斗地主','跑得快','推倒胡'].flatMap(v=>teaPhrases(v,'山东')).filter(x=>x.cue.startsWith('say-'))));") | ConvertFrom-Json
  $calls=@('2','3','4','5','6','7','8','9','10','J','Q','K','A','小王','大王','bomb','pass')
  $words=@('二','三','四','五','六','七','八','九','十','勾','圈','凯','尖','小王','大王','炸弹','不出')
  $lines+=@(for($i=0;$i -lt $calls.Count;$i++){[pscustomobject]@{cue=('call-'+$calls[$i]);text=$words[$i]}})
  $speech=New-Object -ComObject SAPI.SpVoice
  $voices=@($speech.GetVoices() | Where-Object { $_.GetAttribute('Language') -match '^804($|;)' })
  if (!$voices.Count){throw '本地语音合成需要简体中文 SAPI 语音'}
  $speech.Voice=$voices[0];$speech.Rate=0
  $cantonese=@($speech.GetVoices() | Where-Object {$_.GetAttribute('Language') -match '^C04($|;)'})
  if($cantonese.Count){
    $hk=@('二','三','四','五','六','七','八','九','十','積','女','傾','煙士','細鬼','大鬼','炸彈','唔出')
    $lines+=@(for($i=0;$i -lt $calls.Count;$i++){[pscustomobject]@{cue=('call-'+$calls[$i]+'-gd');text=$hk[$i]}})
  }
  foreach($line in ($lines | Sort-Object cue -Unique)){
    $speech.Voice=if($line.cue.EndsWith('-gd')){$cantonese[0]}else{$voices[0]}
    $wav=[IO.Path]::Combine([IO.Path]::GetTempPath(),('leyou-'+[guid]::NewGuid()+'.wav'))
    try {
      $stream=New-Object -ComObject SAPI.SpFileStream
      $stream.Open($wav,3,$false);$speech.AudioOutputStream=$stream
      try { $null=$speech.Speak($line.text) } finally { $stream.Close() }
      & ffmpeg -nostdin -y -loglevel error -i $wav -af 'highpass=f=95,lowpass=f=6800,volume=0.82' -ar 24000 -ac 1 -b:a 48k (Join-Path 'client/wechat-audio' ($line.cue+'.mp3'))
      if ($LASTEXITCODE){throw '语音转码失败'}
    } finally { if(Test-Path -LiteralPath $wav){Remove-Item -LiteralPath $wav} }
  }
} finally { Pop-Location }
