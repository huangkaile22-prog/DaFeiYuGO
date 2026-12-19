# 大肥鱼GO · 音效与语音（assets/sounds，v0.7.2）

> **v0.7.2 音频更新**：按用户要求，旧 v0.3 的 8 个少女反应语音（`voice-*.wav`，効果音ラボ）与 5 个合成界面按键音已全部移除；
> 改用用户提供的 `下棋音效网页版/audio` 目录（Freesound，全部 CC0 1.0 公共领域）中合适的语音与按键音。
> **落子声（`stone-black.wav` / `stone-white.wav` / 保留的 `stone-source.wav`）没有替换、没有改动。**
> 不再使用的旧版授权/说明见同目录 `ATTRIBUTION-v0.3.md`（保留作为 stones 与保留音效的历史来源）；新音频来源见 `ATTRIBUTION-v0.7.2.md`。

## 一、manifest.json（v0.7.2）

```json
{
  "version": "0.7.2",
  "effects": {
    "stoneBlack": "stone-black.wav", "stoneWhite": "stone-white.wav", "capture": "capture.wav",
    "uiClick": "button-ui-click.mp3", "uiOption": "button-crisp-tap.mp3", "uiOpen": "button-toggle-on.mp3",
    "undo": "button-toggle-off.mp3", "notify": "button-deep-press.mp3",
    "thinkingCue": "cue-thinking-soft.mp3", "wrong": "voice-q-sigh.mp3", "wrongMature": "voice-m-sigh.mp3",
    "win": "win.wav", "lose": "lose.wav"
  },
  "voices": { "...": ["voice-q-*.mp3"] },
  "voicesMature": { "...": ["voice-m-*.mp3"] }
}
```

- `effects` 为 **13 个键**（`uiOption` 保留；v0.7.2 审核修订新增思考提示 `thinkingCue`、死活题错着提示 `wrong` / `wrongMature`）。
- `voices` 是 **Q 版 / 可爱版**的 8 个情绪键；`voicesMature` 是 **成熟版**的 8 个情绪键。`playVoice()` 根据当前 `state.form` 选择一套；切换大肥鱼形态后，语音也随之切换。
- 语音/按键音保留原始 MP3（不转码、不变调）；已保留的 WAV 不改动。

## 二、effects 映射与来源（v0.7.2）

| manifest 键 | 文件 | 处理 | 来源 / 说明 |
|---|---|---|---|
| stoneBlack | `stone-black.wav` | **保留，未改动** | 用户提供的围棋落子 WAV（Pocket Sound `goisi2.mp3`）；黑子 0.283s |
| stoneWhite | `stone-white.wav` | **保留，未改动** | 同上；白子 0.248s，略轻 |
| capture | `capture.wav` | 保留（v0.3 合成） | 提子提示；新目录没有同类素材，未替换 |
| uiClick | `button-ui-click.mp3` | **新** | 11 纯点击・UI Click（Menu or UI Click — avaol，Freesound s/862451）；界面高频轻点 |
| uiOption | `button-crisp-tap.mp3` | **新** | 21 按钮・清脆点击（UI Click Crisp — Qvantor，s/878236）；选项/设置点击 |
| uiOpen | `button-toggle-on.mp3` | **新** | 23 按钮・开关开（UI Toggle Switch On — Qvantor，s/878244）；打开弹窗/页面 |
| undo | `button-toggle-off.mp3` | **新** | 24 按钮・开关关（UI Toggle Switch Off — Qvantor，s/878243）；悔棋/回退 |
| notify | `button-deep-press.mp3` | **新** | 22 按钮・深按确认（UI Button Press Deep — Qvantor，s/878235）；提示/保存/提醒 |
| thinkingCue | `cue-thinking-soft.mp3` | **新** | 25 按钮・玻璃悬停（源文件复制为 `cue-thinking-soft.mp3`）；**替换原先思考/长时间未落子时的 Hmm / Oh 人声与深按音**，改为轻柔单声提示 |
| wrong | `voice-q-sigh.mp3` | 复用 Q 版叹气 | 04 失误・叹气（Q 版）；死活题错着/禁着提示音（不再额外复制文件） |
| wrongMature | `voice-m-sigh.mp3` | 复用成熟版叹气 | 18 成熟・叹气；成熟形态下死活题错着/禁着提示音 |
| win | `win.wav` | 保留（v0.3 合成） | 胜局四音；新目录没有同类提示音，未替换 |
| lose | `lose.wav` | 保留（v0.3 合成） | 败局三音；新目录没有同类提示音，未替换 |

## 三、voices 映射（Q 版 / 可爱版；`voices`）

