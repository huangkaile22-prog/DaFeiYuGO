'use strict';
const {Review}=require('../src/main/review');
const {parseSgf}=require('../src/main/sgf');
const fs=require('fs'),path=require('path'), assert=require('node:assert/strict');
const service=new Review(path.resolve(process.argv[3]||'vendor/katago/runtime'),fs.mkdtempSync(path.join(require('os').tmpdir(),'fish-review-')));
(async()=>{
try {
for(const size of [9,13,19]){
 const rec=size===19 && process.argv[2] ? parseSgf(fs.readFileSync(process.argv[2],'utf8')) :
 parseSgf('(;SZ['+size+']KM[7.5];B[ab];W[aa];B[ba];W[ff];B[dd];W[gg];B[];W[cd])');
 const record={...rec,moves:rec.moves.map(m=>[m.color,m.move])};
 if(size===19 && rec.komi===375) throw Error('检查贴目');
 console.log('size',size,'komi',rec.komi);
 const args={id:size,record,precision:'quick'};
 assert.equal((await service.open(args)).cached,false);
 for(let i=0;i<=record.moves.length;i++){
 const {point,row}=await service.step(args);
 assert.ok(point.root.visits>0 && Number.isFinite(point.d));
 if(i)assert.ok(row.label && Number.isFinite(row.loss));
 }
 const cache=await service.open(args);
 assert.ok(cache.cached && cache.rows.length===record.moves.length);
 console.log(size,cache.rows.length,cache.rows.map(r=>r.label).join(' '),'cache OK');
}
for(const precision of ['standard','deep']){
 const args={id:precision,precision,record:{boardSize:13,komi:.5,initialStones:[{color:'B',x:3,y:3},{color:'B',x:9,y:9}],moves:[['W','D4']]}};
 assert.equal((await service.open(args)).cached,false);
 const start=await service.step(args);
 assert.equal(start.point.root.currentPlayer,'W');
 assert.ok(start.point.root.visits>=(precision==='standard'?96:320));
 assert.equal(start.point.d,-start.point.root.scoreLead);
 const last=await service.step(args);
 assert.equal(last.point.root.currentPlayer,'B');
 assert.equal(last.point.d,last.point.root.scoreLead);
 assert.ok((await service.open(args)).cached);
 console.log(precision, start.point.root.visits, 'handicap OK');
}
} finally{await service.stop()}
})()
