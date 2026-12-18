# 围棋死活题离线目录（Tsumego Catalog）

本目录由 [`scripts/import-tsumego.js`](../../scripts/import-tsumego.js) 从本地 `围棋死活题题库` 目录**只读**解析生成；不联网、不修改原始题库、不依赖第三方包。`catalog.json` 是前端离线消费的唯一数据文件，本说明由导入器同源生成。

- **schemaVersion**：2（v0.7.1 起含完整变化树 `tree`；`answers`/`solution` 保留用于兼容与统计）
- **generatedAt**：`2026-12-18T00:00:00.000Z`（固定值；重复运行逐字节确定性，不使用当前时间）
- **total**：7258 条局面记录（保留重复局面，不跨来源去重）
- **catalog.json 大小**：9,438,560 字节（UTF-8，紧凑 JSON、无多余空白，末尾换行）
- **输入**：1016 个 `.sgf` 文件（全部解析并至少生成 1 条记录）、7 个 `.zip` 备份（共 586 个条目，逐字节等同于对应已解压 SGF，不导入）、1 个 `题库说明.md`（未作为题目导入）
- **确定性**：文件按自然顺序/字典序遍历；stones 按 y 再 x 排序；answers 按 SGF 分支顺序去重；无时间戳、随机数或绝对路径进入 catalog。

- **完整变化树**：2477 题带非空 `tree`（2,476 道有答案题 + 1 道无答案心形题保留的原始树）；共 59593 个着法节点、11227 个叶节点、3 个 pass 节点、1916 个正向 Correct 节点、160 个 TR 节点、4 个 Almost correct 节点；做题方多分支节点 1049 个、对方多分支节点 3842 个。

## 1. 分组、分类与题量

| 分组 | 分类 id | 分类名 | 题数 | 有 answers 的题数 | 首手点数 | 主要 answerType |
|---|---|---|---:|---:|---:|---|
| 古典题库 | `qjzm` | 棋经众妙·题面 | 520 | 86 | 95 | reference-unmarked 86、none 434 |
| 古典题库 | `qjzm-a` | 棋经众妙·答案与错解 | 85 | 85 | 94 | reference-unmarked 85 |
| 古典题库 | `gzp1` | 官子谱·卷一 | 539 | 538 | 538 | reference-mainline 538、none 1 |
| 古典题库 | `gzp2` | 官子谱·卷二 | 557 | 557 | 557 | reference-mainline 557 |
| 古典题库 | `gzp3` | 官子谱·卷三 | 381 | 381 | 381 | reference-mainline 381 |
| 古典题库 | `xuanlan` | 玄览 | 61 | 61 | 75 | reference-variations 61 |
| 古典题库 | `xxqj` | 玄玄棋经（u-go） | 347 | 347 | 354 | reference-variations 347 |
| 分级题库 | `ggg-easy` | GoGameGuru 分级·简单 | 140 | 140 | 142 | explicit-correct 140 |
| 分级题库 | `ggg-intermediate` | GoGameGuru 分级·中级 | 140 | 140 | 152 | explicit-correct 140 |
| 分级题库 | `ggg-hard` | GoGameGuru 分级·困难 | 140 | 140 | 149 | explicit-correct 140 |
| 分级题库 | `ggg-other` | GoGameGuru 分级·其他专题 | 2 | 1 | 1 | explicit-correct 1、none 1 |
| 经典合集 | `col-cho1` | 赵治勋死活百科全书·初级篇 | 900 | 0 | 0 | none 900 |
| 经典合集 | `col-cho2` | 赵治勋死活百科全书·中级篇 | 861 | 0 | 0 | none 861 |
| 经典合集 | `col-cho3` | 赵治勋死活百科全书·高级篇 | 792 | 0 | 0 | none 792 |
| 经典合集 | `col-gokyo` | 棋经众妙（经典合集） | 520 | 0 | 0 | none 520 |
| 经典合集 | `col-igo` | 发阳论 | 183 | 0 | 0 | none 183 |
| 经典合集 | `col-lee` | 李昌镐死活精选 | 738 | 0 | 0 | none 738 |
| 经典合集 | `col-xuanxuan` | 玄玄棋经（经典合集） | 347 | 0 | 0 | none 347 |
| 专项训练 | `sdk` | SDK 基础死活 | 5 | 0 | 0 | none 5 |
| **合计** |  |  | **7258** | **2476** | **2538** |  |

