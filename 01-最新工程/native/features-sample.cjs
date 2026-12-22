'use strict';
// Synthetic AcroForm builder for the v0.3.0 control, wrap, picture and style checks.
// Everything is generated in memory from literals. No business data, sample ID or model is involved.
const DEFAULT_ROWS=[
 {name:'Newsletter',kind:'check',x:185,y:684,w:22,h:22},
 {name:'City',kind:'combo',x:185,y:620,w:245,h:28},
 {name:'Reference',kind:'text',x:185,y:560,w:245,h:28,value:'Demo-2026'},
 {name:'Interests',kind:'list',x:185,y:470,w:245,h:60},
 {name:'Group',kind:'radio',x:185,y:420,w:22,h:22}
];
const DEMO_ROWS=[...DEFAULT_ROWS,
 {name:'Agree',kind:'check',x:470,y:684,w:22,h:22,on:true,labelX:380},
 {name:'Name',kind:'text',x:185,y:372,w:245,h:28}
];
const DEFAULT_BOXES=[['Notes:',50,340,50,220,282,100],['Photo:',370,340,370,180,132,140],['More:',50,130,50,80,452,40]];
const DEMO_BOXES=[['Notes:',50,330,50,220,282,100],['Photo:',370,330,370,212,132,108],['More:',50,130,50,80,452,40],
 ['Nickname:',50,202,50,170,200,28],['Short:',270,202,270,170,232,28]];
