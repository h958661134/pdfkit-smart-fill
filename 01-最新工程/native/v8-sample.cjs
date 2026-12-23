'use strict';
// Only visible content. No form fields, positional metadata or expected keys.
const {text,line,build}=require('./v5-sample.cjs');
function plain(pages){
 const b=build(pages.map(c=>({c})));
 const dict='/AcroForm << /Fields [] /DR << /Font << /Helv 3 0 R >> >> /DA (/Helv 11 Tf 0 g) >>';
 const at=b.indexOf(dict);if(at<0)throw Error('Unexpected sample catalog');
 b.fill(32,at,at+dict.length);return b
}
const ink='0.11 0.20 0.31 rg\n',green='0.02 0.44 0.42 rg\n',gray='0.32 0.42 0.51 rg\n';
function sheet(num,title,about,body){
 return '0.93 0.97 0.97 rg 0 662 600 138 re f\n'+green+text(44,757,11,'PDFKIT    /    '+('0'+num)+'     +     BASIC INFORMATION')+
 ink+text(44,713,23,title)+gray+text(44,681,11,about)+ink+body+
 gray+text(44,64,10,'仅供演示     /     请在保存前核对资料及填写位置')+text(515,64,10,'0'+num+' / 06')
}
function rows(labels,x,y,dy,kind){
 return labels.map((t,i)=>{
  const base=y-i*dy;
  return text(x,base,13,t+(kind==='colon'?'：':''))+
   (kind==='line'?line(x+70,base-3,x+231,base-3):kind==='type'?text(x+70,base,12,'________________________'):'')
 }).join('')
}
function pair(kind='bare',labels=['姓名','年龄','手机号码','邮箱','单位'],right='紧急联系人'){
 return green+text(44,603,16,'申请人')+text(320,603,16,right)+ink+
  [44,320].map(x=>rows(labels,x,534,76,kind)).join('')
}
function sample(){
 const body=kind=> '0.36 0.53 0.60 RG 0.8 w\n'+green+text(44,600,16,'个人资料')+ink+
 rows(['姓名','手机号码','单位','出生日期'],44,525,95,kind)+rows(['年龄','邮箱','职位','邮编'],320,525,95,kind);
 return plain([
  sheet(1,'入职登记  /  基础信息','无外边框     ·     仅保留内部分隔线，三栏分别填写',
   '0.65 0.76 0.79 RG 0.8 w\n'+[205,385].map(x=>line(x,242,x,603)).join('')+
   [480,360].map(y=>line(30,y,570,y)).join('')+
   [['姓名','单位','邮编'],['年龄','职位','出生日期'],['手机','邮箱','日期']].map((v,i)=>rows(v,44+i*180,536,120,'colon')).join('')),
  sheet(2,'应急联系  /  双人登记','无框     ·     冒号后填写，左右分别对应两个角色',pair('colon')),
  sheet(3,'同行登记  /  双人资料','无框且无冒号     ·     相同行的资料名称左右对齐',pair()),
  sheet(4,'访客资料  /  横线填写','无外框     ·     请在各条横线上方填写',body('line')),
  sheet(5,'员工资料  /  打印式底线','连续下划线     ·     底线由文本字符组成',body('type')),
  sheet(6,'技术支持  /  本机环境','无框     ·     核对本地系统信息与时间后再提交',
    green+text(44,603,16,'环境记录')+ink+rows(['提交日期','本地时区','操作系统','处理器架构'],44,530,95,'colon')+
    rows(['提交时间','界面语言','系统版本','姓名'],248,530,95,'colon'))
 ])
}
module.exports={plain,pair,sample};
