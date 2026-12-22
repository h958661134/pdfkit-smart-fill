'use strict';
// v0.4.0 P017 fixture: eight synthetic pages with distinct text/image combinations. ASCII only; images are 16x16 gray patterns.
const PAGES=[
 {id:'pure-text',expect:'pureText',text:[[60,700,'Plain text page'],[60,670,'Second line of body text here'],[60,640,'Third line of body text here']]},
 {id:'text-with-icon',expect:'pureText',text:[[60,700,'Text with a tiny logo'],[60,670,'Body text that stays text']],images:[[500,740,24,24]]},
 {id:'scan',expect:'scan',images:[[0,0,600,800]]},
 {id:'scan-text-layer',expect:'scanWithTextLayer',images:[[0,0,600,800]],hidden:[[80,700,'Scanned page with hidden OCR layer'],[80,670,'More hidden recognised words here']]},
 {id:'mixed',expect:'mixed',text:[[60,740,'Report with a picture'],[60,710,'Body text above the figure']],images:[[60,420,240,160]]},
 {id:'picture-only',expect:'pictureOnly',images:[[100,300,300,200]]},
 {id:'text-over-image',expect:'textOverImage',images:[[0,0,600,800]],text:[[80,700,'Visible heading over a background'],[80,670,'Visible line two over the background'],[80,640,'Visible line three over the background']]},
 {id:'image-text-overlap',expect:'mixed',images:[[60,400,300,200]],text:[[70,560,'Caption over the picture A'],[70,540,'Caption over the picture B'],[70,520,'Caption over the picture C'],[60,740,'Heading outside']],overlap:true}
];
function build(){
 const O=[];const put=(id,s)=>{O[id-1]=s};
 const hex=Array.from({length:256},(_,i)=>((i*37+(i>>4)*11)%200+20).toString(16).padStart(2,'0')).join('')+'>';
 put(1,'<< /Type /Catalog /Pages 2 0 R >>');
 put(2,'<< /Type /Pages /Kids ['+PAGES.map((_,i)=>(5+i*2)+' 0 R').join(' ')+'] /Count '+PAGES.length+' >>');
 put(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 put(4,'<< /Type /XObject /Subtype /Image /Width 16 /Height 16 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length '+hex.length+' >>\nstream\n'+hex+'\nendstream');
 PAGES.forEach((pg,i)=>{
  let c='';
  for(const [x,y,w,h] of pg.images||[])c+='q '+w+' 0 0 '+h+' '+x+' '+y+' cm /Im Do Q\n';
  for(const [x,y,t] of pg.text||[])c+='BT /F 12 Tf 0 g '+x+' '+y+' Td ('+t+') Tj ET\n';
  for(const [x,y,t] of pg.hidden||[])c+='BT /F 12 Tf 3 Tr '+x+' '+y+' Td ('+t+') Tj ET\n';
  const pid=5+i*2;
  put(pid,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 3 0 R >> /XObject << /Im 4 0 R >> >> /Contents '+(pid+1)+' 0 R >>');
  put(pid+1,'<< /Length '+c.length+' >>\nstream\n'+c+'endstream');
 });
 let data='%PDF-1.7\n',offsets='0000000000 65535 f \n';
 for(let i=0;i<O.length;i++){
  if(O[i]===undefined)throw Error('missing object '+(i+1));
  offsets+=String(data.length).padStart(10,'0')+' 00000 n \n';data+=(i+1)+' 0 obj\n'+O[i]+'\nendobj\n';
 }
 const at=data.length;
 return {pdf:Buffer.from(data+'xref\n0 '+(O.length+1)+'\n'+offsets+'trailer\n<< /Size '+(O.length+1)+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n'),
  pages:PAGES.map(p=>({id:p.id,expect:p.expect}))};
}
module.exports={build,PAGES};
