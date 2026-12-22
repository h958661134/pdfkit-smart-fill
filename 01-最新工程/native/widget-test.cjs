'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {processPDF}=require('../server.cjs');
// Build small in-memory PDFs with real AcroForm fields, no model or sample selection.
function form(pages,mode='acro'){
 const items=[],fields=[],kids=[];
 function put(i,s){items[i-1]=s}
 let idx=4+2*pages.length;
 pages.forEach((list,n)=>{
   const pn=4+2*n,refs=[];kids.push(pn+' 0 R');
   list.forEach((x,j)=>{
    let {name='Email',type='Tx',flags=0,ann=4,value='',x0=80}=typeof x==='string'?{name:x}:x;
    let top=720-j*45;
    const ref=idx+' 0 R';refs.push(ref);fields.push(ref);
    put(idx++,'<< /Type /Annot /Subtype /Widget /P '+pn+' 0 R /FT /'+type+' /T ('+name+') /DA (/Helv 11 Tf 0 g) /F '+ann+' /Ff '+flags+' /Rect ['+x0+' '+(top-28)+' '+(x0+240)+' '+top+'] '+(value?'/V ('+value+')':'')+' >>');
   });
   put(pn,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 3 0 R >> >> /Contents '+(pn+1)+' 0 R /Annots ['+refs.join(' ')+'] >>');
   let content='BT /F 11 Tf 36 770 Td (FORM '+(n+1)+') Tj ET\n';
   put(pn+1,'<< /Length '+content.length+' >>\nstream\n'+content+'endstream');
 });
 put(1,'<< /Type /Catalog /Pages 2 0 R '+(mode==='static'?'':'/AcroForm << '+(mode==='xfa'?'/XFA [] ':'')+'/Fields ['+fields.join(' ')+'] /DA (/Helv 11 Tf 0 g) /DR << /Font << /Helv 3 0 R >> >> >>')+' >>');
 put(2,'<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+kids.length+' >>');
 put(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 let s='%PDF-1.7\n',xref='0000000000 65535 f \n';
 items.forEach((o,i)=>{xref+=String(s.length).padStart(10,'0')+' 00000 n \n';s+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});
 const offset=s.length;
 return Buffer.from(s+'xref\n0 '+(items.length+1)+'\n'+xref+'trailer\n<< /Size '+(items.length+1)+' /Root 1 0 R >>\nstartxref\n'+offset+'\n%%EOF\n','ascii').toString('base64');
}
module.exports={form};
if(require.main===module)(async()=>{
 const rows=[];
 const cases=[
  ['same-page',[['Email','Email','Phone']],['samePage','samePage','']],
  ['cross-page',[['Email','Phone'],['Email']],['sharedPages','']],
  ['read-only',[[{flags:1}]],['readOnly']],
  ['hidden',[[{ann:2}]],['hidden']],
  ['password',[[{flags:8192}]],['special']],
  ['filled',[[{value:'kept'}]],['hasValue']],
  ['too-long',[[{value:'X'.repeat(70000)}]],['valueError']],
  ['locked',[[{ann:128}]],['readOnly']],
  ['unknown-name',[[{name:''}]],['unreadable']],
  ['bounds',[[{x0:510}]],['bounds']],
  ['choices',[[{type:'Btn',name:'Choice'},{type:'Ch',name:'List'},{type:'Ch',flags:131072,name:'Combo'},{type:'Btn',flags:32768,name:'Radio'}]],['nonText','nonText','nonText','nonText']],
  ['normal',[['Email']],['']]
 ];
 for(const [id,pages,why] of cases){
   const pdf=form(pages),d=await processPDF({pdf,page:0});
   const codes=d.raw.widgets.map(w=>w.reasonCode);
   assert.deepEqual(codes,why,id);
   const fields=d.fields.filter(f=>f.method==='widget');
   assert.equal(fields.length,why.filter(x=>!x).length,id);
   if(why[0]){
    await assert.rejects(processPDF({pdf,sourceHash:d.sourceHash,plans:[{page:0,edits:{p0_w0:'x'}}]}),/未识别|不可写/,id);
   }
   if(fields.length){
     const edits=Object.fromEntries(fields.map(f=>[f.id,'12345']));
     const r=await processPDF({pdf,sourceHash:d.sourceHash,plans:[{page:0,edits}]});
     assert.deepEqual(r.checks.reopenedText,edits);
   }
   rows.push({id,codes,written:fields.length});
 }
 const result={passed:rows.length,refused:rows.filter(x=>x.codes[0]).length,written:rows.reduce((n,r)=>n+r.written,0)};
 console.log(result);fs.writeFileSync('native/widget-results.json',JSON.stringify({result,rows},null,2)+'\n')
})().catch(e=>{console.error(e);process.exitCode=1});
