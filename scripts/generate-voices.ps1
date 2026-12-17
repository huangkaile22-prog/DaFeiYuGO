#requires -Version 5.1
<#
【v0.3 已弃用 / DEPRECATED】大肥鱼GO v0.3 起，角色语音改用用户提供的 8 个反应语音
（assets/sounds/voice-surprised-short.wav 等，见 assets/sounds/ATTRIBUTION-v0.3.md），
v0.2 由本脚本生成的 16 个 SAPI 合成语音已从 assets/sounds/ 移除，manifest.json 不再引用。
本文件仅作历史留档保留，不再参与构建；请勿运行它把旧语音写回 assets/sounds/。
当前语音导入脚本：scripts/prepare-audio-v03.py。

大肥鱼GO v0.2 — 本地语音合成脚本（simple任务执行员）
用 Windows PowerShell 5.1 的 System.Speech + 离线中文女声 Microsoft Huihui Desktop (zh-CN)
生成 8 类拟声短词，每类 2 个变体，输出到 assets/sounds/voice-<key>-<n>.wav
格式：16kHz / 16-bit / mono PCM WAV（比 44.1k 更轻）。全部离线合成，不联网。

每个文件生成后由本脚本内的 Optimize-VoiceWav 做离线后处理：
  - 裁掉 TTS 首尾多余静音（前留 30ms、后留 120ms，阈值 0.004）；
  - 峰值归一化到约 -3 dBFS，让 16 个短语音量一致；
  - 保持 16kHz/16-bit/mono PCM，最终时长控制在 0.2–1.5s。
用法（必须用 Windows PowerShell 5.1，不是 pwsh 7）：
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/generate-voices.ps1
#>
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech

$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root 'assets\sounds'
if (-not (Test-Path -LiteralPath $outDir)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

function Optimize-VoiceWav {
    param(
        [string]$Path,
        [double]$TargetPeak = 0.708,   # -3 dBFS
        [double]$Threshold = 0.004,
        [double]$LeadMs = 30,
        [double]$TailMs = 120,
        [double]$MaxSeconds = 1.48
    )
    $bytes = [System.IO.File]::ReadAllBytes($Path)
    $fmt = $null
    $data = $null
    $fmtRate = 0
    $off = 12
    while ($off + 8 -le $bytes.Length) {
        $id = [System.Text.Encoding]::ASCII.GetString($bytes, $off, 4)
        $sz = [int][BitConverter]::ToUInt32($bytes, $off + 4)
        if ($id -eq 'fmt ') {
            $fmt = New-Object 'byte[]' $sz
            [Array]::Copy($bytes, $off + 8, $fmt, 0, $sz)
            $fmtRate = [int][BitConverter]::ToUInt32($fmt, 4)
        } elseif ($id -eq 'data') {
            $data = New-Object 'byte[]' $sz
            [Array]::Copy($bytes, $off + 8, $data, 0, $sz)
        }
        $off += 8 + $sz + ($sz -band 1)
    }
    if ($null -eq $fmt -or $null -eq $data) { throw "WAV 结构异常: $Path" }
    if ($fmtRate -le 0) { throw "WAV 采样率异常: $Path" }

    $n = [int]($data.Length / 2)
    $samples = New-Object 'int16[]' $n
    for ($i = 0; $i -lt $n; $i++) { $samples[$i] = [BitConverter]::ToInt16($data, $i * 2) }

    $thr = [int][Math]::Round($Threshold * 32768.0)
    $first = -1
    $last = -1
    for ($i = 0; $i -lt $n; $i++) {
        $v = [Math]::Abs([int]$samples[$i])
        if ($v -ge $thr) {
            if ($first -lt 0) { $first = $i }
            $last = $i
        }
    }
    if ($first -lt 0) { throw "语音文件为静音: $Path" }

    $lead = [int]($LeadMs * $fmtRate / 1000.0)
    $tail = [int]($TailMs * $fmtRate / 1000.0)
    $s = [Math]::Max(0, $first - $lead)
    $e = [Math]::Min($n - 1, $last + $tail)
    $dur = ($e - $s + 1) / [double]$fmtRate
    if ($dur -gt $MaxSeconds) {
        $s = [Math]::Max(0, $first - [int](0.01 * $fmtRate))
        $e = [Math]::Min($n - 1, $last + [int](0.06 * $fmtRate))
        $dur = ($e - $s + 1) / [double]$fmtRate
    }

    $peak = 0
    for ($i = $s; $i -le $e; $i++) {
        $a = [Math]::Abs([int]$samples[$i])
        if ($a -gt $peak) { $peak = $a }
    }
    $gain = 1.0
    if ($peak -gt 0) { $gain = ($TargetPeak * 32767.0) / $peak }

    $count = $e - $s + 1
    $dataSize = $count * 2
    $fmtSize = $fmt.Length
    $riffSize = 4 + (8 + $fmtSize) + (8 + $dataSize)
    $out = New-Object 'byte[]' ($riffSize + 8)
    [Array]::Copy([System.Text.Encoding]::ASCII.GetBytes('RIFF'), 0, $out, 0, 4)
    [Array]::Copy([BitConverter]::GetBytes([uint32]$riffSize), 0, $out, 4, 4)
    [Array]::Copy([System.Text.Encoding]::ASCII.GetBytes('WAVE'), 0, $out, 8, 4)
    [Array]::Copy([System.Text.Encoding]::ASCII.GetBytes('fmt '), 0, $out, 12, 4)
    [Array]::Copy([BitConverter]::GetBytes([uint32]$fmtSize), 0, $out, 16, 4)
    [Array]::Copy($fmt, 0, $out, 20, $fmtSize)
    $p = 20 + $fmtSize
    [Array]::Copy([System.Text.Encoding]::ASCII.GetBytes('data'), 0, $out, $p, 4)
    [Array]::Copy([BitConverter]::GetBytes([uint32]$dataSize), 0, $out, $p + 4, 4)
    $q = $p + 8
    for ($i = $s; $i -le $e; $i++) {
        $val = [int][Math]::Round([double]$samples[$i] * $gain)
        if ($val -gt 32767) { $val = 32767 } elseif ($val -lt -32768) { $val = -32768 }
        $b = [BitConverter]::GetBytes([int16]$val)
        $out[$q] = $b[0]
        $out[$q + 1] = $b[1]
        $q += 2
    }
    [System.IO.File]::WriteAllBytes($Path, $out)
    $durOut = [Math]::Round($count / [double]$fmtRate, 3)
    return [pscustomobject]@{ Duration = $durOut; Bytes = $out.Length }
}

$voiceName = 'Microsoft Huihui Desktop'
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$installed = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled })
$target = $installed | Where-Object { $_.VoiceInfo.Name -eq $voiceName } | Select-Object -First 1
if (-not $target) {
    $names = ($installed | ForEach-Object { $_.VoiceInfo.Name }) -join ', '
    $synth.Dispose()
    throw "未找到离线中文女声 '$voiceName'。已安装: $names"
}
$synth.SelectVoice($voiceName)
Write-Output ("使用语音: " + $synth.Voice.Name + " / " + $synth.Voice.Culture + " / " + $synth.Voice.Gender)

