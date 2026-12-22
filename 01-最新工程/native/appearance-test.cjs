'use strict';
// v0.5.0 A030: real AcroForm text-field appearance (AP) and font-resource evidence, before / after a save and a reopen.
// No second device and no printer here: those are recorded as "未测". The font-condition re-check below is a LOCAL SIMULATION
// (the font name in the saved file is renamed), it is not a second machine.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {sample,build,text}=require('./v5-sample.cjs');
function png(buf){
 let p=8,w=0,h=0;const idat=[];
 while(p<buf.length){const n=buf.readUInt32BE(p),t=buf.toString('latin1',p+4,p+8);
  if(t==='IHDR'){w=buf.readUInt32BE(p+8);h=buf.readUInt32BE(p+12);assert.equal(buf[p+16],8);assert.equal(buf[p+17],2);}
  if(t==='IDAT')idat.push(buf.subarray(p+8,p+8+n));p+=12+n;}
 const raw=zlib.inflateSync(Buffer.concat(idat)),bpp=3,row=w*bpp,out=Buffer.alloc(h*row);
 for(let y=0;y<h;y++){const f=raw[y*(row+1)];
  for(let x=0;x<row;x++){const v=raw[y*(row+1)+1+x],a=x>=bpp?out[y*row+x-bpp]:0,u=y?out[(y-1)*row+x]:0,c=x>=bpp&&y?out[(y-1)*row+x-bpp]:0;
   let add=0;if(f===1)add=a;else if(f===2)add=u;else if(f===3)add=(a+u)>>1;else if(f===4){const q=a+u-c,pa=Math.abs(q-a),pb=Math.abs(q-u),pc=Math.abs(q-c);add=pa<=pb&&pa<=pc?a:pb<=pc?u:c;}
   out[y*row+x]=(v+add)&255;}}
 return {w,h,rgb:out};
}
// ink inside a PDF-point rectangle (2 pixels per point) plus a coarse signature of the pixels
function inkIn(img,r){
 let n=0;const hash=crypto.createHash('sha256');
 for(let y=img.h-Math.floor(r[3]*2);y<img.h-Math.ceil(r[1]*2);y++)for(let x=Math.ceil(r[0]*2);x<Math.floor(r[2]*2);x++){
  const o=3*(y*img.w+x),m=Math.min(img.rgb[o],img.rgb[o+1],img.rgb[o+2]);if(m<160)n++;hash.update(Buffer.from([m>>4]));
 }
 return {ink:n,sig:hash.digest('hex').slice(0,16)};
}
(async()=>{
 const {processPDF}=require('../server.cjs');
 const out={item:'A030',checks:[],notTested:[]};const note=(n,e={})=>out.checks.push({name:n,evidence:e});
 const pdf=sample().toString('base64');
 const a=await processPDF({pdf,page:0});
 const nameField=a.fields.find(f=>f.key==='person.name');assert(nameField);
 const value='林晓 Alice';
 const w=await processPDF({pdf,sourceHash:a.sourceHash,plans:[{page:0,edits:{[nameField.id]:value}}]});
 const fe=w.fontEvidence;assert(fe&&fe.items.length===1);
 const it=fe.items[0];
 assert.equal(it.hasCJK,true);assert.equal(it.before.hasAP,false);assert.equal(it.after.hasAP,true);
 assert(it.after.usedFonts.length>=1&&it.after.fonts.length>=1);
 assert(it.after.fonts.every(f=>'embedded' in f&&'baseFont' in f&&'from' in f));
 assert(['nonEmbedded','embedded','standard','unknown'].includes(it.verdict));
 assert.equal(it.ink.grew,true);assert(it.ink.after>0);
 assert.match(fe.crossDevice,/未实测/);
 assert.equal(w.checks.reopenedText[nameField.id],value);
 note('write-collects-ap-and-font-evidence',{verdict:it.verdict,reason:it.reason,before:{hasAP:it.before.hasAP},after:{fonts:it.after.fonts,used:it.after.usedFonts},ink:it.ink});
 // save + reopen: the saved copy is analysed again and the same font set comes back as "before" of the next write
 const out1=w.pdf;
 const re=await processPDF({pdf:out1,page:0});
 assert.equal(re.pageCount,8);
 assert.equal(re.raw.widgets.find(x=>x.name==='Name').value,value);
 // the reopened copy reports its own appearance: the same fonts that the write reported as "after"
 const reAp=re.raw.widgets.find(x=>x.name==='Name').appearance;
 assert.equal(reAp.hasAP,true);assert(reAp.fonts.length>=1);
 assert.deepEqual(reAp.fonts.map(f=>f.baseFont+f.embedded).sort(),it.after.fonts.map(f=>f.baseFont+f.embedded).sort());
 const untouched=a.raw.widgets.find(x=>x.name==='Name').appearance;assert.equal(untouched.hasAP,false);
 const fmt=f=>f.baseFont+':'+(f.embedded?'embedded':'not-embedded');
 note('reopen-before-after-compare',{before:{hasAP:untouched.hasAP},afterWrite:it.after.fonts.map(fmt),afterReopen:reAp.fonts.map(fmt),sameFonts:true,verdict:it.verdict});
 // reader check on a stub: an AP whose font declares FontFile2 is "embedded", one without is not (tests the C++ reader; the stub is not a real font)
 const apBody=font=>['<< /Type /XObject /Subtype /Form /BBox [0 0 270 24] /Resources << /Font << /F1 @1 >> >> /Length 40 >>\nstream\nBT /F1 11 Tf 2 6 Td (Old) Tj ET\nendstream',font];
 const embeddedFont='<< /Type /Font /Subtype /Type0 /BaseFont /AAAAAA+Stub /Encoding /Identity-H /DescendantFonts [@2] >>';
 const desc='<< /Type /Font /Subtype /CIDFontType2 /BaseFont /AAAAAA+Stub /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor @3 >>';
 const fdE='<< /Type /FontDescriptor /FontName /AAAAAA+Stub /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 @4 >>';
 const fdN='<< /Type /FontDescriptor /FontName /AAAAAA+Stub /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>';
 const stubStream='<< /Length 4 >>\nstream\nXXXX\nendstream';
 const stub=(fd,withFile)=>build([{c:text(40,700,10,'Name:'),widgets:[{name:'St',rect:[110,692,380,716],v:'Old',ap:[...apBody(embeddedFont),desc,fd,...(withFile?[stubStream]:[])]}]}]).toString('base64');
 for(const [label,fd,file,expect] of [['declared-embedded',fdE,true,true],['declared-not-embedded',fdN,false,false]]){
  const sp=stub(fd,file);const sa=await processPDF({pdf:sp,page:0});
  const ap=sa.raw.widgets[0].appearance;
  assert.equal(ap.hasAP,true);assert.equal(ap.fonts.length,1);assert.equal(ap.fonts[0].embedded,expect,label);
  note('reader-'+label,{appearance:ap.fonts[0]});
 }
 // local simulated font condition: rename the substitute font in the saved bytes, re-render and compare the field area
 const bytes=Buffer.from(out1,'base64');
 const names=it.after.fonts.filter(f=>!f.embedded&&f.baseFont&&f.baseFont!=='Helvetica').map(f=>f.baseFont);
 const target=names[0]||'';
 let simulated={skipped:'no non-embedded CJK substitute font in the saved copy'};
 if(target){
  const fake='Zz'+'Q'.repeat(target.length-2);
  const swapped=Buffer.from(bytes.toString('latin1').split(target).join(fake),'latin1');
  assert.equal(swapped.length,bytes.length);
  const imgA=png(Buffer.from((await processPDF({pdf:out1,page:0})).image,'base64'));
  const resB=await processPDF({pdf:swapped.toString('base64'),page:0});
  const imgB=png(Buffer.from(resB.image,'base64'));
  const a1=inkIn(imgA,nameField.rect),b1=inkIn(imgB,nameField.rect);
  assert(a1.ink>0&&b1.ink>0,'text still renders when the font name cannot be resolved');
  assert.equal(resB.raw.widgets.find(x=>x.name==='Name').value,value,'field value survives the renamed font');
  simulated={renamed:target+' -> '+fake,original:a1,substituted:b1,identicalRender:a1.sig===b1.sig,
   meaning:'LOCAL simulation only: the font name in the saved file is renamed so PDFium has to pick another substitute. It is not a second machine.'};
 }
 note('local-simulated-font-condition',simulated);
 out.notTested=['第二台字体环境不同的设备重开中文副本（需实机）','打印输出与纸面字形比对（需打印机）','Adobe Acrobat / 其他阅读器的字体替代行为'];
 out.verdictSummary=fe.summary;
 fs.writeFileSync(path.join(__dirname,'appearance-results.json'),JSON.stringify(out,null,1)+'\n');
 console.log('appearance-test OK',JSON.stringify({checks:out.checks.length,verdict:it.verdict,summary:fe.summary}));
})().catch(e=>{console.error(e);process.exit(1)});
