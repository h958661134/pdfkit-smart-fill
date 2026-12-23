'use strict';
// v0.7.0 items 2 and 3: mis-fill protection and structure recovery. Synthetic PDFs only.
const fs=require('node:fs'),assert=require('node:assert/strict');
const S=require('./v7-sample.cjs');
(async()=>{
 const {processPDF}=require('../server.cjs');
 const out={item:'v0.7.0-structure',checks:[]};const note=(n,e={})=>out.checks.push({name:n,evidence:e});
 const make=(recipe,opt)=>S.build([S[recipe](opt)]).toString('base64');
 const run=(recipe,opt)=>processPDF({pdf:make(recipe,opt),page:0});
 const keyed=r=>r.fields.filter(f=>f.key).map(f=>f.key).sort();
 const byLabel=(r,re)=>r.fields.filter(f=>re.test(f.label));
 const lockedWords=r=>r.targets.map(t=>t.rule||'');
 // ---- member table: simplified, traditional, stroked, thin-filled all give the same structure
 const variants={simp:{},trad:{trad:true},fill:{style:'fill'},tradFill:{trad:true,style:'fill'}};
 const res={};for(const [k,o] of Object.entries(variants))res[k]=await run('memberTable',o);
 const base=res.simp;
 for(const [k,r] of Object.entries(res)){
  assert.deepEqual(keyed(r),keyed(base),k+' same keys');
  assert.equal(r.fields.length,base.fields.length,k+' same field count');
  assert.equal(r.targets.length,base.targets.length,k+' same locks');
  assert.equal(r.raw.structure.tableCount,1,k+' one table');
 }
 note('trad-simp-stroke-fill-equal',{fields:base.fields.length,locks:base.targets.length,keys:keyed(base)});
 // item 2: only the applicant's Chinese full name is keyed; English surname / given name and family members are not
 const nameKey=base.fields.filter(f=>f.key==='person.name');
 assert.equal(nameKey.length,1);assert(/中文姓名/.test(nameKey[0].label)&&/申请者/.test(nameKey[0].label));
 assert.equal(nameKey[0].structure.member,0);assert.equal(nameKey[0].status,'editable');
 for(const f of byLabel(base,/英文/)){assert.equal(f.key,'');assert.equal(f.status,'needsConfirm');assert(/英文姓名行|家庭成员列/.test(f.statusReason))}
 assert.equal(byLabel(base,/英文/).length,6);
 const family=byLabel(base,/家庭成员/);
 assert(family.length>=15);for(const f of family){assert.equal(f.key,'');assert.equal(f.status,'needsConfirm');assert(f.structure.member>=1)}
 assert.equal(new Set(family.map(f=>f.structure.member)).size,2);
 note('english-name-and-family-never-take-the-applicant-name',{keyedName:nameKey.length,english:byLabel(base,/英文/).length,family:family.length});
 // item 3: date of birth = 3 segments per member, bound by sub-label, order read from the labels
 const dob=byLabel(base,/出生日期/);assert.equal(dob.length,9);
 assert.deepEqual(dob.filter(f=>f.key).map(f=>f.key).sort(),['person.birthday.day','person.birthday.month','person.birthday.year']);
 for(const m of [0,1,2])assert.equal(dob.filter(f=>f.structure.member===m).length,3);
 note('birthday-segments',{segments:dob.length,keyed:3});
 // id number: main part and the bracket part are separate positions, never keyed
 const ids=byLabel(base,/身份证号码/);assert.equal(ids.length,6);
 assert(ids.every(f=>!f.key&&f.status==='needsConfirm'));
 assert.equal(ids.filter(f=>/括号内/.test(f.label)).length,3);
 // marker cells: the writable part excludes the printed marker; the family total row and the personal total row are locked
 const marks=byLabel(base,/每月平均收入/);assert.equal(marks.length,3);
 const text=await processPDF({pdf:make('memberTable',{}),page:0});
 for(const f of marks){assert(f.rect[2]-f.rect[0]>=10);assert(f.status==='needsConfirm')}
 const rules=lockedWords(base).join('|');
 assert(/总收入/.test(rules)&&/总资产/.test(rules));assert.equal(base.targets.length,6);
 assert(!base.fields.some(f=>/家庭总收入|个人总资产/.test(f.label)),'total rows are not writable positions');
 note('markers-ids-and-totals',{markers:marks.length,idParts:ids.length,locks:base.targets.length});
 // empty header corner removed, the merged english title spans two rows (rows 2-3 of the grid)
 assert(base.raw.structure.headerCellsRemoved>=1);
 // ---- locks reach the manual frame and the submit recheck, not just the screen
 const lockRect=base.targets[0].rect;
 await assert.rejects(processPDF({pdf:make('memberTable',{}),sourceHash:base.sourceHash,page:0,dryRun:true,
   plans:[{page:0,edits:{m0_1:'x'},manual:[{id:'m0_1',rect:[lockRect[0]+3,lockRect[1]+3,lockRect[2]-3,lockRect[3]-3]}]}]}),/保护区域/);
 await assert.rejects(processPDF({pdf:make('memberTable',{}),sourceHash:base.sourceHash,page:0,dryRun:true,plans:[{page:0,edits:{p0_s999:'x'}}]}),/未识别、不可写或已失效/);
 // a field that exists is writable; the same write on a locked row id is refused because that id is never offered
 const nm=nameKey[0];
 const ok=await processPDF({pdf:make('memberTable',{}),sourceHash:base.sourceHash,page:0,plans:[{page:0,edits:{[nm.id]:'林小明'}}]});
 assert.equal(ok.checks.reopenedText[nm.id],'林小明');
 note('locks-reach-manual-and-submit',{writtenId:nm.id});
 // ---- 9 x 5 asset grid: stable row titles and person columns
 for(const [k,o] of Object.entries({simp:{},trad:{trad:true},fill:{style:'fill'}})){
  const r=await run('assetTable',o);
  const cells=r.fields.filter(f=>f.structure&&f.structure.rowTitle);
  assert.equal(cells.length,45,k+' 45 cells');
  assert.equal(new Set(cells.map(f=>f.structure.row)).size,9);
  assert.equal(new Set(cells.map(f=>f.structure.member)).size,5);
  for(let n=1;n<=9;n++)assert.equal(cells.filter(f=>f.label.includes('('+n+')')).length,5,k+' row '+n);
  assert(cells.every(f=>!f.key&&f.status==='needsConfirm'));
  assert.equal(r.raw.structure.tables[0].members.length,5);
  assert.equal(r.fields.filter(f=>/空白位置/.test(f.label)).length,0,k+' no stray blanks');
 }
 note('asset-grid-9x5',{cells:45,rows:9,columns:5});
 // ---- address blocks: gutter cells are not positions; no address key goes to the applicant; relatives area is not the applicant
 const addr=await run('addressBlocks',{});
 assert.equal(addr.raw.structure.gutters,4);
 assert(!addr.fields.some(f=>f.rect[0]>=238&&f.rect[2]<=254),'no field in the gutter column');
 assert(!addr.fields.some(f=>/^person\.(address|postal)/.test(f.key)));
 const rel=addr.fields.find(f=>/地址/.test(f.label));assert(rel&&rel.key===''&&rel.status==='needsConfirm'&&/亲属|角色不明/.test(rel.bindNote));
 const addrT=await run('addressBlocks',{trad:true});
 assert.equal(addrT.raw.structure.gutters,4);assert(!addrT.fields.some(f=>/^person\.address/.test(f.key)));
 note('gutter-and-address-roles',{gutters:addr.raw.structure.gutters,relatives:rel.bindNote});
 // ---- signature column and column headers
 for(const o of [{},{trad:true}]){
  const c=await run('columns',o);
  assert.equal(c.raw.structure.columnLocks,5);assert.equal(c.targets.length,5);
  assert(c.targets.every(t=>/列标题/.test(t.rule)&&t.source==='structure'));
  assert(!c.fields.some(f=>/签署|簽署/.test(f.label)),'signature column has no writable position');
  const names=c.fields.filter(f=>/^姓名/.test(f.label));assert.equal(names.length,5);
  assert.equal(names.filter(f=>f.key==='person.name').length,1);assert(/申请者|申請者/.test(names.find(f=>f.key).label));
  const parts=c.fields.filter(f=>/号码|括号内/.test(f.label));assert.equal(parts.length,10);assert(parts.every(f=>!f.key));
  const t=c.targets[0].rect;
  await assert.rejects(processPDF({pdf:make('columns',o),sourceHash:c.sourceHash,page:0,dryRun:true,plans:[{page:0,edits:{m0_1:'x'},manual:[{id:'m0_1',rect:[t[0]+4,t[1]+3,t[2]-4,t[3]-3]}]}]}),/保护区域/);
 }
 note('signature-column-five-locks',{locks:5});
 // ---- the old logical table is kept; a closed block is not reported as the whole page when other blocks exist
 const addrLT=addr.logicalTables;
 assert.notEqual(addrLT.status,'complete');assert(addrLT.regionTables.length>=2);
 const asset=await run('assetTable',{});assert.equal(asset.logicalTables.regionTableCount,1);
 note('lone-block-not-page-complete',{status:addrLT.status,regions:addrLT.regionTables.length,reason:addrLT.reason});
 // ---- old behaviour stays: a plain "Name:" cell still keys to the applicant
 const mix=await run('mixed',{});assert(mix.fields.some(f=>f.key==='person.name'&&f.method==='widget'));
 // ---- v0.7.0 return fixes -------------------------------------------------------------------------------------------
 const tickMark={kind:'mark',mark:'tick',confirmed:true};
 const dry=(pdf,r,plan)=>processPDF({pdf,sourceHash:r.sourceHash,page:0,dryRun:true,plans:[{page:0,...plan}]});
 const hit=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
 // a line whose left side names a total or a sum over the person columns is not an ordinary writable position (also by manual frame)
 for(const trad of [false,true]){
  const pdf=make('totals',{trad}),r=await processPDF({pdf,page:0});
  const rl=r.targets.filter(t=>/同行左侧/.test(t.rule));
  assert.equal(rl.length,2,'two total lines locked (trad='+trad+')');
  assert(rl.some(t=>/总资产/.test(t.rule))&&rl.some(t=>/公式/.test(t.rule)),'one by the title word, one by the sum formula');
  assert.equal(r.fields.length,2,'the phone line and the remark line stay writable');
  assert(r.fields.every(f=>!rl.some(t=>hit(f.rect,t.rect))),'no field under a lock');
  for(const t of rl){
   const q=t.rect;
   await assert.rejects(dry(pdf,r,{edits:{m0_1:'123'},manual:[{id:'m0_1',rect:[q[0]+4,q[1]+2,q[2]-4,q[3]-2]}]}),/不能在保护区域补填/);
   await assert.rejects(dry(pdf,r,{edits:{p0_s0:'1',p0_s9:'123'}}),/未识别、不可写或已失效/);
  }
  const ok=await dry(pdf,r,{edits:Object.fromEntries(r.fields.map((f,i)=>[f.id,String(100+i)]))});
  assert.equal(ok.checked,2);
  note('row-context-locks-'+(trad?'trad':'simp'),{locked:rl.map(t=>t.rule),writable:r.fields.length});
 }
 // a long bracketed remark that mentions signing describes the row, it does not make it a signature row
 for(const trad of [false,true]){
  const pdf=make('assetTable',{trad,remarks:true}),r=await processPDF({pdf,page:0});
  assert.equal(r.targets.length,0,'no lock from the remark (trad='+trad+')');assert.equal(r.fields.length,45);
  const edits={};r.fields.forEach((f,i)=>{edits[f.id]=String(2000+i*3)});
  assert.equal(new Set(Object.values(edits)).size,45);
  const w=await processPDF({pdf,sourceHash:r.sourceHash,page:0,plans:[{page:0,edits}]});
  assert.equal(Object.keys(w.checks.reopenedText).length,45);
  for(const [id,v] of Object.entries(edits))assert.equal(w.checks.reopenedText[id],v);
  assert.equal(w.checks.pdfiumDelta.outsideChangedPixels,0);
  const re=await processPDF({pdf:w.pdf,page:0});
  const got=r.fields.filter(f=>{const t=re.raw.glyphs.filter(g=>{const x=(g.rect[0]+g.rect[2])/2,y=(g.rect[1]+g.rect[3])/2;return x>=f.rect[0]&&x<=f.rect[2]&&y>=f.rect[1]&&y<=f.rect[3]}).map(g=>g.text).join('');return t.trim()===edits[f.id]}).length;
  assert.equal(got,45,'45 different positions read back from the reopened file');
  note('remark-rows-writable-'+(trad?'trad':'simp'),{positions:45,distinct:45,reopened:got});
 }
 // the real signature row (title is the word itself) and the real signature column stay refused
 {
  const pdf=make('assetTable',{remarks:true,signRow:true}),r=await processPDF({pdf,page:0});
  assert.equal(r.fields.length,40);assert.equal(r.targets.length,5);assert(r.targets.every(t=>/签署/.test(t.rule)));
  const q=r.targets[0].rect;
  await assert.rejects(dry(pdf,r,{edits:{m0_1:'1'},manual:[{id:'m0_1',rect:[q[0]+6,q[1]+4,q[2]-6,q[3]-4]}]}),/不能在保护区域补填/);
  const cols=await run('columns',{trad:true});assert.equal(cols.targets.filter(t=>/列标题/.test(t.rule)).length,5);
  note('real-signature-still-refused',{rowLocks:r.targets.length,columnLocks:5});
 }
 // option sections: "only one" holds for the left column of its own section, sub choices and other sections are never excluded
 for(const trad of [false,true]){
  const pdf=make('sections',{trad}),r=await processPDF({pdf,page:0});
  const g=r.raw.structure.checkboxes.groups;
  const find=re=>g.find(x=>re.test(x.options.map(o=>o.option).join('|')));
  const plan=find(/计划甲|計劃甲/),sub=find(/同住|同住一/),area=find(/新界/),hobby=find(/阅读|閱讀/),other=find(/甲类|甲類/);
  assert.deepEqual([plan.options.length,plan.type],[3,'exclusive']);assert.deepEqual([sub.options.length,sub.type],[2,'unknown']);
  assert.deepEqual([area.options.length,area.type],[4,'exclusive']);assert.deepEqual([hobby.options.length,hobby.type],[2,'multiple']);
  assert.deepEqual([other.options.length,other.type],[2,'unknown']);
  assert(new Set([plan,sub,area,hobby,other].map(x=>x.group)).size===5,'five separate groups');
  const idOf=(grp,k)=>grp.options[k].id;
  // a plan and its own sub choice, a plan and an area: allowed together (different groups)
  const okAll=await dry(pdf,r,{edits:{[idOf(plan,2)]:tickMark,[idOf(sub,0)]:tickMark,[idOf(area,0)]:tickMark,[idOf(hobby,0)]:tickMark,[idOf(hobby,1)]:tickMark}});
  assert.equal(okAll.checked,5);
  await assert.rejects(dry(pdf,r,{edits:{[idOf(plan,0)]:tickMark,[idOf(plan,2)]:tickMark}}),/互斥组只能勾选一项/);
  await assert.rejects(dry(pdf,r,{edits:{[idOf(area,0)]:tickMark,[idOf(area,1)]:tickMark}}),/互斥组只能勾选一项/);
  // two columns of one section are still one group: the second column is on the same row as a first column box
  assert(area.options.some(o=>o.rect[0]>200),'a box of the right-hand column belongs to the area group');
  note('section-scope-'+(trad?'trad':'simp'),{groups:g.map(x=>[x.options.length,x.type])});
 }
 // "日期（日｜月｜年）": the order of the words splits the input; open frames, closed boxes and two word hints; a non date bracket is left alone
 for(const trad of [false,true]){
  const pdf=make('dateRows',{trad}),r=await processPDF({pdf,page:0});
  const seg=r.fields.filter(f=>f.structure&&f.structure.dateOrder);
  assert.equal(seg.length,8,'3 + 3 + 2 segments');
  const orders=[...new Set(seg.map(f=>f.structure.dateOrder))].sort();assert.deepEqual(orders,['日月年','月年']);
  assert(seg.every(f=>f.status==='needsConfirm'&&!f.key));
  const open=seg.filter(f=>f.structure.frame==='open'&&f.structure.dateOrder==='日月年').sort((a,b)=>a.rect[0]-b.rect[0]);
  assert.deepEqual(open.map(f=>f.structure.segment),['日','月','年']);assert(open[0].rect[2]<=open[1].rect[0]&&open[1].rect[2]<=open[2].rect[0],'segments do not overlap');
  assert(!r.fields.some(f=>/备注|備註/.test(f.label)&&f.structure&&f.structure.dateOrder),'a bracket with other words is not a date');
  const w=await processPDF({pdf,sourceHash:r.sourceHash,page:0,plans:[{page:0,edits:{[open[0].id]:'12',[open[1].id]:'05',[open[2].id]:'2026'}}]});
  assert.deepEqual(Object.values(w.checks.reopenedText),['12','05','2026']);
  note('date-segments-'+(trad?'trad':'simp'),{segments:seg.length,orders});
 }
 // drawn option squares: free squares and squares inside a member table are checkboxes; a digit comb stays text; no text crosses a tick position
 for(const trad of [false,true]){
  const pdf=make('drawn',{trad}),r=await processPDF({pdf,page:0});
  const sq=r.fields.filter(f=>f.shape==='drawnSquare');assert.equal(sq.length,5);
  assert(sq.every(f=>f.method==='glyphBox'&&f.autofill===false&&f.status==='needsConfirm'));
  const text=r.fields.filter(f=>f.method!=='glyphBox');
  assert.equal(text.filter(f=>f.rect[1]>595&&f.rect[3]<625).length,6,'the comb of six digit boxes stays text positions');
  for(const t of text)for(const s of sq)assert(!hit(t.rect,s.rect),'no text candidate crosses a tick position');
  const w=await processPDF({pdf,sourceHash:r.sourceHash,page:0,plans:[{page:0,edits:{[sq[0].id]:tickMark}}]});
  assert.equal(w.checks.reopenedText[sq[0].id],'[mark]');assert.equal(w.checks.pdfiumDelta.outsideChangedPixels,0);
  await assert.rejects(dry(pdf,r,{edits:{[sq[1].id]:'x'}}),/已人工确认/);
  note('drawn-squares-'+(trad?'trad':'simp'),{squares:sq.length,combTextPositions:6});
 }
 // a plain "名字" row is still the applicant's name; English rows and a given-name next to a surname are not
 {
  const r=await run('nameRows',{});
  const named=r.fields.filter(f=>f.key==='person.name');assert.equal(named.length,1);assert(/名字/.test(named[0].label)&&!/英文/.test(named[0].label));
  const english=r.fields.find(f=>/英文名字/.test(f.label));assert.equal(english.key,'');
  const given=r.fields.find(f=>/^名字/.test(f.label)&&f.id!==named[0].id);assert.equal(given.key,'');assert(/姓/.test(given.statusReason||given.bindNote||''));
  note('name-alias-kept-and-guarded',{keyed:named.length});
 }
 fs.writeFileSync(__dirname+'/structure-results.json',JSON.stringify(out,null,2)+'\n');
 console.log('structure-test OK',{checks:out.checks.length});
})().catch(e=>{console.error(e);process.exit(1)});
