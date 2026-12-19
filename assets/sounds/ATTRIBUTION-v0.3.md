# v0.3 音效与语音 · 来源、署名与使用范围（ATTRIBUTION-v0.3，历史记录）

> **v0.7.2 说明**：本文件原先的 8 个「効果音ラボ」女性反应语音，以及 5 个合成界面按键音（ui-click / ui-option / ui-open / undo / notify），已在 v0.7.2 全部移除并替换；**当前 v0.7.2 的语音与按键音来源见 `ATTRIBUTION-v0.7.2.md` 与 `README.md`**。
> 本文件继续适用于**保留未改的落子声**（Pocket Sound）以及保留的 capture / win / lose 原创合成音效，仅作来源溯源与历史记录。

本文件说明 `assets/sounds/` 下 v0.3 新增/替换的素材来源与许可。**这些素材不单独再分发，仅随本项目（大肥鱼GO）使用**：不得把原始素材或加工后的音频单独提取、公开分发、上传素材库或用于本项目之外的作品。

## 1. 少女反应语音（8 个）— 効果音ラボ

- 来源页面：https://soundeffect-lab.info/sound/voice/line-girl1.html
- 使用协议：https://soundeffect-lab.info/agreement/
- 署名：协议允许「署名可选」；本项目仍在此保留署名与来源链接：**効果音ラボ（Effect Sound Lab）**。
- 协议要点（据用户提供的《来源与使用说明.txt》与站点协议）：可用于一般游戏作品；**不可将原音或加工后的素材单独再分发**；本项目的 8 个语音只作为应用内角色反应音随应用一起使用。
- 角色分类说明：素材为「少女」分类的配音，按原站角色分类命名，**非真实年龄说明**。

| 用户原始文件 | 原站素材名 | 本项目文件（ASCII） | 用途 |
|---|---|---|---|
| 01 惊讶·短促惊呼.wav | line-girl1-a1.mp3 | `voice-surprised-short.wav` | 惊讶（短促惊呼）；manifest `surprised` |
| 02 惊讶·轻声.wav | line-girl1-o1.mp3 | `voice-surprised-soft.wav` | 惊讶（轻声）；manifest `surprised` / `coquettish` / `thinking` |
| 03 高兴·笑出声.wav | line-girl1-kyahahahaha1.mp3 | `voice-happy-laugh.wav` | 高兴（笑出声）；manifest `happy` / `smirk` |
| 04 高兴·轻笑.wav | line-girl1-ehehe1.mp3 | `voice-happy-giggle.wav` | 高兴（轻笑）；manifest `happy` / `smirk` / `greeting` / `holding` |
| 05 伤心·抽泣.wav | line-girl1-gusuhikkuhikku1.mp3 | `voice-sad-sob.wav` | 伤心（抽泣）；manifest `pout` |
| 06 伤心·哽咽.wav | line-girl1-uu2.mp3 | `voice-sad-choke.wav` | 伤心（哽咽）；manifest `pout` / `coquettish` |
| 07 害怕·尖叫.wav | line-girl1-kyaaa1.mp3 | `voice-fear-scream.wav` | 害怕（尖叫）；备用（当前 manifest 未引用） |
| 08 害怕·强烈惊叫.wav | line-girl1-gyaaa1.mp3 | `voice-fear-strong.wav` | 害怕（强烈惊叫）；备用（当前 manifest 未引用） |

- 本项目处理：**仅做格式/音量处理**——保持 44.1kHz / 16-bit PCM / 单声道 WAV；裁剪首尾静音（前留 15ms、后留 90ms）、峰值归一化到 -2.0 dBFS、首尾 3ms/12ms 淡入淡出。**未变调、未变速、未重采样**，保留原始情绪质感。

## 2. 围棋落子声（1 个）— Pocket Sound

- 来源页面：https://pocket-se.info/archives/1664/
- 使用规约：https://pocket-se.info/rules/
- **必须保留的署名（推荐写法）**：
  > 効果音：ポケットサウンド – https://pocket-se.info/
- 协议要点：免费用于作品时请署名或链接（本项目在应用关于页与本文件、README 中保留上述署名）；**请勿公开分发原音或把原音直接放进公开素材库**。

| 用户原始文件 | 原站素材名 | 本项目文件（ASCII） | 说明 |
|---|---|---|---|
| 09 围棋·落子.wav | goisi2.mp3 | `stone-source.wav` | 用户提供的落子声原始文件（字节复制，仅留档/溯源，manifest 不引用） |
| 09 围棋·落子.wav | goisi2.mp3 | `stone-black.wav` | manifest `effects.stoneBlack`：裁剪尾静音（尾留 70ms）、峰值 -1.5 dBFS、首尾淡化 |
| 09 围棋·落子.wav | goisi2.mp3 | `stone-white.wav` | manifest `effects.stoneWhite`：同源，尾更短（尾留 35ms）、峰值 -3.5 dBFS，音色略轻 |

- 本项目处理：**不变调、不重采样**；只做尾静音裁剪、短淡入淡出与峰值归一化（黑/白子仅增益与尾长略有差异）。

## 3. 本项目原创合成音效（8 个）

`capture.wav`、`undo.wav`、`notify.wav`、`win.wav`、`lose.wav`、`ui-click.wav`、`ui-open.wav`、`ui-option.wav` 由 `scripts/generate-sounds.py` 用 Python/numpy 原创合成（噪声瞬态 + 非谐波模态 + 快速衰减），无第三方素材，无版权限制，可随项目自由分发。详见 `README.md`。

## 4. 已弃用的 v0.2 合成语音

v0.2 的 16 个 SAPI 合成语音（Microsoft Huihui Desktop，`voice-<key>-<n>.wav`）**已于 v0.3 弃用并从 `assets/sounds/` 移除**，manifest 不再引用；`scripts/generate-voices.ps1` 仅作历史留档保留，不再参与构建。当前 `assets/sounds/` 中的语音全部来自用户提供的 8 个素材（効果音ラボ）。

## 5. 再次声明

- 上述効果音ラボ与 Pocket Sound 素材**不单独再分发，仅随本项目使用**；请勿将 `assets/sounds/` 中的原始/加工音频单独提取、公开分享或放入公开素材库。
- 应用内展示署名建议（关于页/声音设置页）：`効果音ラボ`、`効果音：ポケットサウンド – https://pocket-se.info/`。
