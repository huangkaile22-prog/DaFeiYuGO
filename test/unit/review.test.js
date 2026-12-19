'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {grade,checked,Review}=require('../../src/main/review');
const {GoGame}=require('../../src/main/go-engine');
const {Store}=require('../../src/main/storage');
const {parseSgf}=require('../../src/main/sgf');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'fish-review-test-'));
test('逐手损失按实际执子方，翻转与一般失误区分',()=>{
 const p={w:.35,d:-4,moves:[{move:'D4',scoreLead:4},{move:'C3',scoreLead:1}]};
 const bad=grade(p,{w:.7,d:5},['W','K4'],8);
 assert.equal(bad.loss,9);assert.equal(bad.win,35);assert.equal(bad.label,'败着');
 const best=grade(p,{w:.3,d:-5},['W','D4'],8);
 assert.equal(best.label,'妙手');assert.equal(best.loss,0);assert.equal(best.win,0);
 const close=grade({...p,moves:[p.moves[0],{move:'C3',scoreLead:3.9}]},{w:.3,d:-5},['W','D4'],8);
 assert.equal(close.label,'好手');
});
test('变化遇到非法点截断，允许提子后停一手，源局保持原样',()=>{
 const game=new GoGame({size:9});game.play(0,1);game.play(0,0);
 const before=game.toJSON();
 const result=checked(game,[{move:'B9',pv:['B9','pass','A9','B9']},{move:'A9',pv:['A9']}]);
 assert.deepEqual(result.map(r=>r.pv),[['B9','pass','A9']]);assert.deepEqual(game.toJSON(),before);
});
test('缓存区分模型、精度、手顺、贴目、初始子，故障重试及取消',async()=>{
 const r=new Review(path.resolve('vendor/katago/runtime'),temp(),new Store({dir:temp()}));
 const record={boardSize:9,komi:7.5,moves:[['B','D4']]};
 const keys=new Set();
 for(const [precision,patch] of [['quick',{}],['standard',{}],['deep',{}],['quick',{komi:.5}],['quick',{moves:[]}],['quick',{initialStones:[{color:'B',x:2,y:2}]}]]){
  await r.open({record:{...record,...patch},precision,id:1});keys.add(r.job.file);
 }
 r.model+='changed';await r.open({record,precision:'quick',id:1});keys.add(r.job.file);assert.equal(keys.size,7);
 let attempts=0;
 r.engine.analyze=async()=>{attempts++;return {ok:false,error:'offline'}};
 r.engine.restart=async()=>{};
 await assert.rejects(r.step({id:1}),/offline/);assert.equal(attempts,2);
 assert.equal(r.job.points.length,0);
 await r.stop();await assert.rejects(r.step({id:1}),/切换/);
 assert.deepEqual(await r.explain({question:'这手怎样'}),{});
});
test('加密抛错时仅内存可用',()=>{
 const dir=temp(), store=new Store({dir,safeStorage:{isEncryptionAvailable:()=>true,encryptString(){throw Error('unavailable')},decryptString(){}}});
 store.saveSettings({apiKey:'sk-memory-session-12345'});
 assert.ok(store.hasApiKey());assert.ok(!fs.existsSync(path.join(dir,'secrets.json')));
 assert.ok(!new Store({dir}).hasApiKey());
});
test('SGF 胜负随棋谱导入',()=>assert.equal(parseSgf('(;SZ[13]RE[W+R];B[dd])').result.sgf,'W+R'));

test('讲解传入棋局事实，舍弃模型额外编造的棋评，断网错误可捕获',async t=>{
 const review=Object.create(Review.prototype);
 review.store={getApiKey:()=>'unit-test',getSettings:()=>({apiBase:'http://127.0.0.1:9876',deepseekModel:'test'})};
 const game=new GoGame({size:9});
 game.play(3,5);
 const facts={question:'为什么推荐这里',board:game.board,game:game.toJSON(),record:game.gtpMoves()};
 let offline=false;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(offline)throw Error('offline');
  assert.deepEqual(JSON.parse(JSON.parse(opts.body).messages.at(-1).content),JSON.parse(JSON.stringify(facts)));
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({focus:'line',tip:'read',comment:'虚假落子',score:100})}}]}));
 });
 assert.deepEqual(await review.explain(facts),{focus:'line',tip:'read'});
 offline=true;
 await assert.rejects(review.explain(facts),/offline|网络|请求/);
});
