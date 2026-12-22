'use strict';
// The tour is always passed as ordinary user-supplied bytes, never as a fixture identifier.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {sample}=require('./tour-sample.cjs'),{processPDF}=require('../server.cjs');
const {build,text}=require('./v5-sample.cjs');
(async()=>{
 const pdf=sample().toString('base64'),pages=[],plans=[];
 const data={person:['林晓','28','13800000000','lin@example.com','青藤示例科技'],other:['周明','30','13900000000','zhou@example.com','晴川设计']};
 const info={'event.title':'项目交流','event.date':'2027-01-08','event.start':'09:00','event.end':'10:00','event.place':'会议室 A','event.until':'2027-01-09',
 'system.date':'2027-01-03','system.time':'10:15','system.zone':'Asia/Shanghai','system.language':'zh-CN','system.os':'Windows','system.arch':'x64'};
 const lines=[['纸张','12.30','2','24.60'],['墨水','37.00','1','37.00']];
 const personKeys=['name','age','phone','email','org'], cols=['item','price','qty','amount'];
 for(let page=0;page<3;page++){
  let p=await processPDF({pdf,page});pages.push(p);
  assert(!p.blocked);assert.equal(p.fields.length,[10,12,8][page]);assert(p.fields.every(x=>x.key));
  const edits={};
  for(const f of p.fields){
   const [k,sub]=f.key.split('.');
   edits[f.id]=page===0?data[k][personKeys.indexOf(sub)]:page===1?info[f.key]:lines[f.row-1][cols.indexOf(sub)];assert(edits[f.id],f.key);
  }
  plans.push({page,edits});
 }
 const names=pages[0].fields.filter(f=>f.key.endsWith('.name')).sort((a,b)=>a.rect[0]-b.rect[0]);
 assert.deepEqual(names.map(f=>f.key),['person.name','other.name']);
 assert(names[0].roleEvidence.candidates.some(c=>c.alignedLabel));
 assert(pages[0].targets.length>0);
 assert.equal(pages[1].logicalTables.tables[0].cells.filter(c=>c.merged).length,2);
 assert.deepEqual(pages[2].fields.filter(f=>f.row===1).sort((a,b)=>a.rect[0]-b.rect[0]).map(f=>f.key.split('.')[1]),cols);
 const sourceHash=pages[0].sourceHash,changed=JSON.parse(JSON.stringify(plans));
 changed[2].edits[pages[2].fields.find(f=>f.key.endsWith('amount')).id]='0.05';
 const rejected=await processPDF({pdf,sourceHash,plans:changed,page:0}).catch(e=>({error:e.message}));
 assert(!rejected.pdf&&/金额/.test(rejected.error),rejected.error);
 const out=await processPDF({pdf,page:0,sourceHash,plans,style:{size:12,color:'#184f8b',align:'left',fit:true,wrap:false,bold:false,italic:false,underline:false}});
 assert(out.pdf);assert.equal(out.writes.length,30);
 for(const plan of plans)for(const [id,value]of Object.entries(plan.edits))assert.equal(out.checks.reopenedText[id],value,id);
 assert.equal(out.checks.pdfiumDelta.outsideChangedPixels,0);
 // Move the same box across the next header, or remove its label. It must never be claimed by the left heading.
 for(const [withLabel,end] of [[true,328],[false,289]]){
  const c=text(50,605,13,'申请人资料')+text(322,605,13,'紧急联系人')+(withLabel?text(38,549,11,'姓名'):'');
  const doc=build([{c,widgets:[{name:'name',rect:[97,541,end,567]}]}]);
  const p=await processPDF({pdf:doc.toString('base64'),page:0});
  assert(!p.fields.some(f=>f.key),'ambiguous wide field');
 }
 const r={pages:pages.map(p=>({candidates:p.fields.length,protected:p.targets.length,grid:p.logicalTables.status})),reopened:out.writes.length,changedOutside:0,invalidAmountBlocked:true,wideFieldGuards:2};
 fs.writeFileSync(path.join(__dirname,'tour-results.json'),JSON.stringify(r,null,2)+'\n');console.log('tour-test OK',JSON.stringify(r));
})().catch(e=>{console.error(e.message);process.exitCode=1});
