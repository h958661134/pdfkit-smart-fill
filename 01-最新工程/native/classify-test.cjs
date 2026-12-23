'use strict';
// v0.7.0 item 1: document type, page evidence and write capability are three separate answers. Synthetic PDFs only.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {form}=require('./widget-test.cjs');
const S=require('./v7-sample.cjs');
(async()=>{
 const {processPDF}=require('../server.cjs');
 const out={item:'v0.7.0-classification',checks:[]};const note=(n,e={})=>out.checks.push({name:n,evidence:e});
 const doc=r=>r.classification.document,pg=r=>r.classification.page;
 const build=(recipe,opt)=>S.build([S[recipe](opt)]).toString('base64');
 // 1. one file per document type; the page evidence is analysed on page 0
 const cases=[
  ['plain',form([[]],'static'),'plain','manualOnly',true],
  ['emptyAcroForm',form([[]]),'emptyAcroForm','manualOnly',true],
  ['native',form([['Email']]),'native','native',true],
  ['nativeLocked',form([[{flags:1}]]),'nativeLocked','nativeLocked',true],
  ['xfa',form([['Email']],'xfa'),'xfa',null,true],
  ['restricted',form([[{type:'Sig'}]]),'restricted',null,true],
  ['unknown',form([[{value:'X'.repeat(70000)}]]),'unknown',null,false]
 ];
 const rows=[];
 for(const [id,pdf,type,kind,complete] of cases){
  const probe=await processPDF({pdf,page:0,probe:'full'});
  assert.equal(probe.classification.document.type,type,id+' probe');
  assert.equal(probe.classification.document.complete,complete,id+' complete');
  assert(probe.classification.document.reasons.length>0&&probe.classification.document.evidence,id+' reasons');
  if(id==='unknown')assert(/不能判定为无控件/.test(probe.classification.document.reasons.join('')),'unfinished scan is never reported as none');
  let page=null;
  try{page=await processPDF({pdf,page:0})}catch(e){page=null}
  if(kind&&page){assert.equal(doc(page).type,type,id+' import');assert.equal(pg(page).kind,kind,id+' page kind')}
  rows.push({id,type,pageKind:page?pg(page).kind:null,complete,status:probe.status});
 }
 note('seven-document-types',{rows});
 // 2. quick probe stops at the first hit: it is a lower bound, never complete, and never claims "mixed"
 const long=form(Array.from({length:500},(_,i)=>i===0?['Email']:[]));
 const quick=await processPDF({pdf:long,page:0,probe:'first'});
 assert.equal(quick.status,'hit');assert.equal(quick.classification.document.type,'native');assert.equal(quick.classification.document.complete,false);
 assert.equal(quick.classification.document.mixedCheck.value,false);assert(/下限/.test(quick.classification.document.reasons.join('')));
 note('quick-hit-is-a-lower-bound',{type:doc(quick).type,complete:doc(quick).complete});
 // 3. a form dictionary with no controls is not a native page: the carrier says static
 const empty=await processPDF({pdf:build('memberTable',{}),page:0});
 assert.equal(doc(empty).type,'emptyAcroForm');assert.equal(pg(empty).kind,'static');
 assert.equal(empty.raw.carrier,'static');assert.equal(empty.raw.formDict,true);
 assert(/AcroForm 字典，但本页没有控件/.test(pg(empty).reasons.join('')));
 assert.deepEqual(empty.classification.capability.native,0);
 assert(empty.classification.capability.static>0);
 note('dictionary-only-is-static',{carrier:empty.raw.carrier,formDict:empty.raw.formDict,staticFields:pg(empty).staticFields,docType:doc(empty).type});
 // 4. a native page keeps carrier native
 const nat=await processPDF({pdf:form([['Email']]),page:0});
 assert.equal(nat.raw.carrier,'native');assert.equal(pg(nat).writableWidgets,1);assert.equal(nat.classification.capability.static,0);
 // 5. mixed: only when both a writable native control and a static position are on the evidence
 const mixed=await processPDF({pdf:build('mixed'),page:0});
 assert.equal(doc(mixed).type,'mixed');assert.equal(pg(mixed).kind,'mixed');assert.equal(mixed.classification.capability.mixed,true);
 assert.equal(mixed.classification.capability.writeEntrances.length,3);
 const nativeField=mixed.fields.find(f=>f.method==='widget'),staticField=mixed.fields.find(f=>f.method!=='widget');
 assert(nativeField&&staticField);
 const hit=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
 assert(!hit(nativeField.rect,staticField.rect),'static position never overlaps the native control');
 // both entrances write in one submission and are verified on reopen
 const both=await processPDF({pdf:build('mixed'),sourceHash:mixed.sourceHash,page:0,plans:[{page:0,edits:{[nativeField.id]:'Lin',[staticField.id]:'12345'}}]});
 assert.equal(both.checks.reopenedText[nativeField.id],'Lin');assert.equal(both.checks.reopenedText[staticField.id],'12345');assert.equal(both.checks.pdfiumDelta.outsideChangedPixels,0);
 // no authority across: a manual frame over the native control, or an edit with a widget id on a static text path, is refused
 const w=nativeField.rect;
 await assert.rejects(processPDF({pdf:build('mixed'),sourceHash:mixed.sourceHash,page:0,dryRun:true,plans:[{page:0,edits:{m0_1:'x'},manual:[{id:'m0_1',rect:[w[0]+5,w[1]+3,w[2]-5,w[3]-3]}]}]}),/不能覆盖控件|控件/);
 await assert.rejects(processPDF({pdf:build('mixed'),sourceHash:mixed.sourceHash,page:0,dryRun:true,plans:[{page:0,edits:{[nativeField.id]:{kind:'image',width:2,height:2,rgb:'AAAAAAAA'}}}]}),/./);
 note('mixed-keeps-both-entrances',{kind:pg(mixed).kind,entrances:mixed.classification.capability.writeEntrances.length,bothWritten:2});
 // 6. a page with nothing detectable is manual only; a restricted document refuses every write
 const text=S.build([{c:S.text(40,700,12,'plain text only')}]).toString('base64');
 const none=await processPDF({pdf:text,page:0});assert.equal(pg(none).kind,'manualOnly');assert.equal(none.classification.capability.manual,true);
 const sig=form([[{type:'Sig'}]]);
 const sigPage=await processPDF({pdf:sig,page:0});
 assert.equal(doc(sigPage).type,'restricted');assert.equal(pg(sigPage).kind,'restricted');assert.equal(sigPage.classification.capability.manual,false);
 await assert.rejects(processPDF({pdf:sig,sourceHash:sigPage.sourceHash,page:0,plans:[{page:0,edits:{x:'1'}}]}));
 note('manual-only-and-restricted',{manual:pg(none).kind,restricted:pg(sigPage).kind});
 // 7. traditional and simplified builds classify the same way
 const trad=await processPDF({pdf:build('memberTable',{trad:true}),page:0});
 assert.equal(doc(trad).type,doc(empty).type);assert.equal(pg(trad).kind,pg(empty).kind);
 // 8. the division of labour is stated and model calls are zero
 assert.equal(empty.llmCalls,0);assert(/0 次/.test(empty.classification.division.model));
 note('division-of-labour',empty.classification.division);
 // 9. return fixes: controls that need a decision are native entrances, not "locked"; an unfinished or unexplained scan never says "not writable"
 const kinds=[];
 for(const [id,pdf,wantType,wantKind,wantNative] of [
  ['checkbox only',form([[{type:'Btn',name:'Check'}]]),'native','native',1],
  ['filled text only',form([[{value:'Old',name:'Name'}]]),'native','native',1],
  ['read-only only',form([[{flags:1}]]),'nativeLocked','nativeLocked',0],
  ['checkbox plus empty text',form([[{type:'Btn',name:'Check'},'Email']]),'native','native',2]]){
  const q=await processPDF({pdf,page:0,probe:'first'}),full=await processPDF({pdf,page:0,probe:'full'}),pgR=await processPDF({pdf,page:0});
  assert.equal(q.classification.document.type,wantType,id+' quick');assert.equal(full.classification.document.type,wantType,id+' full');
  assert.equal(doc(pgR).type,wantType,id+' page doc');assert.equal(pg(pgR).kind,wantKind,id+' page kind');
  assert.equal(pgR.classification.capability.native,wantNative,id+' native entrances');
  if(wantNative>0)assert(pgR.classification.capability.writeEntrances.length>=2,id+' entrances listed');
  if(id==='checkbox only'||id==='filled text only'){
   assert.equal(q.classification.document.writableKind,'confirmOnly',id);assert(/不能据此判为不可写/.test(q.classification.document.reasons.join('')),id+' wording');
   assert(pgR.controls.length===1&&['check','replace'].includes(pgR.controls[0].control),id+' control offered');
  }
  kinds.push({id,quick:q.classification.document.type,page:pg(pgR).kind,native:pgR.classification.capability.native});
 }
 note('confirm-only-controls-are-native-entrances',{kinds});
 // 10. several pages: each page keeps its own state and the document type does not depend on which page was opened
 const multi=form([['Email'],[{type:'Btn',name:'Check'}],[],[{name:'Locked',flags:1}]]);
 const seen=[];
 for(let i=0;i<4;i++){const r=await processPDF({pdf:multi,page:i});seen.push({page:i,doc:doc(r).type,kind:pg(r).kind,index:pg(r).index,pageIndex:r.page,native:r.classification.capability.native,scanned:doc(r).evidence.pagesScanned});}
 assert.deepEqual(seen.map(x=>x.index),[0,1,2,3]);
 assert.deepEqual(seen.map(x=>x.kind),['native','native','manualOnly','nativeLocked']);
 assert(seen.every(x=>x.scanned===4),'full scan covers every page whichever page is opened');
 assert(seen.every(x=>x.doc==='native'),'one document type whichever page is opened');
 note('multi-page-state-is-per-page',{seen});
 // 11. a Fields array that lists entries is not an empty dictionary, even when no page has the controls
 const mk=(fieldsListed)=>{
  const o=[];const put=(i,t)=>o[i-1]=t;
  put(1,'<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields ['+(fieldsListed?'5 0 R':'')+'] >> >>');put(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  put(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R >>');const c='BT /F1 12 Tf 20 250 Td (x) Tj ET';put(4,'<< /Length '+c.length+' >>\nstream\n'+c+'\nendstream');
  put(5,'<< /FT /Tx /T (Orphan) >>');
  let t='%PDF-1.7\n',x='0000000000 65535 f \n';o.forEach((b,i)=>{x+=String(t.length).padStart(10,'0')+' 00000 n \n';t+=(i+1)+' 0 obj\n'+b+'\nendobj\n'});
  const off=t.length;return Buffer.from(t+'xref\n0 '+(o.length+1)+'\n'+x+'trailer\n<< /Size '+(o.length+1)+' /Root 1 0 R >>\nstartxref\n'+off+'\n%%EOF\n','ascii').toString('base64');
 };
 const listed=await processPDF({pdf:mk(true),page:0,probe:'full'}),unlisted=await processPDF({pdf:mk(false),page:0,probe:'full'});
 assert.equal(doc(listed).type,'emptyAcroForm');assert.equal(doc(listed).dictState,'fieldsWithoutControls');assert(/并非为空/.test(doc(listed).label+doc(listed).reasons.join('')));
 assert.equal(doc(unlisted).dictState,'emptyFields');assert(!/并非为空/.test(doc(unlisted).label));
 note('fields-listed-without-controls-is-not-an-empty-dictionary',{listed:doc(listed).dictState,empty:doc(unlisted).dictState});
 // 12. a plain file is never walked page by page on the quick path
 const big=form(Array.from({length:400},()=>[]),'static');
 const t0=Date.now();const bigQ=await processPDF({pdf:big,page:0,probe:'first'});const ms=Date.now()-t0;
 assert.equal(doc(bigQ).type,'plain');assert.equal(bigQ.scanned,0);assert(/不逐页读取/.test(doc(bigQ).reasons.join('')));
 assert.equal(doc(bigQ).evidence.orphanWidgetAnnots,0);
 note('plain-quick-probe-does-not-walk-pages',{pages:400,scanned:bigQ.scanned,ms});
 fs.writeFileSync(__dirname+'/classify-results.json',JSON.stringify(out,null,2)+'\n');
 console.log('classify-test OK',{checks:out.checks.length});
})().catch(e=>{console.error(e);process.exit(1)});
