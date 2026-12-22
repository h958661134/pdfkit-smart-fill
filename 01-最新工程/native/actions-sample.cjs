'use strict';
// Synthetic buttons carrying every kind of action structure the v0.4.0 classifier must handle.
// Captions and field names are deliberately misleading: the classifier must read the action dictionary only.
// URLs and scripts below are inert placeholders on a reserved domain. Nothing is ever executed or requested.
const CASES=[
 {id:'submit-direct',name:'Reset',caption:'Reset',a:'<< /S /SubmitForm /F (http://example.invalid/secret-endpoint) /Flags 4 >>',expect:'submit'},
 {id:'reset-direct',name:'Submit',caption:'Submit',a:'<< /S /ResetForm >>',expect:'reset'},
 {id:'none',name:'Plain',caption:'Click',expect:'none'},
 {id:'indirect-action',name:'Indirect',caption:'OK',a:'@0',aux:['<< /Type /Action /S /SubmitForm /F (http://example.invalid/indirect) >>'],expect:'submit'},
 {id:'aa-direct',name:'Trigger',caption:'Go',aa:'<< /U << /S /SubmitForm /F (http://example.invalid/aa) >> >>',expect:'submit'},
 {id:'aa-indirect',name:'TriggerRef',caption:'Go',aa:'@0',aux:['<< /D << /S /ResetForm >> >>'],expect:'reset'},
 {id:'aa-action-indirect',name:'TriggerAct',caption:'Go',aa:'<< /E @0 >>',aux:['<< /S /SubmitForm >>'],expect:'submit'},
 {id:'javascript',name:'Script',caption:'Run',a:'<< /S /JavaScript /JS (app.alert\\(\\(String\\)SECRET-SCRIPT-BODY\\)) >>',expect:'other',types:['JavaScript']},
 {id:'uri',name:'Link',caption:'Open',a:'<< /S /URI /URI (http://example.invalid/never-opened) >>',expect:'other',types:['URI']},
 {id:'goto',name:'Jump',caption:'Next',a:'<< /S /GoTo /D [4 0 R /Fit] >>',expect:'other',types:['GoTo']},
 {id:'hide',name:'Hider',caption:'Hide',a:'<< /S /Hide /T (Plain) /H true >>',expect:'other',types:['Hide']},
 {id:'import-data',name:'Import',caption:'Load',a:'<< /S /ImportData /F (x.fdf) >>',expect:'other',types:['ImportData']},
 {id:'unknown-name',name:'Odd',caption:'Odd',a:'<< /S /FooBar >>',expect:'unknown'},
 {id:'missing-s',name:'NoS',caption:'NoS',a:'<< /Type /Action >>',expect:'unknown'},
 {id:'string-s',name:'StrS',caption:'StrS',a:'<< /S (SubmitForm) >>',expect:'unknown'},
 {id:'number-a',name:'NumA',caption:'NumA',a:'5',expect:'unknown'},
 {id:'indirect-name-s',name:'RefS',caption:'RefS',a:'<< /S @0 >>',aux:['/SubmitForm'],expect:'either'},
 {id:'next-chain',name:'Chain',caption:'Chain',a:'<< /S /Named /N /Print /Next << /S /SubmitForm >> >>',expect:'submit'},
 {id:'next-array',name:'ChainArr',caption:'ChainArr',a:'<< /S /Named /N /Print /Next [ << /S /SubmitForm >> ] >>',expect:'submit'},
 {id:'next-loop',name:'Loop',caption:'Loop',a:'@0',aux:['<< /S /Named /N /Print /Next @0 >>'],expect:'unknown'},
 {id:'parent-aa',name:'Kid',caption:'Kid',parentAA:'<< /U << /S /SubmitForm >> >>',expect:'submit'},
 {id:'parent-plain',name:'Kid2',caption:'Kid2',parentAA:null,expect:'none'},
 {id:'nonstandard-key',name:'Hidden',caption:'Hidden',aa:'<< /Zz << /S /SubmitForm >> >>',expect:'none'}
];
function build({extraBoxes=true}={}){
 const objects=[];const put=(id,s)=>{objects[id-1]=s};
 let next=6;const refs=[],pageRefs=[];
 const items=CASES.map((c,i)=>({...c,id:next++,y:735-i*30}));
 const auxId=next;const aux=[];
 const rewrite=(s,ids)=>s&&s.replace(/@(\d)/g,(_,n)=>ids[+n]+' 0 R');
 let page='BT /F 14 Tf 40 770 Td (Action classification fixture) Tj ET\n';
 for(const it of items){
  const ids=(it.aux||[]).map(a=>{const id=auxId+aux.length;aux.push(null);return id});
  (it.aux||[]).forEach((a,k)=>{aux[ids[k]-auxId]=rewrite(a,ids.map(String))});
  const a=it.a?' /A '+rewrite(it.a,ids):'',aa=it.aa?' /AA '+rewrite(it.aa,ids):'';
  const base='/Type /Annot /Subtype /Widget /P 4 0 R /F 4 /Rect [60 '+it.y+' 190 '+(it.y+22)+'] /MK << /CA ('+it.caption+') >> /DA (/Helv 10 Tf 0 g)';
  if(it.parentAA!==undefined){
   it.pid=true;
  }
  it.ids=ids;it.a=a;it.aa=aa;it.base=base;
 }
 // allocate parent objects after aux objects
 let after=auxId+aux.length;
 for(const it of items)if(it.pid){it.pid=after++}
 // widget ids were reserved in order; parents use their own ids after aux
 const widgetCount=items.length,total=after;
 for(const it of items){
  const ids=it.ids;
  if(it.pid){
   put(it.pid,'<< /FT /Btn /Ff 65536 /T ('+it.name+'P) '+(it.parentAA?'/AA '+it.parentAA+' ':'')+'/Kids ['+it.id+' 0 R] >>');
   put(it.id,'<< '+it.base+' /Parent '+it.pid+' 0 R >>');
   refs.push(it.pid+' 0 R');pageRefs.push(it.id+' 0 R');
  }else{
   put(it.id,'<< '+it.base+' /FT /Btn /Ff 65536 /T ('+it.name+')'+it.a+it.aa+' >>');
   refs.push(it.id+' 0 R');pageRefs.push(it.id+' 0 R');
  }
  page+='BT /F 10 Tf 200 '+(it.y+7)+' Td ('+it.id+') Tj ET\n0.5 G 60 '+it.y+' 130 22 re S\n';
 }
 aux.forEach((s,k)=>put(auxId+k,s));
 // two check boxes: one with a reset action, one plain. Clicking a button action is the hazard under test.
 const boxes=[['Risky',true],['Safe',false]].map(([n,risky],j)=>({n,risky,id:total+j,y:735-(CASES.length+j)*30}));
 const form='/Type /XObject /Subtype /Form /BBox [0 0 22 22] /Resources << >>';
 const offId=total+boxes.length,onId=offId+1;
 for(const b of boxes){
  put(b.id,'<< /Type /Annot /Subtype /Widget /P 4 0 R /F 4 /FT /Btn /Ff 0 /T ('+b.n+') /V /Off /AS /Off /Rect [60 '+b.y+' 82 '+(b.y+22)+']'+(b.risky?' /A << /S /ResetForm >>':'')+' /AP << /N << /Off '+offId+' 0 R /On '+onId+' 0 R >> >> >>');
  refs.push(b.id+' 0 R');pageRefs.push(b.id+' 0 R');
  page+='BT /F 10 Tf 100 '+(b.y+7)+' Td ('+b.n+') Tj ET\n';
 }
 const st=(s,x='')=>'<< '+x+' /Length '+s.length+' >>\nstream\n'+s+'endstream';
 put(1,'<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields ['+refs.join(' ')+'] /DR << /Font << /F 3 0 R >> >> /DA (/F 10 Tf 0 g) >> >>');
 put(2,'<< /Type /Pages /Kids [4 0 R] /Count 1 >>');put(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 put(4,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 3 0 R >> >> /Annots ['+pageRefs.join(' ')+'] /Contents 5 0 R >>');
 put(5,st(page));
 put(offId,st('0 G 1 1 20 20 re S\n',form));put(onId,st('0 G 1 1 20 20 re S 2 w 4 11 m 9 5 l 18 17 l S\n',form));
 let data='%PDF-1.7\n',offsets='0000000000 65535 f \n';
 for(let i=0;i<objects.length;i++){
  if(objects[i]===undefined)throw Error('missing object '+(i+1));
  offsets+=String(data.length).padStart(10,'0')+' 00000 n \n';data+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';
 }
 const at=data.length;
 return {pdf:Buffer.from(data+'xref\n0 '+(objects.length+1)+'\n'+offsets+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n'),
  cases:CASES.map((c,i)=>({index:i,id:c.id,caption:c.caption,expect:c.expect,types:c.types||[]}))};
}
module.exports={build,CASES};
