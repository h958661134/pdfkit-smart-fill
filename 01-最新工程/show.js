'use strict';
const $=id=>document.getElementById(id);
const examples=[
 ...More.cases,
 ['swap','无框费用表','单价在前 · 3 行','fill',370,183,'单价排在数量前面，能填对吗？','读出表头与左侧的 1、2、3，从行号确定三行，再按标题中心定位四列。','将纸张单价 12.30 写到第二列，数量 2 写到第三列。两条记录写完后，第三行留空。'],
 ['A-native','个人申请表','原生控件 · 审批保护','fill',464,79,'三个姓名框，分别归谁？','读取表单控件、现有值和只读标志，按区块区分申请人、紧急联系人与审批人。','把姓名和电话写入四个原生文本域。审批人的姓名保留空白，副本仍有表单控件。'],
 ['A-static','个人申请表','静态方框 · 无控件','fill',464,79,'没有表单控件，也能填写吗？','从方框和旁边的姓名、电话标签推断空白位置。按上下分区区分两个同名字段。','在四个空白框内添加中文文字对象，不覆盖审批区。保存后仍是普通 PDF。'],
 ['B-native','费用明细表','原生控件 · 2 行','fill',346,119,'两条记录如何对应八个控件？','读取原生控件的位置和属性，将两行与四列标题对应，并识别底部的合计区。','逐格提交控件值，重开后核对控件值和可见文字。合计栏不写入。'],
 ['B-static','费用明细表','静态网格 · 2 行','fill',346,119,'怎样从线框还原表格？','把横线与竖线组合成闭合矩形，用表头区分品名、数量、单价和金额。','在八个空格内写入文字，按字形宽度检查边距。完整保留表头、网格和合计栏。'],
 ['codex','视觉辅助填表','Codex 回放 · 3 个区域','fill',900,0,'模型找到行，就可以写吗？','离线回放一次真实 Codex 结果。A 区识别出 3 条底纹，B 区有 2 个方块，C 区没有行依据。','仅在 A 区核对底纹与表头后写入两行。B 区证据不足，C 区模型弃答，两区保持空白。'],
 ['bands','底纹分行表','普通规则 · 待定位','stop',360,118,'底色能直接当作数据行吗？','读到四个表头和填色路径，常规规则无法确认色块是底纹还是已有内容。','保留原页，等待额外的视觉定位和内容占用检查。可切换到“视觉辅助填表”查看受控实验。'],
 ['markers','重复标记表','方块标记 · 待定位','stop',327,118,'两个方块就代表两条记录吗？','能读取左边的实心方块，但它们可能是项目符号，尚不能证明可填写范围。','不把方块当成行号。需要人工确认或额外的版面证据。'],
 ['d18','空白明细区','仅上下边线 · 行数未知','stop',365,131,'空白区该划几行？','读到标题、上下横线和合计文字，但中间没有行号和分隔线。','不按示例数据条数平分空白。保留原件，等待用户指定行位置。'],
 ['scan','图片版费用表','无文字层 · 需 OCR','stop',370,183,'看得到文字，为什么读不到？','页面外观看起来和第一张相同，实际只有一张整页图像，没有能直接读取的文字层。','需要先用 OCR 返回文字、位置与置信度。当前演示未接入 OCR，不能自动填写。'],
 ['note','批注限制表','需要仓库负责人批准','stop',389,90,'页面右侧的批注会影响填写吗？','PDFKit 读取批注中的要求，发现整表需先取得仓库负责人批准。','即使能定位明细行，也不能替用户授予权限。拦截发生在写入前。'],
 ['role','角色限制表','仅限财务部填写','stop',316,66,'表格有三行，为什么不能填？','从表格上方读到“本表由财务部专填”。页面有可见行号，但没有提供角色授权。','整表停止，避免对无权限的区域给出填写建议或生成副本。']
].map(([id,name,sub,group,end,start,title,read,write])=>({id,name,sub,group,end,start,title,read,write}));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let cur,filter='all',mode='original',full=false,loading=false;
const pairIds=new Set(['employee','joint','dispatch','course','unclear']);
const sessions=new Map(),state=()=>sessions.get(cur.id),visible=()=>examples.filter(x=>filter==='all'||(pairIds.has(x.id)?'pairs':x.group)===filter);
const payload=()=>['device','complex'].includes(cur.group)?{extra:cur.id}:cur.id==='codex'?{showcase:'codex'}:{sample:cur.id};
async function call(data,path='/process'){
 const resp=await fetch(path,{method:'POST',headers:{'X-Demo':document.querySelector('[name=token]').content,'Content-Type':'application/json'},body:JSON.stringify(data)});
 if(!resp.ok)throw Error('服务连接异常，请刷新页面。');
 const r=await resp.json();if(r.error)throw Error(r.error);return r
}
function busy(t){loading=!!t;$('loading').hidden=!t;$('loading').querySelector('b').textContent=t||''}
function refreshList(){
 const els=visible();$('total').textContent=els.length+' 份';
 document.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('on',b.dataset.filter===filter);b.setAttribute('aria-pressed',b.dataset.filter===filter)});
 const list=$('list');const {scrollTop,scrollLeft}=list;
 list.innerHTML=els.map(x=>'<button class="card '+(x===cur?'on':'')+'" data-id="'+x.id+'" aria-pressed="'+(x===cur)+'"><img alt="" src="/thumb/'+x.id+'"><span><b>'+x.name+'</b><small>'+x.sub+'</small></span>'+(sessions.get(x.id)?.output?'<em>✓</em>':'')+'</button>').join('');
 list.scrollTop=scrollTop;list.scrollLeft=scrollLeft;
 for(const b of list.children)b.onclick=()=>select(examples.find(x=>x.id===b.dataset.id));
 const chosen=list.querySelector('.on');
 if(chosen){
 const box=list.getBoundingClientRect(),card=chosen.getBoundingClientRect();
 if(card.bottom>box.bottom)list.scrollTop+=card.bottom-box.bottom+4;
 if(card.top<box.top)list.scrollTop-=box.top-card.top+4;
 if(card.right>box.right)list.scrollLeft+=card.right-box.right;
 if(card.left<box.left)list.scrollLeft-=box.left-card.left
 }
 $('pos').textContent=(els.indexOf(cur)+1)+' / '+els.length
}
function area(r,cls,title,w,h){
 if(!r||r.length!==4)return '';
 const [l,b,x,y]=r;
 return '<div title="'+esc(title)+'" class="box '+cls+'" style="left:'+(l/w*100)+'%;top:'+((h-y)/h*100)+'%;width:'+((x-l)/w*100)+'%;height:'+((y-b)/h*100)+'%"></div>'
}
function paper(type,compare=false){
 const {doc,output,pg=0}=state(),page=doc.pages?.[pg]||doc,[,,w,h]=page.bounds||doc.raw.bounds,after=type==='filled',src=after?(output.images?.[pg]||output.image):page.image;
 let marks='';
 if(type==='areas'){
  page.fields.forEach(f=>marks+=area(f.rect,doc.pages&&doc.blocked?'guard':'',f.section&&f.labelRect?f.section+' · '+f.label+' → '+f.key:f.label||f.key,w,h));
  (page.targets||[]).filter(t=>!t.writable).forEach(t=>marks+=area(t.rect,'guard',t.label,w,h));
  if(doc.blocked&&!doc.pages){
   const ds=doc.geometry?.policyDirectives||[];
   const boxes=ds.length?ds:cur.id==='d18'?doc.raw.runs:doc.raw.shapes;
   boxes.forEach(f=>marks+=area(f.rect,'guard',f.text||f.kind,w,h))
  }
 }
 const from=full?0:compare?cur.start:0,to=full?h:cur.end;
 return '<div class="paper" style="aspect-ratio:'+w+'/'+(to-from)+'"><div class="marks" style="height:'+(100*h/(to-from))+'%;top:'+(-100*from/(to-from))+'%"><img alt="'+cur.name+(after?'已填写副本':'原件')+'" src="data:image/png;base64,'+src+'">'+marks+'</div></div>'
}
function display(next){
 const s=state();if(!s||!s.doc)return;
 mode=next;
 More.paging(s);
 document.querySelectorAll('[data-mode]').forEach(b=>{
 b.disabled=['filled','diff'].includes(b.dataset.mode)&&!s.output;
 b.classList.toggle('on',mode===b.dataset.mode);b.setAttribute('aria-pressed',mode===b.dataset.mode)
 });
 $('pages').innerHTML=mode==='diff'?'<div class="caption">填写前　·　原件</div>'+paper('original',true)+'<div class="caption after">填写后　·　重开副本</div>'+paper('filled',true):paper(mode);
 $('canvas').scrollTop=0;
 $('full').textContent=full?'看重点':'看整页';$('full').hidden=cur.id==='codex';
 $('legend').textContent=({original:'原件预览　·　点击「识别区域」查看定位依据。',areas:s.doc.blocked?'橙框标示需要复核的页面信息，当前没有可写区域。':cur.id==='codex'?'蓝框是 A 区本次计划写入的 8 个位置。B、C 区不写入。':'蓝框是候选填写位置。橙框标示保护区。',filled:'已填写　·　PDFium 重开副本的实际渲染，未叠加草稿。',diff:'前后对照　·　相同位置的原件和已保存副本，原件未改动。'})[mode]+(full||cur.id==='codex'?'':'　当前仅显示重点区域。')
}
function table(doc){
 const fs=doc.fields.filter(f=>f.example);
 if(cur.id.startsWith('A-')){
  const v=Object.fromEntries(fs.map(f=>[f.key,f.example]));
  return '<table><tr><th>角色</th><th>姓名</th><th>电话</th></tr>'+[['申请人','applicant'],['紧急联系人','emergencyContact']].map(([label,key])=>'<tr><td>'+label+'</td><td>'+esc(v[key+'.name'])+'</td><td>'+esc(v[key+'.phone'])+'</td></tr>').join('')+'</table>'
 }
 const cols=[...new Set(fs.map(f=>f.key))];
 const colNames={'records[].item':'品名','records[].qty':'数量','records[].price':'单价','records[].amount':'金额'};
 return '<table><tr>'+cols.map(c=>'<th>'+colNames[c]+'</th>').join('')+'</tr>'+[0,1].map(i=>'<tr>'+cols.map(c=>'<td>'+esc(fs.filter(f=>f.key===c)[i]?.example)+'</td>').join('')+'</tr>').join('')+'</table>'
}
function details(){
 const {doc:d,output:o,stopped}=state(),bad=!!d.blocked;
 $('work').removeAttribute('download');
 if(d.pages)return More.details(state());
 const metrics=cur.id==='codex'?[[3,'分析区域'],[3,'A 区行数'],[o?o.writes.length:0,'已写入格']]:[[d.raw.glyphs.length,'可读字符'],[d.raw.widgets.length,'原生控件'],[d.capacity.openSlots,'开放位置']];
 const steps=[['怎么识别',cur.read],[bad?'为什么停写':'怎么填写',cur.write]];
 const checked=o&&Object.keys(o.checks.reopenedText).length;
 const proof=o?'<div class="proof"><b>已写入并核对 '+checked+' 个位置</b><br>副本重开后，文字与输入一致。PDFium 未发现目标区域之外的像素变化。</div>':bad?'<div class="reason"><b>'+(stopped?'已拦截，写入 0 格':'预检未放行')+'</b><br>'+esc(d.blocked)+'</div>':'';
 $('intro').innerHTML='<span class="tag '+(o?'done':bad?'stop':'')+'">'+(o?'已生成副本':bad?'保护示例':cur.id==='codex'?'模型回包 · 离线回放':'可一键填写')+'</span><h1>'+cur.title+'</h1>'+proof+'<div class="metrics">'+metrics.map(m=>'<div><strong>'+m[0]+'</strong><small>'+m[1]+'</small></div>').join('')+'</div>'+
 (bad?'':'<h3>'+(o?'本次填写内容':'即将填写的虚构数据')+'</h3>'+table(d))+
 steps.map(([title,text],i)=>'<div class="step"><span>'+(i+1)+'</span><div><b>'+title+'</b><p>'+text+'</p></div></div>').join('');
 $('intro').scrollTop=0;
 $('run').disabled=false;
 $('run').textContent=bad?(stopped?'重新检查填写限制':'尝试填写，验证拦截'):o?'重置演示':cur.id==='codex'?'一键填写 · 回放模型建议':'一键填写';
 $('save').disabled=!o;
 $('status').textContent=bad?(stopped?'没有生成副本，原件保持不变。':'点击下方按钮重新执行安全检查。'):o?'点击「前后对照」核对结果，或保存已填副本。':'点击一次即可填写、生成副本并核验。';
 $('work').textContent=cur.id==='codex'?'查看模型回包':bad?'查看提取信息':'手动编辑';
 $('work').href=cur.id==='codex'?'/compare.html':'/work.html#'+cur.id;
 showProcess(state())
}
async function select(example){
 if(loading)return;
 const previous=cur;cur=example;full=false;
 busy('正在使用 PDFium 读取样张…');
 try{
  if(!state())sessions.set(cur.id,{doc:await call(payload())});
  if(cur.group==='device'&&!state().data)More.init(state());
  if(previous&&previous!==cur&&previous.group==='device')sessions.delete(previous.id);
  refreshList();display('original');details();syncLocation()
 }catch(e){cur=previous;$('status').textContent='样张读取失败，请重试。'+e.message;console.error(e)}finally{busy()}
}
$('run').onclick=async()=>{
 if(loading||!state())return;
 const s=state(),d=s.doc;
 if(s.output){s.output=null;full=false;display('original');details();refreshList();return}
 busy(d.blocked?'正在复核填写权限和可用位置…':'正在写入副本并核对每个位置…');
 try{
  const body={...payload(),sourceHash:d.sourceHash};
  if(d.blocked){
    const r=await call({...body,checkBlocked:true});
    if(!r.stopped||r.writes.length)throw Error('保护结果异常');
    s.stopped=true;display('areas')
  }else{
    const edits=Object.fromEntries(d.fields.filter(f=>f.example).map(f=>[f.id,f.example]));
    const r=await call(cur.id==='codex'?{...body,fill:true}:{...body,edits});
    if(!r.pdf||!r.writes.length||r.writes.length!==Object.keys(edits).length||r.checks.pdfiumDelta.outsideChangedPixels||Object.entries(edits).some(([id,v])=>r.checks.reopenedText[id]!==v))throw Error('副本与示例数据核对不一致，已停止。');
    s.output=r;full=false;display('filled')
  }
  details();refreshList()
 }catch(e){$('status').textContent='未保存。'+e.message}finally{busy()}
};
$('save').onclick=()=>{const r=state()?.output;if(!r)return;const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdf),c=>c.charCodeAt(0))],{type:'application/pdf'}));a.download=cur.name+'-'+cur.id+'-已填写.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)};
$('full').onclick=()=>{full=!full;display(mode)};
function move(delta){const arr=visible();select(arr[(arr.indexOf(cur)+arr.length+delta)%arr.length])}
$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>display(b.dataset.mode);
for(const b of document.querySelectorAll('[data-filter]'))b.onclick=()=>{if(loading)return;filter=b.dataset.filter;if(visible().includes(cur))refreshList();else select(visible()[0])};
$('stop').onclick=async()=>{if(confirm('结束本机演示服务？如需保留副本请先保存。')){await call({},'/stop');document.body.textContent='服务已退出。双击 start.cmd 重新打开。'}};
let explainOpen=false,showInterfaces=false;
function syncLocation(){history.replaceState(null,'','#'+cur.id+(explainOpen?'/process':''))}
function openLink(){
 const [id,view]=location.hash.slice(1).split('/');
 explainOpen=view==='process';filter='all';
 select(examples.find(x=>x.id===id)||examples[0])
}
refreshList();openLink();
window.addEventListener('hashchange',openLink);

