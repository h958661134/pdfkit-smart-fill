'use strict';
// v0.7.0 item 3: printed squares (U+F0A8) are page text, not controls. Groups, exclusive / multiple rules from text only,
// confirmed manual tick written as a vector mark and found again on reopen. Synthetic PDFs only.
const fs=require('node:fs'),assert=require('node:assert/strict');
const S=require('./v7-sample.cjs');
(async()=>{
 const {processPDF}=require('../server.cjs');
 const out={item:'v0.7.0-checkbox',checks:[]};const note=(n,e={})=>out.checks.push({name:n,evidence:e});
 const make=(opt={})=>S.build([S.squares(opt)]).toString('base64');
 const tick={kind:'mark',mark:'tick',confirmed:true};
 for(const trad of [false,true]){
  const pdf=make({trad}),r=await processPDF({pdf,page:0});
  const cb=r.raw.structure.checkboxes;
  assert.equal(cb.glyphBoxes,8);assert.equal(cb.nativeControls,0);assert.equal(r.controls.length,0);
  assert.equal(r.fields.filter(f=>f.method==='glyphBox').length,8);
  assert(r.fields.filter(f=>f.method==='glyphBox').every(f=>f.autofill===false&&!f.key&&f.status==='needsConfirm'&&f.mark==='tick'));
  const g=cb.groups;assert.equal(g.length,3);
  const lang=g.find(x=>x.options.length===3&&x.type==='exclusive');assert(lang,'the group that says only-one is exclusive');
  const hobby=g.find(x=>/兴趣|興趣/.test(x.title));assert.equal(hobby.type,'unknown');assert.equal(hobby.options.length,3);
  const gender=g.find(x=>/性别|性別/.test(x.title));assert.equal(gender.type,'unknown');assert.equal(gender.sensitive,true);assert.equal(gender.options.length,2);
  assert.equal(g.filter(x=>x.sensitive).length,1);
  note('groups-'+(trad?'trad':'simp'),{groups:g.map(x=>[x.options.length,x.type,x.sensitive])});
 }
 // write a confirmed tick, reopen, find exactly one new vector path in the square and no pixel change outside
 const pdf=make({}),r=await processPDF({pdf,page:0});
 const boxes=r.fields.filter(f=>f.method==='glyphBox');
 const lang=boxes.filter(f=>f.groupType==='exclusive'),hobby=boxes.filter(f=>/兴趣/.test(f.label)),gender=boxes.filter(f=>/性别/.test(f.label));
 const w=await processPDF({pdf,sourceHash:r.sourceHash,page:0,plans:[{page:0,edits:{[lang[1].id]:tick,[hobby[0].id]:tick,[hobby[2].id]:tick,[gender[0].id]:tick}}]});
 assert.equal(w.writes.length,4);
 for(const f of [lang[1],hobby[0],hobby[2],gender[0]]){assert.equal(w.checks.reopenedText[f.id],'[mark]');assert(w.checks.marks[f.id])}
 assert.equal(w.checks.pdfiumDelta.outsideChangedPixels,0);assert.equal(w.checks.pages[0].outside,0);
 // the filled copy: squares stay squares, the page text is unchanged, the new marks are paths
 const re=await processPDF({pdf:w.pdf,page:0});
 assert.equal(re.raw.structure.checkboxes.glyphBoxes,8);
 assert.equal(re.raw.glyphs.map(g=>g.text).join(''),r.raw.glyphs.map(g=>g.text).join(''));
 note('tick-written-and-reopened',{ticks:4,outside:w.checks.pages[0].outside});
 // rules
 const rejectWith=async(edits,re2)=>assert.rejects(processPDF({pdf,sourceHash:r.sourceHash,page:0,dryRun:true,plans:[{page:0,edits}]}),re2);
 await rejectWith({[lang[0].id]:tick,[lang[1].id]:tick},/互斥组只能勾选一项/);
 await rejectWith({[lang[0].id]:{kind:'mark',mark:'tick'}},/已人工确认/);
 await rejectWith({[lang[0].id]:{kind:'mark',mark:'tick',confirmed:false}},/已人工确认/);
 await rejectWith({[lang[0].id]:'x'},/已人工确认/);
 await rejectWith({[lang[0].id]:{kind:'mark',mark:'cross',confirmed:true}},/已人工确认/);
 // a tick can not be written into a text field or the other way round, and a square id from another page is not offered
 const blocks=await processPDF({pdf:make({}),page:0});
 await assert.rejects(processPDF({pdf,sourceHash:r.sourceHash,page:0,dryRun:true,plans:[{page:0,edits:{p0_t999:tick}}]}),/未识别、不可写或已失效/);
 // an unknown group allows several ticks (no guess), an exclusive group allows one, and nothing is ticked without a request
 const none=await processPDF({pdf,sourceHash:r.sourceHash,page:0,dryRun:true,plans:[{page:0,edits:{[hobby[0].id]:tick,[hobby[1].id]:tick}}]});
 assert.equal(none.checked,2);
 note('rules',{exclusiveDouble:'rejected',unconfirmed:'rejected',textIntoSquare:'rejected',unknownMultiple:'allowed'});
 // member table: squares sit inside member cells, grouped by cell, never keyed, never auto-filled
 const mt=await processPDF({pdf:S.build([S.memberTable({})]).toString('base64'),page:0});
 const gs=mt.raw.structure.checkboxes;assert.equal(gs.glyphBoxes,6);assert.equal(gs.groups.length,3);
 assert(gs.groups.every(x=>x.grouping==='cell'&&x.sensitive&&x.type==='unknown'));
 assert(mt.fields.filter(f=>f.method==='glyphBox').every(f=>/申请者|家庭成员/.test(f.label)&&!f.key));
 note('member-cell-groups',{groups:gs.groups.length});
 fs.writeFileSync(__dirname+'/checkbox-results.json',JSON.stringify(out,null,2)+'\n');
 console.log('checkbox-test OK',{checks:out.checks.length});
})().catch(e=>{console.error(e);process.exit(1)});
