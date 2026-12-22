'use strict';
// v0.4.0 combined synthetic demo: A010 button actions, A023 required/multiline, P017 image regions, P055 movable manual frames.
// Pure literals, ASCII only, 4 pages. Opened from the workbench via /samples/v4-demo.pdf.
function sample(){
 const O=[];const put=(id,s)=>{O[id-1]=s};
 const st=(s,x='')=>'<< '+x+' /Length '+s.length+' >>\nstream\n'+s+'endstream';
 const hex=Array.from({length:256},(_,i)=>((i*37+(i>>4)*11)%200+20).toString(16).padStart(2,'0')).join('')+'>';
 const form='/Type /XObject /Subtype /Form /BBox [0 0 22 22] /Resources << >>';
 // 1 catalog, 2 pages, 3 font, 4 image, 5 off, 6 on, 7..10 pages, 11..14 contents, 20+ widgets/aux
 let nid=20;const W=[];const widget=(name,body,rect)=>{const id=nid++;W.push(id);put(id,'<< /Type /Annot /Subtype /Widget /P 7 0 R /F 4 /T ('+name+') /Rect ['+rect.join(' ')+'] '+body+' >>');return id};
 const tx=(f,v)=>'/FT /Tx /Ff '+f+(v?' /V ('+v+')':'')+' /DA (/F 10 Tf 0 g)';
 const ck=(on,extra='')=>'/FT /Btn /Ff 0 /V /'+(on?'On':'Off')+' /AS /'+(on?'On':'Off')+' /AP << /N << /Off 5 0 R /On 6 0 R >> >>'+extra;
 const btn=(cap,action)=>'/FT /Btn /Ff 65536 /MK << /CA ('+cap+') /BG [0.9 0.9 0.95] >> /DA (/F 10 Tf 0 g) '+action;
 let c1='BT /F 16 Tf 40 770 Td (v0.4.0 demo form - page 1) Tj ET\n';
 const label=(x,y,t)=>{c1+='BT /F 9 Tf '+x+' '+y+' Td ('+t+') Tj ET\n'};
 const row=(y,t,fn)=>{label(40,y+6,t);fn(y)};
 row(720,'Name (required)',y=>widget('Name',tx(2),[200,y,420,y+22]));
 row(675,'Notes (required, multiline)',y=>widget('Notes',tx(2+4096),[200,y-30,420,y+22]));
 row(620,'Department (existing)',y=>widget('Dept',tx(0,'Research'),[200,y,420,y+22]));
 row(580,'Agree (required)',y=>widget('Agree',ck(false).replace('/Ff 0','/Ff 2'),[200,y,222,y+22]));
 row(540,'City (required combo)',y=>widget('City','/FT /Ch /Ff '+(2+131072)+' /Opt [(North) (South)] /DA (/F 10 Tf 0 g)',[200,y,420,y+22]));
 row(500,'Newsletter (reset action!)',y=>widget('Newsletter',ck(false,' /A << /S /ResetForm >>'),[200,y,222,y+22]));
 row(460,'Send (named Reset, caption Reset)',y=>widget('Reset',btn('Reset','/A << /S /SubmitForm /F (http://example.invalid/demo) >>'),[200,y,300,y+22]));
 row(420,'Clear (named Submit)',y=>widget('Submit',btn('Submit','/A << /S /ResetForm >>'),[200,y,300,y+22]));
 row(380,'Open help (URI)',y=>widget('Help',btn('Help','/A << /S /URI /URI (http://example.invalid/help) >>'),[200,y,300,y+22]));
 row(340,'Plain button',y=>widget('Plain',btn('Click',''),[200,y,300,y+22]));
 label(40,290,'Free area: draw a manual frame below, then drag and resize it (P055).');
 const pic='q 240 0 0 160 60 420 cm /Im Do Q\n';
 const c2='BT /F 16 Tf 40 770 Td (Page 2 - picture and text) Tj ET\n'+pic+
  'BT /F 11 Tf 40 380 Td (Local picture above, body text below. Region layer: picture + text.) Tj ET\nBT /F 11 Tf 40 360 Td (A small logo sits at the top right.) Tj ET\nq 24 0 0 24 540 760 cm /Im Do Q\n';
 const c3='q 600 0 0 800 0 0 cm /Im Do Q\n';
 const c4='q 600 0 0 800 0 0 cm /Im Do Q\nBT /F 12 Tf 3 Tr 80 700 Td (Scanned page with a hidden recognised text layer) Tj ET\nBT /F 12 Tf 3 Tr 80 670 Td (Second hidden recognised line) Tj ET\n';
 put(1,'<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields ['+W.map(i=>i+' 0 R').join(' ')+'] /DR << /Font << /F 3 0 R >> >> /DA (/F 10 Tf 0 g) >> >>');
 put(2,'<< /Type /Pages /Kids [7 0 R 8 0 R 9 0 R 10 0 R] /Count 4 >>');put(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 put(4,'<< /Type /XObject /Subtype /Image /Width 16 /Height 16 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length '+hex.length+' >>\nstream\n'+hex+'\nendstream');
 put(5,st('0 G 1 1 20 20 re S\n',form));put(6,st('0 G 1 1 20 20 re S 2 w 4 11 m 9 5 l 18 17 l S\n',form));
 const res='/Resources << /Font << /F 3 0 R >> /XObject << /Im 4 0 R >> >>';
 put(7,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] '+res+' /Annots ['+W.map(i=>i+' 0 R').join(' ')+'] /Contents 11 0 R >>');
 for(const [i,c] of [[8,12],[9,13],[10,14]])put(i,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] '+res+' /Contents '+c+' 0 R >>');
 put(11,st(c1));put(12,st(c2));put(13,st(c3));put(14,st(c4));
 for(let i=15;i<20;i++)put(i,'null');
 let data='%PDF-1.7\n',offsets='0000000000 65535 f \n';
 for(let i=0;i<O.length;i++){
  if(O[i]===undefined)throw Error('missing object '+(i+1));
  offsets+=String(data.length).padStart(10,'0')+' 00000 n \n';data+=(i+1)+' 0 obj\n'+O[i]+'\nendobj\n';
 }
 const at=data.length;
 return Buffer.from(data+'xref\n0 '+(O.length+1)+'\n'+offsets+'trailer\n<< /Size '+(O.length+1)+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n');
}
module.exports={sample};