按 answerType：`explicit-correct` 421 题；`reference-unmarked` 171 题；`reference-variations` 408 题；`reference-mainline` 1476 题；`none` 4782 题。

题数按目录实际条目：分组题数 古典题库 2490、分级题库 422、经典合集 4341、专项训练 5。

## 2. 字段约定（answerType / answers / solution / tree / answerNote）

`answers` 是**首手可接受点**数组，元素为 `[x, y]`（0 起始，x 从左到右、y 从上到下，左上角 `(0,0)`，对应 SGF 的 `aa`）。当一题有多个可接受首手时全部列出（顺序为 SGF 分支顺序）。`solution` 是一条参考主线，最多 40 手，元素 `{c,x,y}`，`c` 为 `B`/`W`；`answerType=none` 的题固定为空数组。`answerNote` 说明取法、多解、轮次修正或数据异常。

`tree` 是 v0.7.1 新增的**完整变化树**（根节点下的首手候选数组），前端逐步解题只依据它：节点 `{c,x,y,children?,pass?,tr?,correct?,almost?}`；`pass:true` 表示停一手（无 x/y）；`children` 省略即叶节点；`tr` 表示源 SGF 在该着法节点标了 TR；`correct` 表示正向 Correct/Also correct；`almost` 表示 Almost correct（不算正解）。同级重复着法分支已合并（保留所有后续路径）。`solution` 仍只保留一条主线且遇 pass 截断，不能替代 `tree`。

| answerType | 含义 | 前端多手判题规则 | 题数 | 首手点数 |
|---|---|---|---:|---:|
| `explicit-correct` | 显式正向 Correct 标注 | 仅 GGG。轮到做题方时，只有子树含正向 `Correct` / `Also correct` 的下一手可走；对方自动从同样仍能通向 Correct 的应手中选一手（可点“换对手应手”）；用户走到带正向注释的节点（哪怕注释在对方最后一手）即解出；`Almost correct` 判作近解、不算正解 | 421 | 444 |
| `reference-unmarked` | 古谱参考变化（TR 标错） | qjzm-a 全部题、以及带变化/着法的 qjzm 题。做题方只能走未标 TR 的下一手；对方只从非 TR 应手中自动选（可切换）；走到叶节点算走完参考变化；TR 分支保留在 tree 中但不可走 | 171 | 189 |
| `reference-variations` | 题库参考变化 | xxqj 与 xuanlan。无显式正误标注；做题方在树内任选下一手，对方从树内应手中自动选（可切换），走到叶节点算走完参考变化；判对只表示符合题库参考变化，不保证唯一/正解 | 408 | 429 |
| `reference-mainline` | 唯一参考主线 | gzp1/2/3。树只有一条直线；按树逐手演练至叶节点；无显式正误标注，唯一分支不代表唯一正解 | 1476 | 1476 |
| `none` | 无答案 / 仅题面预览 | 纯题面合集、SDK 5 个局面、qjzm 434 个纯题面、GGG heart-go（无 Correct 标注）、gzp1 第424题（无着法）。**不判题、不提供提醒/答案、不调用 KataGo 或其他引擎**；只显示题面并明确标注“无答案” | 4782 | 0 |

共有 2476 题提供首手（其中 54 题有多个候选首手）；4782 题无首手。按前端规则（对手只从仍成立的分支中应手）统计：**2,399 题至少需要做题方走 2 手，2,009 题至少需要走 3 手；只有 77 题可一手解出**（最短可解路径；题数=有答案题，不含无答案预览题）。

## 3. 各来源的显式答案程度与数据异常

