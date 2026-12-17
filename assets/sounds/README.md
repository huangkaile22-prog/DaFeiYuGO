# 大肥鱼GO · 音效与语音（assets/sounds）

> 全部由本机脚本生成，**不联网、不使用任何外部音频**。音效为 numpy 物理建模式合成；语音为本机 Windows 离线 TTS 合成。
> 文件清单见 `manifest.json`；生成脚本为 `scripts/generate-sounds.py` 与 `scripts/generate-voices.ps1`。

## 一、清单（manifest.json）

```json
{
  "effects": {
    "stoneBlack": "stone-black.wav", "stoneWhite": "stone-white.wav",
    "capture": "capture.wav", "uiClick": "ui-click.wav", "uiOpen": "ui-open.wav",
    "undo": "undo.wav", "notify": "notify.wav", "win": "win.wav", "lose": "lose.wav"
  },
  "voices": {
    "greeting": ["voice-greeting-1.wav", "voice-greeting-2.wav"],
    "happy": ["voice-happy-1.wav", "voice-happy-2.wav"],
    "smirk": ["voice-smirk-1.wav", "voice-smirk-2.wav"],
    "coquettish": ["voice-coquettish-1.wav", "voice-coquettish-2.wav"],
    "surprised": ["voice-surprised-1.wav", "voice-surprised-2.wav"],
    "pout": ["voice-pout-1.wav", "voice-pout-2.wav"],
    "thinking": ["voice-thinking-1.wav", "voice-thinking-2.wav"],
    "holding": ["voice-holding-1.wav", "voice-holding-2.wav"]
  }
}
```

（实际文件里的 `manifest.json` 为等价的格式化 JSON，由 `scripts/generate-sounds.py` 生成。）

## 二、音效（9 个，44.1kHz / 16-bit PCM / 单声道）

| 文件 | 用途 | 时长 | 峰值 | 合成方式 |
|---|---|---:|---:|---|
| `stone-black.wav` | 黑子落子（`stoneBlack`） | 0.200s | -2.0 dBFS | 较重、略低：宽带噪声脉冲（tick/click 带通 1.1–7.5kHz）+ 315Hz 基频的 5 个非谐波阻尼模态（木质/石质共振）+ 低频击体（约 135Hz）+ 14.5ms 后轻微二次回弹 |
| `stone-white.wav` | 白子落子（`stoneWhite`） | 0.200s | -2.5 dBFS | 与黑子同构，基频 392Hz、点击中心 3.1kHz、衰减更短更轻，音高/力度与黑子略有差异 |
| `capture.wav` | 提子（`capture`） | 0.340s | -4.5 dBFS | 0 / 58 / 108ms 三下迅速连续的轻碰，逐次变轻变高，尾音 16ms 内衰减 |
| `ui-click.wav` | 按钮/轻点（`uiClick`） | 0.200s | -9.0 dBFS | 柔和木质点击：带通噪声瞬态 + 560Hz 木片模态，主体约 60ms 内衰减，余下为静音尾 |
| `ui-open.wav` | 弹窗/开合（`uiOpen`） | 0.300s | -10.0 dBFS | 带通噪声由 0.5–1.5kHz 向 0.9–2.6kHz 交叉淡化（轻纸/木盖掀起）+ 起止两下很轻的木沿轻触 |
| `undo.wav` | 悔棋/回退（`undo`） | 0.240s | -10.0 dBFS | 带通噪声由高到低的轻「回退」气声 + 两下音高下行（520→395Hz）的轻木片声 |
| `notify.wav` | 提示（`notify`） | 0.460s | -7.5 dBFS | 两音木条/拇指琴式音（G5 784Hz、C6 1046.5Hz）：基频 + 非谐波泛音（2×、3.92×、6.15×、9.1×）+ 3.5ms 拨片噪声 + 低八度暖底 |
| `win.wav` | 胜局（`win`） | 0.600s | -5.0 dBFS | 上行四音 C5–E5–G5–C6（523/659/784/1046Hz）木条音，末尾加一点高八度余韵，0.6s 内衰减完 |
| `lose.wav` | 败局（`lose`） | 0.600s | -6.5 dBFS | 下行三音 A4–F4–D4（440/349/294Hz）柔和木条音 + 低八度暖底，0.6s 内衰减完 |

