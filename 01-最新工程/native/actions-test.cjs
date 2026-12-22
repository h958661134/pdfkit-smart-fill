'use strict';
// v0.4.0 A010: static action classification of pushbutton / checkbox widgets.
// Synthetic in-memory PDFs only. Nothing is executed, fetched or submitted.
const fs=require('node:fs'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const {build}=require('./actions-sample.cjs');

// A tiny file using an xref stream plus an object stream (modern producers), with a SubmitForm action
// stored inside the object stream; the broken variant has a wrong startxref (PDFium repairs it, the raw reader must say unknown).
function compact({broken=false}={}){
 const inObjs={
  5:'<< /Type /Annot /Subtype /Widget /P 3 0 R /F 4 /FT /Btn /Ff 65536 /T (Pack) /Rect [60 700 190 722] /MK << /CA (Hi) >> /A 6 0 R >>',
  6:'<< /S /SubmitForm /F (http://example.invalid/packed) >>'};
 const ids=Object.keys(inObjs).map(Number);
 let head='',body='';for(const id of ids){head+=id+' '+body.length+' ';body+=inObjs[id]+'\n'}
 const os=zlib.deflateSync(Buffer.from(head+body));
 const chunks=[];let pos=0;const out=b=>{const x=Buffer.from(b,'latin1');chunks.push(x);pos+=x.length};
 const off={};const obj=(id,s)=>{off[id]=pos;out(id+' 0 obj\n'+s+'\nendobj\n')};
 out('%PDF-1.5\n');
 obj(1,'<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R] >> >>');
 obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
 obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 800] /Annots [5 0 R] >>');
 off[4]=pos;out('4 0 obj\n<< /Type /ObjStm /N 2 /First '+head.length+' /Filter /FlateDecode /Length '+os.length+' >>\nstream\n');
 chunks.push(os);pos+=os.length;out('\nendstream\nendobj\n');
 const xr=pos;
 const rows=[];const row=(t,a,b)=>{const r=Buffer.alloc(5);r[0]=t;r.writeUInt16BE(a,1);r[3]=b>>8;r[4]=b&255;rows.push(r)};
 row(0,0,65535);row(1,off[1],0);row(1,off[2],0);row(1,off[3],0);row(1,off[4],0);row(2,4,0);row(2,4,1);row(1,xr,0);
 const xs=zlib.deflateSync(Buffer.concat(rows));
 out('7 0 obj\n<< /Type /XRef /Size 8 /W [1 2 2] /Root 1 0 R /Filter /FlateDecode /Length '+xs.length+' >>\nstream\n');
 chunks.push(xs);pos+=xs.length;
 out('\nendstream\nendobj\nstartxref\n'+(broken?xr+7:xr)+'\n%%EOF\n');
 return Buffer.concat(chunks);
}
module.exports={compact};

if(require.main===module)(async()=>{
 const {processPDF}=require('../server.cjs');
 const results={item:'A010',cases:[],checks:[]};
 const note=(name,evidence)=>results.checks.push({name,evidence});
 const b64=b=>Buffer.from(b).toString('base64');
 const f=build();
 const d=await processPDF({pdf:b64(f.pdf),page:0});
 const widgets=d.raw.widgets;
 assert.equal(widgets.length,f.cases.length+2,'widget count');
 for(const c of f.cases){
  const a=widgets[c.index].action;assert(a,c.id+' has action result');
  assert.equal(a.executed,false);
  if(c.expect==='either')assert(['submit','unknown'].includes(a.kind),c.id);
  else assert.equal(a.kind,c.expect,c.id+' => '+a.kind);
  if(c.types.length)assert.deepEqual(a.types,c.types,c.id);
  results.cases.push({id:c.id,caption:c.caption,expect:c.expect,kind:a.kind,types:a.types,notes:a.notes});
 }
 assert.equal(widgets[0].name,'Reset');assert.equal(widgets[0].action.kind,'submit');
 assert.equal(widgets[1].name,'Submit');assert.equal(widgets[1].action.kind,'reset');
 note('misleading-title',{resetNamedIsSubmit:true,submitNamedIsReset:true});
 for(const id of ['unknown-name','missing-s','string-s','number-a','next-loop'])
  assert.equal(results.cases.find(c=>c.id===id).kind,'unknown',id);
 note('unknown-never-none',{ids:['unknown-name','missing-s','string-s','number-a','next-loop']});
 const text=JSON.stringify(d);
 for(const s of ['example.invalid','secret-endpoint','SECRET-SCRIPT-BODY','never-opened','x.fdf'])assert(!text.includes(s),'leak '+s);
 note('no-leak',{checkedStrings:5});
 const risky=widgets[f.cases.length],safe=widgets[f.cases.length+1];
 assert.equal(risky.action.kind,'reset');assert.equal(safe.action.kind,'none');
 const controls=d.controls.map(c=>c.label);
 assert(!controls.includes('Risky'),'risky checkbox must not be offered');
 assert(controls.includes('Safe'),'plain checkbox is still offered');
 const lock=d.targets.find(l=>/Risky/.test(l.label||''));
 assert(lock&&/重置表单动作/.test(lock.label),'lock label names the action');
 note('checkbox-gate',{riskyOffered:false,safeOffered:true,lock:lock.label});
 const c1=await processPDF({pdf:b64(compact()),page:0});
 assert.equal(c1.raw.widgets.length,1);
 assert.equal(c1.raw.widgets[0].action.kind,'submit','xref/object stream');
 assert(!JSON.stringify(c1).includes('example.invalid'));
 note('xref-objstm',{kind:c1.raw.widgets[0].action.kind,reader:c1.raw.widgets[0].action.reader});
 const c2=await processPDF({pdf:b64(compact({broken:true})),page:0});
 assert.equal(c2.raw.widgets.length,1);
 assert.notEqual(c2.raw.widgets[0].action.kind,'none');
 note('damaged-xref',{kind:c2.raw.widgets[0].action.kind,notes:c2.raw.widgets[0].action.notes});
 results.summary={cases:results.cases.length,checks:results.checks.length};
 fs.writeFileSync(require('node:path').join(__dirname,'actions-results.json'),JSON.stringify(results,null,1));
 console.log('actions-test OK',JSON.stringify(results.summary));
})().catch(e=>{console.error(e);process.exit(1)});
