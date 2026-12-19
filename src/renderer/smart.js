'use strict';
window.mountSmart = function (s, ui, auto) {
  const $ = id => document.getElementById(id);
  const G = window.DafeiyuGoRules.GoGame;
  const grades = ['妙手','好手','正常','疑问手','失误','恶手','败着'];
  const side = c => c === 'B' ? '黑' : '白';
  const fmt = x => x.toFixed(1);
  const pct = x => fmt(x*100)+'%';
  const lead = d => (d < 0 ? '白' : '黑')+'+'+fmt(Math.abs(d));
  const task = (action,payload) => window.dafeiyu.review(action,payload);
  const options = arr => arr.map(x=>'<option>'+x+'</option>').join('');
  const box = document.createElement('section');
  box.id = 'smart';
  box.className = 'review-panel';
  document.querySelector('.study-review-scroll').prepend(box);
  box.innerHTML = `
    <div class="ink-row"><strong>智能复盘</strong>
    <select id="precision" aria-label="分析精度"><option value="quick">快速</option><option value="standard">标准</option><option value="deep">深度</option></select>
    <button id="global" class="seal">全局分析</button><button id="trial">试摆</button>
    <button id="coach">让大肥鱼讲解</button></div>
    <div id="sequence" hidden>
      <div id="line-info"></div>
      <div class="ink-row"><button id="rewind">后退</button><button id="run-pv">播放</button><button id="forward">前进</button><button id="pv-pass">停一手</button>
      <select id="branches" aria-label="选择变化"></select><button id="leave">回实战</button></div>
    </div>
    <div id="tutor" hidden><div id="quote" aria-live="polite"></div><form class="ink-row"><input id="ask" maxlength="300" placeholder="问我这手棋，或输入坐标试问…"><button>提问</button><button type="button" id="quiet">收起</button></form></div>
    <div id="work" hidden><div class="ink-row"><span id="progress"></span><button id="pause">暂停</button><button id="cancel">取消</button>
    <button id="report" class="seal" hidden>复盘报告</button></div>
    <progress id="bar"></progress>
    <div id="evaluations" hidden>
      <div class="ink-row"><button id="axis">黑胜率</button><button id="fold">收起曲线</button>
      <select id="filter" aria-label="评级筛选">${options(['全部棋步',...grades])}</select><button id="compare">实战对比</button></div>
      <div id="graph"><canvas id="trend" width="900" height="235"></canvas><span id="hover"></span></div>
      <div id="moves-list"></div>
    </div></div>
    <div id="notice" role="status"></div>`;
  const dialog = document.createElement('dialog');
  dialog.id='fish-report';
  box.append(dialog);
  let id, points=[], rows=[], mode='idle', disposed=false, inflight=false, score=false, session=0;
  let trial=null, timer, question=0;
  const set = (key,value) => $(key).textContent=value;
  const show = (key,value) => $(key).hidden=!value;
  const click = (key,fn) => $(key).onclick=fn;
  const notice = text=>set('notice',text);
  const precision=$('precision');
  try { precision.value=localStorage.getItem('fish.precision')||'quick'; } catch {}
  const current = () => !trial && points[s.viewIndex];
  const sorted = () => [...rows].sort((a,b)=>b.cost-a.cost);
  const turns = () => rows.filter(r=>r.flip || r.win>=15).sort((a,b)=>b.win-a.win);
  const gems = () => rows.filter(r=>['妙手','好手'].includes(r.label)).sort((a,b)=>b.gap-a.gap||a.cost-b.cost);
  function link(r) {
    return '<button data-jump="'+r.n+'" class="'+(s.viewIndex===r.n?'picked ':'')+'rank'+grades.indexOf(r.label)+'">'+r.n+' '+side(r.color)+' '+r.move+' · '+r.label+' · 损 '+fmt(r.loss)+' 目</button>';
  }
  function sync() {
    if (!rows.length) return;
    $('moves-list').innerHTML=rows.filter(r=>$('filter').selectedIndex===0 || r.label===$('filter').value).map(link).join('') || '本局暂无此类棋步';
    const selected=$('moves-list').querySelector('.picked');
    if(selected) $('moves-list').scrollTop=selected.offsetTop-$('moves-list').offsetTop;
    draw();
  }
  function update(message) {
    show('work',mode!=='idle');
    show('evaluations',rows.length>0);
    show('report',mode==='done');
    show('cancel',mode==='run'||mode==='pause');
    show('pause',mode==='run'||mode==='pause');
    set('pause',mode==='pause'?'继续':'暂停');
    set('progress',message+' '+rows.length+' / '+s.moves.length);
    $('bar').max=Math.max(1,s.moves.length);
    $('bar').value=rows.length;
    $('global').disabled=mode==='run'||mode==='pause'||mode==='load';
    precision.disabled=mode==='run'||mode==='pause';
    $('compare').disabled=!rows[s.viewIndex-1];
    if(mode!=='run'||rows.length<30||rows.length%5===0)sync();
  }
  function reset() {
    if(id) task('stop',{id});
    id=null; session++; question++; inflight=false;
    mode='idle'; rows=[]; points=[];
    update(''); notice(''); show('tutor',false);
  }
  async function open(start=false) {
    reset();
    if(!s.moves.length) {
      if(start) notice('先落子或导入一份棋谱。');
      ui.analyze();
      return;
    }
    const ticket=++session;
    id=crypto.randomUUID();
    mode='load'; update('读取棋谱');
    const record={boardSize:s.boardSize,komi:s.komi,initialStones:s.initialStones,moves:s.moves.map(m=>[m.color,m.move])};
    const data=await task('open',{id,precision:precision.value,record});
    if(disposed||ticket!==session)return;
    if(data.error){reset();notice(data.error);ui.analyze();return;}
    if(data.cached){
      points=data.points; rows=data.rows; mode='done'; update('已读缓存');
    }else if(start){ mode='run';update('分析中'); pump(); }
    else { mode='idle';update(''); }
    ui.analyze();
  }
  async function pump(){
    if(inflight||mode!=='run'||disposed)return;
    inflight=true;
    const ticket=session;
    const data=await task('step',{id});
    if(disposed||ticket!==session)return;
    inflight=false;
    if(data.error){ mode='pause';update('已中断');notice(data.error+'，可继续重试');return; }
    points.push(data.point);
    if(data.row)rows.push(data.row);
    if(!trial && s.viewIndex===points.length-1)ui.analyze();
    if(rows.length===s.moves.length){mode='done';update('完成');notice(data.warning||'');return;}
    update(mode==='run'?'分析中':'已暂停');
    setTimeout(pump,20);
  }
  click('global',()=>open(true));
  precision.onchange=()=>{try{localStorage.setItem('fish.precision',precision.value)}catch{} open()};
  click('cancel',()=>{reset();notice('已取消分析');ui.analyze()});
  click('pause',()=>{mode=mode==='pause'?'run':'pause';update(mode==='run'?'分析中':'已暂停');pump()});
  $('filter').onchange=sync;
  const canvas=$('trend'), ctx=canvas.getContext('2d');
  const x=i=>54+792*i/Math.max(1,points.length-1);
  const index=e=>Math.max(0,Math.min(rows.length,Math.round((e.offsetX*900/canvas.clientWidth-54)/792*rows.length)));
  function draw(){
    if(!rows.length)return;
    const range=score?Math.max(5,...points.map(p=>Math.ceil(Math.abs(p.d)))):1;
    const y=p=>112-91*(score?p.d/range:p.w*2-1);
    ctx.clearRect(0,0,900,235);
    ctx.font='20px serif';
    for(let i=0;i<3;i++){
      const v=21+i*91;
      ctx.fillStyle='#8a7255';ctx.fillText(String(score?(1-i)*range:100-i*50),0,v+6);
      ctx.fillStyle='#97784855';ctx.fillRect(54,v,792,2);
    }
    ctx.beginPath();points.forEach((p,i)=>ctx.lineTo(x(i),y(p)));
    ctx.lineWidth=4;ctx.strokeStyle='#244d51';ctx.stroke();
    ctx.lineTo(846,203);ctx.lineTo(54,203);ctx.closePath();ctx.fillStyle='#47807822';ctx.fill();
    for(const [list,c,radius] of [[turns(),'#ce8d28',7],[gems(),'#31815b',7],[sorted().filter(r=>r.cost>=2).slice(0,1),'#b53025',10]]){
      ctx.fillStyle=c;
      for(const r of list){ctx.beginPath();ctx.arc(x(r.n),y(r),radius,0,Math.PI*2);ctx.fill()}
    }
    if(s.viewIndex<=rows.length){ctx.fillStyle='#9c271c';ctx.fillRect(x(s.viewIndex)-2,4,4,214)}
    ctx.fillStyle='#694a33';ctx.textAlign='center';
    for(let i=0;i<=Math.min(4,rows.length);i++){const k=Math.round(rows.length*i/Math.min(4,rows.length));ctx.fillText(k+'',x(k),232)}
    ctx.textAlign='left';
    set('hover','黑方视角 · 金 转折   红 最大问题   绿 精彩 · 点击跳转');
  }
  canvas.onmousemove=e=>{
    const i=index(e),p=points[i],r=rows[i-1];
    if(p)set('hover',(i?i+' '+side(r.color)+r.move:'初始')+' · 黑胜 '+pct(p.w)+' · '+lead(p.d)+' 目'+(r?' · 损 '+fmt(r.loss)+' 目 / '+fmt(r.win)+' 百分点':''));
  };
  canvas.onmouseleave=draw;
  canvas.onclick=e=>ui.jump(index(e));
  click('axis',()=>{score=!score;set('axis',score?'黑目差':'黑胜率');draw()});
  click('fold',()=>{const hidden=$('graph').hidden;show('graph',hidden);set('fold',hidden?'收起曲线':'展开曲线')});
  box.addEventListener('click',e=>{
    if(e.target.dataset.jump){dialog.close();ui.jump(+e.target.dataset.jump)}
  });
  function report(){
    const result=s.reviewResult;
    const finish=result?.sgf || (result?.winner==='draw'?'和棋':result?.winner?side(result.winner)+'胜'+(result.reason==='resign'?'（认输）':result.reason==='capture'?'（吃子）':result.margin?' '+result.margin+' 目':''):'未记录终局结果');
    dialog.innerHTML='<button id="report-close">返回复盘 ×</button><h2>大肥鱼 · 棋局手记</h2><p id="summary"></p><div id="details"></div>';
    set('summary',s.name+' · '+s.boardSize+' 路 · 贴 '+s.komi+' 目 · '+rows.length+' 手 · '+finish+' · '+precision.selectedOptions[0].text);
    const content=$('details');
    const worst=sorted().filter(r=>r.cost>=2);
    for(const c of ['B','W']){
      const part=rows.filter(r=>r.color===c), rate=p=>pct(c==='B'?p.w:1-p.w);
      const stat=arr=>arr.length?'均损 '+fmt(arr.reduce((a,r)=>a+r.loss,0)/arr.length)+' 目 · 吻合 '+pct(arr.filter(r=>r.hit).length/arr.length):'无落子';
      const title=document.createElement('h3');
      title.textContent=side(c)+' · '+(c==='B'?s.blackName:s.whiteName)+'　'+rate(points[0])+' → '+rate(points.at(-1));
      content.append(title);
      const lines=document.createElement('div');
      lines.innerHTML=stat(part)+'<br>'+grades.map(g=>g+' '+part.filter(r=>r.label===g).length).join('　')+'<br>'+
        ['布局','中盘','官子'].map((name,i)=>name+'　'+stat(part.filter(r=>Math.floor((r.n-1)*3/rows.length)===i))).join('<br>');
      content.append(lines);
    }
    for(const [label,list] of [['最大失误 TOP 5',worst.slice(0,5)],['精彩落子 TOP 5',gems().slice(0,5)],['关键转折',turns()]]){
      content.insertAdjacentHTML('beforeend','<h3>'+label+'</h3>'+(list.map(link).join('')||'无符合条件的棋步'));
    }
    const r=worst[0];
    content.insertAdjacentHTML('beforeend','<h3>大肥鱼的建议</h3>'+(r?'先复盘第 '+r.n+' 手 '+r.move+'，这一手损失约 '+fmt(r.loss)+' 目。'+(r.best?'试着从 '+r.best+' 开始，比较后续应手。':'请重读附近的气。'):'本次搜索没有明显大损失。建议复看未吻合的落点，比较后续变化。')+
      '<p>胜率为首尾引擎预测。损失取行棋方落子前后正向下降，收益记零。吻合率按实战等于引擎首选的比例。阶段按总手数三等分，短局未必进入官子。评级综合目损、胜率下降、前两候选差距与接近候选数量。问题手按综合代价排序，精彩手按候选优势排序。胜率跨过 50% 或下降至少 15 个百分点标为转折。浅搜索波动较大，评级仅供参考。</p>');
    click('report-close',()=>dialog.close());
    dialog.showModal();dialog.scrollTop=0;
  }
  click('report',report);

  function halt(){clearInterval(timer);timer=null;set('run-pv','播放')}
  function play(g,m){
    if(m==='pass')return g.pass();
    const p=G.gtpToCoords(m,g.size);
    return p?g.play(p.x,p.y):{ok:false};
  }
  function branch(line,name,at=1){
    halt();
    const base=trial?.base||s.game;
    const copy=G.fromJSON(base.toJSON());
    const moves=[];
    for(const m of line){if(!play(copy,m).ok)break;moves.push(m)}
    if(line.length && !moves.length){notice('此处不能落子');return}
    trial ||= {base,paths:[]};
    trial.index=trial.paths.push({moves,name})-1;
    $('branches').innerHTML=options(trial.paths.map((b,i)=>b.name+' '+(i+1)));
    $('branches').selectedIndex=trial.index;
    show('sequence',true);
    box.parentElement.scrollTop=0;
    step(Math.min(at,moves.length));
  }
  function step(n){
    const path=trial.paths[trial.index].moves;
    if(n<0||n>path.length){halt();return}
    const g=G.fromJSON(trial.base.toJSON());
    trial.n=n;trial.numbers={};
    for(let i=0;i<n;i++){
      const m=path[i],res=play(g,m);
      if(!res.ok)break;
      for(const c of res.captured||[])delete trial.numbers[c[0]+','+c[1]];
      const p=G.gtpToCoords(m,g.size);
      if(p)trial.numbers[p.x+','+p.y]=i+1;
    }
    if(n===path.length)halt();
    question++;show('tutor',false);
    set('line-info','变化 '+n+'/'+path.length+' · '+(path[n-1]||'起点')+'　实战 '+(s.moves[s.viewIndex]?.move||'无后续')+' · 点棋盘另开分支');
    $('forward').disabled=n>=path.length;
    $('rewind').disabled=!n;
    $('run-pv').disabled=!path.length;
    ui.change(g);
  }
  function add(m){
    const copy=G.fromJSON(s.game.toJSON());
    if(!play(copy,m).ok){notice('此处不能落子，检查气或劫争。');return}
    const moves=trial.paths[trial.index].moves.slice(0,trial.n).concat(m);
    notice('');branch(moves,'试摆',moves.length);
  }
  function exit(){
    if(!trial)return;
    halt();const original=trial.base, restore=trial.restore;trial=null;
    show('sequence',false);notice('');question++;ui.change(original);
    if(restore!=null && s.viewIndex!==restore)ui.jump(restore);
  }
  function preview(c){
    const prefix=trial?trial.paths[trial.index].moves.slice(0,trial.n):[];
    branch(prefix.concat(c.pv?.length?c.pv:[c.move]),'推荐',prefix.length+1);
  }
  function point(m,marker){
    if(trial){add(m);return true}
    const candidate=s.analysis.candidates?.find(c=>c.move===m);
    if(candidate && marker){preview(candidate);return true}
    if(rows.length || mode==='run'||mode==='pause'){branch([m],'试摆');return true}
    return false;
  }
  $('review-candidates').onclick=e=>{
    const m=e.target.closest('[data-move]')?.dataset.move;
    const c=s.analysis.candidates?.find(x=>x.move===m);
    if(c)preview(c);
  };
  click('trial',()=>branch([],'试摆',0));
  click('leave',exit);
  click('rewind',()=>{halt();step(trial.n-1)});
  click('forward',()=>{halt();step(trial.n+1)});
  click('pv-pass',()=>add('pass'));
  click('run-pv',()=>{
    if(timer)return halt();
    if(trial.n===trial.paths[trial.index].moves.length)step(0);
    set('run-pv','暂停');
    timer=setInterval(()=>step(trial.n+1),1150);
  });
  $('branches').onchange=()=>{halt();trial.index=$('branches').selectedIndex;step(1)};
  click('compare',()=>{
    const n=s.viewIndex,r=rows[n-1];
    if(!r)return;
    exit();
    ui.jump(n-1);
    branch(s.moves.slice(n-1,n+11).map(m=>m.move),'实战');
    const top=points[n-1].moves[0];
    if(top)branch(top.pv,'推荐');
    if(trial)trial.restore=n;
    notice('第 '+n+' 手 '+r.move+' · 损 '+fmt(r.loss)+' 目 · 下拉切换实战与推荐');
  });

  async function explain(q){
    const token=++question;
    show('tutor',true);set('quote','正在读谱…');
    const n=s.viewIndex, g=s.game;
    const r=trial?null:rows[n-1];
    const p=trial?null:points[n];
    const before=r?points[n-1]:p;
    const pv=before?.moves[0]?.pv||s.analysis.candidates?.[0]?.pv||[];
    const check=G.fromJSON((r?new G({size:g.size,komi:g.komi,initialStones:g.initialStones}):g).toJSON());
    if(r)for(const m of s.moves.slice(0,n-1))play(check,m.move);
    const line=[];
    for(const m of pv){if(!play(check,m).ok)break;line.push(m)}
    const worst=sorted()[0], turn=turns()[0];
    const fallback = !r && s.analysis.status==='ok'
      ? { blackWinrate:s.analysis.blackWinrate, blackLead:s.analysis.blackLead, candidates:s.analysis.candidates.map(c=>c.move) } : null;
    const model=await task('explain',{question:q,form:s.form,board:g.board,game:g.toJSON(),record:s.moves.map(m=>m.move),
      move:r,turn,worst,fallback,before:before?.root,after:p?.root,pv:line});
    if(disposed||token!==question)return;
    const focus=/最大|最差/.test(q)?'worst':/开始输|转折/.test(q)?'turn':/活|死/.test(q)?'life':/推荐|变化/.test(q)?'line':model.focus;
    let msg='';
    const coord=q.toUpperCase().match(/[A-HJ-T](?:1[0-9]|[1-9])\b/)?.[0];
    const location=coord && G.gtpToCoords(coord,g.size);
    const stone=location && g.board[location.y][location.x];
    if(focus==='life' && stone){
      const res=await window.dafeiyu.judgePosition(window.KataPosition.snapshot(g));
      if(disposed||token!==question)return;
      const group=g._groupInfo(g.board,location.x,location.y);
      const strength=res.ok?res.ownership[location.y*g.size+location.x]*(stone===1?1:-1):null;
      msg=coord+' 的'+(stone===1?'黑':'白')+'棋有 '+group.liberties+' 口气。'+
        (strength===null?'目前没有归属数据。':strength>.7?'引擎倾向这块棋能活。':strength<-.7?'引擎倾向这块棋有危险。':'引擎判断还不明朗。')+
        '归属只是估计，仍需读变化验证。';
    }else if(coord){
      const copy=G.fromJSON(g.toJSON());
      if(!play(copy,coord).ok)msg=coord+' 在当前局面不可下。';
      else{
        const test=await window.dafeiyu.judgePosition(window.KataPosition.snapshot(copy));
        if(disposed||token!==question)return;
        msg=test.ok?'试下 '+coord+' 后，预计 '+lead(test.blackLead)+' 目（含贴目）。':'引擎暂时无法判断这个分支。';
      }
    }else if(focus==='life')msg='请告诉我这块棋上一颗子的坐标，例如“D4 能活吗”，我会检查整块棋的气和引擎归属。';
    else if(focus==='worst'||focus==='turn'){
      const key=focus==='worst'?worst:turn;
      msg=mode!=='done'?'先完成全局分析才能比较整盘棋。':key?'建议看第 '+key.n+' 手 '+side(key.color)+key.move+'，胜率下降 '+fmt(key.win)+' 个百分点，损失 '+fmt(key.loss)+' 目。':'没有达到转折标准的棋步。';
    }else{
      if(r)msg='第 '+n+' 手 '+side(r.color)+r.move+' 是'+r.label+'。黑胜率 '+pct(before.w)+' → '+pct(r.w)+'，行棋方损失 '+fmt(r.loss)+' 目。';
      else if(s.analysis.status==='ok')msg='当前黑胜率 '+pct(s.analysis.blackWinrate)+'，预计 '+lead(s.analysis.blackLead)+' 目。';
      if(line.length)msg+='引擎推荐 '+line[0]+'，可验证的变化为 '+line.slice(0,7).join(' → ')+'。';
      if(r && before.moves.length>1)msg+='首选与第二候选预计相差 '+fmt(Math.abs(before.moves[0].scoreLead-before.moves[1].scoreLead))+' 目。';
      if(r)msg+=r.hit?'实战与首选吻合。':r.cost>=2?'建议点实战对比，从对手的第一手回应开始检查。':'实战与首选不同，但损失有限。';
      if(!r&&!trial)msg+='完成全局分析后可对比实战前后的损失。';
    }
    const tip={read:'先读对方最强的反击。',steady:'再检查薄弱棋块，优先走稳。',compare:'试着切换实战与推荐，看看差别。'}[model.tip];
    const lineText=(s.form==='mature'?'我们从局面看起。':'一起拆招吧～ ')+(msg||'请等这一手的分析完成后再问我。')+(typeof tip==='string'?tip:'');
    set('quote',lineText);
    ui.speak(lineText,r?.cost>=5?'surprised':r?.hit?'happy':'thinking');
  }
  click('coach',()=>explain('这手棋怎么样？'));
  click('quiet',()=>{question++;show('tutor',false)});
  box.querySelector('form').onsubmit=e=>{e.preventDefault();explain($('ask').value)};
  queueMicrotask(()=>{if(!disposed)open(!!auto)});
  return {current,point,exit,reset,variation:()=>!!trial,back:()=>{halt();step(trial.n-1)},
    number:(x,y)=>trial?.numbers?.[x+','+y],
    escape(){if(dialog.open){dialog.close();return true}if(trial){exit();return true}return false},
    sync(){question++;sync();$('compare').disabled=!rows[s.viewIndex-1];show('tutor',false)},
    dispose(){disposed=true;clearInterval(timer);if(id)task('stop',{id});dialog.close()}
  };
};