- **GGG（GoGameGuru）**：核心 420/420 题有显式正向 Correct 标注；`other` 中仅 1/2 题有（`ggg-eternal-life`），`heart-go-problem.sgf`（13 路）两条长变化仅以 “Happy Valentine's Day!” 结束，没有 `Correct`/`Wrong`/`Almost correct`，按约定 `answers=[]`、`answerType=none`，仅作题面预览，不作对错判断、不调用 KataGo。全库没有作为错解标签的 `Wrong` 判词（仅 ggg-hard-28 注释出现否定句 “This isn't wrong”，不是错解标签）；无 Correct 的分支是失败/次优演示，并非都带标签。`Almost correct` 共 4 处（`ggg-intermediate-67` 2 处、`ggg-hard-48` 1 处、`ggg-hard-64` 1 处），均不计为完全正确；`ggg-hard-64` 的 `B[kp]` 分支只有 Almost correct，未计入 answers。
- **qjzm-a**：TR 标错误变化/错解（74 个 TR 节点，其中 66 个在候选首手节点上、8 个在更深变化）。未标 TR 的 94 个候选首手按参考可接受点收录；76 题 1 个、9 题 2 个（多解或需棋力确认）。无 `Correct` 字样。
- **qjzm（题面）**：并非全是“原始题面”——86/520 题带着法/变化（434 题纯题面无着法），其中 85 题与 qjzm-a 的 85 题按摆子一一对应；qjzm-a 多出 `qjzm5-2` 的 TR 候选 `W[ap]`，qjzm 的 `qjzm5-33` 无 qjzm-a 对照。qjzm 86 题共 160 个首手候选，未标 TR 95、标 TR 65；未标 TR 的 95 个按参考首手收录。TR 节点 72 个（65 在首手、7 在更深变化）。**轮次冲突**：`qjzm1-12.sgf` 原写 `PL[W]` 且注释 “White to play and live.”，但着法首手为 `B[ar]`，对应 qjzm-a 第4题标 `PL[1]`（黑先）；本目录按首手取 `turn=B` 并写入 answerNote。
- **xxqj**：全部 347 题都有参考着法树；无 `C` 注释、无 Correct/Wrong。按顶层变化首手取 354 个参考首手（341 题唯一；6 题分别 2–3 个）。`N[Ko]/N[Bad]` 共 5 处（xxqj 第185、342题的子变化名），未用于过滤（故第342题的 `W[an]` 仍列入）；TR 只出现 2 次且都在根节点标初始棋子（非错手）；LB 1 处。旧式 SGF 有 86 棵省略 GM/FF、第316题缺 SZ（默认 19 路）、第316题缺 PL（轮次按首手推断）。
- **xuanlan**：61 题都有变化图，无 C/TR/N 标注，无法从标注判定正误；按顶层首手分支取 75 个参考首手（48 题单、12 题双、1 题三；首手 W 27/B 34）。`xl01` 的一处子变化含 `B[]` 过手，未影响顶层答案/主线；本目录的 `solution` 不表示 pass（遇 pass 截断）；v0.7.1 的 tree 保留 pass 节点。`xl06` 在原始题库中缺号。
- **gzp**：1,477 题均无分支/注释/PL；其中 1,476 题有单线着法树（首手均为 W，按首手取轮次），只有 gzp1 第424题（0 起始索引 423，`gzp1.sgf` 第424棵）只有 19 子摆子，无着法、无 PL、无 GN；按约定 `turn='B'`、`answerType='none'`、`answers=[]`，并在 answerNote 标注“无法由数据判定轮次，占位”。gzp 的 `solution` 为首手起的主线（最多 40 手），不是等价于已判定正解。
- **collections 合集**：4,341 题全部纯题面、0 着法、0 分支，无答案；各题 `turn` 来自显式 PL（`gokyo` W264/B256、`igo` B95/W88、`lee` 全部 B、`xuanxuan` W206/B141、`cho*` 全部 B）。`gokyo` 有 8 处 LB 字母标记，非答案。数量差异：cho 1/2/3 实际 900/861/792（合计 2,553，文件头 C 自述“almost three thousand”）；`lee-chang-ho` 文件头写 “727 problems”，实际 738 个子题（6 卷）；本目录按实际全部导入。
- **SDK**：单文件 5 个连续节点（0–4），无着法、无 PL、无答案。节点1直接摆子；节点2–5先以 `AE` 清子，再用 `AW/AB` 重摆，并允许跨节点 `AW/AB` 直接改色（同节点内 AB 与 AW 不相交）：节点2–4分别有 13、24、4 枚旧子被改色，是保持“每个节点 = 一个合法累积盘面”的必要语义，不是重叠错误。依根注释 “Everything in this file is black to play.” 全部 `turn='B'`。**第4节点（索引3）是四角合盘**，注释写 “5 BONUS PROBLEMS! (one on the next set)”，按本目录约定仍作 1 个局面导入、未拆为四题；第5节点（索引4）是中心最后一题。若产品需要把合盘拆成 4 个独立题，需要额外按象限裁切逻辑。
- **编码/语法/容错**：全部 SGF 实际可按 UTF-8 解码（仅 `ggg-easy-56.sgf` 注释含 UTF-8 弯引号 U+2019；其余为 7-bit ASCII）；LF 换行、无 BOM。5 个文件有首个 `(;` 前英文说明（gzp1/2/3、qjzm-a、xxqj），导入器跳过前导文本。`ggg-intermediate-50.sgf` 括号 16 开/17 闭，末尾多 1 个 `)`，导入器仅容忍顶层多余右括号。全库共 3 个空过手：`xl01` 的 `B[]`、`ggg-easy-44` 的 `W[]` 与 `B[]`（easy-44 两处都在错误变化，不影响答案）。
- **摆子/坐标校验**：普通题面初始摆子无 AB/AW 重叠、无越界；SDK 同节点 AB/AW 不相交、跨节点允许改色；全部着法坐标合法；无压缩摆子区间。9 路未出现，13 路仅 heart-go 1 题，其余 19 路。
- **重复与重叠**：保留所有 7,258 条来源记录，不做跨来源去重。按“棋盘尺寸 + 轮次 + 黑白初始摆子集合”规范签名，有 308 组重复、涉及 700 条记录、冗余 392 条，唯一初始局面 6866 个。重复/重叠主要来自：qjzm-a 与 qjzm（85 组）、gzp3 内部（80 组，卷三含重复摆子）、及经典合集之间的重题（col-cho1↔col-lee 26 组、col-cho3↔col-gokyo 19 组、col-gokyo↔col-lee 15 组、col-cho2↔col-lee 12 组、qjzm↔col-gokyo 9 组等）；跨库同摆子还出现在 xxqj↔col-xuanxuan、gzp↔col-xuanxuan 等。另：7 个 zip 是 586 个古典 SGF 的逐字节备份，不是新增题；1016 个 SGF 文件本身无相同 SHA-256。
- **缺失编号**：`qjzm` 第7组为 2..58 且缺 22、33、38、43、45、47、49、51、53、55、57（全组 520 = 103+71+90+96+40+74+46）；`xuanlan` 为 xl01..xl62 缺 xl06（61 文件）。
- **komi**：只对 SGF 显式给出 KM 的题目填数值（GGG 绝大多数为 0，SDK 为 6.5；部分 GGG 无 KM 则为 null）；古典题库与合集无 KM，全部 `komi:null`，共 417 题有数值、6841 题为 null。


