'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {processPDF}=require('../server.cjs');
// Create new documents without sample IDs, existing generator output or known hashes.
function makeDocument(native=false,rotate=false){
 const pages=[
 'BT /F 13 Tf 50 730 Td (Name:) Tj 270 0 Td (Age:) Tj ET\n110 720 180 28 re S 380 720 60 28 re S\nBT /F 13 Tf 50 670 Td (Email:) Tj ET\n110 666 m 350 666 l S\nBT /F 13 Tf 50 610 Td (Phone:) Tj ET\nBT /F 13 Tf 50 540 Td (Reference:) Tj ET\n137 530 240 30 re S',
 'BT /F 12 Tf 58 680 Td (Name) Tj 240 0 Td (Phone) Tj ET\n50 665 495 40 re S\n130 665 m 130 705 l S 285 665 m 285 705 l S 350 665 m 350 705 l S',
 'BT /F 14 Tf 40 755 Td (Page three - notes) Tj ET\n'
 ];
 const obj=['<< /Type /Catalog /Pages 2 0 R '+(native?'/AcroForm << /Fields [10 0 R 11 0 R] /DR << /Font << /Helv 3 0 R >> >> /DA (/Helv 11 Tf 0 g) >>':'')+' >>',
 '<< /Type /Pages /Count 3 /Kids [4 0 R 6 0 R 8 0 R] >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 pages.forEach((stream,i)=>{
  obj.push('<< /Type /Page /Parent 2 0 R /Resources << /Font << /F 3 0 R >> >> /MediaBox [0 0 600 800] /Contents '+(5+i*2)+' 0 R '+(native&&i===2?'/Annots [10 0 R 11 0 R] ':'')+(rotate?'/Rotate 90 ':'')+'>>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
 });
 if(native)for(const [i,key] of ['Email','Name'].entries())obj.push('<< /Type /Annot /Subtype /Widget /P 8 0 R /FT /Tx /T ('+key+') /DA (/Helv 11 Tf 0 g) /F 4 /Ff '+i+' /Rect [60 '+(650-i*50)+' 360 '+(680-i*50)+'] >>');
 let s='%PDF-1.7\n',offsets='';
 obj.forEach((o,i)=>{offsets+=String(s.length).padStart(10,'0')+' 00000 n \n';s+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});
 const last=s.length;
 return Buffer.from(s+'xref\n0 '+(obj.length+1)+'\n0000000000 65535 f \n'+offsets+'trailer\n<< /Size '+(obj.length+1)+' /Root 1 0 R >>\nstartxref\n'+last+'\n%%EOF\n','ascii');
}
module.exports={makeDocument};