# 16kHz / 16-bit / mono
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(
    16000,
    [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
    [System.Speech.AudioFormat.AudioChannel]::Mono
)

# key, rate(-10..10), 文本变体（2 个）
$items = @(
    @{ Key = 'greeting';    Rate = 2;  Texts = @('来啦', '嗯？坐吧') },
    @{ Key = 'happy';       Rate = 3;  Texts = @('嘿嘿', '好耶') },
    @{ Key = 'smirk';       Rate = 2;  Texts = @('哼哼', '嘻嘻') },
    @{ Key = 'coquettish';  Rate = 1;  Texts = @('嗯～', '拜托嘛') },
    @{ Key = 'surprised';   Rate = 3;  Texts = @('哎呀', '咦？') },
    @{ Key = 'pout';        Rate = 1;  Texts = @('哼', '唔') },
    @{ Key = 'thinking';    Rate = 1;  Texts = @('嗯……', '让我想想') },
    @{ Key = 'holding';     Rate = 2;  Texts = @('好', '嗯') }
)

$count = 0
$bad = @()
foreach ($it in $items) {
    $synth.Rate = [int]$it.Rate
    for ($i = 0; $i -lt $it.Texts.Count; $i++) {
        $n = $i + 1
        $file = Join-Path $outDir ("voice-{0}-{1}.wav" -f $it.Key, $n)
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
        $synth.SetOutputToWaveFile($file, $fmt)
        $synth.Speak([string]$it.Texts[$i])
        $synth.SetOutputToNull()
        $info = Optimize-VoiceWav -Path $file
        $count++
        Write-Output ("  voice-{0}-{1}.wav  '{2}'  rate={3}  {4}s  {5:N0} bytes" -f $it.Key, $n, $it.Texts[$i], $it.Rate, $info.Duration, $info.Bytes)
        if ($info.Duration -lt 0.2 -or $info.Duration -gt 1.5) { $bad += $file }
    }
}
$synth.SetOutputToNull()
$synth.Dispose()
if ($bad.Count -gt 0) {
    throw ("以下语音时长超出 0.2–1.5s: " + ($bad -join ', '))
}
Write-Output ("完成：生成 {0} 个语音文件到 {1}（均 16kHz/16-bit/mono，时长 0.2–1.5s）" -f $count, $outDir)