- 设计要点：**不使用纯正弦「叮」**——每个音效都包含噪声瞬态、非谐波阻尼模态、低通/带通滤波与快速衰减；石音与木音都做了随机失谐与轻微回弹，两个落子声的音高、亮度、衰减不同。
- 全部音效由 `scripts/generate-sounds.py` 用 numpy 合成，固定随机种子可复现；首尾做 0.6–30ms 淡入淡出；16-bit PCM、单声道、44.1kHz；全部 ≤0.6s 且 ≥0.2s，无长尾。
- 文件头均为标准 `RIFF....WAVE`；全部非静音（RMS -17.9 ~ -30.0 dBFS）。

## 三、语音（16 个，16kHz / 16-bit PCM / 单声道）

- 来源：**Windows PowerShell 5.1** 的 `System.Speech.Synthesis.SpeechSynthesizer`，离线中文女声 **Microsoft Huihui Desktop (zh-CN)**。不联网。
- 每个类别 2 个变体，共 8 类 16 个文件；语速 Rate +1 ~ +3（略快、活泼）。
- 生成后由脚本内 `Optimize-VoiceWav` 后处理：裁掉 TTS 首尾多余静音（前留 30ms、后留 120ms，阈值 0.004）、峰值归一化到约 -3 dBFS，保持 16kHz/16-bit/mono PCM。

| 情绪键 | 文件 | 文本 | Rate | 时长 |
|---|---|---|---:|---:|
| greeting | `voice-greeting-1.wav` | 来啦 | 2 | 0.488s |
| greeting | `voice-greeting-2.wav` | 嗯？坐吧 | 2 | 1.418s |
| happy | `voice-happy-1.wav` | 嘿嘿 | 3 | 0.495s |
| happy | `voice-happy-2.wav` | 好耶 | 3 | 0.524s |
| smirk | `voice-smirk-1.wav` | 哼哼 | 2 | 0.585s |
| smirk | `voice-smirk-2.wav` | 嘻嘻 | 2 | 0.562s |
| coquettish | `voice-coquettish-1.wav` | 嗯～ | 1 | 0.389s |
| coquettish | `voice-coquettish-2.wav` | 拜托嘛 | 1 | 0.695s |
| surprised | `voice-surprised-1.wav` | 哎呀 | 3 | 0.491s |
| surprised | `voice-surprised-2.wav` | 咦？ | 3 | 0.306s |
| pout | `voice-pout-1.wav` | 哼 | 1 | 0.419s |
| pout | `voice-pout-2.wav` | 唔 | 1 | 0.389s |
| thinking | `voice-thinking-1.wav` | 嗯…… | 1 | 0.389s |
| thinking | `voice-thinking-2.wav` | 让我想想 | 1 | 0.953s |
| holding | `voice-holding-1.wav` | 好 | 2 | 0.400s |
| holding | `voice-holding-2.wav` | 嗯 | 2 | 0.370s |

全部语音时长在 0.306–1.418s（满足 0.2–1.5s），峰值 -3.0 dBFS，非静音。

## 四、替换为真人录音

音效与语音**可随时替换为真人录音/更好的素材**，只要：
1. 保持文件名不变（或同步修改 `manifest.json` 的引用）；语音命名 `voice-<key>-<n>.wav`，每类至少 2 个。
2. 建议 WAV PCM 16-bit 单声道；音效 ≤0.6s、44.1k/32k；语音 0.2–1.5s、16k/44.1k。
3. 替换后运行 `python scripts/check-assets.py` 校验文件头、时长与非静音。

## 五、重跑

```powershell
# 1) 重新合成音效（同时按现有语音文件重写 manifest.json）
python scripts/generate-sounds.py

# 2) 重新生成语音（必须用 Windows PowerShell 5.1，不是 pwsh 7）
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/generate-voices.ps1

# 3) 生成语音后重跑一次音效脚本以刷新 manifest.json（若语音文件名未变可省略）
python scripts/generate-sounds.py
```

依赖：音效需要 Python + numpy；语音需要 Windows 自带的 PowerShell 5.1 与 Microsoft Huihui Desktop (zh-CN) 语音。

## 六、来源与许可

- 音效：本项目原创合成（numpy 代码生成），无第三方素材，无版权限制；可随项目自由分发。
- 语音：使用 Windows 内置离线 TTS「Microsoft Huihui Desktop」合成的短词，仅作为界面反馈音；如对 TTS 输出有使用限制，请替换为真人录音（见第四节）。项目本身不附带微软的语音库文件。
- 不包含任何来自网络的音频。