if(require.main===module)(async()=>{
 const report={general:[],variants:[],guards:[],modelCalls:0};
 const original=makeDocument(),pdf=original.toString('base64'),get=page=>processPDF({pdf,page});
 const a=await get(0),b=await get(1),c=await get(2);
 assert.equal(c.pageCount,3);assert.equal(c.fields.length,0);
 assert.deepEqual(a.fields.map(f=>f.key).sort(),['','person.age','person.email','person.name','person.phone']);
 assert.deepEqual(b.fields.map(f=>f.key),['person.name','person.phone']);
 const values={'person.name':'林晓','person.phone':'12345678','person.age':'31','person.email':'lin@example.com','':'ABC'};
 const plan=p=>({page:p.page,edits:Object.fromEntries(p.fields.map(f=>[f.id,values[f.key]]))});
 const hand=(page,rect)=>({page,manual:[{id:'m'+page+'_a',rect}],edits:{['m'+page+'_a']:'手工复核'}});
 const post=(p,plans,opt={})=>processPDF({pdf:p,sourceHash:a.sourceHash,plans,...opt});
 const multi=await post(pdf,[plan(a),plan(b),hand(2,[60,530,300,560])],{style:{size:13,color:'#1f5599',bold:true,italic:true,underline:true,align:'center',fit:true}});
 assert.deepEqual(multi.checks.pages.map(p=>p.count),[5,2,1]);
 assert.equal(multi.checks.pdfiumDelta.outsideChangedPixels,0);assert.equal(multi.writes.length,8);
 const again=await processPDF({pdf:multi.pdf,page:2});assert.equal(again.pageCount,3);
 assert(again.raw.runs.some(r=>r.text.includes('手工复核')));
 report.general.push({id:'new-static',pages:3,methods:[...new Set(a.fields.map(f=>f.method))],recognised:7,matched:6,manual:1,writes:8});
 const linePdf=Buffer.from(original.toString().replace("Page three - notes","Name: ____________")).toString('base64');
 const u=await processPDF({pdf:linePdf,page:2});
 assert.equal(u.fields.length,1);assert.equal(u.fields[0].method,'underline');assert.equal(u.fields[0].key,'person.name');
 const ur=await post(linePdf,[plan(u)],{page:2,sourceHash:u.sourceHash});
 assert.equal(ur.checks.reopenedText[u.fields[0].id],'林晓');
 report.general.push({id:'new-typed-underline',page:2,writes:1});
 const native=makeDocument(true).toString('base64');
 const last=await processPDF({pdf:native,page:2});
 assert.equal(last.fields.length,1);assert.equal(last.fields[0].key,'person.email');assert.equal(last.targets.length,1);
 const nr=await post(native,[plan(last)],{page:2,sourceHash:last.sourceHash});
 assert.equal(nr.checks.reopenedText[last.fields[0].id],values['person.email']);
 assert.equal((await processPDF({pdf:nr.pdf,page:2})).fields.length,0);
 report.general.push({id:'new-native',pages:3,widgets:2,readonly:1,writes:1});
 const reject=async(name,promise,match)=>{await assert.rejects(promise,match);report.guards.push(name)};
 await reject('protected widget',post(native,[hand(2,[60,600,360,630])],{sourceHash:last.sourceHash}),/控件/);
 await reject('occupied text',post(pdf,[hand(2,[32,740,300,780])]),/文字|图案/);
 await reject('wrong original',post(pdf,[plan(a)],{sourceHash:'000'}),/改变/);
 await reject('bogus target',post(pdf,[{page:0,edits:{bogus:'1'}}]),/未识别/);
 await reject('outside page',post(pdf,[hand(1,[-20,50,100,100])]),/超过页面/);
 await reject('repeated page',post(pdf,[plan(a),plan(a)]),/重复/);
 const rot=makeDocument(false,true).toString('base64');
 const r=await processPDF({pdf:rot});assert(r.blocked);await reject('rotation',post(rot,[hand(0,[100,100,200,150])],{sourceHash:r.sourceHash}),/旋转/);
 const variant=id=>Buffer.concat([fs.readFileSync('samples/'+id+'.pdf'),Buffer.from('\n% variant for upload path\n')]).toString('base64');
 const scan=variant('scan'),s=await processPDF({pdf:scan});assert(!s.blocked&&!s.fields.length&&!s.raw.glyphs.length);
 const sr=await post(scan,[hand(0,[65,160,255,190])],{sourceHash:s.sourceHash});assert.equal(sr.writes.length,1);
 report.variants.push({id:'scan',manual:1,writes:1});
 for(const id of ['note','role']){
  const x=variant(id),p=await processPDF({pdf:x});assert(p.blocked);
  await reject(id,post(x,[hand(0,[100,150,250,177])],{sourceHash:p.sourceHash}),/限制/);
 }
 for(const [id,count] of Object.entries({'A-native':4,'A-static':4,'B-native':8,'B-static':8,employee:14,joint:13,course:15,swap:12,continuation:12})){
  const x=variant(id),p=await processPDF({pdf:x});
  assert.equal(p.fields.length,count,id);assert(p.fields.every(f=>f.key),id);
  const edits=Object.fromEntries(p.fields.map(f=>[f.id,values[f.key]||'1']));
  const res=await post(x,[{page:0,edits}],{sourceHash:p.sourceHash});
  assert.deepEqual(res.checks.reopenedText,edits);
  report.variants.push({id,recognised:count,writes:res.writes.length})
 }
 const summary={generated:report.general.length,variants:report.variants.length,guards:report.guards.length,writes:[...report.general,...report.variants].reduce((s,r)=>s+r.writes,0)};
 console.log(summary);
 fs.writeFileSync('native/import-results.json',JSON.stringify({summary,...report},null,2)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1})
