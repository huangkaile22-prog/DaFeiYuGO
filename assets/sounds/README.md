# 大肥鱼GO · 音效与语音（assets/sounds，v0.3）

> v0.3 起，角色反应语音改用**用户提供的 8 个少女反应 WAV**（効果音ラボ），落子声改用**用户提供的围棋落子 WAV**（Pocket Sound）；
> 其余 8 个界面/流程音效由 `scripts/generate-sounds.py` 以 numpy 原创合成为「清脆、短促、不刺耳」音色。
> **来源、署名与使用范围见同目录 `ATTRIBUTION-v0.3.md`：素材不单独再分发，仅随本项目（大肥鱼GO）使用。**
> 清单文件为 `manifest.json`，自检脚本为 `scripts/check-assets.py`。

## 一、manifest.json（v0.3）

```json
{
  "effects": {
    "stoneBlack": "stone-black.wav", "stoneWhite": "stone-white.wav",
    "capture": "capture.wav", "uiClick": "ui-click.wav", "uiOption": "ui-option.wav",
    "uiOpen": "ui-open.wav", "undo": "undo.wav", "notify": "notify.wav",
    "win": "win.wav", "lose": "lose.wav"
  },
  "voices": {
    "greeting": ["voice-happy-giggle.wav"],
    "happy": ["voice-happy-laugh.wav", "voice-happy-giggle.wav"],
    "smirk": ["voice-happy-giggle.wav", "voice-happy-laugh.wav"],
    "coquettish": ["voice-surprised-soft.wav", "voice-sad-choke.wav"],
    "surprised": ["voice-surprised-short.wav", "voice-surprised-soft.wav"],
    "pout": ["voice-sad-sob.wav", "voice-sad-choke.wav"],
    "thinking": ["voice-surprised-soft.wav"],
    "holding": ["voice-happy-giggle.wav"]
  }
}
```

- `effects` 共 **10** 键：v0.2 的 9 键保持不变，新增 `uiOption`（选项/设置项点击的清脆声，与 `uiClick` 区分）。
- `voices` 保持 8 个情绪键；每类 1–3 个文件，全部来自用户提供的 8 个反应语音（4 个文件可跨类别复用，减少重复听感）。
- 所有 WAV：**PCM 16-bit、单声道、44.1kHz、RIFF/WAVE**。

## 二、effects 映射与文件（10 个，全部被 manifest 引用）

| manifest 键 | 文件 | 来源 | 时长 | 峰值 | 说明 |
|---|---|---|---:|---:|---|
| stoneBlack | `stone-black.wav` | 用户落子声（Pocket Sound `goisi2.mp3`） | 0.283s | -1.5 dBFS | 原始落子声裁剪尾静音（尾留 70ms）+ 峰值归一 + 短淡化；不变调 |
| stoneWhite | `stone-white.wav` | 同上 | 0.248s | -3.5 dBFS | 同源，尾更短（尾留 35ms）、略轻；与黑子形成轻微音色/力度差异，不变调 |
| capture | `capture.wav` | numpy 合成 | 0.250s | -7.0 dBFS | 3 下迅速连续的清脆轻碰（0/48/90ms，逐次变轻变高），短衰减 |
| uiClick | `ui-click.wav` | numpy 合成 | 0.055s | -8.5 dBFS | v0.6.1 按钮轻点：一颗干净的高频短促“嗒”（1320/2640/3960Hz 极短模态 + 窄瞬态，无长尾与低频击体） |
| uiOption | `ui-option.wav` | numpy 合成 | 0.075s | -8.5 dBFS | v0.6.1 选项/设置项点击：比 uiClick 略高、更清亮的一颗极短木琴点（1568/3136Hz 短模态，简单清脆） |
| uiOpen | `ui-open.wav` | numpy 合成 | 0.200s | -11.0 dBFS | 弹窗/开合：短促干净的轻「噗」+ 很短空气感（约 60ms 衰减） |
| undo | `undo.wav` | numpy 合成 | 0.220s | -11.0 dBFS | 悔棋/回退：轻气声 + 两下音高下行（1320→990Hz）的清脆小木片 |
| notify | `notify.wav` | numpy 合成 | 0.360s | -9.0 dBFS | 提示：两颗清脆铃/木琴音 C6→E6（1046.5/1318.5Hz），短衰减 |
| win | `win.wav` | numpy 合成 | 0.560s | -6.5 dBFS | 胜局：上行四音 C5–E5–G5–C6 清脆铃/木琴音，起音干净、衰减快 |
| lose | `lose.wav` | numpy 合成 | 0.540s | -8.5 dBFS | 败局：下行三音 A4–F4–D4 柔和清脆木琴音，亮度较低不刺耳 |

