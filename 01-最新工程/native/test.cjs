'use strict';
const {processPDF,ids}=require('../server.cjs');
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const extended=require('../guide/extended/expected.json'),pairs=require('../guide/pairs/expected.json');
const blocked={unclear:'semantic',ambiguous:'semantic',conflict:null,d18:'layout',bands:'layout',markers:'layout',scan:'ocr',note:null,role:null};
const packets={};
const runs=[],lab=[],guards=[];
const counts={swap:8,'A-native':4,'A-static':4,'B-native':8,'B-static':8,codex:8,continuation:20,agenda:8};
async function reject(label,q,pattern){
 await assert.rejects(processPDF(q),pattern);
 guards.push(label);
}
async function run(id){
 const q={sample:id};
 const p=await processPDF(q);
 assert.equal(p.llmCalls,0);
 q.sourceHash=p.sourceHash;
 if(Object.hasOwn(blocked,id)){
  assert(p.blocked);assert.equal(p.fields.length,0);assert.equal(p.needsModel?.task||null,blocked[id]);
  if(p.needsModel){
    assert.equal(p.needsModel.sent,false);
    assert.equal(p.needsModel.version,'gap-v1');
    assert(p.needsModel.pages.some(x=>x.evidence.length));
    assert(!/HZ-0372|林晓|叶青|example|sourceHash|:.*[A-Za-z]:\\/.test(JSON.stringify(p.needsModel)));
    packets[id]=p.needsModel;
  }
  const r=await processPDF({...q,checkBlocked:true});
  assert(r.stopped&&!r.pdf&&r.writes.length===0);
  await assert.rejects(processPDF({...q,edits:{bogus:'1'}}),e=>e.message===p.blocked);
  runs.push({id,reason:p.blocked,task:blocked[id],writes:0});return
 }
 assert.equal(p.blocked,'',id);
 const expected=(pairs[id]||extended[id])?.filter(x=>x.key);
 if(expected){
  assert.equal(p.fields.length,expected.length,id);
  for(const t of expected){
   const f=p.fields.find(f=>(t.page||0)===f.page&&f.rect.every((x,i)=>Math.abs(x-t.rect[i])<.55));
   assert(f,id+' '+t.key);
   assert.equal(pairs[id]?f.key:f.records.length?f.records[0]+':'+f.label:f.label,t.key,id);
   if(t.span)assert.deepEqual(f.span,t.span,id);
  }
 }
 const edits={};
 for(const f of p.fields){
   if(f.example)edits[f.id]=f.example;
   else if(f.key.startsWith('agenda.')&&f.key.split('.')[1]==='2'||f.key.startsWith('records[]')||f.records[0]===6)continue;
   else edits[f.id]=f.key.endsWith('.age')?'23':'林'+String(Object.keys(edits).length+1);
 }
 const r=await processPDF(id==='codex'?{...q,fill:true}:{...q,edits});
 assert.equal(r.writes.length,counts[id]??expected.length,id);
 assert.equal(r.checks.pdfiumDelta.outsideChangedPixels,0);
 assert.deepEqual(r.checks.reopenedText,edits,id);
 assert(r.pdf&&r.checks.pages.length===(p.pages?.length||1));
 assert.equal(digest(fs.readFileSync(id==='codex'?'guide/comparison/synthetic.pdf':'samples/'+id+'.pdf')),p.sourceHash);
 runs.push({id,layoutChecks:expected?.length||0,writes:r.writes.length,pages:r.checks.pages.map(x=>x.count),outside:0,source:p.sourceHash});
 if(id==='swap'){
   const cost=p.fields.find(f=>f.key==='records[].price'&&f.row===1);
   assert(cost.rect[0]<p.fields.find(f=>f.key==='records[].qty'&&f.row===1).rect[0]);
   await reject('容量',{...q,probeCount:4},/容量/);
   await reject('金额',{...q,edits:{...edits,[cost.id]:'4'}},/金额/);
   await reject('伪造目标',{...q,edits:{bogus:'禁止'}},/未授权/);
   await reject('文件变化',{...q,sourceHash:'invalid',edits},/原件变化/);
   await reject('超长',{...q,edits:{[p.fields[0].id]:'字'.repeat(70)}},/放不下/);
 }
 if(id==='employee')await reject('年龄',{...q,edits:{[p.fields.find(f=>f.key==='person.age').id]:'999'}},/年龄/);
}
(async()=>{
 for(const id of ids)await run(id);
 for(const mode of ['plain','merge','split'])for(const rows of [2,3,4]){
    const actual=Array.from({length:rows},(_,i)=>i||mode==='plain'?4:mode==='merge'?3:5);
    const values=actual.map(n=>Array(n).fill('墨'));
    const q={lab:true,mode,rows,values,bold:true,italic:true,underline:true,size:14,color:'#185da8',align:'center'};
    const r=await processPDF(q);assert.deepEqual(r.actual,actual);
    lab.push({mode,rows,actual,checked:r.placed.length})
 }
 const summary={samples:runs.length,saved:runs.filter(x=>x.writes).length,stopped:runs.filter(x=>!x.writes).length,
   checkedPositions:runs.reduce((s,x)=>s+(x.layoutChecks||0),0),writes:runs.reduce((s,x)=>s+x.writes,0),lab:lab.length,guards:guards.length};
 console.log(summary);
 assert.equal(summary.writes,202);assert.equal(summary.stopped,9);
 assert.equal(Object.keys(packets).length,6);
 fs.writeFileSync('native/model-gaps.json',JSON.stringify(packets,null,2)+'\n');
 fs.writeFileSync('native/verification.json',JSON.stringify({summary,exe:digest(fs.readFileSync('native/pdfkit.exe')),runs,lab,guards},null,2)+'\n')
})().catch(e=>{console.error(e);process.exitCode=1});

