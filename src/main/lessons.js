/*!
 * 大肥鱼GO — 围棋教学脚本与真正的本地固定话术（UMD）
 * Node/主进程: const lessons = require('./lessons');
 * 渲染进程: <script src="../main/lessons.js"> → window.DafeiyuLessons
 *
 * 设计成可扩展的“课程 → 步骤 → 棋盘局面 / 自动落子 / 互动动作 / 固定台词”数据。
 * 新增课程时只需要往 COURSES 里加一项；互动类型支持 identify（点出目标点）与
 * play（在棋盘上落子，可校验提子或气数），并预留 action.targets / expectCaptureAt /
 * expectLibertiesAt / minLiberties 等字段给后续课程使用。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module && module.exports) {
    module.exports = factory();
  } else {
    root.DafeiyuLessons = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CONCEPT_LINES = {
    liberties: '气就是棋子上下左右相邻的空点。中间的子最多四口气，边上三口，角上两口；没气就会被提掉。',
    escape: '被三颗子围住只剩一口气叫「打吃」，要赶紧从唯一的气长出去逃跑，让自己多出几口气。',
    capture: '收掉对方最后一口气，对方棋子就没气了，要从棋盘上拿走，这叫「吃子」或「提子」。',
    forbidden: '落子后自己一口气也没有、又不能先提掉对方的点，就是「禁入点」，规则不允许下在那里。',
    territory: '用棋子围住并守住的空点就是「地盘」。不用把空点填满，只要对方进不来，就算你的地盘。',
  };

  function ringStones(color, xs, ys) {
    var out = [];
    for (var yi = 0; yi < ys.length; yi++) {
      for (var xi = 0; xi < xs.length; xi++) {
        if (xs[xi] === 4 && ys[yi] === 4) continue;
        out.push({ color: color, x: xs[xi], y: ys[yi] });
      }
    }
    return out;
  }

  var COURSES = [
    {
      id: 'go-basics',
      title: '围棋规则',
      summary: '从气开始，认识数气、被包围时逃跑、吃子、禁入点和围地盘。',
      intro: '这一课我们只学最基础的围棋规则：气、逃跑、吃子、禁入点和围地盘。跟着棋盘上的提示一步步来。',
      tutorFallback: '我在呢，我们正在上「围棋规则」这一课。先看棋盘上的提示，有哪里不懂就问我。',
      offTopic: '我们先专心把「围棋规则」这一课学完吧。眼前这一步：',
      steps: [
        {
          id: 'liberties',
          title: '气',
          setup: [],
          autoMoves: [{ color: 'W', x: 4, y: 4 }],
          userColor: 'B',
          teach: [
            '我先在棋盘中间放一颗白子。棋子上下左右相连的空点，就是它的「气」。',
            '你来找找看：点一下这颗白子的一口气。',
          ],
          question: '点一下白子的一口气',
          action: { type: 'identify', targets: [[4, 3], [3, 4], [5, 4], [4, 5]] },
          correct: [
            '对！这就是一口气。只要还有气，棋子就能留在棋盘上。',
            '边上的子只有三口气，角上的子只有两口气，数的时候别算漏了。',
          ],
          wrong: ['不对哦，那里不是这颗白子的气。我们退回刚才的位置，再看一遍。'],
          explain: CONCEPT_LINES.liberties,
          tutorFallback: '先看棋盘上的白子：点它上下左右任意一个相邻的空点。',
        },
        {
          id: 'count-liberties',
          title: '数气',
          setup: [
            { color: 'W', x: 4, y: 4 },
            { color: 'B', x: 3, y: 4 },
            { color: 'B', x: 5, y: 4 },
          ],
          userColor: 'B',
          teach: [
            '现在白子的左右两边被黑子堵住了，只剩上下两个空点。',
            '再数一数：它还有几口气？点一下剩下的任意一口气。',
          ],
          question: '点一下白子剩下的气',
          action: { type: 'identify', targets: [[4, 3], [4, 5]] },
          correct: [
            '没错，它还有两口气。数气的时候，被堵住的方向不能算。',
            '如果两块棋连在一起，就要把整块棋的气一起数。',
          ],
          wrong: ['那里已经被占了，不是气。退回上一步，再数一遍。'],
          explain: '白子在中间，左右被黑子堵住，上下(4,3)和(4,5)仍是空点，所以还有两口气。',
          tutorFallback: '看白子的正上方和正下方，这两个空点都是它的气，点其中一个。',
        },
        {
          id: 'escape',
          title: '被包围时逃跑',
          setup: [
            { color: 'B', x: 4, y: 4 },
            { color: 'W', x: 3, y: 4 },
            { color: 'W', x: 5, y: 4 },
            { color: 'W', x: 4, y: 3 },
          ],
          userColor: 'B',
          teach: [
            '看中间这颗黑子：三面被白子堵住，只剩下方一口气，这叫「打吃」。',
            '黑棋只剩一口气了，快点在下方那口气长出去，逃跑！',
          ],
          question: '在唯一的气上落子，救出黑子',
          action: { type: 'play', targets: [[4, 5]], expectLibertiesAt: [[4, 4]], minLiberties: 2 },
          correct: [
            '对！黑子长长了一颗，气也变多了——这就是逃跑。',
            '被三颗子围住只剩一口气时，要赶紧从那口气长出去。',
          ],
          wrong: ['这样逃不出去，黑子还是只剩一口气。退回上一步，再找唯一的那口气。'],
          explain: CONCEPT_LINES.escape,
          tutorFallback: '黑子只剩正下方一口气，点它正下方的空点落子，连成两颗就能逃跑。',
        },
        {
          id: 'capture',
          title: '吃子',
          setup: [
            { color: 'W', x: 4, y: 4 },
            { color: 'B', x: 3, y: 4 },
            { color: 'B', x: 5, y: 4 },
            { color: 'B', x: 4, y: 3 },
          ],
          userColor: 'B',
          teach: [
            '现在轮到白子被围：它三面都是黑子，只剩下方一口气。',
            '黑棋下在它最后一口气上，就能把白子提掉。点一下试试。',
          ],
          question: '下在最后一口气，吃掉白子',
          action: { type: 'play', targets: [[4, 5]], expectCaptureAt: [[4, 4]] },
          correct: [
            '提掉啦！对方棋子一口气都没了，就要从棋盘上拿走，这叫「吃子」。',
            '记住：先数清对方的气，再收掉最后一口气。',
          ],
          wrong: ['这一手没有提到白子。退回上一步，找一找白子最后一口气在哪里。'],
          explain: CONCEPT_LINES.capture,
          tutorFallback: '白子只剩正下方一口气，点它最后一口气的位置落子。',
        },
        {
          id: 'forbidden',
          title: '禁入点',
          setup: [
            { color: 'W', x: 4, y: 3 },
            { color: 'W', x: 3, y: 4 },
            { color: 'W', x: 5, y: 4 },
            { color: 'W', x: 4, y: 5 },
          ],
          userColor: 'B',
          teach: [
            '四个相邻点都被白子占住，黑子下进去会立刻没气，又不能提掉白子，这样的点叫「禁入点」。',
            '请在棋盘上点出这个不能下的禁入点。',
          ],
          question: '点出棋盘上的禁入点',
          action: { type: 'identify', targets: [[4, 4]] },
          correct: [
            '对，就是这里。落子后自己一口气都没有，所以是禁入点。',
            '如果落子能先提掉对方的子，就不是禁入点。',
          ],
          wrong: ['那里不是禁入点。退回上一步，看看哪个空点四周都被白子堵住。'],
          explain: CONCEPT_LINES.forbidden,
          tutorFallback: '看四颗白子中间的那个空点，黑子下进去会没气，那里就是禁入点。',
        },
        {
          id: 'territory',
          title: '围地盘',
          setup: ringStones('B', [3, 4, 5], [3, 4, 5]),
          userColor: 'B',
          teach: [
            '黑棋用棋子把中间的空点四周围住了，白棋又下不进来。',
            '这块被黑棋围住的空点就是黑棋的「地盘」。点一下它。',
          ],
          question: '点一下黑棋围住的地盘',
          action: { type: 'identify', targets: [[4, 4]] },
          correct: [
            '对，这里就是黑棋围住的地盘。围住的空点越多，地盘越大。',
            '不用把空点全部填满，只要围住并守得住，就算你的地盘。',
          ],
          wrong: ['那里不是黑棋围住的空点。退回上一步，看看黑棋圈子中间的位置。'],
          explain: CONCEPT_LINES.territory,
          tutorFallback: '看黑棋围成的一圈，圈中间那个空点就是黑棋的地盘。',
        },
        {
          id: 'summary',
          title: '本课小结',
          setup: [],
          userColor: 'B',
          teach: [
            '这一课记住几件事：棋子相邻的空点是「气」；只剩一口气叫「打吃」；被三子围住只剩一口气时要从那口气长出去「逃跑」。',
            '收掉对方最后一口气就能「吃子」；落子后自己没气又不能提子的点是「禁入点」；用棋子围住并守住的空点就是「围地盘」。',
            '有哪里想再听一遍，可以直接问我；准备好了就点「完成课程」。',
          ],
          question: '',
          action: null,
          correct: [],
          wrong: [],
          explain: '本课学了气、数气、被包围时逃跑、吃子、禁入点、围地盘。',
          tutorFallback: '这一课讲的是气和基础规则。想复习哪一段，直接问我“气”“逃跑”“吃子”“禁入点”或“围地盘”。',
        },
      ],
    },
  ];

  function getCourse(id) {
    for (var i = 0; i < COURSES.length; i++) if (COURSES[i].id === id) return COURSES[i];
    return null;
  }

  function getStep(course, index) {
    if (!course || !Array.isArray(course.steps) || index < 0 || index >= course.steps.length) return null;
    return course.steps[index];
  }

  function listCourses() {
    return COURSES.map(function (c) {
      return { id: c.id, title: c.title, summary: c.summary, stepCount: c.steps.length };
    });
  }

  /** 给对话 payload 用的当前教学上下文（纯数据、可序列化）。 */
  function getLessonContext(courseId, stepIndex, phase) {
    var course = getCourse(courseId) || COURSES[0];
    if (!course) return null;
    var idx = Math.max(0, Math.min(course.steps.length - 1, Number(stepIndex) || 0));
    var step = course.steps[idx];
    return {
      mode: true,
      courseId: course.id,
      courseTitle: course.title,
      courseSummary: course.summary,
      stepId: step.id,
      stepTitle: step.title,
      stepIndex: idx,
      stepCount: course.steps.length,
      phase: phase === 'done' || phase === 'await' ? phase : (phase === 'intro' ? 'intro' : 'await'),
      question: step.question || '',
      explain: step.explain || course.summary,
    };
  }

  /**
   * 未接入 DeepSeek（或调用失败）时的固定教学话术：只使用本文件内的固定句子与当前步骤提示，
   * 不做开放式闲聊。输入 {message, courseId, stepIndex, phase}，返回 {emotion, reply}。
   */
  function localTutorReply(input) {
    var p = input && typeof input === 'object' ? input : {};
    var course = getCourse(p.courseId) || COURSES[0];
    if (!course) return { emotion: 'thinking', reply: '我们先把这一课学完吧。' };
    var idx = Math.max(0, Math.min(course.steps.length - 1, Number(p.stepIndex) || 0));
    var step = getStep(course, idx) || course.steps[0];
    var text = String(p.message || '').replace(/\s+/g, '');
    var ask = /再讲|没听懂|听不懂|不懂|重新|再说|为什么|啥意思|什么意思|怎么回事|怎么理解/.test(text);
    var where = /点哪里|点哪儿|下哪里|下哪儿|怎么下|答案|提示|怎么做|怎么点|哪口气/.test(text);
    var thanks = /谢谢|懂了|明白了|知道了|好的|好呀|ok/i.test(text);
    var hello = /^(你好|嗨|在吗|老师|大肥鱼|你是谁|你叫什么)/.test(text);
    var offTopic = /天气|吃什么|吃饭|晚饭|午饭|零食|布丁|奶茶|请客|游戏|电影|唱歌|无聊|累|困/.test(text);

    // 明确问到某个概念时优先给出该概念的固定解释。
    if (/禁入/.test(text)) return { emotion: 'thinking', reply: CONCEPT_LINES.forbidden };
    if (/逃跑|打吃|被围|长出去|只剩一口/.test(text)) return { emotion: 'thinking', reply: CONCEPT_LINES.escape };
    if (/吃子|提子|提掉|吃对方|吃掉/.test(text)) return { emotion: 'thinking', reply: CONCEPT_LINES.capture };
    if (/围地|地盘|目数|围住/.test(text)) return { emotion: 'thinking', reply: CONCEPT_LINES.territory };
    if (/数气|几口气|气/.test(text)) {
      return { emotion: 'thinking', reply: step.id === 'count-liberties' ? step.explain : CONCEPT_LINES.liberties };
    }
    if (offTopic) {
      return { emotion: 'pout', reply: course.offTopic + (step.question || step.title) + '。' };
    }
    if (ask) {
      var explain = step.explain || course.summary;
      if (where || (p.phase === 'await' && step.tutorFallback)) {
        return { emotion: 'thinking', reply: explain.length > 54 ? step.tutorFallback || explain : explain + ' ' + (step.tutorFallback || '') };
      }
      return { emotion: 'thinking', reply: explain };
    }
    if (where) {
      if (p.phase === 'await' && step.tutorFallback) return { emotion: 'thinking', reply: step.tutorFallback };
      return { emotion: 'thinking', reply: '先把眼前这一步看完，再点「下一步」。' };
    }
    if (thanks) {
      if (p.phase === 'await' && step.action) {
        return { emotion: 'happy', reply: '嗯，懂了就照棋盘上的提示试一试；点对了我们就继续。' };
      }
      return { emotion: 'happy', reply: '好，那我们继续。' };
    }
    if (hello) {
      return { emotion: 'happy', reply: '我在呢，我们正在上「' + course.title + '」这一课。先看棋盘上的提示，有不懂的就问我。' };
    }
    if (p.phase === 'await' && step.tutorFallback) {
      return { emotion: 'thinking', reply: step.tutorFallback };
    }
    if (p.phase === 'done') {
      return { emotion: 'happy', reply: '这一步做对啦，点「下一步」我们继续。' };
    }
    return { emotion: 'thinking', reply: course.tutorFallback };
  }

  return {
    courses: COURSES,
    conceptLines: CONCEPT_LINES,
    listCourses: listCourses,
    getCourse: getCourse,
    getStep: getStep,
    getLessonContext: getLessonContext,
    localTutorReply: localTutorReply,
  };
});
