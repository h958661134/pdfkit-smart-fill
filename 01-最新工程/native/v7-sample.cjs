'use strict';
// v0.7.0 synthetic builder: member tables, asset grids, address blocks with a gutter, signature columns, printed square
// glyphs (U+F0A8) and mixed pages. Pure literals, ASCII file bytes, no business data and no real person.
// Every recipe takes {trad} so the same layout can be built in Traditional or Simplified Chinese.
const fs=require('node:fs');
const v5=require('./v5-sample.cjs');
const {line}=v5;
// The v5 builder is reused as is (its demo hashes must not change); a copy gets one more font object: Wingdings,
// where code 0xA8 is the empty square that real forms print (extracted as U+F0A8, not a form control).
const src=fs.readFileSync(__dirname+'/v5-sample.cjs','utf8');
const body=src.slice(src.indexOf('function build(pages){'),src.indexOf('// ---- page recipes'));
const cmap='/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <A8> <F0A8> endbfchar endcmap CMapName currentdict /CMap defineresource pop end end';
const wing="put(8,'<< /Type /Font /Subtype /TrueType /BaseFont /Wingdings /FirstChar 32 /LastChar 255 /Widths ['+Array(224).fill(1000).join(' ')+'] /FontDescriptor 9 0 R /ToUnicode 10 0 R >>');put(9,'<< /Type /FontDescriptor /FontName /Wingdings /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>');put(10,'<< /Length "+cmap.length+" >>\\nstream\\n"+cmap+"\\nendstream');let next=11;";
const patched=body.replace('let next=8;',wing).replace('/Helv 3 0 R >> /XObject','/Helv 3 0 R /W 8 0 R >> /XObject');
const build=new Function('Buffer','hexUnused',patched+';return build;')(Buffer);
// text(): glyph squares go through the Wingdings font, everything else through the v5 writer
function text(x,y,size,s){
 const parts=s.split(GLYPH_RE);let out='',cx=x;
 if(parts.length===1)return v5.text(x,y,size,s);
 // place squares and the text after them on one baseline with fixed advances
 const seq=s.split(/(\uF0A8)/);
 for(const p of seq){
  if(p==='\uF0A8'){out+='BT '+cx+' '+y+' Td /W '+size+' Tf (\\250) Tj ET\n';cx+=size*1.05;}
  else if(p){out+=v5.text(cx,y,size,p);cx+=Array.from(p).reduce((a,ch)=>a+(ch.codePointAt(0)>127?size:size*.55),0);}
 }
 return out;
}
const GLYPH_RE=/\uF0A8/;
const T=(trad,simp,tr)=>trad?tr:simp;
// ruling styles: stroked lines, or thin filled rectangles (the way many exporters draw table borders)
function ruler(style){
 const h=(x,X,y)=>style==='fill'?x+' '+(y-.4)+' '+(X-x)+' .8 re f\n':x+' '+y+' m '+X+' '+y+' l S\n';
 const v=(x,y,Y)=>style==='fill'?(x-.4)+' '+y+' .8 '+(Y-y)+' re f\n':x+' '+y+' m '+x+' '+Y+' l S\n';
 return {h,v};
}
const GLYPH='\uF0A8';
// member table: header (applicant + N family members), name row, english name (merged) with two sub rows, date of birth
// with day/month/year sub labels, gender squares, id number with brackets, monthly income markers, family total (locked)
function memberTable({trad=false,style='stroke',members=2}={}){
 const {h,v}=ruler(style);
 let c=text(40,770,14,T(trad,'成员表','成員表'));
 const x0=40,dataLeft=170,w=130,right=dataLeft+w*(members+1);
 const rows=[700,676,648,620,592,564,536,508,480,452,424];// horizontal lines top to bottom
 for(const y of rows)c+=y===620?h(130,right,y):h(x0,right,y);
 // verticals: outer, title/data split, member splits (full height)
 for(const x of [x0,dataLeft,...Array.from({length:members+1},(_,i)=>dataLeft+w*(i+1))])c+=v(x,rows[rows.length-1],rows[0]);
 // sub title columns only on the english rows (x=130) and the date row (90,120,145)
 c+=v(130,592,648);
 for(const x of [90,120,145])c+=v(x,564,592);
 // date subcells: three per member
 for(let m=0;m<=members;m++){const l=dataLeft+w*m;for(const x of [l+43,l+86])c+=v(x,564,592);}
 // header texts
 c+=text(dataLeft+8,684,9,T(trad,'申请者','申請者'));
 for(let m=1;m<=members;m++)c+=text(dataLeft+w*m+8,684,9,T(trad,'家庭成员','家庭成員'));
 c+=text(46,656,9,T(trad,'中文姓名','中文姓名'));
 c+=text(46,630,9,T(trad,'英文','英文'))+text(134,630,8,T(trad,'姓','姓'))+text(134,602,8,T(trad,'名字','名字'));
 c+=text(46,572,8,T(trad,'出生日期','出生日期'))+text(95,572,8,'日')+text(124,572,8,'月')+text(149,572,8,'年');
 c+=text(46,544,9,T(trad,'性别','性別'));
 c+=text(46,516,8,T(trad,'身份证号码','身份證號碼'));
 c+=text(46,488,8,T(trad,'每月平均收入','每月平均收入'));
 c+=text(46,460,8,T(trad,'每月家庭总收入','每月家庭總收入'));
 c+=text(46,432,8,T(trad,'个人总资产净值','個人總資產淨值'));
 for(let m=0;m<=members;m++){
  const l=dataLeft+w*m;
  c+=text(l+6,544,9,GLYPH+T(trad,'男','男'))+text(l+60,544,9,GLYPH+T(trad,'女','女'));
  c+=text(l+78,516,9,'(')+text(l+98,516,9,')');
  c+=text(l+6,488,8,'('+['甲','乙','丙','丁','戊'][m]+')');
  c+=text(l+6,432,8,'('+['甲','乙','丙','丁','戊'][m]+')');
 }
 return {c};
}
// asset grid: 9 labelled rows x 5 person columns under a header with a merged vertical title
function assetTable({trad=false,style='stroke',remarks=false,signRow=false}={}){
 const {h,v}=ruler(style);
 let c=text(40,770,14,T(trad,'资产表','資產表'));
 const x0=20,titleR=50,labelR=170,w=80,right=labelR+w*5;
 const top=700,rowH=30,head=top-24;
 const ys=[top,head];for(let i=1;i<=9;i++)ys.push(head-rowH*i);
 for(const y of ys)c+=h(x0,right,y);
 const bottom=ys[ys.length-1];
 for(const x of [x0,right,labelR,...Array.from({length:5},(_,i)=>labelR+w*(i+1))])c+=v(x,bottom,top);
 c+=v(titleR,bottom,head);
 c+=text(labelR+10,684,9,T(trad,'申请者','申請者'));
 for(let m=1;m<5;m++)c+=text(labelR+w*m+10,684,9,T(trad,'家庭成员','家庭成員'));
 const items=T(trad,['土地','房产','车辆','牌照','投资','业务','存款','现金','其他'],['土地','房產','車輛','牌照','投資','業務','存款','現金','其他']);
 const note=trad?{6:['（包括活期、定期）','（簽署申請表前一天的結餘數額）'],8:['（例如在簽署申請表當日','仍然借出的貸款等）']}:{6:['（包括活期、定期）','（签署申请表前一天的结余数额）'],8:['（例如在签署申请表当日','仍然借出的贷款等）']};
 items.forEach((it,i)=>{
  const y=head-rowH*(i+1);
  if(signRow&&i===7){c+=text(titleR+6,y+10,8,T(trad,'签署','簽署'));return;}
  if(remarks&&note[i]){c+=text(titleR+6,y+21,7,'('+(i+1)+')'+it)+text(titleR+6,y+12,7,note[i][0])+text(titleR+6,y+3,7,note[i][1]);return;}
  c+=text(titleR+6,y+10,8,'('+(i+1)+')'+it);
 });
 c+=text(24,head-120,8,T(trad,'资产','資產'));
 return {c};
}
// two address blocks side by side with a narrow empty column between them, and a relatives area with its own address line
function addressBlocks({trad=false,style='stroke'}={}){
 const {h,v}=ruler(style);
 let c=text(40,770,14,T(trad,'地址区','地址區'));
 const ys=[700,676,640,604,568];
 for(const y of ys)c+=h(40,500,y);
 for(const x of [40,240,252,500])c+=v(x,568,700);
 c+=v(110,568,676)+v(312,568,676);
 c+=text(46,684,9,T(trad,'通讯地址','通訊地址'))+text(258,684,9,T(trad,'居住地址','居住地址'));
 for(const [i,t] of T(trad,['街道名称','屋邨名称','楼宇名称'],['街道名稱','屋邨名稱','樓宇名稱']).entries()){
  const y=ys[i+1]-18;c+=text(46,y,8,t)+text(258,y,8,t);
 }
 // relatives area: a bordered cell whose own text names the people, with a plain address line
 for(const y of [440,380])c+=h(40,500,y);
 for(const x of [40,500])c+=v(x,380,440);
 c+=text(46,424,9,T(trad,'亲属联络人资料','親屬聯絡人資料'));
 c+=text(46,396,9,T(trad,'地址:','地址:'))+line(90,394,320,394);
 return {c};
}
// free columns: three header words over five stacked lines each; the last column is the signature column
function columns({trad=false,rows=5}={}){
 let c=text(40,770,14,T(trad,'声明','聲明'));
 c+=text(170,700,9,T(trad,'姓名','姓名'))+text(330,700,9,T(trad,'身份证号码','身份證號碼'))+text(470,700,9,T(trad,'签署','簽署'));
 for(let i=0;i<rows;i++){
  const y=660-i*34;
  c+=text(40,y+4,9,i===0?T(trad,'申请者','申請者'):T(trad,'家庭成员','家庭成員'));
  c+=line(110,y,250,y)+line(290,y,420,y)+line(460,y,570,y);
  c+=text(300,y+3,9,'(')+text(396,y+3,9,')');
 }
 return {c};
}
// printed squares: two groups with their own heading text; one says "only one", one says nothing
function squares({trad=false}={}){
 let c=text(40,770,14,T(trad,'选项','選項'));
 c+=text(40,700,10,T(trad,'语言（只可选择一个）','語言（只可選擇一個）'));
 c+=text(60,676,10,GLYPH+T(trad,'中文','中文'))+text(150,676,10,GLYPH+'English')+text(250,676,10,GLYPH+T(trad,'其他','其他'));
 c+=text(40,620,10,T(trad,'兴趣爱好','興趣愛好'));
 c+=text(60,596,10,GLYPH+T(trad,'阅读','閱讀'))+text(150,596,10,GLYPH+T(trad,'运动','運動'))+text(250,596,10,GLYPH+T(trad,'音乐','音樂'));
 c+=text(40,540,10,T(trad,'性别','性別'));
 c+=text(60,516,10,GLYPH+T(trad,'男','男'))+text(150,516,10,GLYPH+T(trad,'女','女'));
 return {c};
}
// mixed page: one native text field and one static boxed position that must not overlap it
function mixed({trad=false}={}){
 let c=text(40,770,14,T(trad,'混合页','混合頁'));
 c+=text(40,726,10,'Name:')+text(40,626,10,T(trad,'电话:','電話:'));
 c+=line(110,610,400,610)+line(110,650,400,650)+line(110,610,110,650)+line(400,610,400,650);
 return {c,widgets:[{name:'Name',rect:[110,718,380,742]}]};
}

