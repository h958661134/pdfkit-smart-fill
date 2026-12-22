'use strict';
const More=(()=>{
const cases=[
 ['employee','员工入职登记','并列双栏 · 姓名与年龄','同一行的姓名和年龄怎么定位？','每个标签只绑定本行紧邻的右侧格。年龄由所选名片的生日和本机日期计算，通讯地址用整行宽格。档案编号与审批栏保持原样。'],
 ['course','专业培训报名','并列三栏 · 名片和日历','一行可以填写三组资料吗？','首行有姓名、年龄和职务三组，课程日期、开始和结束时间也在同一行。报名编号与班次已有值，跳过不改。'],
 ['joint','联合申请登记','左右分区 · 同名字段','同一行两个姓名分别填谁？','左侧主申请人与右侧共同申请人使用不同名片。每个人的姓名、年龄、电话和地址只填在自己的分区。'],
 ['dispatch','物品寄送登记','收寄换序 · 跨列地址','收件人和寄件人的列序不同','收件人电话在中间，寄件人电话在最右。按标题和相邻标签配对，两条地址分别占用一个宽格。'],
 ['unclear','人员角色缺失','保护 · 两栏都叫人员信息','左右两栏都叫人员信息','两个分区都包含姓名、年龄、电话，却没有角色依据。两边都不分配名片，登记日期也不单独写入。'],
 ['visitor','访客预约登记','名片 + 日历','从名片和预约里各取哪些信息？','姓名、手机和单位取自所选名片，日期、时间和地点取自同一日程。'],
 ['support','设备问题反馈','本机系统 · 实时读取','哪些字段可以由设备直接提供？','本地服务读取操作系统、版本和架构。浏览器提供语言、时区及当前时间，不读取设备序列号。'],
 ['family','紧急联络登记','本人 + 紧急联系人','两个人的姓名和电话如何区分？','按字段角色使用两张独立名片。登记日期取本机当天。'],
 ['shipping','物品寄送申请','收件名片 + 日期','如何少填一遍地址？','收件人、电话、地址和邮编来自同一名片。请确认使用的是收件地址。'],
 ['agenda','当日日程交接','日历 · 多条记录','日程能一次写入多行吗？','按本地开始时间排列，每项占一行。只接收同一天、最多三项的日程，剩余行留空。'],
 ['room','会议室预订','名片 + 日历','会议时间和地点怎样联动？','切换会议后，主题、起止时间和地点一起更新。这里仅生成申请表，不发起预订。'],
 ['badge','参会证件申请','单位、职务 + 会议','哪些资料可以用于办证？','从一张名片取姓名、单位、职务与邮箱，会议名称及日期取自所选日程。'],
 ['travel','外出办事申请','日历起止 + 单位','跨天行程怎样填写？','用日程起止日期对应起始与返回日期，申请日期独立取自本机。请确认事由和实际返程日。'],
 ['profile','员工通讯录更新','个人名片 + 日期','更新资料时怎样保留隐私？','逐项取消地址或电话后，未勾选的值不会交给写入程序。请确认办公电话的用途。']
].map(([id,name,sub,title,read])=>[id,name,sub,'device',({employee:604,course:569,joint:533,dispatch:578,unclear:533,agenda:370})[id]||505,88,title,read,'']);
cases.push(
 ['budget','预算与实领对照','多级表头 · 同名子列','complex',390,87,'两列「数量」怎么分开？','沿表线还原跨列父表头，拼出预算／数量与实领／数量。','第一行预算 5 件、实领 3 件。用完整列名填写三条记录。'],
 ['department','部门物资领用','纵向合并 · 共享部门','complex',400,87,'合并格怎样避免重复写入？','从缺失的内部分隔线确定两个跨行部门格，每个格覆盖两条记录。','核对组内两条记录的部门一致后，部门只写一次，其他字段逐行写入。'],
 ['continuation','跨页采购登记','两页 · 续页调换列序','complex',370,87,'翻页后单价和数量换位了','核对两页表头集合与连续行号。第 2 页按新的列顺序重新定位。','共 6 行，填 5 条。请切到第 2 页看第 5 行，单价 18.00、数量 2。'],
 ['conflict','合并格冲突','保护 · 同格不同部门','complex',400,87,'两条记录共享一个部门格','首组的两个部门值不同，无法共用一个物理位置。','请先确认部门归属，再决定是否拆分原表。'],
 ['ambiguous','续页表头冲突','保护 · 两个单价列','complex',370,87,'第 1 页正常，能先写吗？','翻到第 2 页，可见两个单价列，缺少数量列。','先检查所有页，任一页存在歧义就不生成整份副本。']
);
const people=[
 {name:'林悦',phone:'00000000001',email:'lin@example.com',org:'青藤示例科技',role:'研发工程师',address:'示例市青云路一号',postal:'000000'},
 {name:'周明',phone:'00000000002',email:'zhou@example.com',org:'晴川示例设计',role:'产品设计师',address:'示例市松林路六号',postal:'000001'}
];
people[0].birthday='1994-03-18';
people[1].birthday='1990-05-29';
function years(bday,asof){
 if(!bday||bday>asof)return '';
 const age=Number(asof.slice(0,4))-Number(bday.slice(0,4))-(asof.slice(5)<bday.slice(5)?1:0);
 return age>=0&&age<=130?String(age):''
}
const events=[
 {title:'项目讨论',date:'2027-01-08',until:'2027-01-08',start:'09:00',end:'10:00',place:'研发楼 301'},
 {title:'产品评审',date:'2027-01-08',until:'2027-01-08',start:'13:30',end:'14:30',place:'会议室 B'}
];
const two=n=>String(n).padStart(2,'0');
const local=d=>({date:[d.getFullYear(),two(d.getMonth()+1),two(d.getDate())].join('-'),time:[two(d.getHours()),two(d.getMinutes())].join(':')});
function clock(s){return {...s.doc.system,...local(new Date()),zone:Intl.DateTimeFormat().resolvedOptions().timeZone,language:navigator.language}}
function init(s){
 const trip={...events[0],title:'异地项目交流',place:'示例市会展中心',until:'2027-01-10'};
 s.options={person:people,other:people,event:cur.id==='travel'?[trip,...events]:events,agenda:[events],system:[clock(s)]};
 s.data={person:people[0],other:people[1],event:s.options.event[0],agenda:events,system:s.options.system[0]};
 s.omit=new Set();s.imported=new Set();s.pg=0
}
function parseTime(v){
 const m=/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)?(Z?)$/.exec(v);
 if(!m)throw Error('请选择带具体起止时间的日程。');
 const [,y,mo,d,h,mi,sec='00',z]=m,iso=y+'-'+mo+'-'+d+'T'+h+':'+mi+':'+sec,t=new Date(iso+z);
 if(!Number.isFinite(+t)||(z?t.toISOString().slice(0,19)!==iso:local(t).date+'T'+local(t).time!==iso.slice(0,16)))throw Error('无效的日历时间。');
 return {stamp:+t,...local(t)}
}
function decode(text,src){
 const card=['person','other'].includes(src),kind=card?'VCARD':'VEVENT',items=[];
 if(/\uFFFD|ENCODING=|CHARSET=(?!UTF-8)|^RRULE:|^RECURRENCE-ID|^STATUS:CANCELLED/i.test(text)||/^(RRULE|RECURRENCE-ID|EXDATE|RDATE|STATUS:CANCELLED)/im.test(text))throw Error('仅支持 UTF-8 明文名片和未取消的单次日程。');
 const blocks=text.replace(/\r?\n[ \t]/g,'').split('BEGIN:'+kind).slice(1);
 if(!blocks.length||blocks.length>40)throw Error('请选择 1 至 40 项可识别的名片或日程。');
 for(const chunk of blocks){
  if(!chunk.includes('END:'+kind))throw Error('文件内容不完整。');
  const r=Object.create(null);
  for(const line of chunk.split('END:'+kind)[0].replace(/BEGIN:VALARM[\s\S]*?END:VALARM/g,'').split(/\r?\n/)){
   const n=line.indexOf(':');if(n<=0)continue;
   const tag=line.slice(0,n),key=tag.split(';')[0].split('.').pop().toUpperCase();
   if(!/^(FN|TEL|ORG|TITLE|EMAIL|ADR|SUMMARY|LOCATION|DTSTART|DTEND|BDAY)$/.test(key))continue;
   if(key==='BDAY'&&!state().doc.fields.some(f=>f.key===src+'.age'||f.key===src+'.birthday'))continue;
   if(key in r)throw Error('同一条目有多个 '+key+'，请先选定一个值。');
   if(key.startsWith('DT')&&tag.includes(';')&&![';TZID='+Intl.DateTimeFormat().resolvedOptions().timeZone,';VALUE=DATE-TIME'].includes(tag.slice(tag.indexOf(';'))))throw Error('时间仅支持本地时区或 UTC。');
   r[key]=line.slice(n+1).trim().replace(/\\([,\\])/g,'$1');
   if(/\\[nN;]|[\x00-\x1f]/.test(r[key]))throw Error('暂不支持多行或转义分号。')
  }
  if(card){
   if(!r.FN)throw Error('名片缺少姓名 FN。');
   const a=(r.ADR||'').split(';');
   if(r.BDAY){
    r.BDAY=r.BDAY.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
    const dt=new Date(r.BDAY+'T00:00:00Z');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(r.BDAY)||!Number.isFinite(+dt)||dt.toISOString().slice(0,10)!==r.BDAY||!years(r.BDAY,state().data.system.date))throw Error('请检查名片生日，支持完整的年、月、日。')
   }
   items.push({name:r.FN,birthday:r.BDAY,phone:r.TEL?.replace(/^tel:/i,''),org:r.ORG?.split(';')[0],email:r.EMAIL,role:r.TITLE,postal:a[5],address:[6,4,3,2,1,0].map(i=>a[i]).filter(Boolean).join(' ')})
  }else{
   const a=parseTime(r.DTSTART),b=parseTime(r.DTEND);
   if(!r.SUMMARY||a.stamp>=b.stamp)throw Error('请检查日程主题和起止时间。');
   if(cur.id!=='travel'&&b.date!==a.date)throw Error('跨日安排请在外出办事申请中导入。');
   items.push({title:r.SUMMARY,place:r.LOCATION,date:a.date,start:a.time,until:b.date,end:b.time})
  }
 }
 if(src==='agenda'){
  if(items.length>3||new Set(items.map(x=>x.date)).size!==1)throw Error('交接表仅容纳同一天的 1 至 3 项日程。');
  return [items.sort((a,b)=>a.start.localeCompare(b.start))]
 }
 return items
}

