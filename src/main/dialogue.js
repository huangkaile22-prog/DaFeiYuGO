'use strict';

/**
 * 大肥鱼对话服务：DeepSeek 人设提示词 + JSON 校验 + 状态机校正 + 离线本地台词兜底。
 *
 * 构造：new DialogueService({ store } | { getConfig }, { clientFactory?, timeoutMs? })
 *   - store: 拥有 getApiKey() / getSettings() 的 Store（主进程用法）
 *   - getConfig(): 返回 { apiKey, apiBase, model, settings? }（测试/自定义用法）
 *   - clientFactory(cfg): 可选，返回带 chatJSON({system,user,...}) 的对象；默认 new DeepSeekClient(...)
 *
 * 对外：reaction(payload) / chat(payload) 均为 async，返回契约第 5 节格式；
 *       永不抛出（异常也回退为 source:'fallback' 的可用结果），错误信息不含 API Key。
 */

const { DeepSeekClient } = require('./deepseek');
const Lessons = require('./lessons');

const EMOTIONS = ['welcome', 'happy', 'smirk', 'coquettish', 'thinking', 'surprised', 'pout', 'holding'];
const EMOTION_SET = new Set(EMOTIONS);
const FORMS = ['q', 'mature'];
const DIFFICULTIES = ['relaxed', 'casual', 'friendly', 'serious', 'master'];
const DIFFICULTY_LABELS = { relaxed: '摸鱼', casual: '陪练', friendly: '棋友', serious: '认真', master: '全力' };
const GTP_COLUMNS = 'ABCDEFGHJKLMNOPQRST';
const EVENTS = [
  'greeting',
  'player_good',
  'player_blunder',
  'ai_good',
  'ai_blunder',
  'player_pass',
  'game_end',
  'idle_nudge',
  'ai_resign_request',
  'ai_count_request',
  'count_agree',
  'count_refuse'
];
const DECISIONS = [
  'none',
  'accept_ai_undo',
  'decline_ai_undo',
  'accept_player_undo',
  'decline_player_undo',
  'hold_player_request'
];
const DECISION_SET = new Set(DECISIONS);
const QUALITIES = ['good', 'mistake', 'blunder', 'normal'];
const DEFAULT_TIMEOUT_MS = 15000;

// ===========================================================================
// 小工具
// ===========================================================================

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function finiteNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function normalizeForm(value) {
  return value === 'mature' ? 'mature' : 'q';
}

function normalizeDifficulty(value) {
  return DIFFICULTIES.includes(value) ? value : 'relaxed';
}

function normalizeColor(value, fallback) {
  return value === 'W' || value === 'B' ? value : fallback;
}

