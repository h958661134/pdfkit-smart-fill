'use strict';
// v0.5.0 P049: manual-frame conflicts are reported as object reasons and pixel reasons, apart. Synthetic PDFs only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {sample}=require('./v5-sample.cjs');
(async()=>{
 const {processPDF}=require('../server.cjs');
 const out={item:'P049',checks:[]};const note=(n,e={})=>out.checks.push({name:n,evidence:e});
 const pdf=sample().toString('base64');
 const hash=(await processPDF({pdf,page:0})).sourceHash;
 const frame=(page,rect,extra={})=>processPDF({pdf,sourceHash:hash,plans:[{page,manual:[{id:'m'+page+'_1',rect}],edits:{['m'+page+'_1']:'Hello'}}],...extra});
 const refuse=async(name,p,...parts)=>{
  let msg='';try{await p}catch(e){msg=e.message}
  assert(msg,name+' should be refused');for(const part of parts)assert.match(msg,part,name+': '+msg);
  note(name,{message:msg});return msg;
 };
 // scan page = page 7: whole-page image, white paper, a stamp (450-540 x 640-736) and a smudge (75-165 x 232-320)
 const scan=await processPDF({pdf,page:7});
 assert.equal(scan.blocked,'');
 const white=await frame(7,[60,400,300,440]);
 const pr=white.writes[0].probe;
 assert.equal(pr.object.ok,true);assert.equal(pr.pixel.ok,true);assert.equal(pr.pixel.scanBase,true);
 assert(['uniform','white'].includes(pr.pixel.status));
 note('white-scan-paper-accepts-manual-frame',{probe:pr});
 await refuse('stamp-refused-with-source',frame(7,[460,660,520,700]),/像素检查/,/印章|深色/,/对象检查：框内没有/);
 await refuse('unclear-smudge-goes-to-human',frame(7,[90,250,150,290]),/人工核验/,/像素检查/);
 // text on a normal page: the object check names the text, the pixel check is not reached
 await refuse('over-body-text',frame(0,[40,720,100,744]),/文字|图案/,/对象检查：压到正文文字/);
 await refuse('over-native-control',frame(0,[200,720,300,740]),/不能覆盖控件/,/对象检查：压到原生控件/);
 await refuse('over-locked-field-region',frame(0,[200,670,300,690]),/不能覆盖控件|保护区/,/对象检查/);
 await refuse('over-annotation',frame(2,[495,735,540,765]),/批注/,/对象检查：压到批注/);
 // two frames overlapping each other
 await refuse('frame-overlap',processPDF({pdf,sourceHash:hash,plans:[{page:7,manual:[{id:'m7_1',rect:[60,400,200,440]},{id:'m7_2',rect:[150,410,260,450]}],edits:{m7_1:'a',m7_2:'b'}}]}),/重叠/,/对象检查：与已有补填框重叠/);
 // the full-page image never forbids every frame: several blank frames at once are fine
 const many=await processPDF({pdf,sourceHash:hash,plans:[{page:7,manual:[{id:'m7_1',rect:[60,400,200,440]},{id:'m7_2',rect:[250,400,400,440]},{id:'m7_3',rect:[60,340,200,380]}],edits:{m7_1:'a',m7_2:'b',m7_3:'c'}}]});
 assert.equal(many.writes.length,3);
 note('blank-scan-allows-many-frames',{writes:many.writes.length});
 // after a real write the page reopens with the text and nothing outside the frame changed
 assert.equal(many.checks.pdfiumDelta.outsideChangedPixels,0);
 // dry run gives the same verdict as the submit
 await refuse('dry-run-same-verdict',frame(7,[460,660,520,700],{dryRun:true}),/像素检查/);
 assert.equal((await frame(7,[60,400,300,440],{dryRun:true})).ok,true);
 fs.writeFileSync(path.join(__dirname,'conflict-results.json'),JSON.stringify(out,null,1)+'\n');
 console.log('conflict-test OK',JSON.stringify({checks:out.checks.length}));
})().catch(e=>{console.error(e);process.exit(1)});