function paging(s){
 const pages=s.doc.pages||[],bar=$('paging');
 bar.hidden=pages.length<2;
 bar.innerHTML=bar.hidden?'':pages.map((p,i)=>'<button data-pg="'+i+'" class="'+((s.pg||0)===i?'on':'')+'">第 '+(i+1)+' 页　'+p.sequence[0]+'–'+p.sequence.at(-1)+' 行</button>').join('');
 for(const b of bar.children)b.onclick=()=>{if(!loading){s.pg=+b.dataset.pg;display(mode);details()}}
}
function roleName(k){
 return ({joint:{person:'主申请人',other:'共同申请人'},course:{person:'学员'},dispatch:{person:'寄件人',other:'收件人'}})[cur.id]?.[k]
}
function sources(s){
 const keys=new Set(s.doc.fields.map(f=>f.key.split('.')[0]));
 const labels={person:cur.id==='shipping'?'收件人':'本人',other:'紧急联系人',event:'日程',agenda:'日程',system:'本机'};
 return [...keys].map(k=>{
  if(roleName(k))labels[k]=roleName(k);
  if(k==='system')return '<div class="src local"><b>本机实读</b><span>打开时获取</span><button id="now">刷新时间</button></div>';
  const contact=k==='person'||k==='other',ext=contact?'vcf':'ics',origin=s.imported.has(k)?'导入':'示例';
  const opts=s.options[k].map((v,i)=>'<option value="'+i+'" '+(v===s.data[k]?'selected':'')+'>'+esc(Array.isArray(v)?v[0].date+' · '+v.length+' 项':v.name||v.title)+'</option>').join('');
  return '<div class="src"><b>'+labels[k]+' · '+origin+'</b><select aria-label="'+labels[k]+'" data-src="'+k+'">'+opts+'</select><label>导入 .'+ext+'<input aria-label="导入'+labels[k]+'" type="file" accept=".'+ext+'" data-import="'+k+'"></label></div>'
 }).join('')
}
function bind(s){
 const box=$('intro');
 const redraw=()=>{s.output=null;display(mode==='areas'?mode:'original');details(s);refreshList()};
 if($('now'))$('now').onclick=()=>{s.data.system=clock(s);redraw()};
 for(const el of box.querySelectorAll('select'))el.onchange=()=>{const k=el.dataset.src;s.data[k]=s.options[k][+el.value];redraw()};
 for(const el of box.querySelectorAll('input[type=file]'))el.onchange=async()=>{
  const file=el.files[0],k=el.dataset.import;if(!file)return;
  try{
   if(file.size>262144)throw Error('请使用不超过 256 KB 的文件。');
   const content=await file.text();if(state()!==s)return;
   const opts=decode(content,k);
   s.options[k]=opts;s.data[k]=opts[0];s.imported.add(k);redraw()
  }catch(e){
   if(state()!==s)return;
   s.options[k]=[];s.data[k]=null;s.imported.add(k);redraw();
   $('status').textContent='导入失败，已停填。'+e.message
  }
 };
 for(const el of box.querySelectorAll('[data-fid]'))el.onchange=()=>{
  const y=box.scrollTop,id=el.dataset.fid;
  if(el.checked)s.omit.delete(id);else s.omit.add(id);
  redraw();box.scrollTop=y;
  for(const x of box.querySelectorAll('[data-fid]'))if(x.dataset.fid===id)x.focus({preventScroll:true})
 };
 if($('clearData'))$('clearData').onclick=()=>{init(s);redraw()}
}
function details(s=state()){
 const {doc:d,output:o,stopped}=s,bad=!!d.blocked,device=cur.group==='device',p=d.pages[s.pg||0];
 let error='',body='';
 if(device&&bad){
  body='<div class="hint">未提取填写资料。可在「识别区域」查看保护位置。</div>'
 }else if(device){
  if(Object.values(s.data).some(v=>!v))error='请重新导入资料或恢复示例。';
  else if(d.fields.some(f=>f.key==='other.name')&&(s.data.person.name===s.data.other.name||s.data.person.phone&&s.data.person.phone===s.data.other.phone))error='两个角色的姓名或电话重复，请确认后选择不同名片。';
  const lines=d.fields.map(f=>{
   const [k,j,t]=f.key.split('.'),v=(j==='age'?years(s.data[k]?.birthday,s.data.system.date):t?s.data[k]?.[j]?.[t]:s.data[k]?.[j])||'';
   const origin=roleName(k)||({person:cur.id==='shipping'?'收件人':'名片',other:'联系人',event:'日历',agenda:'日历',system:'本机'})[k];
   const enabled=v&&!s.omit.has(f.id);
   f.example=enabled&&!error?v:'';
   return '<label class="value '+(enabled?'':'empty')+'"><input type="checkbox" data-fid="'+f.id+'" '+(enabled?'checked ':'')+(!v?'disabled':'')+'><span>'+(t?Number(j)+1+' · ':'')+esc(f.label)+'</span><strong>'+esc(v||(j==='age'?'无生日，留空':'留空'))+'</strong><small>'+origin+(j==='age'?'推算':'')+'</small></label>'
  }).join('');
  body=sources(s)+(error?'<div class="reason">'+esc(error)+'</div>':'')+'<div class="values">'+lines+'</div><div class="hint">'+(cur.id==='support'?'本机字段可单独取消。':'仅读取手动选择的文件。切换样张即清除本页资料与副本。')+(s.imported.size?' <button id="clearData">恢复示例</button>':'')+'</div>';
 }else{
  const headers=p.columns.slice(1);
  body='<div class="metrics">'+[[d.pages.length,'页'],[p.depth,'本页表头层数'],[p.merged,'本页合并格¹']].map(([n,t])=>'<div><strong>'+n+'</strong><small>'+t+'</small></div>').join('')+'</div><div class="hint">¹ 不计底部审核区</div><h3>第 '+((s.pg||0)+1)+' 页 · 识别列与计划值</h3><table><tr><th>序号</th>'+headers.map(h=>'<th>'+esc(h).replace('/','<br>')+'</th>').join('')+'</tr>'+p.sequence.map(n=>'<tr><td>'+n+'</td>'+headers.map(h=>{
   const f=p.fields.find(x=>x.records.includes(n)&&x.label===h);
   return f&&n!==f.records[0]?'':'<td rowspan="'+(f?.records.length||1)+'">'+esc(f?.example||'—')+'</td>'
  }).join('')+'</tr>').join('')+'</table>'
 }
 const count=d.fields.filter(f=>f.example).length;
 const proof=o?'<div class="proof"><b>共写入 '+o.writes.length+' 格 · '+d.pages.length+' 页已复核</b><br>重开文字一致，目标区外像素变化为 0。</div>':bad?'<div class="reason"><b>'+(stopped?'已拦截，写入 0 格':'预检未放行')+'</b><br>'+esc(d.blocked)+'</div>':'';
 $('intro').innerHTML='<span class="tag '+(o?'done':bad?'stop':'')+'">'+(o?'副本已核验':bad?'保护示例':device?'端侧资料 · 按项确认':'复杂表格 · 本地解析')+'</span><h1>'+cur.title+'</h1>'+proof+'<p class="how">'+cur.read+'</p>'+body+'<p class="how">'+cur.write+'</p>';
 $('intro').scrollTop=0;
 $('run').disabled=!bad&&!count;
 $('run').textContent=bad?'尝试填写，验证拦截':o?'重置演示':'一键填写 · '+count+' 格';
 $('save').disabled=!o;
 $('status').textContent=error||(bad?(stopped?'原件未改动，未生成副本。':'将重新检查整份表格。'):o?(device?'切换样张前请保存需要的副本。':'可切换前后对照或保存副本。'):device?'仅将勾选项交给本机写入，审批区留空。':'全部页面通过校验后才生成副本。');
 const link=$('work');link.textContent='导出识别结构';
 link.download=cur.id+'-structure.json';
 link.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({units:'pt',origin:'bottom-left',pages:d.pages.map(({columns,sequence,grid,fields,targets},i)=>({page:i+1,columns,sequence,grid,fields:fields.map(({example,page,...f})=>f),protectedRects:targets.map(x=>x.rect)}))},null,2));
 if(device)bind(s);
 showProcess(s)
}
return {cases,init,details,paging}
})();
