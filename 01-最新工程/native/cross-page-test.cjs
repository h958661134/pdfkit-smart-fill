'use strict';
// Release checks: take the literal single-page fixture and build two pages.
// Keep all appearance streams, duplicate only the page and its widgets.
const assert=require('node:assert/strict');
const {sample}=require('./features-sample.cjs');
const {processPDF}=require('../server.cjs');
function fixture(shared){
 const input=sample().toString('ascii');
 const objects=[null];
 for(const m of input.matchAll(/^(\d+) 0 obj\n([\s\S]*?)\nendobj$/gm)){
   assert.equal(+m[1],objects.length);objects.push(m[2]);
 }
 const pageNo=objects.length, ids=[6,7,8,9,10];
 assert(objects[6].includes('Newsletter')&&objects[10].includes('Group'));
 const refs=ids.map((_,j)=>(pageNo+1+j)+' 0 R').join(' ');
 objects[1]=objects[1].replace('/Fields [','/Fields ['+refs+' ');
 objects[2]='<< /Type /Pages /Kids [4 0 R '+pageNo+' 0 R] /Count 2 >>';
 objects.push(objects[4].replace(/\/Annots \[.*?\]/,'/Annots ['+refs+']'));
 for(const i of ids){
   const entry=objects[i].replace('/P 4 0 R','/P '+pageNo+' 0 R');
   objects.push(shared?entry:entry.replace('/T (','/T (Other'));
 }
 let text='%PDF-1.7\n',offsets='0000000000 65535 f \n';
 for(let j=1;j<objects.length;j++){
   offsets+=String(text.length).padStart(10,'0')+' 00000 n \n';text+=j+' 0 obj\n'+objects[j]+'\nendobj\n';
 }
 return Buffer.from(text+'xref\n0 '+objects.length+'\n'+offsets+'trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+text.length+'\n%%EOF\n','ascii').toString('base64');
}
(async()=>{
 const ops=[
  {kind:'check',expected:false,value:true,confirmed:true},
  {kind:'combo',expected:0,value:2,confirmed:true},
  {kind:'replace',expected:'Demo-2026',value:'New-2027',confirmed:true}
 ];
 const pdf=fixture(true);
 for(const page of [0,1]){
   const a=await processPDF({pdf,page});
   assert.equal(a.pageCount,2);assert.equal(a.controls.length,0);
   for(const [j,op] of ops.entries()){
     assert.equal(a.raw.widgets[j].duplicate,'sharedPages');
     const edits={['p'+page+'_c'+j]:op};
     await assert.rejects(processPDF({pdf,sourceHash:a.sourceHash,plans:[{page,edits}]}),/未识别|不可写/);
   }
 }
 const distinct=fixture(false),plans=[];
 let sourceHash;
 for(const page of [0,1]){
   const a=await processPDF({pdf:distinct,page});sourceHash=a.sourceHash;
   assert.deepEqual(a.controls.map(c=>c.control),ops.map(op=>op.kind));
   const edits=Object.fromEntries(a.controls.map((c,j)=>[c.id,ops[j]]));
   plans.push({page,edits});
 }
 const out=await processPDF({pdf:distinct,sourceHash,plans});
 assert.equal(out.writes.length,6);
 assert.deepEqual(out.checks.pages.map(p=>p.outside),[0,0]);
 for(const page of [0,1]){
   const a=await processPDF({pdf:out.pdf,page});
   assert.deepEqual(a.controls.map(c=>c.expected),[true,2,'New-2027']);
   assert.equal(a.raw.widgets[1].value,'SH');
 }
 console.log({sharedRefusals:6,independentWrites:6,reopenedPages:2,outsidePixels:0});
})().catch(e=>{console.error(e);process.exitCode=1});