| 情绪键 | 文件（按轮播顺序） | 对应新目录原文件 / 听感 |
|---|---|---|
| greeting | `voice-q-soft-giggle.mp3` | 13 Q版 柔声轻笑 |
| happy | `voice-q-giggle.mp3`, `voice-q-wow.mp3`, `voice-q-soft-giggle.mp3` | 06 赢了轻笑 / 02 妙手 Wow / 13 柔声轻笑 |
| smirk | `voice-q-giggle.mp3`, `voice-q-okay.mp3`, `voice-q-soft-giggle.mp3` | 06 赢了轻笑 / 01 好棋 Okay / 13 柔声轻笑 |
| coquettish | `voice-q-nya.mp3`, `voice-q-mmm.mp3`, `voice-q-okay.mp3` | 12 Q版 Nya猫娘 / 08 满意 Mmm / 01 好棋 Okay |
| surprised | `voice-q-woah.mp3`, `voice-q-oh.mp3`, `voice-q-ooh.mp3` | 14 Q版 Woah / 03 思考 Oh / 09 小惊喜 Ooh |
| pout | `voice-q-sigh.mp3`, `voice-q-ah.mp3`, `voice-q-hmm.mp3` | 04 失误叹气 / 05 疑惑 Ah / 07 思考 Hmm |
| thinking | `cue-thinking-soft.mp3` | 25 按钮・玻璃悬停——审核修订：不用 Hmm / Oh / Ah 人声，改为轻柔提示音（也用于长时间未落子的思考提醒） |
| holding | `voice-q-mmm.mp3`, `voice-q-okay.mp3`, `voice-q-soft-giggle.mp3` | 08 满意 Mmm / 01 好棋 Okay / 13 柔声轻笑 |

## 四、voicesMature 映射（成熟版）

| 情绪键 | 文件（按轮播顺序） | 对应新目录原文件 / 听感 |
|---|---|---|
| greeting | `voice-m-uhha.mp3` | 17 成熟 确认 Uhha |
| happy | `voice-m-uhha.mp3`, `voice-q-ooh.mp3` | 17 成熟 Uhha / 09 小惊喜 Ooh |
| smirk | `voice-m-uhha.mp3`, `voice-q-ooh.mp3` | 17 成熟 Uhha / 09 小惊喜 Ooh |
| coquettish | `voice-m-uhm.mp3`, `voice-q-ooh.mp3` | 16 成熟 犹豫 Uhm / 09 Ooh |
| surprised | `voice-m-seriously.mp3`, `voice-q-ooh.mp3` | 15 成熟 质疑 Seriously / 09 Ooh |
| pout | `voice-m-sigh.mp3`, `voice-m-seriously.mp3` | 18 成熟 叹气 / 15 成熟 质疑 |
| thinking | `cue-thinking-soft.mp3` | 25 按钮・玻璃悬停——审核修订：与 Q 版统一改用轻柔提示音 |
| holding | `voice-m-uhha.mp3`, `voice-q-ooh.mp3` | 17 成熟 Uhha / 09 Ooh |

> 审核修订后：`voice-m-hmm.mp3`（原 19 成熟 思考 Hmm）不再被任何清单引用，已从目录移除；`voice-q-hmm.mp3` 仍用于 Q 版 pout（07 思考 Hmm）；`voice-q-oh.mp3` 仍用于 Q 版 surprised（03 思考 Oh）；`voice-q-ah.mp3` 仍用于 Q 版 pout（05 疑惑 Ah）。`thinking` 键两套均只用 `cue-thinking-soft.mp3`。
> 09 `ooh!.wav` 与 08 `Mmm girl 4.wav` 作为女声素材，在 Q 版里也各有用途；成熟版中只复用了跨形态也合适的 09。

## 五、移除的旧文件（v0.7.2 已从目录删除）

- 旧女性语音 8 个：`voice-happy-laugh.wav`、`voice-happy-giggle.wav`、`voice-surprised-short.wav`、`voice-surprised-soft.wav`、`voice-sad-sob.wav`、`voice-sad-choke.wav`、`voice-fear-scream.wav`、`voice-fear-strong.wav`（后两个为旧备用，也一并移除）。
- 旧合成按键/流程音 5 个：`ui-click.wav`、`ui-option.wav`、`ui-open.wav`、`undo.wav`、`notify.wav`（改由 CC0 按钮音替换）。
- `scripts/generate-sounds.py` 只保留历史生成能力；v0.7.2 起界面构建不再使用它生成上述 5 个按键音，运行前请先确认不要覆盖 CC0 替换文件（该脚本仅生成旧 WAV 到 assets/sounds，v0.7.2 manifest 不引用这些旧名）。

## 六、授权与来源

- **新语音/按键音**：全部来自 Freesound，页面标注 **Creative Commons 0（CC0 1.0 公共领域）**；可复制、修改、分发、商用，无需署名。逐文件作者、原始标题、Freesound URL 见 `ATTRIBUTION-v0.7.2.md`（复制自用户提供的 `来源与授权.txt`）。
- **审核修订新增思考提示**：`cue-thinking-soft.mp3` 为用户目录的 `25_按钮_玻璃悬停.mp3` 原文件复制（CC0；作者/来源见 `ATTRIBUTION-v0.7.2.md`）。
- **保留的落子声**：用户提供的 Pocket Sound 素材；不单独再分发，仅随本项目使用（详见 `ATTRIBUTION-v0.3.md`）。
- **保留的 capture / win / lose**：v0.3 numpy 原创合成，无第三方素材（详见 `ATTRIBUTION-v0.3.md`）。
- 旧 v0.3 女性语音来自 効果音ラボ，现已全部移除，不再随 v0.7.2 使用/分发。

自检脚本：`scripts/check-assets.py`（`check_sounds` 已升级为校验新 manifest、MP3 文件头与旧 WAV 保留项）。