function sample({locked=false,on=false,protectedName=false,empty=false,shared=false,hidden=false,custom=true,outside=false,group=false,demo=false,extraEmpty=false}={}){
 const rows=(demo?DEMO_ROWS:DEFAULT_ROWS).map(r=>({...r}));
 if(extraEmpty)rows.push({name:'Remark',kind:'text',x:185,y:372,w:245,h:28});
 const boxes=demo?DEMO_BOXES:DEFAULT_BOXES;
 const objects=[];const put=(id,s)=>{objects[id-1]=s};
 const stream=(s,extra='')=>'<< '+extra+' /Length '+s.length+' >>\nstream\n'+s+'endstream';
 // object ids: 1 catalog, 2 pages, 3 font, 4 page, 5 content, then widgets, then appearance streams.
 let next=6;const widgetIds=[],parents=[];
 const spec=rows.map((r,i)=>{
  const s={...r,ids:[]};
  if(group&&r.kind==='radio'){s.parent=next++;s.kids=[{id:next++,y:r.y,on:'A',checked:true},{id:next++,y:r.y-34,on:'B',checked:false}];}
  else s.id=next++;
  return s;
 });
 const offId=next++,onId=next++;
 const button=on=>'/AP << /N << /Off '+offId+' 0 R /'+on+' '+onId+' 0 R >> >>';
 const pageRefs=[],fieldRefs=[];
 let page='BT /Helv 20 Tf 48 745 Td ('+(demo?'PDFKit v0.3.0 synthetic demo':'Registration form')+') Tj ET\n';
 if(demo)page+='BT /Helv 10 Tf 48 726 Td (Synthetic form. No real data. Every change needs an explicit confirmation.) Tj ET\n';
 const key=on?'Include':'Off';
 const opt=custom?'[[(SZ) (Shenzhen)] [(BJ) (Beijing)] [(SH) (Shanghai)]]':'[(Shenzhen) (Beijing) (Shanghai)]';
 for(const [j,r] of spec.entries()){
  let title=r.name;if(protectedName)title='Approval'+j;else if(shared)title='SameField';
  const flags=locked?1:0,ann=hidden?2:4;
  const base='/Type /Annot /Subtype /Widget /P 4 0 R /T ('+title+') /F '+ann;
  const rect=(x,y,w,h)=>'/Rect ['+x+' '+y+' '+(x+w)+' '+(y+h)+']';
  const da='/DA (/Helv 12 Tf 0 g)';
  const checked=r.on||(r.kind==='check'&&on);
  if(r.kind==='check'){
   const v=checked?'Include':'Off';
   put(r.id,'<< '+base+' /FT /Btn /Ff '+flags+' '+da+' '+rect(r.x,r.y,r.w,r.h)+' /V /'+v+' /AS /'+v+' '+button('Include')+' >>');
  }else if(r.kind==='combo'){
   let x=r.x;if(outside)x=560;
   put(r.id,'<< '+base+' /FT /Ch /Ff '+(131072+flags)+' '+da+' '+rect(x,r.y,r.w,r.h)+' /Opt '+opt+(empty?'':' /V '+(custom?'(SZ)':'(Shenzhen)')+' /I [0]')+' >>');
  }else if(r.kind==='text'){
   put(r.id,'<< '+base+' /FT /Tx /Ff '+flags+' '+da+' '+rect(r.x,r.y,r.w,r.h)+(r.value?' /V ('+r.value+')':'')+' >>');
  }else if(r.kind==='list'){
   put(r.id,'<< '+base+' /FT /Ch /Ff '+(2097152+flags)+' '+da+' '+rect(r.x,r.y,r.w,r.h)+' /Opt [(Art) (Music) (Sport)] /I [0 2] /V [(Art) (Sport)] >>');
  }else if(r.kind==='radio'&&!group){
   put(r.id,'<< '+base+' /FT /Btn /Ff '+(32768+flags)+' '+da+' '+rect(r.x,r.y,r.w,r.h)+' /V /Include /AS /Include '+button('Include')+' >>');
  }else if(r.kind==='radio'){
   put(r.parent,'<< /FT /Btn /Ff '+(32768+flags)+' /T ('+title+') /V /A /Kids ['+r.kids.map(k=>k.id+' 0 R').join(' ')+'] >>');
   for(const k of r.kids)put(k.id,'<< /Type /Annot /Subtype /Widget /P 4 0 R /Parent '+r.parent+' 0 R /F '+ann+' '+rect(r.x,k.y,r.w,r.h)+' /AS /'+(k.checked?k.on:'Off')+' /MK << >> /AP << /N << /Off '+offId+' 0 R /'+k.on+' '+onId+' 0 R >> >> >>');
  }
  if(r.kind==='radio'&&group){fieldRefs.push(r.parent+' 0 R');for(const k of r.kids)pageRefs.push(k.id+' 0 R');}
  else{fieldRefs.push(r.id+' 0 R');pageRefs.push(r.id+' 0 R');}
  page+='BT /Helv 12 Tf '+(r.labelX||50)+' '+(r.y+9)+' Td ('+r.name+':) Tj ET\n';
  page+='0.65 G '+(r.x-1)+' '+(r.y-1)+' '+(r.w+2)+' '+(r.h+2)+' re S\n';
 }
 for(const [text,lx,ly,x,y,w,h] of boxes)page+='BT /Helv 12 Tf '+lx+' '+ly+' Td ('+text+') Tj ET\n0 G '+x+' '+y+' '+w+' '+h+' re S\n';
 put(1,'<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields ['+fieldRefs.join(' ')+'] /DR << /Font << /Helv 3 0 R >> >> /DA (/Helv 12 Tf 0 g) >> >>');
 put(2,'<< /Type /Pages /Kids [4 0 R] /Count 1 >>');put(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 put(4,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /Helv 3 0 R >> >> /Annots ['+pageRefs.join(' ')+'] /Contents 5 0 R >>');
 put(5,stream(page));
 const form='/Type /XObject /Subtype /Form /BBox [0 0 22 22] /Resources << >>';
 put(offId,stream('0 G 1 1 20 20 re S\n',form));put(onId,stream('0 G 1 1 20 20 re S 2 w 4 11 m 9 5 l 18 17 l S\n',form));
 let data='%PDF-1.7\n',offsets='0000000000 65535 f \n';
 for(let i=0;i<objects.length;i++){
  if(objects[i]===undefined)throw Error('missing object '+(i+1));
  offsets+=String(data.length).padStart(10,'0')+' 00000 n \n';data+=(i+1)+' 0 obj\n'+objects[i]+'\nendobj\n';
 }
 const last=data.length;
 return Buffer.from(data+'xref\n0 '+(objects.length+1)+'\n'+offsets+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+last+'\n%%EOF\n');
}
module.exports={sample};
