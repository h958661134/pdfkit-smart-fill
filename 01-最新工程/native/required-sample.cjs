'use strict';
// v0.4.0 A023 fixture: required / multiline field flags. Synthetic, two pages.
// Field flag bits: Required=2, Multiline=4096, Radio=32768, Pushbutton=65536, Combo=131072.
function build(){
 const O=[];const put=(id,s)=>{O[id-1]=s};
 const form='/Type /XObject /Subtype /Form /BBox [0 0 22 22] /Resources << >>';
 const st=(s,x='')=>'<< '+x+' /Length '+s.length+' >>\nstream\n'+s+'endstream';
 // object ids: 1 catalog, 2 pages, 3 font, 4 page1, 5 page2, 6 content1, 7 content2, 8 off, 9 on, 10.. widgets
 const W=[];let id=10;const y=n=>740-n*34;
 const field=(name,body,n,page=0)=>{W.push({id:id++,name,page,y:y(n),body})};
 const tx=(flags,v)=>'/FT /Tx /Ff '+flags+(v!==undefined?' /V ('+v+')':'')+' /DA (/F 10 Tf 0 g)';
 const ck=(on,flags)=>'/FT /Btn /Ff '+flags+' /V '+(on?'/On':'/Off')+' /AS '+(on?'/On':'/Off')+' /AP << /N << /Off 8 0 R /On 9 0 R >> >>';
 field('ReqEmpty',tx(2),0);
 field('ReqFilled',tx(2,'Done'),1);
 field('ReqMulti',tx(2+4096),2);
 field('OptMulti',tx(4096),3);
 field('OptPlain',tx(0),4);
 field('ReqCheckOff',ck(false,2),5);
 field('ReqCheckOn',ck(true,2),6);
 field('OptCheck',ck(false,0),7);
 field('ReqCombo','/FT /Ch /Ff '+(2+131072)+' /Opt [(A) (B)] /DA (/F 10 Tf 0 g)',8);
 field('ReqRadio','/FT /Btn /Ff '+(2+32768)+' /V /Off /AS /Off /AP << /N << /Off 8 0 R /A 9 0 R >> >>',9);
 field('ReqButton','/FT /Btn /Ff '+(2+65536)+' /MK << /CA (Go) >>',10);
 field('P2Required',tx(2),0,1);
 const refs=W.map(w=>w.id+' 0 R');
 let c1='BT /F 14 Tf 40 780 Td (Required fixture p1) Tj ET\n',c2='BT /F 14 Tf 40 780 Td (Required fixture p2) Tj ET\n';
 for(const w of W){
  const wide=/\/FT \/Btn/.test(w.body)&&!/65536 /.test(w.body)&&!/\/Opt/.test(w.body)&&!/\/FT \/Tx/.test(w.body);
  const rect=wide?'[60 '+w.y+' 82 '+(w.y+22)+']':'[60 '+w.y+' 260 '+(w.y+(/4096/.test(w.body)?30:22))+']';
  put(w.id,'<< /Type /Annot /Subtype /Widget /P '+(w.page?5:4)+' 0 R /F 4 /T ('+w.name+') /Rect '+rect+' '+w.body+' >>');
  const label='BT /F 9 Tf 280 '+(w.y+6)+' Td ('+w.name+') Tj ET\n';
  if(w.page)c2+=label;else c1+=label;
 }
 put(1,'<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields ['+refs.join(' ')+'] /DR << /Font << /F 3 0 R >> >> /DA (/F 10 Tf 0 g) >> >>');
 put(2,'<< /Type /Pages /Kids [4 0 R 5 0 R] /Count 2 >>');put(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 const annots=p=>W.filter(w=>w.page===p).map(w=>w.id+' 0 R').join(' ');
 put(4,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 3 0 R >> >> /Annots ['+annots(0)+'] /Contents 6 0 R >>');
 put(5,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 3 0 R >> >> /Annots ['+annots(1)+'] /Contents 7 0 R >>');
 put(6,st(c1));put(7,st(c2));
 put(8,st('0 G 1 1 20 20 re S\n',form));put(9,st('0 G 1 1 20 20 re S 2 w 4 11 m 9 5 l 18 17 l S\n',form));
 let data='%PDF-1.7\n',offsets='0000000000 65535 f \n';
 for(let i=0;i<O.length;i++){
  if(O[i]===undefined)throw Error('missing object '+(i+1));
  offsets+=String(data.length).padStart(10,'0')+' 00000 n \n';data+=(i+1)+' 0 obj\n'+O[i]+'\nendobj\n';
 }
 const at=data.length;
 return {pdf:Buffer.from(data+'xref\n0 '+(O.length+1)+'\n'+offsets+'trailer\n<< /Size '+(O.length+1)+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n'),
  names:W.map(w=>({name:w.name,page:w.page}))};
}
module.exports={build};