// The gallery explains the selected sample only. Counts come from the current PDF and write result.
function showProcess(s){
 const {doc:d,output:o,pg=0}=s,raw=d.raw,page=d.pages?.[pg],id=cur.id;
 const native=id.endsWith('-native'),codex=id==='codex',blocked=!!d.blocked,device=cur.group==='device';
 const fields=page?d.fields.filter(f=>f.page===pg):d.fields,plan=fields.filter(f=>f.example).length;
 const glyphs=page?.evidence?.glyphs??raw.glyphs?.length,segments=page?.evidence?.segments??raw.segments?.length;
 const num=o?.writes.filter(w=>(w.page??0)===pg).length||0;
 const multi=d.pages?.length>1,where=multi?'第 '+(pg+1)+' 页 · ':'';
 const out=blocked?(s.stopped?'已拦截 · 0 格':'预检停写'):o?'已写 '+num+' 格':plan?'待填 '+plan+' 格':'暂无可填值';
 const sources={
  employee:['逐行配对，保留档案编号','先找分区，再将每个标签与右侧填写格配对，跳过已填编号和审批区。','区分本人和联系人。'],
  course:['按行识别一至三组字段','从实际格边界判断每行的标签和填写框数量，单独处理跨列地址。','判断日程名称与课程名称是否同义。'],
  joint:['按左右标题绑定两张名片','检查标签和右侧空格是否落在同一分区内，再使用所属角色的资料。','理解陌生的人物角色。'],
  dispatch:['收寄角色与列位置分别识别','先判断收件与寄件区，再逐行核对标签，地址宽格只写一次。','识别寄方与收方的别名。'],
  unclear:['缺少人物角色，整表停写','两个区块有相同标题和字段，无法分配左右两个人的资料。','提示角色缺失，需用户指定。'],
  visitor:['分开匹配名片与到访日程','访客姓名取名片，到访时间取所选日程的开始时间。','区分访客和受访人，避免把会议组织者当访客。'],
  support:['匹配本机与浏览器属性','本地服务读系统、版本和架构，浏览器提供语言、时区与时间。','标准系统字段可直接映射。只有描述故障等自由文本才需另评估模型。'],
  family:['区分本人和紧急联系人','按人物角色绑定两组姓名与电话。两人同名或同号时暂停填写。','从“家属”“通知人”等称呼推断角色，身份仍由用户确认。'],
  shipping:['关联收件人、地址和邮编','从所选名片取地址与邮编，申请日期单独取自本机。','区分寄件地址、收件地址和单位地址。'],
  badge:['合并参会人和会议资料','把职务、单位和邮箱归到参会人，会议名称和日期归到日程。','区分参会人、主办方和会议联系人。'],
  room:['把起止时间绑定到同一日程','预约人取名片，主题、地点及起止时间随所选会议一起变化。','区分预约人、会议主持人与参会人。'],
  travel:['区分申请日期与行程起止','申请日期使用本机日期，外出和返回日期分别取日程起止日。','识别“返程”“出发”等不同日期含义。'],
  profile:['把名片字段对应到员工资料','用标签匹配名片键。电话和地址可取消，缺项留空。','区分单位电话、个人手机等用途。'],
  agenda:['按时间排序并检查行容量','按起始时间将同一天的日程逐行绑定，超过 '+(page?.sequence.length||0)+' 行则整批停止。','识别事项、会址等列名的同义表达。'],
  budget:['沿父表头区分同名子列','根据缺失的分隔线还原父表头，再将父子标题组合为列名。','理解计划、实际等不同分组所对应的业务含义。'],
  department:['还原跨行格，合并相同值','两行共享同一个部门格。组内部门一致才写一次，其他列逐行写。','判断多行文字是否属于同一个业务分组。'],
  continuation:['核对行号，按本页列序定位','先核对两页的列名集合和行号连续性，再按各页列名定位，未用行留空。','识别续页的别名或省略表头，交由本地复核。'],
  ambiguous:['检测重复列名，整份停写','第 2 页重复“单价”且缺少“数量”。跨页预检失败，第 1 页也不写。','提示疑似缺列，列义仍需人工确认。'],
  conflict:['校验共用格的值是否一致','同一跨行格对应两个部门，无法容纳两个互斥值。','解释冲突，不能替用户选择部门。']
 };
 const basic={
  'A-native':'按人物分区绑定可写控件','B-native':'按行列绑定控件，排除合计',
  'A-static':'用标签与方框定位，避开审批区','B-static':'拼合网格，按表头匹配四列',
  swap:'用行号与表头中心推断落点',codex:'核对底纹，仅放行 A 区',
  bands:'底纹不足以证明行位置',markers:'方块不能证明可写行范围',
  d18:'缺少行依据，拒绝平分空白',scan:'无文字层，停止字段匹配',
  note:'识别审批限制，整表停写',role:'识别角色限制，整表停写'
 };
 let pdf='读取文字坐标与表线',own=sources[id]?.[0]||basic[id],model='未调用 · 本地规则匹配';
 let reading='读取 '+glyphs+' 个字符及其位置、'+segments+' 条路径线段，并渲染页面。';
 let method=sources[id]?.[1]||cur.read,assist='',extra='',api=['FPDFText_GetUnicode','FPDFText_GetCharBox','FPDFPath_GetPathSegment','FPDFPathSegment_GetPoint'];
 const file='native/extract.inc · layout.inc · process.inc · write.inc';
 if(native){
  pdf='读取 '+raw.widgets.length+' 个表单控件及属性';
  reading='读取 AcroForm 的字段名、位置、现有值和只读标志，并提取周围的文字。';
  api=['FPDFPage_GetAnnot','FPDFAnnot_GetRect','FPDFAnnot_GetFormFieldFlags','FPDFAnnot_GetFormFieldValue','FPDFText_GetCharBox']
 }else if(id==='scan'){
  pdf='读取图像对象 · '+glyphs+' 个字符';
  reading='页面中有 '+raw.shapes.filter(x=>x.kind==='图像').length+' 个图像对象，未提取到字符或原生控件。';
  api=['FPDFPageObj_GetType','FPDFPageObj_GetBounds','FPDFText_CountChars']
 }else if(id==='note'){
  pdf='提取正文与 '+raw.annotations.length+' 条批注';
  reading='读取正文、批注位置与批注内容，交给本地规则检查审批要求。';
  api=['FPDFText_GetUnicode','FPDFPage_GetAnnot','FPDFAnnot_GetStringValue','FPDFAnnot_GetRect']
 }else if(['bands','markers','codex'].includes(id)){
  pdf='提取表头与填色路径';
  reading='从 '+glyphs+' 个字符和 '+raw.shapes.filter(x=>x.fill).length+' 个填色路径读取文字位置、填充状态和外框。';
  api=['FPDFText_GetCharBox','FPDFPath_GetDrawMode','FPDFPageObj_GetBounds']
 }else if(['role','swap'].includes(id)){pdf='读取文字、行号与坐标'}
 if(page){
  method='本页还原 '+page.grid.length+' 个物理格，含表头或标签及审批区。'+method;
  if(page.evidence?.parallel&&!blocked){
   const f=fields.find(x=>x.label==='年龄')||fields[0];
   method+=' 每行最多 '+page.evidence.maxPairs+' 组。例：'+f.section+' / '+f.label+' → '+f.key+'。'
  }
  if(device&&!blocked){
   const keys=[...new Set(fields.map(f=>f.key.split('.')[0]))];
   const origins=keys.map(k=>k==='system'?'本机实读':({person:'名片',other:'联系人',event:'日历',agenda:'日历'})[k]+(s.imported.has(k)?'已导入':'示例'));
   extra='资料来源 · '+origins.join(' / ')+'。仅传递勾选值。';
   if(fields.some(f=>f.key.endsWith('.age')))extra+=' 年龄按打开时的本机日期计算，缺生日留空。';
   if(!plan)extra+='请检查资料选择与勾选项。'
  }
  if(page.columns.length)extra+=(extra?' ':'')+'本页列序 · '+page.columns.join(' → ')+'。';
  assist='本次采用本地规则。'+(id==='support'?'':'后续可验证模型能否辅助')+sources[id][2]
 }else if(codex){
  model='Codex 视觉结果 · 离线回放';
  method='将回包中的行中心换算到 PDF 坐标，逐列核对标题。仅 A 区有匹配的底纹，行中心偏差须小于 2 pt。';
  assist='回放合成空表的列名和行中心建议。B 区缺少本地底纹依据，C 区模型弃答。本次没有联网推理。';
  extra=d.summary.map(x=>x.section+' 区建议 '+x.suggestions+' 行').join(' · ')
 }else if(blocked){
  model=id==='scan'?'未调用 · 尚未接入 OCR':'未调用 · 匹配前已停写';
  assist=({scan:'需要 OCR 返回文字、位置与置信度，随后才能判断表格结构。',note:'批注已明确要求审批，模型不能代替审批。',role:'角色授权由业务系统确认，模型不能授予权限。',d18:'空白区没有行数依据，需用户指定落点。',markers:'可评估视觉模型对项目符号和数据行的区分能力。',bands:'可评估视觉模型的行中心预测。另见「视觉辅助填表」样张。'})[id]
 }else{
  model='未调用 · C++ 规则匹配';
  assist='分区、标签与位置关系可确认。遇到别名、同名多角色或单位歧义时，需要模型给出候选关系，并由本地复核。';
 }
 if(blocked)model=page?'未调用 · 本地冲突检查':model;
 if(d.needsModel){model='待验证 · '+({semantic:'字段语义',layout:'版面定位',ocr:'OCR 识别',association:'标签与框关联'})[d.needsModel.task];assist+=' 本次仅记录需求，未发送数据。'}
 const writing=blocked?'未执行写入。'+d.blocked:!plan?'未生成副本。':(native?'PDFium 通过表单事件修改原生文本域，保留控件。':'PDFium 在空白位置添加文字对象，重新生成页面内容。')+(multi?'C++ 逐页写入同一文档，再统一另存。':'');
 const result=o?'已重开核对 '+Object.keys(o.checks.reopenedText).length+' 格。PDFium 在目标区外检测到的变化为 0 像素。':'';
 const writeApi=native?['FORM_SetFocusedAnnot','FORM_ReplaceSelection','FORM_ForceToKillFocus']:['FPDFPageObj_CreateTextObj','FPDFText_SetText','FPDFPage_InsertObject','FPDFPage_GenerateContent'];
 const lines=[
  ['PDFium 原生',pdf,reading],
  ['C++ 封装',own,method+(codex||device||page?.columns.length?' '+extra:'')],
  ['模型参与',model,assist+(!page&&!codex&&extra?' '+extra:'')]
 ];
 const el=document.createElement('div');el.className='flow'+(explainOpen?' expanded':'');el.id='flow';
 el.innerHTML='<button id="explainToggle" aria-expanded="'+explainOpen+'"><b>实现过程</b><span>'+where+out+'</span><em>'+(explainOpen?'收起 −':'展开讲解 ＋')+'</em></button>'+
 lines.map(([name,short,text])=>'<div class="flowrow"><b>'+name+'</b><strong>'+esc(short)+'</strong>'+(explainOpen?'<p>'+esc(text)+'</p>':'')+'</div>').join('')+
 (explainOpen?'<div class="flowEnd"><b>'+(blocked?'拦截依据':o?'写入与复核':'写入计划')+'</b>　'+esc(writing+result)+'</div>'+
 '<details id="apiList" '+(showInterfaces?'open':'')+'><summary>查看接口与实现文件</summary><small>PDFium 读取与渲染</small><code>'+api.concat('FPDF_RenderPageBitmap').join('<br>')+'</code>'+
 (blocked||!plan?'':'<small>'+(o?'本次写入':'计划写入')+'</small><code>'+writeApi.concat('FPDF_SaveAsCopy').join('<br>')+'</code>')+
 '<small>本机预研适配层 · 未接入内网 SDK</small><code>'+file+(device?' · sources.js':'')+'</code></details>':'');
 if(d.needsModel?.pages){
  const link=document.createElement('a');
  link.textContent='导出模型待验证项 · 仅限合成样张';
  link.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(d.needsModel,null,2));
  link.download='gap-'+id+'.json';
  el.querySelector('#apiList')?.append(link);
 }
 $('intro').querySelector('h1').after(el);
 $('explainToggle').onclick=()=>{
  explainOpen=!explainOpen;syncLocation();el.remove();showProcess(s);
  $('intro').scrollTop=0;$('explainToggle').focus({preventScroll:true})
 };
 if($('apiList'))$('apiList').ontoggle=e=>{if(e.target.isConnected)showInterfaces=e.target.open}
}
