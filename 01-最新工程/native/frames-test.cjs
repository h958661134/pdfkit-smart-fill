'use strict';
// v0.4.0 P055: C++ re-validation of manual frames (move / resize), plus the dry-run used by the workbench. Synthetic PDF only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {sample}=require('./v4-sample.cjs');
(async()=>{
 const {processPDF}=require('../server.cjs');
 const results={item:'P055',checks:[]};const note=(n,e={})=>results.checks.push({name:n,evidence:e});
 const pdf=sample().toString('base64');
 const d=await processPDF({pdf,page:0});
 const plan=(manual,edits,extra={})=>({page:0,edits,manual:manual.map(([id,rect])=>({id,rect})),...extra});
 const call=(plans,extra={})=>processPDF({pdf,sourceHash:d.sourceHash,plans,...extra});
 const reject=async(name,promise,match)=>{await assert.rejects(promise,match,name);note(name,{rejected:String(match)})};
 const ok=[80,200,260,240];
 // 1. baseline: write path accepts a frame in the free area; dry run says so without producing a file
 const w=await call([plan([['m0_1',ok]],{m0_1:'Hello'})]);assert(w.pdf&&w.writes.length===1);
 const dry=await call([plan([['m0_1',ok]],{m0_1:'Hello'})],{dryRun:true});
 assert.equal(dry.ok,true);assert.equal(dry.dryRun,true);assert.equal(dry.saved,false);assert(!dry.pdf);assert.deepEqual(dry.frames,['m0_1']);
 note('dry-run-validates-without-output',{frames:dry.frames,checked:dry.checked});
 // 2. the same frame moved/resized to a legal new place is accepted, an empty frame too
 for(const r of [[300,200,480,240],[80,150,200,200],[80,200,100,215]])
  assert.equal((await call([plan([['m0_1',r]],{m0_1:'Hi'})],{dryRun:true})).ok,true);
 assert.equal((await call([plan([['m0_1',[300,200,480,240]]],{})],{dryRun:true})).ok,true);
 note('legal-move-and-resize',{});
 // 3. refusals
 await reject('onto-control',call([plan([['m0_1',[200,340,300,362]]],{m0_1:'x'})],{dryRun:true}),/不能覆盖控件|保护区/);
 await reject('onto-body-text',call([plan([['m0_1',[40,285,330,300]]],{m0_1:'x'})],{dryRun:true}),/有文字|边线|图案|保护区|控件/);
 await reject('below-min-size',call([plan([['m0_1',[80,200,88,205]]],{m0_1:'x'})],{dryRun:true}),/太小/);
 await reject('outside-page',call([plan([['m0_1',[560,200,640,240]]],{m0_1:'x'})],{dryRun:true}),/太小|超过页面/);
 await reject('frame-overlap',call([plan([['m0_1',[80,200,200,240]],['m0_2',[150,210,260,250]]],{m0_1:'x',m0_2:'y'})],{dryRun:true}),/重叠/);
 await reject('capacity',call([plan([['m0_1',[80,200,100,215]]],{m0_1:'This text cannot fit in a tiny frame'})],{dryRun:true}),/放不下|容量/);
 // 4. native / detected frames cannot be redirected through the manual list
 const native=d.fields.find(f=>f.method==='widget');assert(native);
 await reject('native-id-as-manual',call([plan([[native.id,[300,200,480,240]]],{[native.id]:'x'})],{dryRun:true}),/补填标识无效/);
 await reject('wrong-page-prefix',call([plan([['m5_1',ok]],{m5_1:'x'})],{dryRun:true}),/补填标识无效/);
 // moving a native field's rect has no effect: the rectangle always comes from the analysis
 const edited=await call([plan([],{[native.id]:'Bob'})]);
 assert.deepEqual(edited.writes[0].rect,native.rect);
 note('native-rect-from-analysis',{id:native.id,rect:native.rect});
 // 5. a dry run leaves no state behind: a normal write afterwards reports the same writes (file IDs differ per save, as before)
 const again=await call([plan([['m0_1',ok]],{m0_1:'Hello'})]);assert.deepEqual(again.writes,w.writes);
 note('write-result-unchanged-after-dry-run',{writes:again.writes.length});
 // 6. placement after a move: write the frame at its new rect and read the text back inside it
 const moved=[300,150,520,190];
 const m=await call([plan([['m0_1',moved]],{m0_1:'Moved'})]);
 const re=await processPDF({pdf:m.pdf,page:0});
 const run=re.raw.runs.find(x=>x.text==='Moved');assert(run);
 assert(run.rect[0]>=moved[0]&&run.rect[2]<=moved[2]&&run.rect[1]>=moved[1]&&run.rect[3]<=moved[3],JSON.stringify(run.rect));
 note('written-inside-moved-frame',{frame:moved,run:run.rect});
 results.summary={checks:results.checks.length};
 fs.writeFileSync(path.join(__dirname,'frames-results.json'),JSON.stringify(results,null,1));
 console.log('frames-test OK',JSON.stringify(results.summary));
})().catch(e=>{console.error(e);process.exit(1)});
