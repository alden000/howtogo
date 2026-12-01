# Candidate D: Windows built-in System.Speech voices (baseline "robotic" voice).
# Writes audio/D-windows-<voice>-<key>.wav and timings-D.json (python build_page.py converts/merges).
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$audio = Join-Path $here 'audio'
New-Item -ItemType Directory -Force $audio | Out-Null

$sentences = [ordered]@{
  zh1 = '往前走，到 Blk 639 巴士站，坐 901M。'
  zh2 = '下一站下车。准备好，按铃。'
  zh3 = '过马路以后向右转，再走 200 米就到了。'
  en1 = 'Walk ahead to the bus stop at Blk 639, and take bus 901M.'
  en2 = 'Get off at the next stop. Get ready and press the bell.'
  en3 = "After you cross the road, turn right. Two hundred metres more and you're there."
}
$voices = @(
  @{ short = 'huihui'; name = 'Microsoft Huihui Desktop'; lang = 'zh' },
  @{ short = 'zira';   name = 'Microsoft Zira Desktop';   lang = 'en' }
)
$timings = @{}
foreach ($v in $voices) {
  foreach ($k in $sentences.Keys) {
    if (-not $k.StartsWith($v.lang)) { continue }
    $id = "D-windows-$($v.short)-$k"
    $wav = Join-Path $audio "$id.wav"
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $s.SelectVoice($v.name)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $s.SetOutputToWaveFile($wav)
    $s.Speak($sentences[$k])
    $s.SetOutputToNull()
    $sw.Stop()
    $s.Dispose()
    $timings[$id] = @{ synth_s = [math]::Round($sw.Elapsed.TotalSeconds, 2) }
    Write-Output "$id $($timings[$id].synth_s)s"
  }
}
$timings | ConvertTo-Json | Out-File -Encoding utf8 (Join-Path $here 'timings-D.json')
