'use strict';
// v0.4.0 P017: image / scan page and region classification. Synthetic PDFs only; no OCR.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {build,PAGES}=require('./regions-sample.cjs');
(async()=>{
 const {processPDF}=require('../server.cjs');
 const f=build(),pdf=f.pdf.toString('base64');const results={item:'P017',pages:[],checks:[]};
 const note=(n,e={})=>results.checks.push({name:n,evidence:e});
 const got={};
 for(let i=0;i<PAGES.length;i++){
  const d=await processPDF({pdf,page:i}),r=d.regions;
  assert(r,'regions present');assert.equal(r.pageType,PAGES[i].expect,PAGES[i].id+' => '+r.pageType);
  assert.equal(r.ocr,false);assert.equal(r.writeAuthorization,false);
  for(const x of r.regions){assert(x.basis&&x.type&&Array.isArray(x.rect)&&x.rect.length===4,'region fields');assert(x.rect[2]>x.rect[0]&&x.rect[3]>x.rect[1])}
  got[PAGES[i].id]=r;
  results.pages.push({id:PAGES[i].id,expect:PAGES[i].expect,pageType:r.pageType,basis:r.basis,counts:r.counts,regions:r.regions.map(x=>({type:x.type,rect:x.rect,basis:x.basis}))});
 }
 const near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<2);
 // coordinates are PDF user space points
 assert(near(got['mixed'].regions.find(x=>x.type==='picture').rect,[60,420,300,580]),'picture rect');
 assert(near(got['text-with-icon'].regions.find(x=>x.type==='icon').rect,[500,740,524,764]),'icon rect');
 note('coordinates',{picture:[60,420,300,580],icon:[500,740,524,764]});
 // a tiny icon never turns a text page into an image page
 assert.equal(got['text-with-icon'].counts.icon,1);assert.equal(got['text-with-icon'].counts.picture,0);
 // scan with a hidden text layer: evidence says hidden chars, and its text is not reported as visible text
 const sl=got['scan-text-layer'].regions[0];
 assert.equal(sl.evidence.textLayer,'invisible');assert(sl.evidence.hiddenChars>20&&sl.evidence.visibleChars===0);
 assert.equal(got['scan-text-layer'].counts.text,0);
 note('hidden-text-layer',sl.evidence);
 // plain scan: no text at all
 assert.equal(got['scan'].regions[0].evidence.visibleChars+got['scan'].regions[0].evidence.hiddenChars,0);
 // overlap page: text block flagged as overlapping the picture
 const ov=got['image-text-overlap'];
 assert.equal(ov.regions.find(x=>x.type==='imageTextOverlap').evidence.visibleChars>=8,true);
 assert(ov.regions.some(x=>x.type==='text'&&x.evidence.overlapsImages.length>0));
 assert(ov.regions.some(x=>x.type==='text'&&x.evidence.overlapsImages.length===0),'heading outside the picture');
 note('overlap',{counts:ov.counts});
 // render evidence + resolution evidence exist
 const pic=got['picture-only'].regions[0];
 assert.equal(pic.evidence.pixels[0],16);assert(pic.evidence.dpi>0&&pic.evidence.inkRatio>0.3);
 note('render-evidence',pic.evidence);
 // classification adds no write permission: a page of pure image offers no field or control
 const d=await processPDF({pdf,page:2});assert.equal(d.fields.length,0);assert.equal(d.controls.length,0);
 note('no-authorization',{fields:0,controls:0});
 results.summary={pages:results.pages.length,checks:results.checks.length};
 fs.writeFileSync(path.join(__dirname,'regions-results.json'),JSON.stringify(results,null,1));
 console.log('regions-test OK',JSON.stringify(results.summary));
})().catch(e=>{console.error(e);process.exit(1)});