**v0.3 合成方式（8 个合成音效，`scripts/generate-sounds.py`）**：
- 每个音由「带通噪声瞬态（tick/click，0.9–1.3ms 指数衰减）+ 2–3 个非谐波阻尼模态 + 可选低幅低频击体」构成；整体再经 8–9.5kHz 二阶低通去除毛刺，首尾 0.5ms/8–28ms 淡入淡出，峰值归一化到 -6.5 ~ -11 dBFS。
- 不使用纯正弦长音，不加混响/回声；主体能量集中在 10–100ms 内衰减，高频（>6kHz）能量占比经测量为 0.0–5.5%（见生成脚本输出），确保「清脆但不刺耳」。
- 固定随机种子（2026121703 + 131·i）可复现。

## 三、voices 映射与文件（8 类，来自用户提供的 8 个反应语音）

| 输出文件（ASCII） | 用户原始文件 | 效果音ラボ原素材 | 时长 | 峰值 | 情绪 |
|---|---|---|---:|---:|---|
| `voice-surprised-short.wav` | 01 惊讶·短促惊呼.wav | line-girl1-a1.mp3 | 0.418s | -2.0 dBFS | 惊讶·短促惊呼 |
| `voice-surprised-soft.wav` | 02 惊讶·轻声.wav | line-girl1-o1.mp3 | 0.436s | -2.0 dBFS | 惊讶·轻声 |
| `voice-happy-laugh.wav` | 03 高兴·笑出声.wav | line-girl1-kyahahahaha1.mp3 | 0.757s | -2.0 dBFS | 高兴·笑出声 |
| `voice-happy-giggle.wav` | 04 高兴·轻笑.wav | line-girl1-ehehe1.mp3 | 0.847s | -2.0 dBFS | 高兴·轻笑 |
| `voice-sad-sob.wav` | 05 伤心·抽泣.wav | line-girl1-gusuhikkuhikku1.mp3 | 3.016s | -2.0 dBFS | 伤心·抽泣 |
| `voice-sad-choke.wav` | 06 伤心·哽咽.wav | line-girl1-uu2.mp3 | 0.773s | -2.0 dBFS | 伤心·哽咽 |
| `voice-fear-scream.wav` | 07 害怕·尖叫.wav | line-girl1-kyaaa1.mp3 | 0.996s | -2.0 dBFS | 害怕·尖叫（**备用**，manifest 未引用） |
| `voice-fear-strong.wav` | 08 害怕·强烈惊叫.wav | line-girl1-gyaaa1.mp3 | 1.685s | -2.0 dBFS | 害怕·强烈惊叫（**备用**，manifest 未引用） |

**manifest.voices 映射（8 个情绪键）**：

| 情绪键 | 文件列表 | 听感用途 |
|---|---|---|
| greeting | `voice-happy-giggle.wav` | 开场轻笑 |
| happy | `voice-happy-laugh.wav`, `voice-happy-giggle.wav` | 高兴（笑出声 / 轻笑） |
| smirk | `voice-happy-giggle.wav`, `voice-happy-laugh.wav` | 偷笑 |
| coquettish | `voice-surprised-soft.wav`, `voice-sad-choke.wav` | 撒娇（轻声惊讶 / 哽咽） |
| surprised | `voice-surprised-short.wav`, `voice-surprised-soft.wav` | 惊讶（短促 / 轻声） |
| pout | `voice-sad-sob.wav`, `voice-sad-choke.wav` | 鼓脸/委屈（抽泣 / 哽咽） |
| thinking | `voice-surprised-soft.wav` | 思考（轻声） |
| holding | `voice-happy-giggle.wav` | 执子/落子前轻笑 |