// lines on a row whose left side names a total or a sum over the person columns
function totals({trad=false}={}){
 let c=text(40,770,14,T(trad,'汇总','彙總'));
 const row=(y,label,formula)=>text(40,y+3,9,label)+(formula?text(110,y+3,9,'=')+text(122,y+3,9,'(甲)+(乙)+(丙)')+text(196,y+3,9,'=')+text(208,y+3,9,'$')+line(220,y,470,y):text(110,y+3,9,'$')+line(122,y,470,y));;
 c+=row(660,T(trad,'家庭总资产净值','家庭總資產淨值'),true);
 c+=row(620,T(trad,'汇总金额','彙總金額'),true);
 c+=row(580,T(trad,'手提电话','手提電話'),false);
 c+=row(540,T(trad,'备注','備註'),false);
 return {c};
}
// section headings with an "only one" / "several" sentence, squares in a left column, an indented sub choice, two columns
function sections({trad=false}={}){
 let c=text(40,780,14,T(trad,'分部','分部'));
 const H=(y,n,t)=>text(30,y,11,n)+text(100,y,10,t);
 c+=H(740,'第四部分',T(trad,'选择计划（只可选择一个适用的计划，并在方格内加上「」号）','選擇計劃（只可選擇一個適用的計劃，並在方格內加上「」號）'));
 c+=text(40,712,10,GLYPH+T(trad,'计划甲','計劃甲'))+text(40,688,10,GLYPH+T(trad,'计划乙','計劃乙'))+text(40,664,10,GLYPH+T(trad,'计划丙','計劃丙'));
 c+=text(62,640,9,GLYPH+T(trad,'同住一单位','同住一單位'))+text(62,620,9,GLYPH+T(trad,'两个家庭','兩個家庭'));
 c+=H(580,'第五部分',T(trad,'选择区域（只可选择一个区域，并在适当方格内加上「」号）','選擇區域（只可選擇一個區域，並在適當方格內加上「」號）'));
 c+=text(40,552,10,GLYPH+T(trad,'新界','新界'))+text(260,552,10,GLYPH+T(trad,'市区','市區'))+text(40,528,10,GLYPH+T(trad,'扩展市区','擴展市區'))+text(40,504,10,GLYPH+T(trad,'离岛','離島'));
 c+=H(460,'第六部分',T(trad,'选择兴趣（可多选）','選擇興趣（可多選）'));
 c+=text(40,432,10,GLYPH+T(trad,'阅读','閱讀'))+text(140,432,10,GLYPH+T(trad,'运动','運動'));
 c+=H(390,'第七部分',T(trad,'其他','其他'));
 c+=text(40,362,10,GLYPH+T(trad,'甲类','甲類'))+text(140,362,10,GLYPH+T(trad,'乙类','乙類'));
 return {c};
}
// open frame (baseline + dividers), closed boxes, a two word hint and a bracket that is not a date
function dateRows({trad=false}={}){
 let c=text(40,780,14,T(trad,'日期','日期'));
 c+=text(40,700,9,'日期（')+text(76,700,9,'日｜月｜年）');
 c+=line(130,697,130,715)+line(130,697,284,697)+line(284,697,284,715)+line(170,697,170,707)+line(209,697,209,707);
 c+=text(40,620,9,'出生日期（日／月／年）');
 for(const x of [190,230,270])c+=x+' 612 40 20 re S\n';
 c+=text(40,560,9,'有效期（月／年）');
 c+=line(190,557,190,573)+line(190,557,310,557)+line(310,557,310,573)+line(250,557,250,567);
 c+=text(40,500,9,T(trad,'备注（甲｜乙）','備註（甲｜乙）'))+line(190,497,340,497)+line(190,497,190,513)+line(340,497,340,513)+line(265,497,265,507);
 return {c};
}
// drawn option squares: free squares with a label, a square inside a member table, and a comb of digit boxes (stays text)
function drawn({trad=false}={}){
 let c=text(40,780,14,T(trad,'绘制方格','繪製方格'));
 [[60,T(trad,'已向法庭申请','已向法庭申請')],[190,T(trad,'已婚','已婚')],[300,T(trad,'未婚','未婚')]].forEach(([x,t])=>{c+=x+' 700 9 9 re S\n'+text(x+12,701,9,t)});
 for(let i=0;i<6;i++)c+=(200+i*14)+' 600 14 18 re S\n';
 c+=text(40,606,9,T(trad,'编号','編號'));
 const {h,v}=ruler('stroke');
 for(const y of [540,516,470])c+=h(40,430,y);
 for(const x of [40,170,300,430])c+=v(x,470,540);
 c+=text(178,524,9,T(trad,'申请者','申請者'))+text(308,524,9,T(trad,'家庭成员','家庭成員'));
 c+=text(46,490,8,T(trad,'婚姻状况','婚姻狀況'));
 for(const x of [178,308]){c+=x+' 478 9 9 re S\n'+text(x+12,479,8,T(trad,'已向法庭申请','已向法庭申請'))}
 return {c};
}
// a plain "名字" line, an English one, and a given-name label next to a surname label
function nameRows({trad=false}={}){
 let c=text(40,780,14,T(trad,'姓名行','姓名行'));
 c+=text(40,700,9,'名字:')+line(90,696,260,696);
 c+=text(40,660,9,'英文名字:')+line(110,656,260,656);
 c+=text(40,620,9,'姓:')+line(70,616,150,616)+text(170,620,9,'名字:')+line(215,616,300,616);
 return {c};
}
const names=['成员表（简体）','成员表（繁體）','资产表 9×5','地址分栏与亲属','声明列与签署列','方框字形与分组','混合页'];
function sample(){return build([memberTable({}),memberTable({trad:true,style:'fill'}),assetTable({trad:true}),addressBlocks({}),columns({trad:true}),squares({}),mixed({})]);}
module.exports={sample,names,build,text,memberTable,assetTable,addressBlocks,columns,squares,mixed,totals,sections,dateRows,drawn,nameRows,GLYPH};