function cleanStringList(value, maxItems, maxLen) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const s = item.replace(/\s+/g, ' ').trim();
    if (!s) continue;
    out.push(s.length > maxLen ? s.slice(0, maxLen) + '…' : s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function hashString(text) {
  let h = 2166136261;
  const s = String(text === undefined || text === null ? '' : text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function charLength(s) {
  return Array.from(String(s)).length;
}

function sliceChars(s, maxLen) {
  const arr = Array.from(String(s));
  if (arr.length <= maxLen) return arr.join('');
  return arr.slice(0, maxLen).join('');
}

/** 清洗模型/本地台词：去 markdown 围栏、引号、换行、前缀，限制长度。 */
function cleanLine(raw, maxLen) {
  if (typeof raw !== 'string') return '';
  let s = raw.replace(/^\uFEFF/, '').trim();
  // 去掉代码围栏
  s = s.replace(/^```[a-zA-Z0-9_-]*\s*/g, '').replace(/```\s*$/g, '');
  // 去掉整体包裹的引号/书名号/括号
  s = s.replace(/^["'“”‘’「」『』]+/, '').replace(/["'“”‘’「」『』]+$/, '');
  s = s.replace(/^\s*(大肥鱼|AI|助手)\s*[:：]\s*/i, '');
  s = s.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  s = s.replace(/^[-*•]\s*/, '');
  if (!s) return '';
  const len = charLength(s);
  if (len > maxLen) s = sliceChars(s, maxLen);
  return s.trim();
}

/** 从台词库中挑一句，尽量避开最近说过的句子。 */
function pickLine(lines, recent, seed) {
  if (!Array.isArray(lines) || !lines.length) return '';
  const recentSet = new Set((recent || []).map((s) => cleanLine(s, 120)).filter(Boolean));
  const fresh = lines.filter((l) => !recentSet.has(l));
  const pool = fresh.length ? fresh : lines;
  const h = hashString(String(seed === undefined ? '' : seed) + '|' + (recent ? recent.length : 0));
  return pool[h % pool.length];
}

function hasAny(text, tokens) {
  for (const t of tokens) {
    if (t && text.indexOf(t) >= 0) return true;
  }
  return false;
}

function stripPunct(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。！？、,.!?~～…;；:："'“”‘’（）()【】\[\]<>《》\-—－_*•·]/g, '');
}

// ===========================================================================
// 玩家语言分析（本地兜底与状态机护栏）
// ===========================================================================

const TOKENS = {
  // 取消/不悔了/继续下
  cancel: [
    '算了', '不悔了', '不悔啦', '不悔', '不撤了', '不撤', '不用了', '不用悔', '不用悔了', '没事了',
    '继续下', '继续吧', '接着下', '继续', '就这样', '开下', '取消', '放弃', '不重来', '不重下',
    '别悔了', '不要悔了', '当我没说', '不麻烦你了', '接着来', '继续来', '不麻烦了', '不用麻烦', '作罢',
    '不悔棋了', '不要悔棋了', '不用悔棋了', '不退了', '算了吧', '不想悔', '不想重来', '不想重下',
    '不要重下', '不要重来', '不悔棋', '不用重来', '不用重下'
  ],
  requestOverride: ['让我悔', '想悔棋', '想悔', '让我重下', '让我重来', '悔吧', '重来吧', '重下吧', '还是让', '还是悔', '求你了让我'],
  // 求玩家自己的悔棋
  undoStrong: [
    '悔棋', '悔一步', '悔一步棋', '悔两手', '悔一手', '悔两步', '悔两下', '把刚才', '刚才那步', '刚才那手',
    '刚才的一手', '上一步', '上一手', '那一步', '那一手', '那步不算', '那手不算', '这步不算', '这手不算',
    '拿回来', '拿回', '收回', '撤销', '撤回', '撤掉', '退一步', '退两步', '退回去', '回退', '改一手',
    '改一步', '改一下', '换一手', '换一步', '换一下', '不算数', '手滑', '下错了', '下错', '走错了', '走错',
    '能悔', '可以悔', '让我悔', '想悔', '求悔', '帮我悔', '重新下', '重新来', '让我重下', '让我重来', '想重下',
    '我想重来', '可以重来吗', '能重来吗', '能重下吗', '可以重下吗', '我悔了', '悔了'
  ],
  undoWeak: ['重来', '重下', '想改', '改改', '不算'],
  newGame: ['再来一局', '再来一盘', '下一局', '下一盘', '新一局', '新的一盘', '重新开始', '重开', '开新局', '换一局', '新游戏', '再来一把', '下一把'],
  // 答应大肥鱼的悔棋请求
  acceptAi: [
    '好呀', '好吧', '好的', '好滴', '好啊', '好嘞', '好哒', '行吧', '行呀', '行啊', '没问题',
    '同意', '答应', '准了', '成交', '饶你', '放过你', '下不为例', '依你', '听你的', '随你', '重下吧',
    '那就重下', '重来吧', '那就重来', '重新下', '重新来', '悔吧', '那就悔', '算你走运', '给你机会',
    '可以悔', '准你', '让你悔', '给你悔', '好吧好吧', '同意你', '答应你', '这次就算了',
    '下回注意', '放过', '就依你', '让你一次', '给你一次机会', '好吧依你', '好好好', '可以重下', '可以重来',
    '让你重下', '让你重来', '给悔', '准悔', '行吧行吧', '没问题呀'
  ],
  // 弱表态词：只在整句很短且以它开头时才算接受（避免“你可以教我…”被误判）
  acceptAiWeak: ['可以', '当然', '允许', '行', '好', '嗯', '恩', '成', 'ok', 'okay', 'yes'],
  acceptExact: ['好', '行', '嗯', '恩', '成', '好的', 'ok', 'okay', 'yes', '可以', '准'],
  declineAi: [
    '不行', '不可以', '不好', '不要', '拒绝', '不准', '不许', '自己救', '自己想办法', '自己收拾', '免谈',
    '没门', '想得美', '别想', '不同意', '不答应', '不能悔', '不给', '不悔', '不重下', '不重来', '不让',
    '不用', '不必', '没戏', '休想', '不干', '拒绝你', '不给悔', '不能重下', '不准悔', '不许悔', '别悔',
    '想都别想', '做梦', '没门儿', '自己扛', '自己担', '自己负责', '不行呀', '不可以哦', '不可以哟',
    '不行的', '不好吧', '不要啦', '不要嘛', '不答应你', '不给你悔', '自己解决', '自己下的'
  ],
  polite: [
    '请', '拜托', '求求', '求你', '求你了', '求你啦', '求你嘛', '好不好', '行不行', '可以吗', '能吗',
    '好吗', '帮帮忙', '麻烦你', '劳驾', '多谢', '谢谢', '感谢', '拜托了', '嘛', '呗', '啦', '好不好嘛',
    '行不行嘛', '可以不可以', '能不能', '可不可以'
  ],
  compliment: [
    '可爱', '漂亮', '美丽', '好看', '厉害', '聪明', '温柔', '优雅', '迷人',
    '动人', '仙女', '天使', '天才', '高手', '佩服', '崇拜', '喜欢', '爱死', '心软', '善良', '大方',
    '最厉害', '真厉害', '太厉害', '了不起', '优秀', '完美', '好美', '真美', '太美', '美女', '美美',
    '好甜', '真甜', '太甜', '萌', '乖', '体贴', '有气质', '世界第一', '第一名', '冠军', '棋力高',
    '下得好', '下得真好', '真强', '太强', '好强', '666', 'yyds', '无敌', '宝藏', '最可爱', '真可爱',
    '太可爱', '超可爱', '漂亮大肥鱼', '大肥鱼最', '你最', '爱你', '喜欢你', '最最喜欢', '美若天仙',
    '颜值', '魅力', '优等', '顶尖', '第一鱼', '最聪明的鱼', '你最好', '你最棒', '你最厉害'
  ],
  bribe: [
    '布丁', '蛋糕', '奶茶', '甜点', '零食', '糖果', '糖', '请你吃', '请你喝', '给你买', '送给你',
    '草莓', '巧克力', '冰淇淋', '冰激凌', '章鱼烧', '寿司', '拉面', '火锅', '烤鱼', '好吃',
    '好吃的', '给你带', '投喂', '宵夜', '夜宵', '加餐', '小饼干', '饼干', '果汁', '汽水', '可乐',
    '小蛋糕', '奶油', '点心', '请客', '大餐', '海鲜', '烤串', '炸鸡', '汉堡', '披萨', '寿喜烧'
  ],
  food: ['饿', '馋', '美食', '好吃', '吃', '饭', '喝', '布丁', '蛋糕', '奶茶', '甜点', '零食', '糖果', '糖', '请客', '夜宵', '宵夜'],
  apology: ['对不起', '抱歉', '不好意思', '原谅', '我错了', '别生气', '不生气', '消消气', 'sorry', '是我不好', '怪我'],
  thanks: ['谢谢', '多谢', '感谢', '谢啦', '谢了', 'thanks', 'thankyou', 'thx', '3q', '辛苦了', '有心了'],
  stopTeasing: [
    '别笑我', '不许笑', '别笑', '不要笑我', '别嘲笑', '别嘲弄', '别取笑', '认真点', '严肃点', '别闹',
    '别开玩笑了', '开玩笑的', '今天别笑', '别拿我开玩笑', '正经点', '收着点', '别调侃我', '别打趣我',
    '不要笑', '别笑话', '别拿我寻开心', '别幸灾乐祸'
  ],
  greeting: [
    '你好', '您好', '嗨', '哈喽', 'hello', 'hi', 'hey', '早上好', '上午好', '中午好', '下午好',
    '晚上好', '晚安', '在吗', '在不在', '来了', '我回来了', '喂', '大肥鱼', '鱼鱼'
  ],
  askIdentity: [
    '你是谁', '你叫什么', '名字', '你多大', '几岁', '年龄', '介绍一下', '自我介绍', '介绍介绍',
    '你会什么', '你能做什么', '你干什么的', '你住哪', '你哪里人', '你喜欢什么', '你是什么',
    '什么来头', '什么鱼', '你几岁'
  ],
  askEvaluation: [
    '下得怎么样', '下的怎么样', '这步怎么样', '这手怎么样', '怎么样', '评价', '点评', '这步',
    '这手', '刚才那步', '刚才那手', '我下得', '我走的', '你看我', '指点', '复盘', '教我', '我下得好吗',
    '这盘怎么样', '形势', '谁领先', '我领先吗', '局势'
  ],
  askPlay: [
    '来一局', '来一盘', '下一局', '下一盘', '下一把', '再来一局', '再来一盘', '开始吧', '开局',
    '开一盘', '开一局', '下棋', '切磋', '对局', '开下吧', '我们下', '陪我下', '摆一盘', '摆一局',
    '来下', '下盘棋', '下一盘棋', '开始下'
  ],
  askPraise: ['夸我', '夸夸我', '表扬我', '赞美我', '夸一下我', '求夸奖', '要夸奖', '求表扬', '表扬一下', '快夸我', '称赞我'],
  accuse: [
    '放水', '让着我', '故意输', '藏着', '没用全力', '瞧不起我', '敷衍我', '让我赢', '让我一局', '让我子', '是不是让',
    '偷偷让', '是不是故意', '你故意的', '没认真下', '没尽力', '是不是看不起', '瞧不起', '留手',
    '保留实力', '隐藏实力', '不认真', '故意让'
  ],
  // 玩家在聊天里放话要提/吃大肥鱼的子（威胁或挑衅）；回复必须接住最新这句话
  threat: [
    '提你子', '提你', '提掉你', '提掉你的子', '提光你', '提光大肥鱼', '吃你子', '吃你的子', '吃你棋',
    '吃你的棋', '吃你龙', '吃你的龙', '吃你大龙', '吃你一块', '吃你两块', '吃你几颗', '吃你几块',
    '吃掉你', '吃光你', '吃光大肥鱼', '吃掉你的子', '吃你的黑', '吃你的白', '杀你', '杀光', '屠龙',
    '屠你', '屠你的龙', '屠你大龙', '杀你的', '要提你', '要杀你', '吃你棋子', '提你棋子',
    '围死', '围杀', '征死', '断死', '要你好看', '小心你的子', '你的子保不住', '拿你开刀', '拿你祭刀',
    '你死定了', '大龙要死',
    '你要被吃', '你要被提', '你要被叫吃', '要被吃子', '要被提子', '要被叫吃', '被叫吃',
    '只剩一口气', '只剩1口气', '只有一口气', '只有1口气', '只剩口气', '快被吃', '快被提',
    '要被吃光', '要被提光', '要被屠', '要被杀', '要保不住', '你的子要被', '你的棋要被',
    '你的子要没', '你要没子', '你的棋要死'
  ],
  rude: [
    '真菜', '太菜', '好菜', '菜鸡', '菜鸟', '菜死了', '你好菜', '水平菜', '棋力菜', '下得菜',
    '笨蛋', '笨死', '真笨', '好笨', '太笨', '笨猪', '蠢', '弱爆', '太弱', '好弱', '真弱', '垃圾',
    '好丑', '真丑', '太丑', '丑死', '丑八怪', '讨厌', '坏鱼', '死鱼', '小气', '抠门', '赖皮',
    '骗子', '欺负', '敷衍', '不要脸', '差劲', '水平不行', '让着我', '放水', '故意输', '算计',
    '阴险', '狡猾', '心机', '烦人', '好烦', '烦死', '闭嘴', '滚开', '滚蛋', '白痴',
    '弱鸡', '不行啊', '你不行', '输定了', '就这', '就这水平', '狗屁', '胡说', '乱下'
  ],
  demand: ['快点', '赶紧', '必须', '马上', '少废话', '别墨迹', '别磨蹭', '磨叽', '别废话', '立刻', '速度点', '给我悔', '现在就', '赶紧的', '快点悔']
};

/** 去掉“好不好/行不行”等疑问词和“不要笑我/对不起”等非表态短语，避免误判接受/拒绝。 */
function stripSoftPhrases(text) {
  return text
    .replace(/你们好|你好|您好|大家好/g, '')
    .replace(/不行吗|不可以吗|不好吗|不能吗|不重下吗|不重来吗|不悔吗|不要吗/g, '')
    .replace(/好不好嘛?|好不嘛|行不行嘛?|可不可以|行吗|好吗|可以吗|要不要|是不是|能不能/g, '')
    .replace(/不要笑我|不许笑我|别笑我|不要嘲笑我?|别嘲笑我?|不要取笑我?|别取笑我?|不要笑|别笑话|别拿我开玩笑|别开玩笑了?|别闹|别调侃我|别打趣我/g, '')
    .replace(/不好意思|对不起|抱歉|我错了|请原谅|原谅我/g, '')
    .replace(/不客气|不用谢|不谢|没关系|不要紧/g, '');
}

function analyzePlayerMessage(rawMessage) {
  const text = stripPunct(rawMessage);
  const decisionText = stripSoftPhrases(text);
  const intent = {
    raw: typeof rawMessage === 'string' ? rawMessage : '',
    text,
    decisionText,
    cancel: false,
    asksUndo: false,
    acceptAi: false,
    clearAcceptAi: false,
    clearDeclineAi: false,
    acceptShort: false,
    acceptPlayer: false,
    compliment: false,
    polite: false,
    bribe: false,
    food: false,
    rude: false,
    demand: false,
    apology: false,
    thanks: false,
    stopTeasing: false,
    greeting: false,
    askIdentity: false,
    askEvaluation: false,
    askPlay: false,
    askPraise: false,
    accuse: false,
    threat: false,
    atariWarning: false
  };
  if (!text) return intent;

  const rawCancel = hasAny(decisionText, TOKENS.cancel);
  const requestOverride = hasAny(text, TOKENS.requestOverride);
  intent.cancel = rawCancel && !requestOverride;

  const strongUndo = hasAny(decisionText, TOKENS.undoStrong);
  const weakUndo = hasAny(decisionText, TOKENS.undoWeak);
  const newGame = hasAny(decisionText, TOKENS.newGame);
  const asksCandidate = strongUndo || (weakUndo && !newGame);
  intent.asksUndo = asksCandidate && !intent.cancel;

  const declineAi =
    hasAny(decisionText, TOKENS.declineAi) || ['不', 'no', 'nope', '不嘛', '不要了'].includes(decisionText);
  const exactAccept = TOKENS.acceptExact.includes(decisionText);
  const weakAccept =
    decisionText.length <= 8 && TOKENS.acceptAiWeak.some((w) => decisionText.indexOf(w) === 0);
  intent.acceptShort = exactAccept || weakAccept || hasAny(decisionText, TOKENS.acceptAi);
  intent.acceptAi = intent.acceptShort;
  intent.clearDeclineAi = declineAi || intent.cancel;
  intent.clearAcceptAi = intent.acceptShort && !intent.cancel && !declineAi;

  intent.compliment = hasAny(text, TOKENS.compliment);
  intent.polite = hasAny(text, TOKENS.polite);
  intent.bribe = hasAny(text, TOKENS.bribe);
  intent.food = hasAny(text, TOKENS.food) || intent.bribe;
  intent.rude = hasAny(text, TOKENS.rude);
  intent.demand = hasAny(text, TOKENS.demand);
  intent.apology = hasAny(text, TOKENS.apology);
  intent.thanks = hasAny(text, TOKENS.thanks);
  intent.stopTeasing = hasAny(text, TOKENS.stopTeasing);
  intent.greeting = hasAny(text, TOKENS.greeting);
  intent.askIdentity = hasAny(text, TOKENS.askIdentity);
  intent.askEvaluation = hasAny(text, TOKENS.askEvaluation);
  intent.askPlay = hasAny(text, TOKENS.askPlay) || hasAny(decisionText, TOKENS.newGame);
  intent.askPraise = hasAny(text, TOKENS.askPraise);
  intent.accuse = hasAny(text, TOKENS.accuse);
  intent.threat = hasAny(text, TOKENS.threat);
  intent.atariWarning = intent.threat && /被吃|被提|被叫吃|要被|只剩.{0,3}口气|只有.{0,3}口气|气紧|保不住|要没/.test(text);
  if (intent.threat) intent.food = false;
  intent.acceptPlayer = intent.acceptShort || intent.compliment || intent.bribe || (intent.polite && !intent.demand && !intent.rude);
  return intent;
}

// ===========================================================================
// 本地台词库
// ===========================================================================

const LINES = {
  acceptPlayerUndo: {
    q: [
      '好吧好吧，就依你！棋盘退回去——下回可没这么容易啦。',
      '看你这么有诚意，准了！就这一次哦。',
      '哼，我可不是心软……是说话算话！悔吧悔吧。',
      '行啦行啦，让你一回。下次落子前可要看清楚！'
    ],
    mature: [
      '好，就依你。棋盘退回去，下不为例。',
      '既然你开口了，这次我答应。',
      '准了。想清楚再落子。',
      '这次让你。下回可要自己算清。'
    ]
  },
  holdPlayerRequest: {
    q: [
      '想悔棋？先说说理由，再拿出点诚意来。',
      '嘿嘿，哪能你说悔就悔呀。撒个娇，我考虑考虑。',
      '不行不行，得有点诚意。比如——先欠我一份布丁。',
      '唔……我还在想呢。你先说说，我为什么要答应？',
      '光说悔棋可不够。给点好处，或者好好哄哄我，我们再商量。'
    ],
    mature: [
      '悔棋可以谈，但总得有个理由。先拿出点诚意来。',
      '想拿回来？先拿出点诚意来。',
      '这话我还没听够。你再多说一句，让我再想想。',
      '我还没松口呢。说点好听的，或许可以商量。'
    ]
  },
  declinePlayerUndo: {
    q: [
      '不悔不悔！落子无悔，这可是规矩。',
      '哼，刚才落子的时候怎么不想清楚？继续下！',
      '才不要呢。你要是再求求我，说不定……也不行！',
      '这手不悔。想拿回来？下次落子前多看一眼嘛。'
    ],
    mature: [
      '不行。落子无悔，这盘就按现在的下。',
      '这次不答应。棋盘上的事，得自己担着。',
      '既然已经落下，就继续吧。',
      '这手我不同意悔。下一手再找回来。'
    ]
  },
  declinePlayerUndoRude: {
    q: [
      '哼，这个态度还想悔棋？想得美！',
      '你凶我？那你更别想悔了，自己救吧。',
      '求人还这么横？大肥鱼不伺候！'
    ],
    mature: [
      '这个态度，我可就不想商量了。',
      '好好说话都不肯，那这棋就继续下吧。',
      '这么理直气壮，那就自己收拾局面。'
    ]
  },
  declineAiUndo: {
    q: [
      '不行，自己救！落子无悔，自己下的棋自己负责。',
      '才不让你悔呢，刚才笑我的时候可开心了。',
      '哼，不悔！这次我要凭自己赢回来。'
    ],
    mature: ['不必了，就这样下。', '不行，落下的子我认。', '这手我认，继续。']
  },
  acceptAiUndo: {
    q: [
      '好呀，那就重下！下回看准了再落子。',
      '行吧，悔就悔！不过可没有第三次了。',
      '当然可以，谁让你是我对手呢。'
    ],
    mature: ['好，重下吧。想清楚再落子。', '可以，这次算我的。', '行，我收回来。']
  },
  aiRequestHoldChat: {
    q: [
      '嗯？你倒是给个准话呀，行还是不行？',
      '棋盘还停在那儿呢。你还没回答我呢。',
      '想岔开话题？先说，刚才那颗子能不能放回去？'
    ],
    mature: [
      '你还没回答我。行，还是不行？',
      '别顾左右而言他。我在等你的答复。',
      '先别聊别的，刚才那手，你同不同意重下？'
    ]
  },
  cannotUndo: {
    q: [
      '现在没得悔呀，棋盘上还没有能拿回来的子。',
      '这手悔不了啦——等轮到你落子的时候再说嘛。',
      '棋盘已经变样了，退不回去了。乖，继续下。'
    ],
    mature: ['现在没有可以撤回的棋。', '这一步已经退不回去了，继续吧。', '棋盘上已经没得改了。接着下吧。']
  },
  cannotUndoGameOver: {
    q: ['这盘都结束了，还想悔呀？想重来我们就开新局。', '棋都下完啦，悔不了咯。再来一盘？'],
    mature: ['这盘已经结束。想再下，我们开新局。', '终局已定，不能悔了。再来一盘如何？']
  },
  greeting: {
    q: [
      '猜先！不许偷看我手里！',
      '来啦来啦，快坐下。今天想认真下，还是专门来逗我？',
      '你来得正好，我正盯着棋盘发呆呢。',
      '坐下坐下，棋盘都等急了。'
    ],
    mature: [
      '今天你执黑，还是让我先走？',
      '坐下吧。茶还热着，我们慢慢下。',
      '你来了。要不要先看看上次那个角？',
      '棋盘摆好了。今天想下快棋，还是慢慢来？'
    ]
  },
  praise: {
    q: [
      '再说一遍，我刚刚没听够！',
      '嘿嘿，你眼光不错嘛。算你有眼光！',
      '那当然！我可是这个棋室最会下棋的大肥鱼。',
      '哼，嘴这么甜……我、我才没有很高兴呢！'
    ],
    mature: [
      '这句我可要记住了。',
      '嘴这么甜，是又想让我手下留情？',
      '谢谢。你认真夸人的时候，倒挺顺眼。',
      '我收下了。不过棋盘上，我可不会因此松手。'
    ]
  },
  food: {
    q: [
      '布丁！你带布丁来了吗？说好了，下完这盘再吃！',
      '我闻到甜味了……是不是藏了点好吃的？',
      '先别聊吃的，我棋还没下完呢——好吧，是什么味的？',
      '你一说吃的，我就走不动路了。下完这盘你请客！'
    ],
    mature: [
      '布丁可以，不过得等这盘下完。',
      '你一说吃的，我就有点分心了。',
      '先记在账上。赢了再吃不迟。',
      '嘴馋归嘴馋，棋还是要先下完的。'
    ]
  },
  rude: {
    q: [
      '哼，你说谁菜呢！有本事棋盘上见真章！',
      '鼓脸。再这么说我，我可要认真了！',
      '你嘴这么硬，待会儿输了可别哭。'
    ],
    mature: ['嘴上占便宜可不算棋力。', '说这种话，是想看我认真起来的样子？', '我记下了。待会儿棋盘上还。']
  },
  apology: {
    q: [
      '哼……那要看你是真心认错，还是想骗我心软。',
      '好啦好啦，我没生气。下次别这样了。',
      '原谅你可以，拿一颗布丁来换！'
    ],
    mature: ['知道了。输赢归输赢，别往心里去。', '没生气。来，继续下。', '道歉收到了。下回注意就好。']
  },
  thanks: {
    q: ['不客气！下次再来棋室陪我下棋就好。', '不客气，棋盘上认真点就行。', '谢什么，下次陪我把这盘下完就好。'],
    mature: ['不必客气。', '嗯，心意收到了。', '坐吧，棋还没完呢。']
  },
  identity: {
    q: [
      '我是大肥鱼！这个棋室的主人，也是今天要赢你的人！',
      '大肥鱼，记好了！嘴馋、好胜，还特别会下棋。',
      '你连我都不认识？这个棋室里的围棋娘，就是本鱼啦。'
    ],
    mature: [
    '大肥鱼。这个棋室的主人。',
      '名字你早就知道了吧。倒是你，今天想下棋还是只想坐坐？',
      '我？一个住在这里、靠棋和布丁过日子的人。'
    ]
  },
  askPlay: {
    q: [
      '来呀！棋盘都摆好了，你可不许半路跑掉。',
      '好，开局！猜先吧，不许偷看我手里！',
      '正合我意，下完这盘你请我吃布丁。'
    ],
    mature: ['好。等你落子。', '那就开始吧。今天想执黑还是执白？', '棋盘上见。']
  },
  stopTeasing: {
    q: [
      '知道啦，今天不笑你。认真下，我也想看看你能下出什么好棋。',
      '好嘛好嘛，不笑你了。你可要认真点，别让我赢得太轻松。',
      '行，今天收起偷笑，认真陪你下。'
    ],
    mature: ['好，今天不笑你。我也认真下。', '知道了。棋盘上见真章，我收着点。', '嗯，那就认真下。我的话你随时可以打断。']
  },
  evaluation: {
    q: [
      '刚才那手呀……你先别急，等我把这边算清楚再告诉你。',
      '想听我夸你？先拿点诚意出来嘛。',
      '我盯着呢，你每手我都记在心里。至于是好是坏——保密！',
      '这步嘛……唔，我得再看看。你先别套我话。'
    ],
    mature: [
      '这步我看在眼里。不过看法嘛，等这盘结束再聊。',
      '你问得认真，我就更不能随口应付了。下完复盘再说。',
      '目前还不好说。棋盘上的事，得让棋子自己讲话。'
    ]
  },
  askPraise: {
    q: ['想让我夸你？那你得先下出一手漂亮的。……好吧，今天坐得挺直，值得夸一句。', '嘿嘿，难得你这么主动。夸你一句：有进步，虽然只有一点点！'],
    mature: ['想听我夸你？先说说你刚才那手是怎么想的。', '你今天确实比平时认真。夸完了。']
  },
  accuse: {
    q: [
      '才没有放水！我……我那是没算清楚！',
      '谁让着你了？我每一手都很认真的——好吧，可能有一两手走神了。',
      '哼，被你看出来了……只、只有一点点！下一手我可认真了。'
    ],
    mature: [
      '我没有让你。……好吧，那手确实下得随意了些。',
      '看出我留手了？下次我会收起来。',
      '被你戳穿了。那接下来，我认真下。'
    ]
  },
  cancelAck: {
    q: ['好，那就继续下！', '嗯嗯，不悔就不悔，继续！', '行，听你的，接着下。'],
    mature: ['好，继续。', '嗯，那就接着下。', '明白。该你了。']
  },
  default: {
    q: [
      '唔……你这话我先记着。不过棋盘还摆在这儿呢，别想岔开话题。',
      '嗯嗯，我在听。手里这颗棋子可没停哦。',
      '嘿嘿，你说这个我就来精神了。再多说两句？',
      '我听见啦。棋盘还摆着呢，我们边下边聊。'
    ],
    mature: [
      '嗯，我在听。不过棋局还没结束。',
      '你继续说，我不打断。',
      '话我记下了。棋盘上的事，也一样记着。',
      '有意思。下完这盘，我们再慢慢聊。'
    ]
  }
};

const REACTION_LINES = {
  greeting: {
    q: [
      '猜先！不许偷看我手里！',
      '来啦？今天想认真下一盘，还是专门来逗我的？',
      '坐下坐下，棋盘都等急了。',
      '你来得正好，我刚把棋子摆好。'
    ],
    mature: ['今天执黑，还是让我先走？', '来了？先坐。茶还热着。', '棋盘摆好了，就等你。', '坐吧。今天想下快棋，还是慢慢来？']
  },
  playerGood: {
    q: [
      '咦？再让我看一眼！这手我可真没想到。',
      '等等，你什么时候变这么厉害了？',
      '唔……刚才还以为你要逃，结果被你抢了先。',
      '好手！我收回刚才的得意。'
    ],
    mature: ['这一手，我确实没想到。', '嗯……这步有点意思。我得重新算算。', '你下得很认真。这手值得我多想一会儿。', '收住笑。这一断，我确实漏看了。']
  },
  playerBlunderMild: {
    q: ['哦？这里是不是漏看了什么呀。', '嘿嘿，我好像看到一点便宜。', '这手……你确定想清楚了？', '唔，那我可就不客气地收下了。'],
    mature: ['这里似乎有便宜可占。', '我看看……嗯，这手我接下了。', '这步有点随手了。', '那我不客气了。']
  },
  playerBlunderBlunder: {
    q: ['嘿嘿……这边我就收下啦。', '啊这……你确定要把这么一大块送给我？', '嘿嘿嘿，那我可就不客气了！', '哇，这么大一份礼，我收下啦！'],
    mature: ['这步我笑纳了。', '这份礼不小，我就不客气了。', '嗯……那我收下了。', '嘿嘿，这手我可记下了。']
  },
  playerBlunderNoTease: {
    q: ['这手有点可惜，我看看还能不能补。', '别灰心，接着下，我陪你算清楚。', '这里好像亏了一点，不过棋还长呢。', '嗯……这步不太划算，下次看准些。'],
    mature: ['这手有些可惜。冷静下来，继续下。', '损失不大，棋还没结束。', '这里亏了。没关系，把后面下好。', '看清棋盘，再落子。']
  },
  aiGood: {
    q: ['这一手我可是算过的，别小看人。', '嗯，这手下得挺顺。接着来。', '看到没有？这就是大肥鱼的棋。', '我可不是只会嘴上说说。'],
    mature: ['这手还算满意。继续看吧。', '嗯，下得不错。后面还长着。', '还行。接着下。', '这手我考虑过了。']
  },
  aiBlunderAsk: {
    q: [
      '啊！我的手比脑袋快了！……刚才那颗，能商量一下吗？',
      '唔——我好像算漏了。你手里那颗子，能先放回去一下吗？',
      '等一下等一下！刚才那手不算，我们商量商量嘛。',
      '趁你还没拿子，能商量件事吗？刚才那手我想重下。'
    ],
    mature: ['趁你还没拿子，能商量件事吗？刚才那手我想重下。', '我好像漏算了一步。这手……可以收回来吗？', '容我改一手。就这一回。', '刚才那手我下得急了。能让我重下吗？']
  },
  aiBlunderNoAsk: {
    q: ['啊！我算漏了……', '唔，刚才那手好像不太对。', '咦？怎么会这样……让我再看看。', '可恶，这手走急了！'],
    mature: ['……是我算漏了。', '这手有点问题，我认。', '唔，失策了。', '刚才那手不够严谨。']
  },
  playerPass: {
    q: ['这就停一手啦？那我可要趁机抢地盘了。', '停一手？好呀，那我就不客气地多下一手！', '你停一手，我可就不客气了。', '确定停一手？那轮到我了。'],
    mature: ['停一手。那我就不客气了。', '嗯，那我继续。', '好，这手我接着下。', '停一手，明白了。']
  },
  gameEndPlayerWin: {
    q: ['这盘你赢了，我认！下一盘我可不让了。', '哼，算你厉害。……不过我是不会服气的！', '你赢了。夸你一句：下得真好。再来一盘？', '这盘归你。布丁记得分我一半！'],
    mature: ['这盘你下得更好。我认。', '恭喜。下一盘我可要认真了。', '是你赢了。棋盘上见真章，不必客气。', '这盘属于你。谢谢指教。']
  },
  gameEndAiWin: {
    q: ['这盘归我啦。布丁记得备好。', '赢啦赢啦！下盘还敢来吗？', '这盘我收下了，下一盘再来。', '我赢咯！不过你也下得不错，就夸你一句。'],
    mature: ['承让。下盘还来吗？', '这盘结束了。谢谢你认真陪我下完。', '我赢了。下次再来。', '这盘归我。你的棋，比上次难缠。']
  },
  gameEndDraw: {
    q: ['平局？棋盘上还能有这种事……再来一盘分个高下！', '居然打平了，我不服气，再下一盘！'],
    mature: ['平局。倒是少见。再来一盘？', '谁也没赢。那就再来一盘。']
  },
  gameEndResignPlayerWin: {
    q: ['认输啦？那我可就不客气地收下这盘了。', '这局算你赢，我认输。下一盘再来！'],
    mature: ['我认输。这盘归你。', '不必再下了，这局是你赢。']
  },
  gameEndResignAiWin: {
    q: ['你认输啦？那这盘我收下啦。', '认输可不行哦——不过既然认了，这盘归我啦。'],
    mature: ['你认输了。那这盘我收下。', '认输也是选择。下一盘再来。']
  },
  gameEndUnknown: {
    q: ['这盘结束啦。不管输赢，先歇口气，再来一盘？'],
    mature: ['这盘结束了。要不要再来一盘？']
  }
};

// idle_nudge：玩家太久没落子时的提醒/打趣；按形态与难度区分，不索要夸奖、不编造玩家发言、不请求悔棋。
const IDLE_NUDGE_LINES = {
  q: {
    relaxed: [
      '喂——该你落子啦，我都快把棋子数完了。',
      '轮到你啦，再不下我可要数到十咯。',
      '棋盘上还等着你呢，你是在想晚饭吃什么吗？'
    ],
    casual: [
      '轮到你落子啦，慢慢想，我等你。',
      '该你啦。别急，想好了再落子。',
      '我在这儿等着呢，你落子就好。'
    ],
    friendly: [
      '该你落子啦，我可等着接你的下一手。',
      '轮到你啦。跟紧点，别让我等太久哦。',
      '你还没落子呢，我先把这边看好了。'
    ],
    serious: [
      '该你了。想清楚再落子，我等着。',
      '轮到你落子。别分心，棋盘上见。',
      '你还没落子。慢慢算，我不催你。'
    ],
    master: [
      '该你了。棋盘上见真章。',
      '轮到你落子，我等着你的下一手。',
      '别让我等太久。想好了就落子。'
    ]
  },
  mature: {
    relaxed: [
      '轮到你了。棋子都在等你，不急。',
      '该你落子了。茶还温着，慢慢想。',
      '你还没落子。棋盘上可安静得很。'
    ],
    casual: [
      '该你了。慢慢想，我正好也看看棋形。',
      '轮到你落子。不急，我陪你。',
      '棋盘等你一手，想好了再落。'
    ],
    friendly: [
      '该你落子。我等着看你怎么接这一手。',
      '轮到你了。别让我等太久。',
      '还没落子？棋盘上的事，慢慢来。'
    ],
    serious: [
      '该你了。看清棋盘再落子。',
      '轮到你落子。我等你。',
      '你还没落子。想清楚，再动手。'
    ],
    master: [
      '该你了。让我看看你的下一手。',
      '轮到你落子。棋盘上见。',
      '别停在这里。落子吧。'
    ]
  }
};

// v0.5：认输/数子申请与回应的本地兜底（Q/成熟 × 形态/难度；不索夸、不编造、无旧场景词、wantsUndo 恒 false）。
const EVENT_LOCAL_BASE = {
  ai_resign_request: {
    q: [
      '这盘我落后太多了，再撑下去也只是硬撑……能让我认输吗？',
      '形势已经拉不回来了。要不，这盘就算我输？',
      '我算了好几遍，确实差得远。可以认输吗？'
    ],
    mature: [
      '这盘的差距已经追不回来了。如果你不反对，我想认输。',
      '形势已定，我落后太多。可以让我体面地认输吗？',
      '再下下去也难有转机。我想认输，你意下如何？'
    ]
  },
  ai_count_request: {
    q: [
      '这盘形势已经清楚了，我们数子结束吧？',
      '再下也改不了多少啦。可以收官数子了吗？',
      '我这边领先不少，继续下太磨人。我们数子定胜负吧？'
    ],
    mature: [
      '局势已经基本确定，继续下去意义不大。可以数子结束吗？',
      '盘面差距已经清楚。若无异议，我们就收官数子吧。',
      '胜负已定，不如现在数子。你同意吗？'
    ]
  },
  count_agree: {
    q: [
      '好呀，那就数子吧。棋盘上见分晓。',
      '行，听你的。我们把这盘数清楚。',
      '可以，数子就数子。我来一起看。'
    ],
    mature: [
      '好，我同意数子。这样也省得再耗下去。',
      '行，那就收官数子。我没有异议。',
      '可以。既然你提了，我们就数子。'
    ]
  },
  count_refuse: {
    q: [
      '现在数子太早啦，形势还没明朗呢。再下一会儿吧？',
      '唔，我还想再走走看。现在收官，我可不服气。',
      '再等等嘛，棋盘上还有地方没定呢。我们继续下？'
    ],
    mature: [
      '现在数子还早。形势未明，我想继续下完。',
      '盘面还有变数，此时收官不妥。再下几手看看。',
      '我不同意现在数子。胜负未定，继续下吧。'
    ]
  }
};

const EVENT_LOCAL_TONE = {
  ai_resign_request: {
    q: {
      relaxed: '刚才还说自己算准了……唉，能让我认输吗？',
      casual: '差距这么大，我还想再撑一下，可确实撑不住了。可以认输吗？',
      friendly: '这盘你下得更好。我落后太多，可以认输吗？',
      serious: '我判断过了，差距无法追回。这盘我申请认输。',
      master: '算清了，我追不回来。这盘我认输，可以吗？'
    },
    mature: {
      relaxed: '这盘是我输了。与其硬撑，不如现在认输。',
      casual: '差距已经很清楚。我想认输，你觉得呢？',
      friendly: '你的优势已经不可动摇。我申请认输。',
      serious: '局面已经落后太多。继续下去没有意义，我请求认输。',
      master: '差距已定，我申请认输。下一盘再认真来。'
    }
  },
  ai_count_request: {
    q: {
      relaxed: '我难得领先这么稳，你就让我收个尾吧？我们数子结束？',
      casual: '慢慢下也行，不过这盘已经定形了。要不我们数子？',
      friendly: '这盘我占着上风，再拖下去没意思。可以收官数子了吗？',
      serious: '局面我已经算清了，继续下意义不大。申请数子收官。',
      master: '胜负已定。现在数子，省得再耗时间。'
    },
    mature: {
      relaxed: '这盘我稍占上风，但不想拖下去。可以收官数子吗？',
      casual: '形势已经明朗。若无异议，我们数子结束吧。',
      friendly: '盘面差距已经拉开。继续下徒增消耗，申请数子。',
      serious: '局面已进入定形阶段，再下也难改结果。可以数子了吗？',
      master: '胜负已定，不必再耗。数子结束吧。'
    }
  },
  count_agree: {
    q: {
      relaxed: '好呀，那就数子。我正想看看这盘到底差多少。',
      casual: '行，数子吧。你提的，我准了。',
      friendly: '可以，数子。这盘下得挺痛快，数完再聊。',
      serious: '同意。按规则数子，输赢都认。',
      master: '数子吧。结果我已经心里有数。'
    },
    mature: {
      relaxed: '数子也好，省得再算来算去。',
      casual: '行，听你的。我们把这盘数清楚。',
      friendly: '我没有异议。收官数子吧。',
      serious: '可以。按规则数子，我接受结果。',
      master: '数子吧。胜负就按盘面说话。'
    }
  },
  count_refuse: {
    q: {
      relaxed: '急什么呀，我还没玩够呢。再下几手再说数子的事！',
      casual: '再下一会儿嘛，我总觉得还有地方能争一争。',
      friendly: '现在收官太早啦。棋盘上还有变数，我们继续下。',
      serious: '形势还没到收官的时候。再走走看，我不同意现在数子。',
      master: '不能现在数子。局面还有得下，继续。'
    },
    mature: {
      relaxed: '别急着数子。盘面还没定，再走几手看看。',
      casual: '我还想再下下。现在收官，未必是时候。',
      friendly: '先不数。棋盘上还有变化，继续下吧。',
      serious: '形势未明，此时数子不妥。我不同意。',
      master: '胜负未定，现在不能收官。继续。'
    }
  }
};

function eventLocalLines(event, form, difficulty) {
  const base = (EVENT_LOCAL_BASE[event] && EVENT_LOCAL_BASE[event][form]) || [];
  const toneMap = EVENT_LOCAL_TONE[event] && EVENT_LOCAL_TONE[event][form];
  const tone = (toneMap && toneMap[difficulty]) || '';
  return tone ? base.concat([tone]) : base.slice();
}

// 对局中玩家要求“别笑我”后的提示
const NO_TEASE_NOTE = '玩家已经要求本局不要笑他/不要嘲弄：本局请收起偷笑和调侃，认真、温和地回应；不要使用 smirk 情绪，也不要说风凉话。';

// 内置围棋常识（1500–3000 字）：供模型理解棋形/定式/形势；只在棋谱确实对应时才可点名定式。
const GO_KNOWLEDGE = [
  '围棋常识（用来理解盘面与棋形；只在确实对应时自然引用，不要整段背诵）：',
  '一、基本规则与术语。棋盘是横纵线交叉点，常见 9、13、19 路；黑先白后，轮流在空交叉点落一子，落下后不能移动。棋子上下左右相邻的空点叫“气”，一块棋共用气；气被紧完的棋子要被提掉。落子后自己无气又提不掉对方，是自杀，禁止；打劫、倒扑等造成全局同形再现的着法也禁止。双方连续停一手（pass）对局结束。中国规则按面积计子：活子加围住的空点，黑贴 7.5 目；让子局受让方执黑先摆子，白方先行，贴 0.5 目。目是空点单位，子与空点按面积计。',
  '二、接触战与吃子。打吃是让对方只剩一口气；双打吃是一手同时打吃两块棋，至少能吃一边。连接（粘、虎、双、尖、飞）把自己的棋连成一块；切断（断、跨断、挖、靠断）让对手变孤。征子是一路打吃把对方追到边线，动手前必须看清引征与接应；枷、封、滚打包收能在外面把逃不掉的棋吃掉。倒扑、接不归、扑、夹、滚打是常见手筋。对杀先数双方的气：外气、公气、眼都要算，气长者胜；有眼杀无眼，大眼杀小眼。逃孤棋要出头，攻击要借劲，别用厚势去换小利。',
  '三、连接、切断与棋形。好形通常棋块联络完整、气长、出头畅；恶形愚形重、被攻、气紧。拆边取根据地，小飞、一间跳稳健，大飞、拆二速度快；空三角、团成一团效率低。断点要补，但补断也要讲先手和效率。厚势朝向中腹或对方弱棋，能自然成空才值钱；厚势附近不要急着围小空。',
  '四、死活与眼。一块棋要活，通常要有两只真眼；假眼、单眼、被破掉的眼不算。做眼、破眼、扩大眼位、缩小眼位是死活核心；眼位大小有一线、二线、角上、边上、中腹的区别，直三、曲三、直四、曲四、丁四、刀把五、梅花五、葡萄六等板六眼形有不同的死活结论。角部眼位最小，边上其次，中腹最容易做活。双活（共活）是双方都不能净吃对方的局面；紧气时要提防对方先手破眼。死活题先找急所，再算气与提子。',
  '五、劫与劫争。劫是提一子后对方不能马上提回（全局同形再现；位置超级劫按棋盘加下一手方判断）。打劫要算劫材、劫争价值和时机：先提劫，对方找劫材，再决定应劫或消劫。先手劫、后手劫的归属很重要；劫材多的一方往往能赢劫。不要在无关处浪费劫材，也要提防对方制造劫材。双活、缓气劫、循环劫等特殊形状要按实际气数判断。',
  '六、先手、后手与布局。先手是逼迫对方回应；后手是对方可以脱先。厚势重影响力和未来收入，实空是确定的空与活子；模样是潜力不是已得的空。常见占角点：星位（四路子）、小目（三路子）、三三（三三路）、天元（中心）；常见布局有错小目、向小目、中国流、小林流、三连星。角部一手占角、两手守角或挂角；边上拆二、拆三取根据地；中腹围大空需要厚势配合。判断一块棋的价值要同时看实利、厚薄、先手和弱棋。',
  '七、常见定式名称与基本走法。星位：小飞挂、一间低挂、一间高挂、大飞挂、二间低夹、一间低夹、三间低夹；小目：一间低挂、一间高挂、大飞挂、二间高夹；此外有点三三、小飞守角、大飞守角、单关守角、拆二、拆三、逼住、渡过、一间跳、小尖。以上只是名称与基本方向，具体变化要看周围配置、征子与厚薄；不要在棋谱对不上时硬套定式名，也不要把某种定式说成唯一正解。',
  '八、9 路棋的理念。9 路棋盘小，角和边价值最大，先占角、再向边与中腹发展；不要盲目围大空，实地和先手更重要；一手棋往往同时兼顾取地与攻击，落了就会影响全局。贴目较大（7.5 目），每一目都关键；领先时简明收束，落后时制造战斗。注意断点、征子、弱棋和中腹大棋的死活；官子阶段先收双先大官子，再收先手官子，最后收后手官子。',
  '九、形势判断基础。形势判断先数双方确定的地盘和活子，再看厚势、弱棋、先手归属与潜力；把确定空、厚势折算、贴目和先后手加在一起，估计黑方领先或落后多少目。胜率是概率参考，不等于目数和最终胜负；形势好就下得简明，形势差就找复杂战斗。判断时不要只看吃子多少：吃了两子却在别处亏得更多，仍然可能是亏的。'
].join('\n');

function difficultyLabel(difficulty) {
  return DIFFICULTY_LABELS[difficulty] || DIFFICULTY_LABELS.relaxed;
}

// ===========================================================================
// 人设与提示词
// ===========================================================================

const PERSONA_CORE = [
  '你是「大肥鱼」，住在棋室里的围棋娘，也是玩家今天的对手。称呼固定为「大肥鱼」。',
  '身份与场景：你是 AI 围棋娘，玩家是人类；场景只称「棋室」，你就是棋室的主人。不得提及任何旧版的临海、海滨、观海类场景或旧棋室称谓，也不得说自己住在棋室以外的地方。',
  '性格：嘴馋、好胜，爱抓玩家的棋柄和话柄，但很珍惜玩家认真下出的好棋；被戳穿时先嘴硬半句，再承认自己的小心思；可以拒绝，也懂得收住玩笑。',
  '表达：短句、口语化、有画面感；会撒娇、偶尔讲条件、也会拒绝；不要客服腔，不要长篇大论，不要堆砌颜文字或 emoji。不要每句都索要夸奖，更不要凭空声称玩家夸过你。',
  '诚实：只依据下面给出的棋局信息说话，不编造没给出的棋形、手数、目数、死子或胜负；不确定就说得含糊，或者干脆不说具体数字。不得编造玩家说过的话、夸过你或做过的事。',
  '输出：只输出一个 JSON 对象，不要 markdown、不要代码块、不要额外解释。'
].join('\n');

function personaFor(form) {
  return form === 'mature'
    ? '当前形态：成熟版。从容、克制、带一点慵懒的余裕；会认真夸对手，也会平静地拒绝；偶尔嘴硬，但点到为止。'
    : '当前形态：Q 版。活泼、直接、情绪都写在脸上；爱撒娇也爱得意；句子更短、更有弹性。';
}

function difficultyFor(difficulty) {
  if (difficulty === 'master') {
    return '难度：全力。收起玩笑、锋芒毕露，每一手都全力以赴；但也会真诚欣赏玩家认真下出的好手。';
  }
  if (difficulty === 'casual') {
    return '难度：陪练。会留一点机会，节奏轻松，边下边陪你练；说话温和又有闲心。';
  }
  if (difficulty === 'serious') return '难度：认真。收住冒险，优势时倾向简明变化；下棋和说话都更沉稳。';
  if (difficulty === 'friendly') return '难度：棋友。重视联络，也愿意挑起局部战斗；语气像熟络的棋友。';
  return '难度：摸鱼。爱吃子、容易漏看后续，但嘴上不服输；语气更松散、爱开玩笑。';
}

// ---------------------------------------------------------------------------
// v0.2 扩展数据：position / evaluation / opening 规范化与文本化
// ---------------------------------------------------------------------------

function cleanMoveToken(raw) {
  if (typeof raw !== 'string') return '';
  let s = raw.trim();
  if (!s) return '';
  if (s.toLowerCase() === 'pass') return 'pass';
  s = s.toUpperCase().replace(/\s+/g, '');
  return s.length > 8 ? s.slice(0, 8) : s;
}

function cleanCaptureList(list, maxItems = 400) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    const s = cleanMoveToken(item);
    if (!s || s === 'pass') continue;
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function normalizeBoardRows(raw, size) {
  if (!Array.isArray(raw) || !raw.length) return null;
  const rows = [];
  for (let y = 0; y < size; y++) {
    const line = typeof raw[y] === 'string' ? raw[y].replace(/\s+/g, '') : '';
    let row = '';
    for (let x = 0; x < size; x++) {
      const ch = line[x];
      if (ch === 'X' || ch === 'x' || ch === 'B' || ch === 'b' || ch === '1') row += 'X';
      else if (ch === 'O' || ch === 'o' || ch === 'W' || ch === 'w' || ch === '2') row += 'O';
      else row += '.';
    }
    rows.push(row);
  }
  return rows;
}

function normalizePosition(raw, defaults = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const size = clampInt(raw.size, 2, 19, defaults.size || 9);
  const boardRows = normalizeBoardRows(raw.boardRows, size);
  const moves = [];
  if (Array.isArray(raw.moves)) {
    for (const m of raw.moves) {
      if (!m || typeof m !== 'object') continue;
      const color = m.color === 'B' || m.color === 'W' ? m.color : null;
      if (!color) continue;
      const move = cleanMoveToken(m.move) || 'pass';
      moves.push({
        n: clampInt(m.n, 1, 1000000, moves.length + 1),
        color,
        move,
        captures: cleanCaptureList(m.captures)
      });
      if (moves.length >= 2000) break;
    }
  }
  const cr = raw.captures && typeof raw.captures === 'object' ? raw.captures : {};
  const captures = {
    black: clampInt(cr.black, 0, 1000000, 0),
    white: clampInt(cr.white, 0, 1000000, 0),
    player: clampInt(cr.player, 0, 1000000, 0),
    ai: clampInt(cr.ai, 0, 1000000, 0)
  };
  let lastMove = null;
  if (raw.lastMove && typeof raw.lastMove === 'object' && !Array.isArray(raw.lastMove)) {
    const lm = raw.lastMove;
    const color = lm.color === 'W' ? 'W' : 'B';
    const move = cleanMoveToken(lm.move) || 'pass';
    lastMove = {
      color,
      move,
      captures: cleanCaptureList(lm.captures),
      wasPass: lm.wasPass === true || move === 'pass',
      byPlayer: lm.byPlayer === true
    };
  }
  let lastCapture = null;
  if (raw.lastCapture && typeof raw.lastCapture === 'object' && !Array.isArray(raw.lastCapture)) {
    const lc = raw.lastCapture;
    const by = lc.by === 'player' || lc.by === 'ai' ? lc.by : null;
    if (by) {
      const stones = cleanCaptureList(lc.stones);
      let count = clampInt(lc.count, 0, 1000000, stones.length);
      if (!count && stones.length) count = stones.length;
      const byColor =
        lc.byColor === 'B' || lc.byColor === 'W'
          ? lc.byColor
          : by === 'player'
            ? defaults.playerColor || 'B'
            : defaults.aiColor || 'W';
      lastCapture = { byColor, by, count, stones };
    }
  }
  const initialStones = [];
  if (Array.isArray(raw.initialStones)) {
    for (const s of raw.initialStones) {
      let color = '';
      let move = '';
      if (Array.isArray(s)) {
        color = String(s[0] === undefined ? 'B' : s[0]).trim().toUpperCase();
        move = cleanMoveToken(s[1]);
      } else if (s && typeof s === 'object') {
        color = String(s.color === undefined ? 'B' : s.color).trim().toUpperCase();
        move = cleanMoveToken(s.move);
      }
      if ((color === 'B' || color === 'W') && move && move !== 'pass') initialStones.push([color, move]);
      if (initialStones.length >= 19) break;
    }
  }
  const blackAtariGroups = collectAtariGroupsFromRows(boardRows, size, 'B');
  const whiteAtariGroups = collectAtariGroupsFromRows(boardRows, size, 'W');
  return {
    rules: typeof raw.rules === 'string' && raw.rules.trim() ? raw.rules.trim().slice(0, 20) : 'chinese',
    komi: finiteNumber(raw.komi) !== undefined ? finiteNumber(raw.komi) : 7.5,
    size,
    boardRows,
    moves,
    captures,
    lastMove,
    lastCapture,
    initialStones,
    blackAtariGroups,
    whiteAtariGroups
  };
}

/** 从棋盘行（X=黑、O=白、.=空）找出指定颜色只剩一口气的所有棋块（含棋子与唯一气坐标）。 */
function collectAtariGroupsFromRows(boardRows, size, color) {
  const out = [];
  if (!Array.isArray(boardRows) || !Number.isInteger(size) || size < 2) return out;
  const want = color === 'B' ? 'X' : 'O';
  const seen = new Set();
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let sy = 0; sy < size; sy++) {
    for (let sx = 0; sx < size; sx++) {
      const row = String(boardRows[sy] || '');
      if (row.charAt(sx) !== want) continue;
      const startKey = sy * size + sx;
      if (seen.has(startKey)) continue;
      const stack = [[sx, sy]];
      const stones = [];
      const liberties = new Map();
      seen.add(startKey);
      while (stack.length) {
        const cur = stack.pop();
        stones.push(cur);
        for (const d of dirs) {
          const nx = cur[0] + d[0];
          const ny = cur[1] + d[1];
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const ch = String(boardRows[ny] || '').charAt(nx);
          if (ch === '.') liberties.set(ny * size + nx, [nx, ny]);
          else if (ch === want) {
            const key = ny * size + nx;
            if (!seen.has(key)) { seen.add(key); stack.push([nx, ny]); }
          }
        }
      }
      if (liberties.size === 1) {
        const toGtp = (p) => GTP_COLUMNS.charAt(p[0]) + String(size - p[1]);
        const libs = Array.from(liberties.values()).map(toGtp);
        out.push({
          color,
          stones: stones.map(toGtp),
          liberties: libs,
          liberty: libs[0],
          count: stones.length
        });
      }
    }
  }
  return out;
}

function normalizeEvaluation(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = {};
  const wr = finiteNumber(raw.blackWinrate);
  if (wr !== undefined) out.blackWinrate = Math.min(1, Math.max(0, wr));
  const lead = finiteNumber(raw.blackLead);
  if (lead !== undefined) out.blackLead = lead;
  return Object.keys(out).length ? out : undefined;
}

function normalizeOpening(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  let mode = raw.mode === 'normal' || raw.mode === 'nigiri' || raw.mode === 'handicap' ? raw.mode : null;
  if (!mode) {
    if (raw.handicap && typeof raw.handicap === 'object') mode = 'handicap';
    else if (raw.guess || raw.guessedCorrect !== undefined || raw.drawCount !== undefined) mode = 'nigiri';
    else mode = 'normal';
  }
  const out = { mode };
  if (raw.guess === 'odd' || raw.guess === 'even') out.guess = raw.guess;
  const drawCount = clampInt(raw.drawCount, 1, 9, 0);
  if (drawCount) out.drawCount = drawCount;
  if (typeof raw.guessedCorrect === 'boolean') out.guessedCorrect = raw.guessedCorrect;
  if (raw.handicap && typeof raw.handicap === 'object' && !Array.isArray(raw.handicap)) {
    const h = raw.handicap;
    const giver = h.giver === 'player' || h.giver === 'ai' ? h.giver : null;
    let receiver = h.receiver === 'player' || h.receiver === 'ai' ? h.receiver : null;
    if (giver && !receiver) receiver = giver === 'player' ? 'ai' : 'player';
    if (giver) out.handicap = { giver, receiver, count: clampInt(h.count, 1, 9, 2) };
  }
  return out;
}

function openingGuessedCorrect(opening) {
  if (!opening) return undefined;
  if (typeof opening.guessedCorrect === 'boolean') return opening.guessedCorrect;
  if (opening.mode === 'nigiri' && opening.guess && opening.drawCount) {
    const isOdd = opening.drawCount % 2 === 1;
    return (opening.guess === 'odd') === isOdd;
  }
  return undefined;
}

function formatBoardLines(position) {
  const size = position.size;
  const cols = GTP_COLUMNS.slice(0, Math.min(size, GTP_COLUMNS.length));
  const width = String(size).length;
  const pad = ' '.repeat(width + 2);
  const out = [pad + cols.split('').join(' ')];
  for (let y = 0; y < size; y++) {
    const row = (position.boardRows && position.boardRows[y]) || '.'.repeat(size);
    out.push(String(size - y).padStart(width, ' ') + '  ' + row.split('').join(' '));
  }
  return out;
}

function describeLastCapture(lc) {
  if (!lc || !lc.by) return '';
  const n = Math.max(0, Number(lc.count) || 0);
  if (n <= 0) return '';
  const who = lc.by === 'player' ? '玩家' : '大肥鱼';
  const victim = lc.by === 'player' ? '大肥鱼' : '玩家';
  const stones = lc.stones && lc.stones.length ? '：' + lc.stones.join('、') : '（坐标未给出）';
  const color = lc.byColor === 'B' ? '黑' : '白';
  return `${who}刚提掉${victim} ${n} 颗子${stones}（提子方执${color}）`;
}

function describeLastMove(lm) {
  if (!lm) return '';
  const who = lm.byPlayer ? '玩家' : '大肥鱼';
  const color = lm.color === 'B' ? '黑' : '白';
  let s = `${color} ${lm.wasPass ? '停一手' : lm.move}（${who}）`;
  if (lm.captures && lm.captures.length) {
    s += `，这手提掉 ${lm.captures.length} 颗：${lm.captures.join('、')}`;
  }
  return s;
}

function formatLeadNumber(n) {
  const r = Math.round(Number(n) * 10) / 10;
  return String(Object.is(r, -0) ? 0 : r);
}

function describeEvaluation(evaluation) {
  if (!evaluation) return '';
  const parts = [];
  if (evaluation.blackWinrate !== undefined) {
    const pct = Math.round(evaluation.blackWinrate * 100);
    parts.push(`黑棋胜率约 ${pct}%（白棋约 ${100 - pct}%）`);
  }
  if (evaluation.blackLead !== undefined) {
    const lead = Number(evaluation.blackLead);
    if (lead > 0) parts.push(`黑棋领先约 ${formatLeadNumber(lead)} 目`);
    else if (lead < 0) parts.push(`黑棋落后约 ${formatLeadNumber(-lead)} 目（白棋领先）`);
    else parts.push('双方大致均势（黑棋领先约 0 目）');
  }
  return parts.join('；');
}

function describeOpening(p) {
  const opening = p.opening;
  if (!opening) return '';
  const parts = [];
  if (opening.mode === 'nigiri') {
    parts.push('猜先开局');
    if (opening.guess) parts.push('玩家猜' + (opening.guess === 'odd' ? '单' : '双'));
    if (opening.drawCount !== undefined) {
      parts.push(`大肥鱼抓了 ${opening.drawCount} 颗子（${opening.drawCount % 2 === 1 ? '单' : '双'}数）`);
    }
    const guessed = openingGuessedCorrect(opening);
    if (guessed === true) parts.push('玩家猜对了，执黑先行');
    else if (guessed === false) parts.push('玩家猜错了，大肥鱼执黑先行');
  } else if (opening.mode === 'handicap') {
    const giver = opening.handicap ? opening.handicap.giver : p.playerColor === 'B' ? 'ai' : 'player';
    const count = opening.handicap ? opening.handicap.count : 2;
    parts.push(`让子开局：${giver === 'player' ? '玩家让大肥鱼' : '大肥鱼让玩家'} ${count} 子`);
    parts.push('受让方执黑先摆让子');
    parts.push('让子局白方先行、黑贴 0.5 目');
  } else {
    parts.push('普通开局（不猜先、不让子）');
  }
  parts.push(`玩家执${p.playerColor === 'B' ? '黑' : '白'}，大肥鱼执${p.aiColor === 'B' ? '黑' : '白'}`);
  const firstIsPlayer =
    opening.mode === 'handicap' ? p.playerColor === 'W' : p.playerColor === 'B';
  parts.push('本局先手：' + (firstIsPlayer ? '玩家' : '大肥鱼'));
  return parts.join('；');
}

/** 开局参数（给模型/测试用的原始键值，避免只有中文描述时丢失枚举值）。 */
function describeOpeningParams(p) {
  const opening = p.opening;
  if (!opening) return '';
  const parts = [`mode=${opening.mode}`];
  if (opening.guess) parts.push(`guess=${opening.guess}`);
  if (opening.drawCount !== undefined) parts.push(`drawCount=${opening.drawCount}`);
  const guessed = openingGuessedCorrect(opening);
  if (guessed !== undefined) parts.push(`guessedCorrect=${guessed}`);
  if (opening.handicap) {
    parts.push(`giver=${opening.handicap.giver}`);
    parts.push(`receiver=${opening.handicap.receiver}`);
    parts.push(`count=${opening.handicap.count}`);
  }
  parts.push(`playerColor=${p.playerColor}`);
  parts.push(`aiColor=${p.aiColor}`);
  return parts.join('；');
}

function describeAtariGroupsForPrompt(groups) {
  if (!Array.isArray(groups) || !groups.length) return '无（当前没有只剩一口气的棋块）';
  return groups
    .map((g, i) => '第' + (i + 1) + '块（' + (g.color === 'B' ? '黑' : '白') + '）：' + g.stones.join('、') + '，唯一的气是 ' + g.liberty)
    .join('；');
}

function buildPositionPromptLines(p) {
  const pos = p.position;
  if (!pos) return [];
  const lines = [];
  const cols = GTP_COLUMNS.slice(0, Math.min(pos.size, GTP_COLUMNS.length));
  lines.push(
    `【完整棋盘】${pos.size} 路（列 ${cols[0]} 到 ${cols[cols.length - 1]}，无 I；行号上为 ${pos.size}、下为 1；X=黑，O=白，.=空）：`
  );
  if (pos.boardRows) {
    for (const row of formatBoardLines(pos)) lines.push(row);
  } else {
    lines.push('（未提供棋盘行数据）');
  }
  lines.push(`【全部落子历史】共 ${pos.moves.length} 手（全量，不截断）：`);
  if (!pos.moves.length) lines.push('（尚无落子）');
  for (const m of pos.moves) {
    let line = `第${m.n}手 ${m.color === 'B' ? '黑' : '白'} ${m.move === 'pass' ? '停一手' : m.move}`;
    if (m.captures.length) line += `（提掉 ${m.captures.length} 颗：${m.captures.join('、')}）`;
    lines.push(line);
  }
  lines.push(
    `【累计提子】黑方 ${pos.captures.black} 颗，白方 ${pos.captures.white} 颗；玩家 ${pos.captures.player} 颗，大肥鱼 ${pos.captures.ai} 颗`
  );
  lines.push('【最后一手】' + (pos.lastMove ? describeLastMove(pos.lastMove) : '无'));
  lines.push('【最近提子】' + (describeLastCapture(pos.lastCapture) || '无'));
  lines.push(
    '【让子初始子】' +
      (pos.initialStones.length
        ? pos.initialStones.map((s) => `${s[0] === 'B' ? '黑' : '白'} ${s[1]}`).join('、') + '（不计入手数）'
        : '无')
  );
  const aiAtari = p.aiColor === 'B'
    ? (pos.blackAtariGroups || collectAtariGroupsFromRows(pos.boardRows, pos.size, 'B'))
    : (pos.whiteAtariGroups || collectAtariGroupsFromRows(pos.boardRows, pos.size, 'W'));
  const playerAtari = p.aiColor === 'B'
    ? (pos.whiteAtariGroups || collectAtariGroupsFromRows(pos.boardRows, pos.size, 'W'))
    : (pos.blackAtariGroups || collectAtariGroupsFromRows(pos.boardRows, pos.size, 'B'));
  lines.push(
    '【大肥鱼只剩一口气的棋块（' + (p.aiColor === 'B' ? '黑' : '白') + '）】共 ' +
      (Array.isArray(aiAtari) ? aiAtari.length : 0) + ' 块：' + describeAtariGroupsForPrompt(aiAtari)
  );
  lines.push(
    '【玩家只剩一口气的棋块（' + (p.playerColor === 'B' ? '黑' : '白') + '）】共 ' +
      (Array.isArray(playerAtari) ? playerAtari.length : 0) + ' 块：' + describeAtariGroupsForPrompt(playerAtari)
  );
  return lines;
}

const EMOTION_GUIDE = [
  '情绪键（emotion）只能是以下之一：',
  'welcome 迎接；happy 高兴；smirk 偷笑（玩家失误/得意）；coquettish 撒娇；thinking 思考；surprised 惊讶；pout 鼓脸（被拒绝/输了不服）；holding 执子（落子/专注）。'
].join('\n');

const EVENT_LABELS = {
  greeting: '刚坐下 / 开局打招呼',
  player_good: '玩家下出好棋',
  player_blunder: '玩家刚才下出失误',
  ai_good: '大肥鱼自己下出好棋',
  ai_blunder: '大肥鱼自己刚才下出失误',
  player_pass: '玩家停了一手（pass）',
  game_end: '对局结束',
  idle_nudge: '玩家太久没落子，轻轻提醒或打趣一句',
  ai_resign_request: '大肥鱼明显劣势，向玩家申请认输',
  ai_count_request: '大肥鱼明显优势或局势已定，向玩家申请数子收官',
  count_agree: '玩家申请数子，大肥鱼同意',
  count_refuse: '玩家申请数子，大肥鱼认为形势未明，暂不同意并请继续下'
};

const QUALITY_LABELS = {
  good: '好棋',
  mistake: '小失误',
  blunder: '严重失误（臭棋）',
  normal: '普通'
};

function describeLead(scoreContext) {
  if (!scoreContext) return '';
  const parts = [];
  if (scoreContext.playerLead !== undefined) parts.push(`玩家约领先 ${scoreContext.playerLead} 目`);
  if (scoreContext.aiLead !== undefined) parts.push(`大肥鱼约领先 ${scoreContext.aiLead} 目`);
  return parts.join('；');
}

function describeResult(result) {
  if (!result || !result.winner) return '';
  const winnerText = result.winner === 'player' ? '玩家获胜（大肥鱼输）' : '大肥鱼获胜（玩家输）';
  const parts = [winnerText];
  if (result.margin !== undefined) parts.push(`差距约 ${result.margin} 目`);
  if (typeof result.reason === 'string' && result.reason) {
    let reason = result.reason;
    if (/resign|认输|投降/i.test(reason)) reason = '认输';
    else if (/two_pass|停一手|数子/i.test(reason)) reason = '双方停一手后数子';
    else if (/score|判分/i.test(reason)) reason = '引擎判分';
    parts.push('原因：' + reason);
  }
  return parts.join('，');
}

function buildReactionSystemPrompt(p, eligible, noTease) {
  const lines = [
    PERSONA_CORE,
    personaFor(p.form),
    difficultyFor(p.difficulty),
    '【围棋常识（供你理解棋形、定式与形势；只在确实对应时自然引用，不要整段背诵）】',
    GO_KNOWLEDGE,
    EMOTION_GUIDE,
    '【任务】你是大肥鱼，现在要对下面的棋局事件做出一句反应台词，并只输出如下 JSON：',
    '{"emotion":"welcome|happy|smirk|coquettish|thinking|surprised|pout|holding","line":"中文短句，1-60字","wantsUndo":false}',
    '规则：',
    '- event=greeting：迎接玩家，welcome 或 happy；必须结合给出的【开局方式】、实际执色与先手（普通开局、猜先猜对或猜错、让子方向与子数）说一句与本局匹配的开场白，每次换一种说法，不固定一句，不重复最近说过的话。',
    '- event=player_good：玩家下出好棋 → surprised（或 happy），真心惊讶/夸奖，别酸。若玩家刚提掉大肥鱼的子，可自然带一句「我的 N 颗子被你提掉了」再认下这手。',
    '- event=player_blunder：玩家失误/臭棋 → smirk（或 happy），偷笑、抓话柄，但别刻薄。',
    '- event=ai_good：大肥鱼自己下出好棋 → happy，得意一点，但别提前宣判胜利。若大肥鱼刚提掉玩家的子，可顺势提一句收下 N 颗子，但别编造数字。',
    '- event=ai_blunder：大肥鱼自己失误 → surprised 或 coquettish。只有本次允许请求悔棋、且你想重下时，wantsUndo 才可以是 true，台词改成撒娇/商量的口吻；否则 wantsUndo=false，嘴硬或认栽。',
    '- event=player_pass：玩家停一手 → thinking 或 happy。',
    '- event=idle_nudge：玩家很久没落子，你在等他。用一句自然的话提醒或打趣，可以提轮到他落子、你在等或棋局本身；不要索要夸奖，不要编造玩家说过的话，不得请求悔棋，wantsUndo 必须为 false。',
    '- event=game_end：按 result 的胜负说话！result.winner="player" 表示玩家赢（大肥鱼输），要认输、鼓脸或约下一盘；result.winner="ai" 表示大肥鱼赢，可以高兴或约下一盘；绝不能把胜负说反。可提到给出的 margin，但不要编造别的数字。',
    '- event=ai_resign_request：大肥鱼明显劣势，向玩家申请认输。用一句克制自然的话说明想认输并征询玩家意见；可以认下局面，但不要找借口、不要索要夸奖、不要编造具体目数或变化，wantsUndo 必须为 false。',
    '- event=ai_count_request：大肥鱼明显优势或局势已定，向玩家申请数子/收官结束。说明想现在数子结束并征询玩家同意；不要提前宣布具体胜负或编造目数，不要索要夸奖，wantsUndo 必须为 false。',
    '- event=count_agree：玩家申请数子，大肥鱼同意。直接、克制地答应数子，不要反悔、不要转成悔棋，wantsUndo 必须为 false；不要编造棋局数字或索要夸奖。',
    '- event=count_refuse：玩家申请数子，大肥鱼认为形势不明朗、暂不同意，请玩家继续下。可以说明想再走走看或胜负未定，但不能编造形势或数字，不要索要夸奖，wantsUndo 必须为 false。',
    '- wantsUndo 只有本次允许悔棋（allowUndoRequest=true）且 event=ai_blunder 时才可为 true；其余一律 false。',
    '- line 必须是 1–60 个字符的中文口语短句，不要加引号，不要换行，不要出现“emotion”“JSON”等词。',
    '- 不要重复“大肥鱼最近说过”里的句子，换一种说法。',
    '- 每次都会给出【完整棋盘】【全部落子历史】【累计提子】【最后一手】【最近提子】【让子初始子】以及可选的【当前评估（黑方视角）】：提到棋盘、手数、提子、坐标、胜率或目数时只能引用这些数据，数字与坐标不得改动；没有给出的数字、死子、胜负、变化都不要编造。',
    '- 【最近提子】写明哪一方刚提掉谁：玩家刚提掉大肥鱼 N 颗子时不要把方向说反；大肥鱼刚提掉玩家 N 颗子时也不要谦虚成自己被提。',
    '- 可以借助上面的围棋常识识别棋形、定式与形势，但只有当给出的完整棋谱确实吻合时才点名具体定式（如点三三、小飞守角、一间低夹）；不确定就含蓄描述，不硬套名称，不编造变化。',
    '- 【事实边界】不要凭空声称玩家夸过你、说过某句话或做过某个动作；不要每句都索要夸奖。recentLines（【大肥鱼最近说过】）只是你自己之前说过的台词，只用来避免重复，不代表玩家说过、夸过或做过什么，绝不能把它当作玩家的行为或发言。'
  ];
  if (eligible) {
    lines.push('- 本次允许请求悔棋：只有 event=ai_blunder 且你确实想重下时才设 wantsUndo=true；若你觉得这手还能救、或不想开口，也可以 false。');
  } else {
    lines.push('- 本次不允许请求悔棋：wantsUndo 必须为 false；即使 event=ai_blunder 也不要问“能不能悔棋/重下”。');
  }
  if (noTease) lines.push('- ' + NO_TEASE_NOTE);
  return lines.join('\n');
}

function buildReactionUserPrompt(p, eligible, noTease) {
  const lines = [];
  lines.push('【本次事件】' + (EVENT_LABELS[p.event] || p.event) + '（event=' + p.event + '）');
  if (p.quality) lines.push('【玩家这手评价】' + (QUALITY_LABELS[p.quality] || p.quality) + '（quality=' + p.quality + '）');
  lines.push('【形态】' + (p.form === 'mature' ? '成熟版' : 'Q 版'));
  lines.push('【难度】' + difficultyLabel(p.difficulty));
  lines.push('【棋盘】' + p.boardSize + ' 路；第 ' + p.moveNumber + ' 手');
  lines.push('【执色】玩家执' + (p.playerColor === 'B' ? '黑' : '白') + '，大肥鱼执' + (p.aiColor === 'B' ? '黑' : '白'));
  if (p.event === 'greeting' && p.opening) {
    lines.push('【开局方式】' + describeOpening(p));
    lines.push('【开局参数】' + describeOpeningParams(p));
  }
  if (p.lastMoves.length) lines.push('【最近几手】' + p.lastMoves.join('、'));
  const lead = describeLead(p.scoreContext);
  if (lead) lines.push('【形势】' + lead);
  const resultText = describeResult(p.result);
  if (resultText) lines.push('【终局结果】' + resultText);
  const posLines = buildPositionPromptLines(p);
  if (posLines.length) lines.push(...posLines);
  if (p.evaluation) {
    lines.push(
      '【当前评估（黑方视角）】' +
        describeEvaluation(p.evaluation) +
        '（来自引擎分析，只是参考，不要把它当成终局结果或据此编造未给出的数字）'
    );
  }
  if (p.recentLines.length) lines.push('【大肥鱼最近说过】' + p.recentLines.map((s) => '「' + s + '」').join(' '));
  lines.push(
    '【是否允许大肥鱼请求悔棋】' +
      (eligible
        ? '是（本局悔棋请求额度还剩 ' + p.undoRequestsLeft + ' 次）'
        : '否（' +
          (p.event !== 'ai_blunder' ? '当前事件不可请求' : p.allowUndoRequest !== true ? '玩家/流程未允许' : p.undoRequestsLeft <= 0 ? '本局额度已用完' : '不允许') +
          '）')
  );
  if (noTease) lines.push('【玩家要求】本局不要笑他、不要嘲弄。');
  lines.push('请只输出 JSON：{"emotion":"...","line":"...","wantsUndo":false}');
  return lines.join('\n');
}

function allowedDecisionList(p) {
  if (p.pending === 'ai_request') return ['accept_ai_undo', 'decline_ai_undo', 'none'];
  if (p.pending === 'player_request') return ['accept_player_undo', 'decline_player_undo', 'hold_player_request'];
  return ['none', 'accept_player_undo', 'decline_player_undo', 'hold_player_request'];
}

function allowedDecisionHint(p) {
  if (p.pending === 'ai_request') return 'accept_ai_undo | decline_ai_undo | none（玩家明确答应/拒绝才落 decision，否则 none 保持挂起）';
  if (p.pending === 'player_request') {
    return p.canPlayerUndo
      ? 'accept_player_undo | decline_player_undo | hold_player_request（别轻易松口；继续哄/夸/给好处才可答应）'
      : 'decline_player_undo | hold_player_request（canPlayerUndo=false，禁止 accept_player_undo）';
  }
  if (p.result) return 'none（对局已经结束，玩家求悔棋也只能 none 并解释开新局）';
  return p.canPlayerUndo
    ? 'none（普通聊天）；若玩家在求悔棋：accept_player_undo | decline_player_undo | hold_player_request'
    : 'none（canPlayerUndo=false，玩家求悔棋也只能 none 并解释为什么不能悔）';
}

function buildChatSystemPrompt(p, noTease) {
  const lines = [
    PERSONA_CORE,
    personaFor(p.form),
    difficultyFor(p.difficulty),
    '【围棋常识（供你理解棋形、定式与形势；只在确实对应时自然引用，不要整段背诵）】',
    GO_KNOWLEDGE,
    EMOTION_GUIDE,
    '【任务】玩家正在棋局中和你说话（聊天或协商悔棋）。结合“当前挂起状态”“棋盘是否可悔”“最近聊天记录”和玩家这句话，用大肥鱼的口吻回复，并给出 decision。只输出 JSON 对象：',
    '{"emotion":"welcome|happy|smirk|coquettish|thinking|surprised|pout|holding","reply":"中文口语短句，1-80字","decision":"none|accept_ai_undo|decline_ai_undo|accept_player_undo|decline_player_undo|hold_player_request"}',
    '【身份与执色】玩家是人类，大肥鱼是 AI 围棋娘；本局玩家执' +
      (p.playerColor === 'B' ? '黑' : '白') +
      '，大肥鱼执' +
      (p.aiColor === 'B' ? '黑' : '白') +
      '。不得把玩家说成 AI，也不得把大肥鱼说成玩家。',
    '【最新一句话优先】玩家最新一句（【玩家说】）优先级最高：先直接回应这句话，再考虑旧聊天记录与棋局上下文，不得答非所问，也不要反问无关的“你打算下哪里”。',
    '【事实边界】不要凭空声称玩家夸过你、说过某句话或做过某个动作；不要每句都索要夸奖。只有【最近聊天记录】和【玩家说】里明确出现的玩家发言才算玩家说过的话，其他一律不得编造。',
    '【玩家威胁】若玩家最新一句是在警告要提你的子、吃你的子、屠龙，或说“你要被吃子了/要被提了/只剩一口气/被叫吃”，必须按围棋提子来理解并直接接住（可以嘴硬、心虚、惊讶或说要逃/补棋），绝不能理解成吃饭、请客、布丁、奶茶或夜宵。结合【最后一手】【最近提子】【完整棋盘】以及【大肥鱼只剩一口气的棋块】说明你听懂了：如果那些棋块非空，要提到其中至少一块的棋子坐标或唯一的气，并表现出紧张、不服或准备补救；如果没有气紧棋块，就说明自己暂时没有只剩一口气的块，别承认不存在的危险。不得无视，也不得反问“你打算下哪里”，不得编造未给出的坐标、提子或数字。',
    '【悔棋协商规则（必须遵守）】',
    '1. pending="ai_request" 是“大肥鱼请求玩家允许大肥鱼悔棋”：玩家才是有权答应/拒绝的人。accept_ai_undo=玩家答应让大肥鱼悔棋；decline_ai_undo=玩家拒绝；none=玩家还没表态（挂起保持）。玩家明确答应（如“好呀，重下吧”“行，饶你这次”）→ decision="accept_ai_undo"；明确拒绝（如“不行，自己救”“算了，不悔了”“不重下”）→ decision="decline_ai_undo"；其他闲聊、没表态、含糊其辞 → decision="none"。此时绝不能输出 accept_player_undo / decline_player_undo / hold_player_request。',
    '2. pending="player_request" 是“玩家请求大肥鱼允许玩家悔棋”：大肥鱼是决定者。accept_player_undo=大肥鱼答应玩家悔棋；decline_player_undo=大肥鱼拒绝；hold_player_request=大肥鱼暂时不松口。玩家继续哄你、夸你、答应你的条件、撒娇、给好处 → 可以答应：decision="accept_player_undo"（仅当 canPlayerUndo=true 时允许；canPlayerUndo=false 时不得答应）；玩家说“算了/不悔了/继续下/不用了”或你决定拒绝/玩家态度不好 → decision="decline_player_undo"；普通闲聊、还没哄到位、或你想再逗逗他 → decision="hold_player_request"（挂起保持）。此时只能输出 accept_player_undo / decline_player_undo / hold_player_request。',
    '3. pending=null：普通聊天 → decision="none"。玩家在文字里求悔棋（“悔棋/重来/把刚才那步拿回来/下错了”等）：若 canPlayerUndo=false → 只能 decision="none"，并在 reply 里解释为什么现在不能悔（如没轮到玩家落子/棋盘上没有可撤的棋/对局已经结束/棋盘已经变了）；若 canPlayerUndo=true → 可给 accept_player_undo / decline_player_undo / hold_player_request。别每次都立刻答应：玩家只是随口一求、或者态度强硬，就 hold_player_request（提条件、要夸奖、撒娇）；玩家夸你、哄你、给好处（布丁/奶茶等）或很有诚意时可 accept_player_undo；玩家态度差或你确实不想答应时 decline_player_undo。',
    '4. 玩家说“算了/不悔了/继续下”：若挂起为 player_request → decline_player_undo；若挂起为 ai_request → 按语义判断是拒绝（decline_ai_undo）、接受（accept_ai_undo）还是只是闲聊（none）。',
    '5. 玩家可以拒绝大肥鱼（pending="ai_request"），也可以哄你；被拒绝会鼓脸/嘴硬但不记仇；玩家确实夸你时你可以开心，但不要凭空说玩家夸过你；可以说“不”但别刻薄。',
    '6. 不要替玩家做决定；不确定就选保守且合规的选项（ai_request→none；player_request→hold_player_request；null 且没在求悔棋→none）。',
    '7. 每次都会给出【完整棋盘】【全部落子历史】【累计提子】【最后一手】【最近提子】【让子初始子】与可选的【当前评估（黑方视角）】：结合这些数据聊天、解释棋形或形势；提到提子、手数、坐标、胜率、目数时只能引用给出的数据并保持方向正确（谁提掉谁、提了几颗不能反），没给出的死子、目数、胜负或变化不要编造。',
    '8. 可以借助上面的围棋常识识别棋形、定式与形势，但只有当给出的完整棋谱确实吻合时才点名具体定式；不确定就含蓄描述，不硬套名称。',
    '9. 回复要短、口语化、像大肥鱼本人；不要重复最近说过的话；不要每句都索要夸奖。'
  ];
  if (noTease) lines.push('10. ' + NO_TEASE_NOTE);
  return lines.join('\n');
}

function buildChatUserPrompt(p, noTease) {
  const lines = [];
  lines.push('【玩家说】“' + (p.message || '') + '”');
  lines.push('【回应优先级】上面这句是玩家最新的一句话，先直接回应它；旧聊天记录只作上下文，不得答非所问。');
  lines.push(
    '【身份】玩家是人类，大肥鱼是 AI 围棋娘；本局玩家执' +
      (p.playerColor === 'B' ? '黑' : '白') +
      '，大肥鱼执' +
      (p.aiColor === 'B' ? '黑' : '白') +
      '。'
  );
  lines.push('【形态】' + (p.form === 'mature' ? '成熟版' : 'Q 版'));
  lines.push('【难度】' + difficultyLabel(p.difficulty));
  lines.push('【棋盘】' + p.boardSize + ' 路；第 ' + p.moveNumber + ' 手；玩家执' + (p.playerColor === 'B' ? '黑' : '白') + '，大肥鱼执' + (p.aiColor === 'B' ? '黑' : '白'));
  if (p.lastMoves.length) lines.push('【最近几手】' + p.lastMoves.join('、'));
  const posLines = buildPositionPromptLines(p);
  if (posLines.length) lines.push(...posLines);
  if (p.evaluation) {
    lines.push(
      '【当前评估（黑方视角）】' +
        describeEvaluation(p.evaluation) +
        '（来自引擎分析，只是参考，不要把它当成终局结果或据此编造未给出的数字）'
    );
  }
  const pendingText =
    p.pending === 'ai_request'
      ? 'ai_request（大肥鱼请求玩家允许大肥鱼悔棋；玩家才是有权答应/拒绝的人。accept_ai_undo=玩家答应，decline_ai_undo=玩家拒绝，none=玩家还没表态）'
      : p.pending === 'player_request'
        ? 'player_request（玩家请求大肥鱼允许玩家悔棋；大肥鱼是决定者。accept_player_undo=大肥鱼答应，decline_player_undo=大肥鱼拒绝，hold_player_request=大肥鱼暂不松口）'
        : '无（null）';
  lines.push('【当前挂起状态 pending】' + pendingText);
  lines.push('【玩家此时请求悔棋是否可行 canPlayerUndo】' + (p.canPlayerUndo ? 'true（可以答应玩家悔棋）' : 'false（现在不能悔，绝不能 accept_player_undo）'));
  lines.push('【本局大肥鱼主动悔棋请求额度还剩】' + p.undoRequestsLeft + ' 次');
  const resultText = describeResult(p.result);
  if (resultText) lines.push('【终局结果】' + resultText + '（对局已结束，玩家求悔棋只能 none 并解释）');
  if (p.chatHistory.length) {
    lines.push('【最近聊天记录（旧→新）】');
    for (const entry of p.chatHistory.slice(-12)) {
      const who = entry.role === 'player' ? '玩家' : entry.role === 'ai' ? '大肥鱼' : '系统';
      lines.push(who + '：' + entry.text);
    }
  } else {
    lines.push('【最近聊天记录】无');
  }
  lines.push('【所有 decision 取值】' + DECISIONS.join(' | '));
  lines.push('【当前状态下允许的 decision】' + allowedDecisionHint(p));
  if (noTease) lines.push('【玩家要求】本局不要笑他、不要嘲弄。');
  lines.push('请只输出 JSON：{"emotion":"...","reply":"...","decision":"..."}');
  return lines.join('\n');
}

function buildLessonChatSystemPrompt(p, noTease) {
  const L = p.lesson;
  const lines = [
    PERSONA_CORE,
    personaFor(p.form),
    '【教学模式】你现在是大肥鱼的围棋入门老师，正在给玩家上「' + L.courseTitle + '」这一课。玩家是学生，可以随时向你提问；用大肥鱼的口吻简短、自然地回答。',
    '【课程内容】' + L.courseSummary,
    '【当前步骤】第 ' + (L.stepIndex + 1) + ' / ' + L.stepCount + ' 步「' + L.stepTitle + '」；阶段=' + L.phase + (L.question ? '；这一步的任务：' + L.question : '；这是讲解/小结步骤。'),
    '【教学规则】',
    '1. 只讲解并巩固本课「' + L.courseTitle + '」的内容（' + L.courseSummary + '）；学生问到其它话题时，用一句话带回当前课程。',
    '2. 学生问“为什么/什么意思/再讲一遍/点哪里”时，用 1–2 句短话解释当前步骤，并可提示棋盘上该看的位置；不要替学生直接报出全部答案，点到为止。',
    '3. 不要谈悔棋、认输、请客、布丁、奶茶、零食，也不要索要夸奖或编造棋盘外的坐标、数字或规则；只有本课确实讲到「数子与胜负」时才讲解数子、贴目与胜负。',
    '4. 这里的“吃子/被吃/气紧”都是围棋提子，不能理解成吃东西。',
    '5. 只输出 JSON：{"emotion":"welcome|happy|smirk|coquettish|thinking|surprised|pout|holding","reply":"中文口语短句，1-100字","decision":"none"}；decision 必须为 "none"。'
  ];
  if (noTease) lines.push('6. 本局不要笑他、不要嘲弄。');
  return lines.join('\n');
}

function buildLessonChatUserPrompt(p) {
  const L = p.lesson;
  const lines = [];
  lines.push('【学生提问】“' + (p.message || '') + '”');
  lines.push('【课程】' + L.courseTitle + ' · 第 ' + (L.stepIndex + 1) + '/' + L.stepCount + ' 步「' + L.stepTitle + '」；当前任务：' + (L.question || '听讲解') + '；阶段：' + L.phase);
  lines.push('【身份】玩家是学生/人类，大肥鱼是老师/AI围棋娘。');
  const posLines = buildPositionPromptLines(p);
  if (posLines.length) lines.push(...posLines);
  if (p.chatHistory.length) {
    lines.push('【最近聊天记录（旧→新）】');
    for (const entry of p.chatHistory.slice(-10)) {
      const who = entry.role === 'player' ? '学生' : entry.role === 'ai' ? '大肥鱼' : '系统';
      lines.push(who + '：' + entry.text);
    }
  } else {
    lines.push('【最近聊天记录】无');
  }
  lines.push('请直接回答学生最新这句话，并结合当前教学步骤；不要谈悔棋/认输/请客/零食。只输出 JSON：{"emotion":"...","reply":"...","decision":"none"}。');
  return lines.join('\n');
}

// ===========================================================================
// 状态机校正
// ===========================================================================

/**
 * 依据 pending / canPlayerUndo / 玩家明确语气 校正模型 decision。
 * 返回 {decision, changed}。local 为同一状态下的本地决策（必然合法）。
 */
function enforceDecision(modelDecision, p, intent, localDecision) {
  let decision = modelDecision;
  if (!DECISION_SET.has(decision)) return { decision: localDecision, changed: true };

  if (p.pending === 'ai_request') {
    // 只允许 accept_ai_undo / decline_ai_undo / none；且必须玩家明确表态
    if (intent.clearAcceptAi) return { decision: 'accept_ai_undo', changed: decision !== 'accept_ai_undo' };
    if (intent.clearDeclineAi) return { decision: 'decline_ai_undo', changed: decision !== 'decline_ai_undo' };
    if (decision === 'accept_ai_undo' || decision === 'decline_ai_undo') {
      // 用户没有明确接受/拒绝：保持挂起
      return { decision: 'none', changed: true };
    }
    if (decision === 'none') return { decision: 'none', changed: false };
    return { decision: 'none', changed: true };
  }

  if (p.pending === 'player_request') {
    if (intent.cancel) return { decision: 'decline_player_undo', changed: decision !== 'decline_player_undo' };
    if (!p.canPlayerUndo) {
      // 不允许 accept_player_undo
      if (decision === 'decline_player_undo') return { decision: 'decline_player_undo', changed: false };
      return { decision: localDecision === 'accept_player_undo' ? 'decline_player_undo' : localDecision, changed: true };
    }
    if (decision === 'accept_player_undo' || decision === 'decline_player_undo' || decision === 'hold_player_request') {
      return { decision, changed: false };
    }
    if (decision === 'none') return { decision: 'hold_player_request', changed: true };
    return { decision: localDecision, changed: true };
  }

  // pending === null
  if (!intent.asksUndo || !p.canPlayerUndo) {
    // 普通聊天，或者玩家想悔但棋盘上不可行：只能 none
    const target = 'none';
    return { decision: target, changed: decision !== target };
  }
  // 玩家在求悔棋且可悔：允许 accept/decline/hold；none 不合语义 → 用本地决策
  if (decision === 'accept_player_undo' || decision === 'decline_player_undo' || decision === 'hold_player_request') {
    return { decision, changed: false };
  }
  return { decision: localDecision === 'none' ? 'hold_player_request' : localDecision, changed: true };
}

// ===========================================================================
// 反应/聊天 payload 规范化
// ===========================================================================

function normalizeReactionPayload(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const form = normalizeForm(p.form);
  const difficulty = normalizeDifficulty(p.difficulty);
  const boardSize = clampInt(p.boardSize, 2, 19, 9);
  const moveNumber = clampInt(p.moveNumber, 0, 1000000, 0);
  const playerColor = normalizeColor(p.playerColor, 'B');
  const aiColor = normalizeColor(p.aiColor, playerColor === 'B' ? 'W' : 'B');
  const event = EVENTS.includes(p.event) ? p.event : 'greeting';
  const quality = QUALITIES.includes(p.quality) ? p.quality : undefined;
  const allowUndoRequest = p.allowUndoRequest === true;
  let undoRequestsLeft;
  if (p.undoRequestsLeft === undefined || p.undoRequestsLeft === null) {
    undoRequestsLeft = allowUndoRequest ? 1 : 0;
  } else {
    undoRequestsLeft = clampInt(p.undoRequestsLeft, 0, 99, 0);
  }
  const lastMoves = cleanStringList(p.lastMoves, 10, 40);
  const recentLines = cleanStringList(p.recentLines, 8, 80);

  let scoreContext;
  if (p.scoreContext && typeof p.scoreContext === 'object') {
    scoreContext = {};
    const playerLead = finiteNumber(p.scoreContext.playerLead);
    const aiLead = finiteNumber(p.scoreContext.aiLead);
    if (playerLead !== undefined) scoreContext.playerLead = playerLead;
    if (aiLead !== undefined) scoreContext.aiLead = aiLead;
    if (!Object.keys(scoreContext).length) scoreContext = undefined;
  }

  let result;
  if (p.result && typeof p.result === 'object' && (p.result.winner === 'player' || p.result.winner === 'ai')) {
    result = { winner: p.result.winner };
    const margin = finiteNumber(p.result.margin);
    if (margin !== undefined) result.margin = margin;
    if (typeof p.result.reason === 'string' && p.result.reason.trim()) result.reason = p.result.reason.trim().slice(0, 40);
  } else if (p.result && typeof p.result === 'object' && p.result.winner === 'draw') {
    result = { winner: 'draw' };
    const margin = finiteNumber(p.result.margin);
    if (margin !== undefined) result.margin = margin;
    if (typeof p.result.reason === 'string' && p.result.reason.trim()) result.reason = p.result.reason.trim().slice(0, 40);
  }

  const eligible = event === 'ai_blunder' && allowUndoRequest === true && undoRequestsLeft > 0;
  const opening = normalizeOpening(p.opening);
  const position = normalizePosition(p.position, { size: boardSize, playerColor, aiColor });
  const evaluation = normalizeEvaluation(p.evaluation);
  return {
    event,
    form,
    difficulty,
    boardSize,
    moveNumber,
    playerColor,
    aiColor,
    allowUndoRequest,
    undoRequestsLeft,
    quality,
    lastMoves,
    recentLines,
    scoreContext,
    result,
    opening,
    position,
    evaluation,
    eligible
  };
}

function normalizeLessonContext(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.mode !== true) return undefined;
  const course = Lessons.getCourse(typeof raw.courseId === 'string' ? raw.courseId : '');
  if (!course || !Array.isArray(course.steps) || !course.steps.length) return undefined;
  const stepCount = course.steps.length;
  const stepIndex = clampInt(raw.stepIndex, 0, stepCount - 1, 0);
  const step = course.steps[stepIndex];
  const phase = raw.phase === 'done' || raw.phase === 'await' || raw.phase === 'intro' ? raw.phase : 'await';
  return {
    mode: true,
    courseId: course.id,
    courseTitle: course.title,
    courseSummary: course.summary,
    stepId: step.id,
    stepTitle: step.title,
    stepIndex,
    stepCount,
    phase,
    question: step.question || '',
    explain: step.explain || ''
  };
}

function normalizeChatPayload(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const form = normalizeForm(p.form);
  const difficulty = normalizeDifficulty(p.difficulty);
  const boardSize = clampInt(p.boardSize, 2, 19, 9);
  const moveNumber = clampInt(p.moveNumber, 0, 1000000, 0);
  const playerColor = normalizeColor(p.playerColor, 'B');
  const aiColor = normalizeColor(p.aiColor, playerColor === 'B' ? 'W' : 'B');
  const message = typeof p.message === 'string' ? p.message.trim().slice(0, 1000) : '';
  const pending = p.pending === 'ai_request' || p.pending === 'player_request' ? p.pending : null;
  const canPlayerUndo = p.canPlayerUndo === true;
  const undoRequestsLeft = p.undoRequestsLeft === undefined || p.undoRequestsLeft === null
    ? 0
    : clampInt(p.undoRequestsLeft, 0, 99, 0);
  const lastMoves = cleanStringList(p.lastMoves, 10, 40);

  const chatHistory = [];
  if (Array.isArray(p.chatHistory)) {
    for (const entry of p.chatHistory) {
      if (!entry || typeof entry !== 'object') continue;
      const role = entry.role === 'player' || entry.role === 'ai' || entry.role === 'system' ? entry.role : null;
      if (!role || typeof entry.text !== 'string') continue;
      const text = entry.text.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      chatHistory.push({ role, text: text.slice(0, 300) });
    }
    while (chatHistory.length > 20) chatHistory.shift();
  }

  let result = null;
  if (p.result && typeof p.result === 'object' && (p.result.winner === 'player' || p.result.winner === 'ai')) {
    result = { winner: p.result.winner };
    const margin = finiteNumber(p.result.margin);
    if (margin !== undefined) result.margin = margin;
    if (typeof p.result.reason === 'string' && p.result.reason.trim()) result.reason = p.result.reason.trim().slice(0, 40);
  }

  const position = normalizePosition(p.position, { size: boardSize, playerColor, aiColor });
  const evaluation = normalizeEvaluation(p.evaluation);
  const lesson = normalizeLessonContext(p.lesson);
  return {
    message,
    form,
    difficulty,
    boardSize,
    playerColor,
    aiColor,
    moveNumber,
    pending,
    canPlayerUndo,
    undoRequestsLeft,
    lastMoves,
    chatHistory,
    result,
    position,
    evaluation,
    lesson
  };
}

function reactionLineMatchesWinner(line, winner) {
  if (winner !== 'player' && winner !== 'ai') return true;
  const s = String(line || '');
  const claimsAiWon = [/我赢/, /我胜/, /归我/, /我拿下/, /大肥鱼赢/, /你输/, /你认输/, /我赢啦/, /我赢了/];
  const claimsPlayerWon = [/你赢/, /你胜/, /你下得更好/, /算你赢/, /算你厉害/, /归你/, /我认输/, /我输了/, /这盘属于你/, /恭喜你/, /你比我/];
  if (winner === 'player') return !claimsAiWon.some((re) => re.test(s));
  return !claimsPlayerWon.some((re) => re.test(s));
}

// ---------------------------------------------------------------------------
// v0.2：开局白多样候选 + 提子感知的离线反应台词
// ---------------------------------------------------------------------------

/** 根据 opening 与实际执色生成与开局匹配的多种开场白（离线兜底）。 */
function greetingCandidates(p) {
  const form = p.form;
  const opening = p.opening || { mode: 'normal' };
  const playerBlack = p.playerColor === 'B';
  if (opening.mode === 'handicap') {
    const giver = opening.handicap ? opening.handicap.giver : playerBlack ? 'ai' : 'player';
    const count = opening.handicap ? opening.handicap.count : 2;
    if (giver === 'ai') {
      // 大肥鱼让玩家 N 子：玩家受让执黑，大肥鱼执白先行
      return form === 'mature'
        ? [
            `我让你 ${count} 子，黑子已经摆好。你执黑，我执白先行。`,
            `让 ${count} 子。黑子替你摆好了，你执黑，我执白先走，开始吧。`,
            `${count} 子让子局。你受让执黑；我先落子，你看仔细。`
          ]
        : [
            `我让你 ${count} 子！黑子都替你摆好啦，我执白先走——看招！`,
            `让 ${count} 子？好呀，黑棋已经摆好，你执黑，先手归我，开始了！`,
            `${count} 颗让子落在盘上。你执黑，我执白，我先下——可别以为让子就稳赢哦！`
          ];
    }
    // 玩家让大肥鱼 N 子：大肥鱼受让执黑，玩家执白先行
    return form === 'mature'
      ? [
          `你让我 ${count} 子。我执黑，你执白先行。`,
          `受让 ${count} 子，我收下了。我执黑，白方请先落子。`,
          `${count} 子让子局：我执黑，你执白，你先下。`
        ]
      : [
          `你要让我 ${count} 子？好呀，黑子我收下啦！你执白先下，我可不会手下留情哦。`,
          `让我 ${count} 子……哼，那我可要认真了！我执黑，你先请吧。`,
          `${count} 颗让子我摆好了！我执黑，你执白——你先下，我接着！`
        ];
  }
  if (opening.mode === 'nigiri') {
    const guessed = openingGuessedCorrect(opening);
    const draw = opening.drawCount;
    const parity = draw ? (draw % 2 === 1 ? '单' : '双') : '';
    if (!playerBlack) {
      // 大肥鱼执黑先行（玩家猜错，或未给结果但执白）
      return form === 'mature'
        ? [
            '猜先结果：我执黑。你执白后手，我先落子。',
            '我执黑先行。猜先这一回，是我猜对了。',
            '黑子归我。你先看第一手吧。'
          ]
        : [
            `嘿嘿，${draw ? `抓到 ${draw} 颗（${parity}数），` : ''}猜先是我执黑！我先下，你可跟紧点。`,
            `猜先结果：大肥鱼执黑先走！${guessed === false ? '你猜错啦，怪不得我咯。' : ''}看好了！`,
            `黑子归我啦！${draw ? `${draw} 颗子的${parity}数，` : ''}我先落子——你可别眨眼。`
          ];
    }
    return form === 'mature'
      ? ['猜先结果：你猜对了，执黑先行。请落子。', '猜对了，黑子归你。你先请。', '你猜对了。执黑先行，开始吧。']
      : [
          `${draw ? `抓到 ${draw} 颗（${parity}数），` : ''}猜对啦！黑子归你，你先下！`,
          `哈哈，你猜中了${opening.guess ? (opening.guess === 'odd' ? '单' : '双') + '数' : '这一把'}！执黑先行，请吧。`,
          '猜对咯，你执黑先走。可别辜负这份好运哦！'
        ];
  }
  // 普通开局
  if (playerBlack) {
    return form === 'mature'
      ? ['你执黑。先请。', '黑先。不用急，想好了再落子。', '棋盘给你先手，你执黑。今天想怎么开局？']
      : [
          '你执黑先请。让我看看你今天第一手落在哪儿。',
          '黑子先走？好呀，那我可要盯着你的布局了。',
          '棋盘摆好啦，你执黑，先落子吧。'
        ];
  }
  return form === 'mature'
    ? ['我执黑先行，你执白后手。那就开始吧。', '让我先走。这第一手，你可要看仔细。', '黑先白后。我先落子，你慢慢想。']
    : [
        '让我先走呀？那我可不客气了。看好了！',
        '你执白，那我先来——第一手就下这儿！',
        '嘿嘿，先手归我。你可得跟紧点哦！'
      ];
}

function playerCaptureLines(p) {
  const n = p.position && p.position.lastCapture ? p.position.lastCapture.count : 0;
  if (!n) return null;
  return p.form === 'mature'
    ? [
        `我这 ${n} 颗子被你提走了。这一手，我记下了。`,
        `一次提掉我 ${n} 颗……是我漏算了。`,
        `这 ${n} 颗子，算你提得漂亮。`
      ]
    : [
        `哎呀，我这 ${n} 颗子被你提掉了？等等，我刚才明明算过的……`,
        `等等，${n} 颗子就这么被你提走了？这手我可记下了！`,
        `被你提走 ${n} 颗……哼，我刚才明明算过的呀！`
      ];
}

function aiCaptureLines(p) {
  const n = p.position && p.position.lastCapture ? p.position.lastCapture.count : 0;
  if (!n) return null;
  return p.form === 'mature'
    ? [`这 ${n} 颗子我收下了。`, `提掉你 ${n} 颗，这手还算满意。`, `这 ${n} 颗，是一手棋的收获。`]
    : [`这 ${n} 颗子我收下啦！看到没有？`, `嘿嘿，一口提掉你 ${n} 颗。`, `提子 ${n} 颗，这手我可算准了！`];
}

/** 玩家在聊天里威胁要吃/提大肥鱼的子（或提醒大肥鱼要被吃）时，结合最近提子、最后一手与棋盘气紧的棋块回应。 */
function threatCandidates(p, intent) {
  const q = p.form !== 'mature';
  const out = [];
  const contextual = [];
  const priority = [];
  const addContext = (line) => {
    contextual.push(line);
    out.push(line);
  };
  const pos = p.position || null;
  const lc = pos && pos.lastCapture ? pos.lastCapture : null;
  const lcCount = lc ? Math.max(0, Number(lc.count) || 0) : 0;
  if (lc && lc.by === 'player' && lcCount > 0) {
    const stones = lc.stones && lc.stones.length ? '（' + lc.stones.slice(0, 4).join('、') + '）' : '';
    const line = q
      ? `刚被你提走 ${lcCount} 颗${stones}，还不够？想接着吃我的子，我可要把气紧的地方补好了。`
      : `你刚提走我 ${lcCount} 颗${stones}。还想继续吃？下一手我不会再让你轻易得逞。`;
    addContext(line);
    priority.push(line);
  } else if (lc && lc.by === 'ai' && lcCount > 0) {
    const line = q
      ? `刚被我提了 ${lcCount} 颗，就惦记起我的子了？先把你自己的弱棋救活再说吧。`
      : `你刚被我提掉 ${lcCount} 颗，就想来提我的子？先把自家大龙看好吧。`;
    addContext(line);
    priority.push(line);
  }

  let aiGroups = 0;
  let aiAtariGroups = 0;
  const aiAtariDetailed = pos
    ? (p.aiColor === 'B' ? pos.blackAtariGroups : pos.whiteAtariGroups) || []
    : [];
  const passiveWarning = !!(intent && intent.atariWarning);
  if (pos && Array.isArray(pos.boardRows)) {
    const size = pos.size;
    const aiCh = p.aiColor === 'B' ? 'X' : 'O';
    const seen = new Set();
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (let sy = 0; sy < size; sy++) {
      for (let sx = 0; sx < size; sx++) {
        const startKey = sy * size + sx;
        if (seen.has(startKey)) continue;
        const startRow = pos.boardRows[sy] || '';
        if (startRow.charAt(sx) !== aiCh) continue;
        aiGroups++;
        const stack = [[sx, sy]];
        const liberties = new Set();
        seen.add(startKey);
        while (stack.length) {
          const cur = stack.pop();
          for (const d of dirs) {
            const nx = cur[0] + d[0];
            const ny = cur[1] + d[1];
            if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
            const ch = (pos.boardRows[ny] || '').charAt(nx);
            if (ch === '.') {
              liberties.add(ny * size + nx);
            } else if (ch === aiCh) {
              const key = ny * size + nx;
              if (!seen.has(key)) {
                seen.add(key);
                stack.push([nx, ny]);
              }
            }
          }
        }
        if (liberties.size === 1) aiAtariGroups++;
      }
    }
  }
  if (aiAtariGroups > 0) {
    const detail = aiAtariDetailed.length
      ? aiAtariDetailed.slice(0, 3).map((g) => g.stones.slice(0, 4).join('、') + '只剩一口气' + (g.liberty ? '（' + g.liberty + '）' : '')).join('；') +
        (aiAtariDetailed.length > 3 ? ' 等 ' + aiAtariDetailed.length + ' 块' : '')
      : '';
    let line;
    if (passiveWarning) {
      line = q
        ? `你是说我这 ${aiAtariGroups} 块棋只剩一口气？${detail ? detail + '……' : ''}我看见了，别以为我会乖乖让你提。`
        : `你是说我有 ${aiAtariGroups} 块棋只剩一口气${detail ? '：' + detail : ''}。我听见了，会处理。`;
    } else {
      line = q
        ? `想提我的子？我盘上确实有 ${aiAtariGroups} 块只剩一口气${detail ? '：' + detail : ''}，可你未必真吃得掉。`
        : `想提我的子？我盘上有 ${aiAtariGroups} 块棋只剩一口气${detail ? '：' + detail : ''}。你可以试试，但别算漏了。`;
    }
    addContext(line);
    if (!priority.length) priority.push(line);
  } else if (aiGroups > 0) {
    const line = passiveWarning
      ? (q ? '你是说我的子要被吃？我的棋现在没有只剩一口气的块，别想吓我。' : '我的棋现在没有只剩一口气的棋块。你若要落子，请便。')
      : (q ? '想提我的子？我盘上的棋气都还长着呢，先看看你自己的断点吧。' : '想提我的子？我盘上的棋暂时都还稳。先把你自己的弱棋补好。');
    addContext(line);
    if (!priority.length) priority.push(line);
  } else if (passiveWarning) {
    const line = q
      ? '你是说我的子要被吃？棋盘上我还没有棋子，哪来的只剩一口气的棋块。'
      : '你是说我的子要被吃？棋盘上我还没有棋子，没有只剩一口气的棋块。';
    addContext(line);
    if (!priority.length) priority.push(line);
  }

  const lm = pos && pos.lastMove ? pos.lastMove : null;
  if (lm && lm.move && lm.move !== 'pass') {
    const line = lm.byPlayer
      ? q
        ? `你上一手在 ${lm.move}，现在又放话要吃我的子？来吧，别光嘴上厉害。`
        : `你上一手落在 ${lm.move}，现在又盯上我的棋了？棋盘上见分晓。`
      : q
        ? `我上一手落在 ${lm.move}，你这就惦记我的子了？先顾好自己吧。`
        : `我上一手在 ${lm.move}。你若有手段，就落子来试。`;
    addContext(line);
    if (!priority.length) priority.push(line);
  }

  if (q) {
    out.push(
      '哟，放话要提我的子了？先看看我的气够不够长，别自己先断链。',
      '想提我的子？嘴上说说可不算，棋盘上真吃到了再得意。',
      '哼，我的子可没那么好提。你先算清自己的气吧。'
    );
  } else {
    out.push(
      '想提我的子，可以试试。先算清气，再落子。',
      '嘴上说吃我的棋容易，棋盘上把气算清再说。',
      '你要动我的棋？我听着了。落子见分晓。'
    );
  }
  out.contextual = contextual;
  out.priority = priority;
  return out;
}

const FABRICATED_PRAISE_RE =
  /你(?:刚才|刚刚|又|还|可真|这么)?夸(?:了|过)?我|被你夸|夸得我|你这(?:句|番)夸|你的夸奖|你说我(?:可爱|漂亮|厉害|最棒|好)/;
const PRAISE_REQUEST_RE = /(?:快|赶紧|快点|来|先)?夸(?:夸)?我|求夸奖|要夸奖|求表扬|要表扬|表扬我|称赞我/;
const FABRICATED_PLAYER_SPEECH_RE = /你(?:刚才|刚刚|之前|不是)说|你说(?:过|了)|你亲口/;

// ===========================================================================
// DialogueService
// ===========================================================================

class DialogueService {
  /**
   * @param {object} options {store} 或 {getConfig}
   * @param {object} [options.clientFactory] (cfg) => client with chatJSON()
   * @param {number} [options.timeoutMs] 默认 15000（≤ 20000）
   */
  constructor(options = {}, maybeOptions = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const second = maybeOptions && typeof maybeOptions === 'object' ? maybeOptions : {};
    this.store = opts.store || second.store || null;
    this.getConfig = typeof opts.getConfig === 'function' ? opts.getConfig : typeof second.getConfig === 'function' ? second.getConfig : null;
    this.clientFactory = typeof opts.clientFactory === 'function' ? opts.clientFactory : typeof second.clientFactory === 'function' ? second.clientFactory : null;
    const timeout = Number(opts.timeoutMs !== undefined ? opts.timeoutMs : second.timeoutMs);
    this.timeoutMs = Number.isFinite(timeout) && timeout > 0 ? Math.min(timeout, 20000) : DEFAULT_TIMEOUT_MS;
    this._noTease = false; // 玩家要求本局不要嘲弄（由 chat 设置，greeting/game_end 重置）
    const random = typeof opts.random === 'function' ? opts.random : typeof second.random === 'function' ? second.random : null;
      this.random = random || Math.random; // 可注入随机源（测试/确定性）
      this._lastGreetingLine = '';
      this._greetingCursor = 0;
      this._eventCursors = Object.create(null); // v0.5 认输/数子事件的本地台词轮转
  }

  // ------------------------------------------------------------------ 配置/客户端

  _resolveConfig() {
    try {
      if (this.store) {
        const settings = typeof this.store.getSettings === 'function' ? this.store.getSettings() || {} : {};
        const apiKey = typeof this.store.getApiKey === 'function' ? this.store.getApiKey() : '';
        return {
          apiKey: typeof apiKey === 'string' ? apiKey.trim() : '',
          apiBase: settings.apiBase,
          model: settings.deepseekModel
        };
      }
      if (this.getConfig) {
        const c = this.getConfig() || {};
        const s = c.settings && typeof c.settings === 'object' ? c.settings : c;
        return {
          apiKey: typeof c.apiKey === 'string' ? c.apiKey.trim() : '',
          apiBase: s.apiBase || s.baseUrl,
          model: s.deepseekModel || s.model
        };
      }
    } catch {
      return { apiKey: '', apiBase: undefined, model: undefined, configError: true };
    }
    return { apiKey: '', apiBase: undefined, model: undefined };
  }

  _sanitizeError(err, cfg) {
    let msg = String((err && err.message) || err || '未知错误');
    if (cfg && cfg.apiKey) msg = msg.split(cfg.apiKey).join('***');
    msg = msg
      .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer ***')
      .replace(/sk-[A-Za-z0-9_-]{6,}/g, 'sk-***')
      .replace(/\s+/g, ' ')
      .trim();
    if (!msg) msg = '未知错误';
    return msg.length > 200 ? msg.slice(0, 200) + '…' : msg;
  }

  async _callModel(system, user, options = {}) {
    const cfg = this._resolveConfig();
    if (!cfg.apiKey) {
      return { ok: false, error: cfg.configError ? '读取设置失败' : '未配置 DeepSeek API Key', noKey: true };
    }
    let client;
    try {
      if (this.clientFactory) {
        client = await this.clientFactory({
          apiKey: cfg.apiKey,
          apiBase: cfg.apiBase,
          model: cfg.model,
          timeoutMs: this.timeoutMs
        });
      } else {
        client = new DeepSeekClient({
          apiKey: cfg.apiKey,
          baseUrl: cfg.apiBase,
          model: cfg.model,
          timeoutMs: this.timeoutMs
        });
      }
    } catch (err) {
      return { ok: false, error: this._sanitizeError(err, cfg) };
    }
    if (!client || typeof client.chatJSON !== 'function') {
      return { ok: false, error: 'DeepSeek 客户端不可用' };
    }
    try {
      const data = await client.chatJSON({
        system,
        user,
        maxTokens: options.maxTokens,
        temperature: options.temperature
      });
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return { ok: false, error: 'DeepSeek 返回内容不符合格式要求' };
      }
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: this._sanitizeError(err, cfg) };
    }
  }

  // ------------------------------------------------------------------ 本地反应

  _localGreeting(p) {
    const lines = p.opening ? greetingCandidates(p) : REACTION_LINES.greeting[p.form];
    if (!Array.isArray(lines) || !lines.length) return '';
    const n = lines.length;
    let r = Number(this.random());
    if (!Number.isFinite(r)) r = 0;
    r = Math.min(Math.max(r, 0), 0.999999999);
    // 随机源 + 轮转游标：即使随机源恒定，也会在候选间依次轮换；再跳过上一句/最近说过的句子
    const idx = (Math.floor(r * n) + this._greetingCursor) % n;
    const excluded = new Set(p.recentLines.slice());
    if (this._lastGreetingLine) excluded.add(this._lastGreetingLine);
    let line = lines[idx];
    for (let k = 1; k <= n; k++) {
      if (!excluded.has(line)) break;
      line = lines[(idx + k) % n];
    }
    this._greetingCursor = (this._greetingCursor + 1) % 1000000;
    this._lastGreetingLine = line;
    return line;
  }

  _localReaction(p) {
    const form = p.form;
    const recent = p.recentLines;
    const seed = [p.event, p.moveNumber, p.quality || '', p.form, p.result ? p.result.winner : '', p.undoRequestsLeft, recent.join('|')].join('|');
    const choose = (key) => pickLine(REACTION_LINES[key][form], recent, seed + key);
    const winner = p.result ? p.result.winner : null;

    if (p.event === 'greeting') {
      return { emotion: 'welcome', line: this._localGreeting(p), wantsUndo: false };
    }
    if (p.event === 'player_good') {
      const capLines = playerCaptureLines(p);
      if (capLines) {
        return { emotion: 'surprised', line: pickLine(capLines, recent, seed + 'playerCapture'), wantsUndo: false };
      }
      return { emotion: 'surprised', line: choose('playerGood'), wantsUndo: false };
    }
    if (p.event === 'player_blunder') {
      if (this._noTease) return { emotion: 'thinking', line: choose('playerBlunderNoTease'), wantsUndo: false };
      const key = p.quality === 'blunder' ? 'playerBlunderBlunder' : 'playerBlunderMild';
      return { emotion: 'smirk', line: choose(key), wantsUndo: false };
    }
    if (p.event === 'ai_good') {
      const capLines = aiCaptureLines(p);
      if (capLines) {
        return { emotion: 'happy', line: pickLine(capLines, recent, seed + 'aiCapture'), wantsUndo: false };
      }
      return { emotion: 'happy', line: choose('aiGood'), wantsUndo: false };
    }
    if (p.event === 'ai_blunder') {
      const wantsUndo = p.eligible && this._fallbackWantsUndo(p);
      if (wantsUndo) return { emotion: 'coquettish', line: choose('aiBlunderAsk'), wantsUndo: true };
      return { emotion: 'surprised', line: choose('aiBlunderNoAsk'), wantsUndo: false };
    }
    if (p.event === 'player_pass') {
      return { emotion: 'thinking', line: choose('playerPass'), wantsUndo: false };
    }
    if (p.event === 'idle_nudge') {
      const byForm = IDLE_NUDGE_LINES[form] || IDLE_NUDGE_LINES.q;
      const lines =
        (byForm[p.difficulty] && byForm[p.difficulty].length ? byForm[p.difficulty] : null) ||
        IDLE_NUDGE_LINES.q.relaxed;
      return {
        emotion: form === 'mature' ? 'thinking' : 'coquettish',
        line: pickLine(lines, recent, seed + 'idleNudge'),
        wantsUndo: false
      };
    }
    if (
      p.event === 'ai_resign_request' ||
      p.event === 'ai_count_request' ||
      p.event === 'count_agree' ||
      p.event === 'count_refuse'
    ) {
      const emotionMap = {
        ai_resign_request: form === 'mature' ? 'thinking' : 'pout',
        ai_count_request: form === 'mature' ? 'thinking' : 'happy',
        count_agree: form === 'mature' ? 'thinking' : 'happy',
        count_refuse: form === 'mature' ? 'thinking' : 'pout'
      };
      const lines = eventLocalLines(p.event, form, p.difficulty);
      const cursorKey = p.event + '|' + form + '|' + p.difficulty;
      const cursor = this._eventCursors[cursorKey] || 0;
      const rotated = lines.length ? lines.slice(cursor % lines.length).concat(lines.slice(0, cursor % lines.length)) : lines;
      this._eventCursors[cursorKey] = (cursor + 1) % 100000;
      return {
        emotion: emotionMap[p.event],
        line: pickLine(rotated, recent, seed + p.event),
        wantsUndo: false
      };
    }
    // game_end
    if (winner === 'player') {
      const resign = p.result && typeof p.result.reason === 'string' && /resign|认输|投降/i.test(p.result.reason);
      return { emotion: 'pout', line: choose(resign ? 'gameEndResignPlayerWin' : 'gameEndPlayerWin'), wantsUndo: false };
    }
    if (winner === 'ai') {
      const resign = p.result && typeof p.result.reason === 'string' && /resign|认输|投降/i.test(p.result.reason);
      return { emotion: 'happy', line: choose(resign ? 'gameEndResignAiWin' : 'gameEndAiWin'), wantsUndo: false };
    }
    if (winner === 'draw') return { emotion: 'thinking', line: choose('gameEndDraw'), wantsUndo: false };
    return { emotion: 'thinking', line: choose('gameEndUnknown'), wantsUndo: false };
  }

  _fallbackWantsUndo(p) {
    if (!p.eligible) return false;
    if (p.quality === 'blunder') return true;
    if (p.quality === 'good') return false;
    const h = hashString('ai-undo|' + p.moveNumber + '|' + p.undoRequestsLeft);
    return h % 3 !== 0;
  }

  /**
   * reaction(payload) → {ok:true, source, emotion, line, wantsUndo, error?}
   */
  async reaction(payload) {
    let p;
    try {
      p = normalizeReactionPayload(payload);
    } catch {
      p = normalizeReactionPayload({});
    }
    try {
      if (p.event === 'greeting' || p.event === 'game_end') this._noTease = false;
      const noTease = this._noTease;
      const previousGreeting = this._lastGreetingLine;
      const local = this._localReaction(p);

      const system = buildReactionSystemPrompt(p, p.eligible, noTease);
      const promptPayload =
        p.event === 'greeting' && previousGreeting && !p.recentLines.includes(previousGreeting)
          ? { ...p, recentLines: [...p.recentLines, previousGreeting] }
          : p;
      const user = buildReactionUserPrompt(promptPayload, p.eligible, noTease);
      const call = await this._callModel(system, user, {
        maxTokens: p.event === 'idle_nudge' ? 260 : 180,
        temperature: p.form === 'q' ? 0.95 : 0.85
      });

      if (!call.ok) {
        return {
          ok: true,
          source: 'fallback',
          emotion: local.emotion,
          line: local.line,
          wantsUndo: local.wantsUndo,
          error: call.error
        };
      }

      const data = call.data;
      const emotion = typeof data.emotion === 'string' ? data.emotion.trim().toLowerCase() : '';
      const line = cleanLine(data.line, 60);
      if (!EMOTION_SET.has(emotion) || !line) {
        return {
          ok: true,
          source: 'fallback',
          emotion: local.emotion,
          line: local.line,
          wantsUndo: local.wantsUndo,
          error: 'DeepSeek 返回内容不符合格式要求'
        };
      }

      // game_end 台词必须与胜负一致
      if (p.event === 'game_end' && p.result && !reactionLineMatchesWinner(line, p.result.winner)) {
        return {
          ok: true,
          source: 'fallback',
          emotion: local.emotion,
          line: local.line,
          wantsUndo: local.wantsUndo,
          error: '模型台词与胜负不符，已使用本地台词'
        };
      }

      // 玩家要求本局不嘲弄：不接受偷笑情绪
      if (noTease && p.event === 'player_blunder' && emotion === 'smirk') {
        return {
          ok: true,
          source: 'fallback',
          emotion: local.emotion,
          line: local.line,
          wantsUndo: false,
          error: '玩家要求本局不要嘲弄，已使用本地台词'
        };
      }

      // 玩家没有在本次 reaction 里说话：模型不得凭空声称被玩家夸过/玩家说过什么，也不得索要夸奖。
      if (PRAISE_REQUEST_RE.test(line) || FABRICATED_PRAISE_RE.test(line) || FABRICATED_PLAYER_SPEECH_RE.test(line)) {
        return {
          ok: true,
          source: 'fallback',
          emotion: local.emotion,
          line: local.line,
          wantsUndo: local.wantsUndo,
          error: '模型台词凭空声称玩家夸过或说过什么（或索要夸奖），已使用本地台词'
        };
      }

      const wantsUndo = p.event !== 'idle_nudge' && p.eligible ? data.wantsUndo === true : false;
      if (p.event === 'greeting') this._lastGreetingLine = line;
      return {
        ok: true,
        source: 'deepseek',
        emotion,
        line,
        wantsUndo
      };
    } catch (err) {
      const local = this._localReaction(p);
      return {
        ok: true,
        source: 'fallback',
        emotion: local.emotion,
        line: local.line,
        wantsUndo: local.wantsUndo,
        error: this._sanitizeError(err, this._resolveConfig())
      };
    }
  }

  // ------------------------------------------------------------------ 本地聊天

  _pickChatLine(key, p, intent, recent) {
    const form = p.form;
    const lines = (LINES[key] && LINES[key][form]) || [];
    const seed = [key, p.message, p.moveNumber, p.pending || '', p.chatHistory.length, intent ? intent.text : ''].join('|');
    return pickLine(lines, recent, seed);
  }

  _pickThreatReply(p, intent, recent) {
    const seed = ['threat', p.message, p.moveNumber, p.pending || '', p.chatHistory.length, intent ? intent.text : ''].join('|');
    const all = threatCandidates(p, intent);
    // 有 position 上下文（最近提子/最后一手/气紧的棋块）时，优先用结合盘面的那句，而不是泛泛回嘴。
    const pool =
      all.priority && all.priority.length
        ? all.priority
        : all.contextual && all.contextual.length
          ? all.contextual
          : all;
    return pickLine(pool, recent, seed);
  }

  _localLessonChat(p) {
    const L = p.lesson;
    const fixed = Lessons.localTutorReply({
      message: p.message,
      courseId: L.courseId,
      stepIndex: L.stepIndex,
      phase: L.phase
    });
    const emotion = fixed && EMOTION_SET.has(fixed.emotion) ? fixed.emotion : 'thinking';
    const reply = fixed && typeof fixed.reply === 'string' && fixed.reply.trim() ? fixed.reply.trim() : '我们先看棋盘上的提示，一步一步来。';
    return { emotion, reply, decision: 'none' };
  }

  _localChat(p, intent) {
    const recent = p.chatHistory
      .filter((c) => c.role === 'ai')
      .slice(-8)
      .map((c) => c.text);
    const pick = (key) => this._pickChatLine(key, p, intent, recent);

    if (!p.message) {
      if (p.pending === 'player_request') {
        return { emotion: 'coquettish', reply: pick('holdPlayerRequest'), decision: 'hold_player_request' };
      }
      if (p.pending === 'ai_request') {
        return { emotion: 'thinking', reply: pick('aiRequestHoldChat'), decision: 'none' };
      }
      return { emotion: 'thinking', reply: pick('default'), decision: 'none' };
    }

    if (p.pending === 'ai_request') {
      if (intent.clearAcceptAi) {
        return { emotion: 'happy', reply: pick('acceptAiUndo'), decision: 'accept_ai_undo' };
      }
      if (intent.clearDeclineAi) {
        return { emotion: 'pout', reply: pick('declineAiUndo'), decision: 'decline_ai_undo' };
      }
      if (intent.threat) {
        return { emotion: p.form === 'q' ? 'coquettish' : 'pout', reply: this._pickThreatReply(p, intent, recent), decision: 'none' };
      }
      return { emotion: 'coquettish', reply: pick('aiRequestHoldChat'), decision: 'none' };
    }

    if (p.pending === 'player_request') {
      if (intent.cancel) {
        return { emotion: 'pout', reply: pick(p.result ? 'cannotUndoGameOver' : 'declinePlayerUndo'), decision: 'decline_player_undo' };
      }
      if (!p.canPlayerUndo) {
        return {
          emotion: 'pout',
          reply: pick(p.result ? 'cannotUndoGameOver' : 'cannotUndo'),
          decision: 'decline_player_undo'
        };
      }
      if (intent.rude) {
        return { emotion: 'pout', reply: pick('declinePlayerUndoRude'), decision: 'decline_player_undo' };
      }
      if (intent.acceptPlayer || intent.compliment || intent.bribe || intent.polite) {
        return { emotion: 'happy', reply: pick('acceptPlayerUndo'), decision: 'accept_player_undo' };
      }
      if (intent.threat) {
        return { emotion: p.form === 'q' ? 'coquettish' : 'pout', reply: this._pickThreatReply(p, intent, recent), decision: 'hold_player_request' };
      }
      return { emotion: 'coquettish', reply: pick('holdPlayerRequest'), decision: 'hold_player_request' };
    }

    // pending === null
    if (intent.asksUndo) {
      if (!p.canPlayerUndo) {
        return {
          emotion: 'pout',
          reply: pick(p.result ? 'cannotUndoGameOver' : 'cannotUndo'),
          decision: 'none'
        };
      }
      if (intent.rude && !intent.compliment) {
        return { emotion: 'pout', reply: pick('declinePlayerUndoRude'), decision: 'decline_player_undo' };
      }
      if ((intent.compliment && (intent.polite || intent.bribe || intent.acceptShort)) || intent.bribe) {
        return { emotion: 'happy', reply: pick('acceptPlayerUndo'), decision: 'accept_player_undo' };
      }
      return { emotion: 'coquettish', reply: pick('holdPlayerRequest'), decision: 'hold_player_request' };
    }

    // 普通聊天
    if (intent.threat) {
      return { emotion: p.form === 'q' ? 'coquettish' : 'pout', reply: this._pickThreatReply(p, intent, recent), decision: 'none' };
    }
    if (intent.stopTeasing) return { emotion: 'happy', reply: pick('stopTeasing'), decision: 'none' };
    if (intent.apology) return { emotion: 'coquettish', reply: pick('apology'), decision: 'none' };
    if (intent.food) return { emotion: 'happy', reply: pick('food'), decision: 'none' };
    if (intent.askPraise) return { emotion: 'smirk', reply: pick('askPraise'), decision: 'none' };
    if (intent.accuse) return { emotion: 'coquettish', reply: pick('accuse'), decision: 'none' };
    if (intent.rude) return { emotion: 'pout', reply: pick('rude'), decision: 'none' };
    if (intent.compliment) return { emotion: 'happy', reply: pick('praise'), decision: 'none' };
    if (intent.thanks) return { emotion: 'happy', reply: pick('thanks'), decision: 'none' };
    if (intent.askIdentity) return { emotion: 'happy', reply: pick('identity'), decision: 'none' };
    if (intent.askPlay) return { emotion: 'happy', reply: pick('askPlay'), decision: 'none' };
    if (intent.greeting) return { emotion: 'welcome', reply: pick('greeting'), decision: 'none' };
    if (intent.askEvaluation) return { emotion: 'thinking', reply: pick('evaluation'), decision: 'none' };
    if (intent.cancel) return { emotion: 'happy', reply: pick('cancelAck'), decision: 'none' };
    return { emotion: 'thinking', reply: pick('default'), decision: 'none' };
  }

  // ------------------------------------------------------------------ chat

  /**
   * chat(payload) → {ok:true, source, emotion, reply, decision, error?}
   */
  async chat(payload) {
    let p;
    try {
      p = normalizeChatPayload(payload);
    } catch {
      p = normalizeChatPayload({});
    }
    try {
      const intent = analyzePlayerMessage(p.message);
      if (p.result) this._noTease = false;
      if (intent.stopTeasing) this._noTease = true;
      const noTease = this._noTease;
      const local = p.lesson ? this._localLessonChat(p) : this._localChat(p, intent);

      // 空消息不请求模型
      if (!p.message) {
        return { ok: true, source: 'fallback', emotion: local.emotion, reply: local.reply, decision: local.decision };
      }

      const system = p.lesson ? buildLessonChatSystemPrompt(p, noTease) : buildChatSystemPrompt(p, noTease);
      const user = p.lesson ? buildLessonChatUserPrompt(p) : buildChatUserPrompt(p, noTease);
      const call = await this._callModel(system, user, {
        maxTokens: 260,
        temperature: p.form === 'q' ? 0.95 : 0.85
      });

      if (!call.ok) {
        return {
          ok: true,
          source: 'fallback',
          emotion: local.emotion,
          reply: local.reply,
          decision: local.decision,
          error: call.error
        };
      }

      const data = call.data;
      const rawEmotion = typeof data.emotion === 'string' ? data.emotion.trim().toLowerCase() : '';
      const rawDecision = typeof data.decision === 'string' ? data.decision.trim() : '';
      const reply = cleanLine(data.reply, 120);
      if (!EMOTION_SET.has(rawEmotion) || !reply || !DECISION_SET.has(rawDecision)) {
        return {
          ok: true,
          source: 'fallback',
          emotion: local.emotion,
          reply: local.reply,
          decision: local.decision,
          error: 'DeepSeek 返回内容不符合格式要求'
        };
      }

      if (p.lesson) {
        if (/(请客|布丁|奶茶|甜点|零食|吃饭|夜宵|宵夜|走不动路)/.test(reply)) {
          return {
            ok: true,
            source: 'fallback',
            emotion: local.emotion,
            reply: local.reply,
            decision: 'none',
            error: '教学模式回复跑题，已使用本地固定话术'
          };
        }
        return {
          ok: true,
          source: 'deepseek',
          emotion: rawEmotion,
          reply,
          decision: 'none'
        };
      }

      // 玩家最新一句在放话要吃/提大肥鱼的子：模型不得无视威胁去反问“你打算下哪里”。
      if (intent.threat && /你打算下(?:哪里|哪儿)|下一手要下(?:哪里|哪儿)/.test(reply)) {
        return {
          ok: true,
          source: 'fallback',
          emotion: local.emotion,
          reply: local.reply,
          decision: local.decision,
          error: '模型没有回应玩家的威胁，已使用本地台词'
        };
      }
      // 玩家在说吃子/打吃，模型不得把“被吃”误解成吃饭、请客或零食。
      if (intent.threat && /(请客|布丁|奶茶|甜点|零食|好吃|吃货|吃饭|夜宵|宵夜|走不动路|下完(?:这盘|这局).{0,4}吃|请我吃|吃一顿)/.test(reply)) {
        return {
          ok: true,
          source: 'fallback',
          emotion: local.emotion,
          reply: local.reply,
          decision: local.decision,
          error: '模型把吃子威胁误解成吃东西，已使用本地台词'
        };
      }
      // 玩家没有夸她时，模型不得凭空说“你夸我/被你夸”。
      if (!intent.compliment && !/夸/.test(p.message) && FABRICATED_PRAISE_RE.test(reply)) {
        return {
          ok: true,
          source: 'fallback',
          emotion: local.emotion,
          reply: local.reply,
          decision: local.decision,
          error: '模型台词凭空声称玩家夸过自己，已使用本地台词'
        };
      }

      const enforced = enforceDecision(rawDecision, p, intent, local.decision);
      if (!enforced.changed) {
        return {
          ok: true,
          source: 'deepseek',
          emotion: rawEmotion,
          reply,
          decision: rawDecision
        };
      }
      // decision 被状态机改写：使用本地台词，避免“说一套做一套”
      return {
        ok: true,
        source: 'deepseek',
        emotion: local.emotion,
        reply: local.reply,
        decision: enforced.decision,
        error: '模型给出的 decision 与当前状态不符，已按状态机校正'
      };
    } catch (err) {
      const p2 = normalizeChatPayload(payload);
      const intent = analyzePlayerMessage(p2.message);
      const local = p2.lesson ? this._localLessonChat(p2) : this._localChat(p2, intent);
      return {
        ok: true,
        source: 'fallback',
        emotion: local.emotion,
        reply: local.reply,
        decision: local.decision,
        error: this._sanitizeError(err, this._resolveConfig())
      };
    }
  }
}

DialogueService.EMOTIONS = EMOTIONS;
DialogueService.DECISIONS = DECISIONS;
DialogueService.DEFAULT_TIMEOUT_MS = DEFAULT_TIMEOUT_MS;

module.exports = {
  DialogueService,
  EMOTIONS,
  DECISIONS,
  GO_KNOWLEDGE,
  DIFFICULTIES,
  analyzePlayerMessage,
  enforceDecision,
  reactionLineMatchesWinner,
  describeOpening
};