**处理方式（`scripts/prepare-audio-v03.py`）**：读取用户提供的 44.1kHz/16-bit/单声道 WAV → 裁剪首尾静音（前留 15ms、后留 90ms，阈值 0.003）→ 峰值归一化到 -2.0 dBFS → 首尾 3ms/12ms 淡入淡出 → 写回 44.1kHz/16-bit/单声道 PCM WAV。**未变调、未变速、未重采样**，保留原始情绪质感。抽泣（3.016s）保留完整时长，仅裁掉尾部静音。

**备用/溯源文件（manifest 不引用，已在 `check-assets.py` 白名单声明）**：
- `voice-fear-scream.wav`、`voice-fear-strong.wav`：害怕·尖叫 / 强烈惊叫，当前 8 个情绪键中没有「害怕」键，保留供后续特殊事件（认输、超时、悔棋被拒等）选用；不要删除。
- `stone-source.wav`：用户提供的围棋落子原始 WAV（字节复制，0.437s），仅留档/溯源；`stone-black.wav` / `stone-white.wav` 由它派生。

## 四、已弃用：v0.2 的 SAPI 合成语音

- v0.2 的 16 个 `voice-<key>-<n>.wav`（Windows PowerShell 5.1 + Microsoft Huihui Desktop 离线 TTS 合成）**已全部删除**，`manifest.json` 不再引用；当前 `assets/sounds/` 内不含任何旧 SAPI 合成语音。
- `scripts/generate-voices.ps1` 仅作为历史留档保留（文件头已注明 v0.3 弃用），**不再参与构建**；请勿运行它把旧语音写回本目录（若运行需自行清理）。
- `scripts/generate-sounds.py` 已升级为 v0.3：只合成 8 个清脆音效并写 `manifest.json`；棋子声与语音由 `scripts/prepare-audio-v03.py` 负责导入。

## 五、生成/重跑

```powershell
# 一条命令完成 v0.3 音频整合：导入用户音效 → 派生 stone-black/white → 删旧 SAPI 语音 → 合成 8 个音效 → 写 manifest
python scripts/prepare-audio-v03.py --src "C:\Users\29850\Desktop\goniang\音效"

# 只重新合成 8 个清脆音效并重写 manifest（不重新导入用户音频）
python scripts/generate-sounds.py

# 自检（主题/字体/声音/logo 全套）
python scripts/check-assets.py
```

- `prepare-audio-v03.py` 依赖 numpy 与标准库 `wave`；`generate-sounds.py` 依赖 numpy；`check-assets.py` 依赖 numpy + Pillow。
- 用户原始音效目录仅在整合时读取，不写入；仓库内只保存处理后的文件。

## 六、来源与许可（摘要，详见 `ATTRIBUTION-v0.3.md`）

- **8 个反应语音**：効果音ラボ（Effect Sound Lab）— https://soundeffect-lab.info/sound/voice/line-girl1.html ，协议 https://soundeffect-lab.info/agreement/ 。可用于一般游戏作品，**署名可选**（本项目仍保留署名「効果音ラボ」）；**不可将原音或加工后的素材单独再分发**。角色分类非真实年龄说明。
- **围棋落子声**：Pocket Sound — https://pocket-se.info/archives/1664/ ，规约 https://pocket-se.info/rules/ 。**必须保留的推荐署名**：`効果音：ポケットサウンド – https://pocket-se.info/`。
- **8 个合成音效**（capture / ui-click / ui-option / ui-open / undo / notify / win / lose）：本项目原创 numpy 合成，无第三方素材，可随项目自由分发。
- **使用范围**：効果音ラボ 与 Pocket Sound 的素材**不单独再分发，仅随本项目（大肥鱼GO）使用**；请勿把 `assets/sounds/` 中的原始/加工音频单独提取、公开分享或放入公开素材库。
