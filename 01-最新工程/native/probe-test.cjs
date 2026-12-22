'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const {form}=require('./widget-test.cjs'),{makeDocument}=require('./import-test.cjs');
const {processPDF}=require('../server.cjs');
const long=(n,end)=>form(Array.from({length:n},(_,i)=>i===(end?n-1:0)?['Email']:[]));
async function correctness(){
 const tests=[
 ['static',form([[]],'static'),'none',0,0],
 ['empty',form([[]]),'empty',0,1],
 ['xfa-marker',form([['Email']],'xfa'),'xfa',0,0],
 ['signature-field',form([[{type:'Sig'}]]),'protected',0,0],
 ['readonly',form([[{flags:1}]]),'noCandidate',0,1,'readOnly'],
 ['already-filled',form([[{value:'kept'}]]),'noCandidate',0,1,'hasValue'],
 ['protected-name',form([['Approval']]),'noCandidate',0,1,'reserved'],
 ['non-text',form([[{type:'Btn'}]]),'noCandidate',0,1,'nonText'],
 ['first-hit',long(500,false),'hit',1,1,null,'first',0,0],
 ['last-page',long(500,true),'candidate',1,500,null,'full',0,499],
 ['current-first',long(500,true),'hit',1,1,null,'first',499,499],
 ['mixed',makeDocument(true).toString('base64'),'candidate',1,3,'readOnly','full',0,2],
 ['same-page',form([['Email','Email']]),'noCandidate',0,1,'samePage'],
 ['provisional',form([['Email'],['Email']]),'hit',1,1,null,'first',0,0],
 ['linked',form([['Email'],['Email']]),'noCandidate',0,2,'sharedPages'],
 ['independent',form([['Email','Phone'],['Email']]),'candidate',1,2,'sharedPages','full',0,0],
 ['bad-read',form([[{value:'X'.repeat(70000)}]]),'unknown',0,1,'valueError'],
 ['bad-input',Buffer.from('bad').toString('base64'),'unknown'],
 ['bad-page',form([['Email']]),'unknown',undefined,undefined,null,'first',5]
 ];
 const rows=[];
 for(const [id,pdf,status,count,scanned,why,probe='full',page=0,firstPage=null]of tests){
   const q={pdf,probe,page},r=await processPDF(q);
   assert.equal(r.status,status,id);assert.equal(r.complete,!['hit','unknown'].includes(status));
   assert.equal(r.candidateCount,count);assert.equal(r.scanned,scanned);
   if(count!==undefined){assert.equal(r.firstPage,firstPage);assert.equal(r.currentCount,firstPage===page?count:0)}
   if(why)assert(r.reasons[why],id);
   assert(!/Email|Phone|kept|image|glyphs|system|sourceHash|widgets|pdf/.test(JSON.stringify(r)));
   let again=await processPDF(q);
   assert.equal(again.cacheHit,status!=='unknown');
   rows.push({id,status,count,scanned,firstPage:r.firstPage,why:why||undefined});
 }
 for(const flags of [{plans:[]},{edits:{}},{probe:'benchmark'}])
   await assert.rejects(processPDF({pdf:form([[]]),probe:'full',...flags}),/探测请求/);
 fs.writeFileSync(__dirname+'/probe-results.json',JSON.stringify({passed:rows.length,invalidRequestsRejected:3,rows},null,2)+'\n');
 console.log({passed:rows.length,invalidRequestsRejected:3});
}
function bench(){
 const rows=[],stats=a=>{
   const v=a.slice().sort((a,b)=>a-b);
   return {p50:+v[9].toFixed(3),p95:+v[18].toFixed(3)};
 };
 for(const n of [100,500])for(const end of [false,true])for(const full of [false,true]){
   const bytes=Buffer.from(long(n,end),'base64'),wall=[],cold=[];
   function run(q){
     const input=Buffer.concat([Buffer.from(JSON.stringify(q)+'\n'),bytes]);
     const start=performance.now();
     let result=spawnSync('native/pdfkit.exe',[],{input,windowsHide:true});
     const dt=performance.now()-start;
     assert.equal(result.status,0);
     const r=JSON.parse(result.stdout);
     assert.equal(r.firstPage,end?n-1:0);assert.equal(r.scanned,full||end?n:1);
     assert.equal(r.status,full?'candidate':'hit');
     if(q.probe!=='benchmark'){wall.push(dt);cold.push(r.elapsedMs)}
     return r;
   }
   const mode=full?'full':'first';
   for(let i=0;i<20;i++)run({probe:mode});
   const b=run({probe:'benchmark',full});assert(b.peakBytes>0);
   rows.push({pages:n,field:end?'last':'first',mode,scanned:b.scanned,
     coldWallMs:stats(wall),coldCoreMs:stats(cold),warmCoreMs:stats(b.warmMs),warmPeakMiB:+(b.peakBytes/1048576).toFixed(2)});
 }
 const result={platform:process.platform+' '+process.arch,model:require('os').cpus()[0].model,repeats:20,
   description:'One native field. Cold: fresh CLI incl. spawn and IO, core excludes boot. Warm: reuse one PDF handle after one untimed scan. Peak working set: whole warm process.',rows};
 fs.writeFileSync(__dirname+'/probe-benchmark.json',JSON.stringify(result,null,2)+'\n');
 console.table(rows.map(r=>[r.pages,r.field,r.mode,r.scanned,...[r.coldWallMs,r.coldCoreMs,r.warmCoreMs].map(x=>x.p50+'/'+x.p95),r.warmPeakMiB]));
}
correctness().then(()=>{if(process.argv.includes('--bench'))bench()}).catch(e=>{console.error(e);process.exitCode=1});
