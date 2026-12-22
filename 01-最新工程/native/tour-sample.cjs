'use strict';
// An ordinary blank PDF. Coordinates below draw the form only. The import API receives its bytes alone.
const {build,text,line,box}=require('./v5-sample.cjs');
const navy='.085 .185 .26',teal='.015 .405 .37',soft='.32 .42 .49';
const ink=(x,y,size,label,color=navy)=>color+' rg\n'+text(x,y,size,label);
const wash=(x,y,w,h,color)=>color+' rg '+[x,y,w,h].join(' ')+' re f\n';
const edge='.56 .66 .71 RG 0.7 w\n';
function frame(n,title,desc){
 return wash(38,741,8,24,teal)+wash(50,741,4,15,'.28 .72 .61')+
 ink(65,749,12,'青屿研习社',teal)+ink(138,749,10,'QINGYU   /   WORKSHOP',soft)+ink(474,749,10,'QY  /  026     0'+n+'  /  03',soft)+
 ink(38,692,25,title)+ink(39,666,11,desc,soft)+
 wash(38,72,524,1,'.77 .82 .84')+ink(38,49,10,'会务服务中心    /    虚构样张，仅用于功能演示',soft)+ink(488,49,10,'FORM   0'+n+' / 03',teal);
}
function registration(){
 const widgets=[];
 let c=frame(1,'参会人员登记表','请核对参会人和紧急联系人的资料。两个分区使用相同的字段名称。');
 for(const [x,role,code] of [[38,'申请人资料','A'],[310,'紧急联系人','B']]){
  c+=wash(x,592,252,35,'.89 .95 .94')+ink(x+12,605,13,role,teal)+ink(x+222,605,11,code,teal);
  ['姓名','年龄','联系电话','电子邮箱','工作单位'].forEach((s,i)=>{
   const y=540-i*47;c+=ink(x,y+9,11,s)+edge+box(x+58,y,194,28);
   widgets.push({name:'row'+code+(i+1),rect:[x+59,y+1,x+251,y+27],ff:i===0?2:0});
  });
 }
 c+=ink(38,289,14,'会务审批',teal)+wash(38,209,524,59,'.95 .96 .97')+ink(50,235,11,'审核意见',soft)+edge+box(122,223,423,31);
 widgets.push({name:'Office',rect:[123,224,544,253],ff:1});
 c+=ink(38,156,11,'填写说明',teal)+ink(38,132,10,'两栏姓名均为必填项。审核意见由会务组确认，其余信息可在生成副本前修改。',soft);
 return {c,widgets};
}
function schedule(){
 let c=frame(2,'会议安排与登记信息','上半部分为本次会议安排，下半部分记录填表时的设备环境。');
 const xs=[38,126,300,388,562],ys=[626,586,534,482,430,390,338,286,234];
 for(const i of [0,4])c+=wash(38,ys[i+1],524,40,'.89 .95 .94')+ink(50,ys[i+1]+14,13,i?'登记信息':'课程安排',teal);
 c+=edge;
 for(const y of ys)c+=line(38,y,562,y);
 for(const x of xs){if(x===38||x===562)c+=line(x,626,x,234);else c+=line(x,586,x,430)+line(x,390,x,234)}
 const labels=[['会议名称','会议日期'],['开始时间','结束时间'],['会议地点','返回日期'],['登记日期','提交时间'],['本地时区','界面语言'],['操作系统','处理器架构']];
 labels.forEach(([a,b],i)=>{const y=ys[i+(i<3?2:3)]+22;c+=ink(50,y,11,a)+ink(312,y,11,b)});
 c+=ink(38,171,11,'登记说明',teal)+ink(38,146,10,'请按本地时间填写。日期使用年、月、日顺序，时间使用二十四小时制。',soft);
 return {c};
}
function supplies(){
 let c=frame(3,'会务物资领用明细','按品名逐行登记。单价在数量之前，单价和金额均以人民币元为单位。');
 c+=wash(38,582,524,44,'.89 .95 .94')+edge;
 for(const y of [626,582,523,464,397])c+=line(38,y,562,y);
 for(const x of [38,99,262,366,454,562])c+=line(x,626,x,x===38||x===562?397:464);
 ['序号','品名','单价','数量','金额'].forEach((s,i)=>{c+=ink([56,162,300,397,494][i],599,12,s,teal)});
 c+=ink(65,549,12,'1')+ink(65,490,12,'2')+ink(52,426,11,'审核意见',soft);
 c+=ink(38,316,14,'领用说明',teal)+ink(38,282,11,'01    按实际领用顺序登记物资，逐行计算金额。')+ink(38,252,11,'02    每行金额应等于单价乘以数量，保留两位小数。')+ink(38,222,11,'03    领用人核对明细后，将登记副本提交会务组。');
 return {c};
}
module.exports.sample=()=>build([registration(),schedule(),supplies()]);