## 4. catalog.json Schema

顶层：`{ schemaVersion: 2, generatedAt: "2026-12-18T00:00:00.000Z", total: 7258, groups: [...], puzzles: [...] }`。

`groups[]`：`{ id, title, categories: [{ id, title, description, count, source, answerInfo }] }`。

`puzzles[]`：

以下为真实条目 `ggg-easy-01` 的完整结构（实际 catalog.json 为紧凑单行；此处仅为便于阅读而缩进）：

```json
{
  "id": "ggg-easy-01",
  "categoryId": "ggg-easy",
  "title": "GoGameGuru 分级·简单·第01题",
  "sourceFile": "开源题库_分级死活题/graded/gogameguru-weekly/easy/ggg-easy-01.sgf",
  "sourceIndex": 0,
  "boardSize": 19,
  "turn": "B",
  "komi": null,
  "stones": [
    {
      "c": "B",
      "x": 14,
      "y": 15
    },
    {
      "c": "B",
      "x": 15,
      "y": 15
    },
    {
      "c": "B",
      "x": 16,
      "y": 15
    },
    {
      "c": "B",
      "x": 17,
      "y": 15
    },
    {
      "c": "B",
      "x": 18,
      "y": 15
    },
    {
      "c": "B",
      "x": 12,
      "y": 16
    },
    {
      "c": "B",
      "x": 14,
      "y": 16
    },
    {
      "c": "W",
      "x": 15,
      "y": 16
    },
    {
      "c": "W",
      "x": 16,
      "y": 16
    },
    {
      "c": "W",
      "x": 18,
      "y": 16
    },
    {
      "c": "B",
      "x": 13,
      "y": 17
    },
    {
      "c": "W",
      "x": 14,
      "y": 17
    },
    {
      "c": "W",
      "x": 16,
      "y": 17
    },
    {
      "c": "W",
      "x": 18,
      "y": 17
    },
    {
      "c": "W",
      "x": 14,
      "y": 18
    },
    {
      "c": "B",
      "x": 16,
      "y": 18
    }
  ],
  "answers": [
    [
      17,
      18
    ]
  ],
  "answerType": "explicit-correct",
  "answerNote": "显式标注：取注释含 Correct/Also correct（排除 Almost correct）的正确路线首手；共 1 个可接受首手（首手唯一）。",
  "solution": [
    {
      "c": "B",
      "x": 17,
      "y": 18
    },
    {
      "c": "W",
      "x": 17,
      "y": 17
    },
    {
      "c": "B",
      "x": 13,
      "y": 18
    }
  ],
  "tree": [
    {
      "c": "B",
      "x": 17,
      "y": 18,
      "children": [
        {
          "c": "W",
          "x": 17,
          "y": 17,
          "children": [
            {
              "c": "B",
              "x": 13,
              "y": 18,
              "correct": true
            },
            {
              "c": "B",
              "x": 15,
              "y": 18,
              "correct": true
            }
          ]
        }
      ]
    },
    {
      "c": "B",
      "x": 17,
      "y": 16,
      "children": [
        {
          "c": "W",
          "x": 17,
          "y": 17,
          "children": [
            {
              "c": "B",
              "x": 13,
              "y": 18,
              "children": [
                {
                  "c": "W",
                  "x": 17,
                  "y": 18
                }
              ]
            },
            {
              "c": "B",
              "x": 17,
              "y": 18,
              "children": [
                {
                  "c": "W",
                  "x": 15,
                  "y": 18
                }
              ]
            },
            {
              "c": "B",
              "x": 15,
              "y": 18,
              "children": [
                {
                  "c": "W",
                  "x": 17,
                  "y": 18
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "c": "B",
      "x": 13,
      "y": 18,
      "children": [
        {
          "c": "W",
          "x": 17,
          "y": 18,
          "children": [
            {
              "c": "B",
              "x": 17,
              "y": 16,
              "children": [
                {
                  "c": "W",
                  "x": 17,
                  "y": 17,
                  "children": [
                    {
                      "c": "B",
                      "x": 15,
                      "y": 18,
                      "children": [
                        {
                          "c": "W",
                          "x": 15,
                          "y": 17
                        }
                      ]
                    },
                    {
                      "c": "B",
                      "x": 15,
                      "y": 17,
                      "children": [
                        {
                          "c": "W",
                          "x": 15,
                          "y": 18
                        }
                      ]
                    }
                  ]
                }
              ]
            },
            {
              "c": "B",
              "x": 15,
              "y": 18,
              "children": [
                {
                  "c": "W",
                  "x": 15,
                  "y": 17
                }
              ]
            },
            {
              "c": "B",
              "x": 15,
              "y": 17,
              "children": [
                {
                  "c": "W",
                  "x": 15,
                  "y": 18
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "c": "B",
      "x": 15,
      "y": 18,
      "children": [
        {
          "c": "W",
          "x": 17,
          "y": 18
        }
      ]
    }
  ]
}
```

