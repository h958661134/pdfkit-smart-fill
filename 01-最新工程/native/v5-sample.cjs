'use strict';
// v0.5.0 synthetic builder: limits / annotations (A035, P006), manual frames on a scan (P049), two-column roles (P025, A026),
// logical tables (P033) and a native Chinese text field (A030). Pure literals, ASCII file bytes only (Chinese goes through
// a predefined UCS-2 CMap), no business data. The same builder makes the 7-page demo and every one-page test variant.
const hex4=c=>c.codePointAt(0).toString(16).padStart(4,'0');
const utf16=s=>'<FEFF'+Array.from(s).map(hex4).join('').toUpperCase()+'>';
// text(x,y,size,string): ASCII runs use Helvetica (/H), everything else the CJK font (/C).
function text(x,y,size,s){
 let out='BT '+x+' '+y+' Td\n',run='',cjk=false;
 const flush=()=>{if(!run)return;out+=cjk?'/C '+size+' Tf <'+Array.from(run).map(hex4).join('')+'> Tj\n':'/H '+size+' Tf ('+run.replace(/([()\\])/g,'\\$1')+') Tj\n';run=''};
 for(const ch of s){const c=ch.codePointAt(0)>127;if(c!==cjk){flush();cjk=c}run+=ch}
 flush();return out+'ET\n';
}
const box=(x,y,w,h)=>x+' '+y+' '+w+' '+h+' re S\n';
const line=(x,y,X,Y)=>x+' '+y+' m '+X+' '+Y+' l S\n';
// pages: [{c, widgets:[{name,rect,ff,tu}], annots:[extra dict body with Rect], image:bool}]
function build(pages){
 const O=[];const put=(id,s)=>{O[id-1]=s};
 // 1 catalog, 2 pages, 3 Helvetica, 4 CJK font, 5 descendant, 6 descriptor, 7 image
 const hexImg=(()=>{
  const W=80,H=100;let s='';
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   let v=255;
   if(x>=60&&x<72&&y>=8&&y<20)v=20;           // stamp: x 450-540pt, y(top) 64-160pt
   if(x>=10&&x<22&&y>=60&&y<71)v=200;         // faint smudge: unclear, not clearly empty
   s+=v.toString(16).padStart(2,'0');
  }
  return s+'>';
 })();
 put(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 put(4,'<< /Type /Font /Subtype /Type0 /BaseFont /SimSun /Encoding /UniGB-UCS2-H /DescendantFonts [5 0 R] >>');
 put(5,'<< /Type /Font /Subtype /CIDFontType0 /BaseFont /SimSun /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor 6 0 R /DW 1000 >>');
 put(6,'<< /Type /FontDescriptor /FontName /SimSun /Flags 6 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>');
 put(7,'<< /Type /XObject /Subtype /Image /Width 80 /Height 100 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length '+hexImg.length+' >>\nstream\n'+hexImg+'\nendstream');
 let next=8;const pageIds=[],widgetIds=[];
 const res='/Resources << /Font << /H 3 0 R /C 4 0 R /Helv 3 0 R >> /XObject << /Im 7 0 R >> >>';
 const pageObjs=pages.map(()=>next++);
 const contentObjs=pages.map(()=>next++);
 pages.forEach((pg,i)=>{
  const refs=[];
  for(const w of pg.widgets||[]){
   const id=next++;widgetIds.push(id);refs.push(id);
   // w.ap: object bodies for a pre-existing appearance; "@0" is the AP stream itself, "@1".. the following objects
   let ap='';
   if(w.ap){
    const ids=w.ap.map(()=>next++);
    w.ap.forEach((b,k)=>put(ids[k],b.replace(/@(\d+)/g,(m,n)=>ids[+n]+' 0 R').replace(/ 0 R 0 R/g,' 0 R')));
    ap=' /AP << /N '+ids[0]+' 0 R >>';
   }
   put(id,'<< /Type /Annot /Subtype /Widget /P '+pageObjs[i]+' 0 R /F 4 /FT /Tx /Ff '+(w.ff||0)+' /T ('+w.name+')'+(w.tu?' /TU ('+w.tu+')':'')+(w.v?' /V ('+w.v+')':'')+ap+' /Rect ['+w.rect.join(' ')+'] /DA (/Helv 11 Tf 0 g) >>');
  }
  for(const a of pg.annots||[]){const id=next++;refs.push(id);put(id,'<< /Type /Annot /P '+pageObjs[i]+' 0 R /F 4 '+a+' >>')}
  put(pageObjs[i],'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] '+res+' /Contents '+contentObjs[i]+' 0 R'+(refs.length?' /Annots ['+refs.map(r=>r+' 0 R').join(' ')+']':'')+' >>');
  const c=(pg.image?'q 600 0 0 800 0 0 cm /Im Do Q\n':'')+(pg.c||'');
  put(contentObjs[i],'<< /Length '+c.length+' >>\nstream\n'+c+'endstream');
 });
 put(1,'<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields ['+widgetIds.map(i=>i+' 0 R').join(' ')+'] /DR << /Font << /Helv 3 0 R >> >> /DA (/Helv 11 Tf 0 g) >> >>');
 put(2,'<< /Type /Pages /Kids ['+pageObjs.map(i=>i+' 0 R').join(' ')+'] /Count '+pages.length+' >>');
 let data='%PDF-1.7\n',offsets='0000000000 65535 f \n';
 for(let i=0;i<O.length;i++){
  if(O[i]===undefined)throw Error('missing object '+(i+1));
  offsets+=String(data.length).padStart(10,'0')+' 00000 n \n';data+=(i+1)+' 0 obj\n'+O[i]+'\nendobj\n';
 }
 const at=data.length;
 return Buffer.from(data+'xref\n0 '+(O.length+1)+'\n'+offsets+'trailer\n<< /Size '+(O.length+1)+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n','ascii');
}
// ---- page recipes (also used one by one by the tests) ----
const recipes={
 // A035/A030: one writable native text field, one approval-labelled field, one read-only field
 limits(){
  let c=text(40,770,16,'v0.5.0 demo - limits and fonts (page 1)');
  c+=text(40,726,10,'Name:')+text(40,676,10,'审批意见')+text(40,626,10,'Locked note:');
  return {c,widgets:[{name:'Name',rect:[110,718,380,742]},{name:'Opinion',rect:[110,668,380,692]},{name:'Locked',rect:[110,618,380,642],ff:1}]};
 },
 // P006: the annotation says do-not-fill, the page must be read-only and the source traceable
 forbid(){
  const c=text(40,770,16,'v0.5.0 demo - annotation forbids filling (page 2)')+text(40,726,10,'Name:');
  return {c,widgets:[{name:'Nf',rect:[110,718,380,742]}],annots:['/Subtype /Text /Rect [500 740 520 760] /Contents '+utf16('请勿填写本页')]};
 },
 // P006: an ordinary note must not lock the page; a damaged one must become unknown, not unlimited
 notes(damaged=false){
  const c=text(40,770,16,damaged?'v0.5.0 demo - damaged annotation (page 4)':'v0.5.0 demo - ordinary annotation (page 3)')+text(40,726,10,'Name:');
  const annots=['/Subtype /Text /Rect [500 740 520 760] /Contents (Remember to bring the ID card)'];
  if(damaged)annots.push('/Subtype /Text /Rect [500 700 520 720] /Contents 12345');
  return {c,widgets:[{name:damaged?'Nd':'Nn',rect:[110,718,380,742]}],annots};
 },
 // P025/A026: two side-by-side blocks, same label in both
 columns({rightHeading=true,leftHeading=true,rightName='Nc2'}={}){
  let c=text(40,770,16,'v0.5.0 demo - two columns (page 5)');
  if(leftHeading)c+=text(50,716,12,'申请人资料');
  if(rightHeading)c+=text(320,716,12,'紧急联系人');
  c+=text(50,676,10,'Name:')+text(320,676,10,'Name:')+text(50,636,10,'Phone:')+text(50,596,10,'Foo:')+text(320,636,10,'Phone:');
  return {c,widgets:[
   {name:'Nc1',rect:[100,668,260,692]},{name:rightName,rect:[370,668,530,692]},
   {name:'emergency_phone',rect:[100,628,260,652],tu:'phone'},   // heading says applicant, name says emergency -> conflict
   {name:'email',rect:[100,588,260,612]},                         // label Foo: unknown, field name email -> fallback
   {name:'Nc3',rect:[370,628,530,652]}]};
 },
 // P033: a table with a merged header cell
 table(){
  let c=text(40,770,16,'v0.5.0 demo - table export (page 6)');
  for(const y of [700,660,620,580,540])c+=line(60,y,480,y);
  c+=line(60,700,60,540)+line(340,700,340,540)+line(480,700,480,540)+line(200,660,200,540);
  c+=text(70,676,10,'Header A+B')+text(350,676,10,'Header C')+text(70,636,10,'Name')+text(210,636,10,'Phone')+text(350,636,10,'Note')+text(70,596,10,'x')+text(210,596,10,'y')+text(350,596,10,'z')+text(70,556,10,'u')+text(210,556,10,'v');
  return {c};
 },
 // P033: one edge is missing, the lattice cannot be trusted
 brokenTable(){
  let c=text(40,770,16,'v0.5.0 demo - broken table (page 7)');
  for(const y of [700,660,580,540])c+=line(60,y,480,y);
  c+=line(60,620,200,620)+line(340,620,480,620);                      // no middle line under the second column
  c+=line(60,700,60,540)+line(200,700,200,660)+line(200,620,200,540)+line(340,700,340,540)+line(480,700,480,540); // second column has no left edge in row 2
  c+=text(70,676,10,'A')+text(210,676,10,'B')+text(350,676,10,'C');
  return {c};
 },
 // P049: a scanned page whose paper is white, with a stamp and a smudge
 scan(){return {image:true,c:''};}
};
const names=['limits','forbid','notes','damaged','columns','table','brokenTable','scan'];
recipes.damaged=()=>recipes.notes(true);
function sample(){return build(names.map(n=>recipes[n]()));}
module.exports={sample,build,recipes,names,text,box,line,utf16};