- `sourceFile`：相对题库根目录的 POSIX 路径；`sourceIndex`：**0 起始**，在该文件题目序列中的下标（合集为直属子题下标，gzp/xxqj/qjzm-a 为顶层树下标，SDK 为连续节点下标，单题文件为 0）。
- `stones[]`：初始摆子（不含后续着法），`c` 为 `B`/`W`；`sdk` 为每个节点累积后的盘面。
- `answers[]`：`[x,y]`，0 起始、左上 `(0,0)`，x 向右、y 向下；SGF 的 `a` 对应 0，19 路的 `s` 对应 18，13 路的 `m` 对应 12。仅为首手可接受点的兼容/统计字段，**不是多手判题的全部依据**。
- `solution[]`：参考主线，最多 40 手，`{c,x,y}`；`answerType=none` 恒为 `[]`；多解题只展示第一条可接受分支的参考路线；不表示 pass（遇 pass 截断）。
- `tree[]`：完整变化树（v0.7.1）。每个节点 `{c,x,y,children?,pass?,tr?,correct?,almost?}`；`pass:true` 无 x/y。`tree` 可以为空（纯题面）或非空但 `answerType=none`（如 heart-go，仅保留原始参考树，前端不判题）。
- `komi`：number 或 `null`（不臆造缺省值）。
- 字段顺序固定；`groups[].categories[].count` 之和 = `puzzles.length` = `total`；id 全局唯一。

## 5. 实际授权出处与使用提醒

本题库是本地收集的公开 SGF 汇总（`题库说明.md` 整理日期 2026-12-18）；catalog.json 只是索引与结构化转写，**不改变原始题目的版权/授权状态，也不构成任何再分发授权**。出处按原始说明转录如下，商业发布前请自行核验上游最新 LICENSE 与 provenance：

1. **古典题库（u-go / Flygo）**：`古典题库_u-go/` 来自 [u-go.net](https://u-go.net/classic)，原始说明称已获原站 Flygo 授权公开发布，均为公共领域古典死活名著（棋经众妙、官子谱、玄览、玄玄棋经等）。原始下载页：<https://u-go.net/classic>。`gzp1/2/3`、`qjzm-a`、`xxqj` 的说明文字分别注明由 Flygo 的 zip/SGF 合并整理（gzp 已去掉中文注释）；`qjzm` 为每题一文件、部分带变化。
2. **开源分级题库（baduk-study-material）**：`开源题库_分级死活题/` 来自 GitHub 仓库 [benjaminmantle/baduk-study-material](https://github.com/benjaminmantle/baduk-study-material)，原始说明称其明确声明 free & open。授权与来源文件：<https://github.com/benjaminmantle/baduk-study-material/blob/master/LICENSE.md>、<https://github.com/benjaminmantle/baduk-study-material/blob/master/docs/provenance.md>。
3. **GoGameGuru 分级题（easy / intermediate / hard / other）**：由 baduk-study-material 整理自 [gogameguru.com](https://gogameguru.com/)（现 GoGameGuru）；SGF 内 `SO[https://gogameguru.com/]` 与 `AP[CGoban:3]`。原始说明称 gogameguru 系列世界闻名、适合做题软件，但上游题目的再分发条款仍需自行核对。
4. **经典合集（collections/importable-sgf）**：由 baduk-study-material 仓库的 importable-sgf 提供，包含 Cho Chikun’s Encyclopedia of Life & Death（初级/中级/高级，900/861/792 题）、Gokyo Shumyo（棋经众妙 520）、Igo Hatsuyoron（发阳论 183）、Lee Chang-ho’s Selected Life and Death Go Problems（李昌镐死活精选 738）、Xuanxuan Qijing（玄玄棋经 347）。**授权风险提示**：这些合集包含现代棋手/出版社的汇编作品（尤其是 Cho Chikun、Lee Chang-ho 系列），而原始 `题库说明.md` 同时写着“赵治勋、前田陈尔等现代死活书为付费版权内容，未包含在本题中”，两处口径并不完全一致；原始说明也提示 GitHub 仓库中标注 ⚠ 的个别条目授权存疑，建议商业发布前核对 LICENSE.md 与 docs/provenance.md。本目录按数据集现状收录并保留 sourceFile 以便逐题溯源，不主张这些合集进入公有领域。
5. **SDK 基础死活**：位于开源题库根目录，来自同一 baduk-study-material 数据集；根注释未给出单独的作者/许可声明，仅说明题面与“以后会给答案”。其再分发同样受上游仓库 LICENSE/provenance 约束。
6. **未包含**：国内论坛（如新锐围棋网）的现代付费书、以及原始说明提到但数据集中没有的独立“答案文件”；7 个 zip 仅为古典 SGF 的备份。
7. 若仅需内部学习、研究或个人离线使用，建议保留本 README 与 sourceFile；任何公开/商业分发前，请移除授权不明合集或取得权利人许可。

## 6. 已知数据质量事项（供前端与验收）

- **容错**：5 个前导说明文件（`古典题库_u-go/gzp1/gzp1.sgf`、`古典题库_u-go/gzp2/gzp2.sgf`、`古典题库_u-go/gzp3/gzp3.sgf`、`古典题库_u-go/qjzm-a/qjzm-a.sgf`、`古典题库_u-go/xxqj/xxqj.sgf`）；顶层多余右括号：`开源题库_分级死活题/graded/gogameguru-weekly/intermediate/ggg-intermediate-50.sgf`；导入器均已容错处理。
- **未验证项 / 判题边界**：除结构/坐标/初盘/变化树颜色交替与首手一致性外，未对每题做围棋规则求解，也未做棋力验证；无答案题（none）不判题、不调用 KataGo 或其他引擎；reference-* 的“走完”只表示符合题库参考变化，不等于唯一正解或已证明正确。`Correct`/`Almost correct`/`TR` 均按源 SGF 注释转录；未独立证明 TR 标记的每一手都错、也未证明每个未标 TR 分支都成立。
- **SDK 合盘**：五节点按约定拆 5 个局面；节点4是四角合盘而非四题拆开，实际“独立小题”口径下题目数会大于 5。
- **重复**：同摆子+同轮次的不同编号在不同来源中可能代表同题/改编；本目录保留来源记录，前端可按 `(boardSize, turn, stones)` 自行分组去重。
- **轮次**：所有有首手的题以首手颜色为最终 turn（并在 PL 冲突时于 answerNote 说明）；`qjzm1-12` 是唯一 PL 与首手冲突题。无着法的合集/SDK/纯题面按显式 PL 或题面说明；唯独 `gzp1` 第424题无 PL/无着法，turn='B' 是约定占位，不能当作原数据。
- **过手**：仅 3 处（见上）；`tree` 用 `pass:true` 保留并在多手演练中可自动应手/玩家点「停一手」；`solution` 仍在首次 pass 前截断，answers 不含 pass。
- **其他**：qjzm 第7组缺号与 xl06 缺号来自原始题库自身；GGG 的 KM 缺省为 null，不自动补 0；合集里的 LB/TR/N 均为棋形标记，不是答案标注（gokyo 8 LB；xxqj 2 TR、5 N、1 LB；GGG 的 TR/LB 多数用于标出注释中的棋子/字母）。

## 7. 重新生成

要求 Node.js 18+（仅用 `node:fs`/`node:path`）。在仓库根目录运行：

```bash
node scripts/import-tsumego.js
# 或指定题库目录：
node scripts/import-tsumego.js "D:\path\to\围棋死活题题库"
# 或：TSUMEGO_SOURCE_DIR="..." node scripts/import-tsumego.js
```

脚本会断言：SGF 文件数 1016、分类与总数 7258、逐题字段/坐标/模式合法性、所有 SGF 均被使用且只使用一次；任何一项不满足即非零退出并打印原因。输出为 `assets/tsumego/catalog.json` 与 `assets/tsumego/README.md`，重复运行内容一致（固定 `generatedAt`）。

