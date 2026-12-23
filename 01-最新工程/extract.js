'use strict';
(()=>{
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
const token=document.querySelector('meta[name=token]').content;
const samples={members:['成员登记与多级表头','v7',0],assets:['资产表与合并格','v7',2],native:['原生控件与静态框','features',0],free:['无外框三栏','v8',0],pair:['无框双角色','v8',2],lines:['独立横线','v8',3],type:['字符下划线','v8',4],scan:['扫描底图','v4',2]};
const stages=['页面对象','文字片段','表格结构','填写字段','模型输入'];
const groups=[['glyphs','segments','shapes','widgets'],['runs'],['cells','tables','grid'],['fields','controls','targets'],['evidence']];
const names={glyphs:'字符',segments:'线段',shapes:'图形',widgets:'控件',runs:'文字片段',cells:'逻辑格',tables:'区域表',grid:'物理格',fields:'候选位置',controls:'需确认控件',targets:'保护区',evidence:'去值证据'};
const method={widget:'原生矩形',box:'独立方框',cell:'局部围合',grid:'网格配对',line:'横线定位',underline:'字符下划线',label:'冒号留白',aligned:'双栏对齐',anchor:'行号定位',glyphBox:'印刷方框'};
let src,res,data={},active,model,step=0,layer='',idx=0,tab='why',scale=100,busy=false,example=false,hidden=false,unlinked=false;
const current=()=>data[layer]?.[idx];
const rect=o=>o?.rect||(Array.isArray(o)&&Array.isArray(o[0])?[Math.min(o[0][0],o[1][0]),Math.min(o[0][1],o[1][1]),Math.max(o[0][0],o[1][0]),Math.max(o[0][1],o[1][1])]:null);
const boxOK=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite);
const mid=b=>[(b[0]+b[2])/2,(b[1]+b[3])/2];
const contains=(b,[x,y])=>x>=b[0]-.1&&x<=b[2]+.1&&y>=b[1]-.1&&y<=b[3]+.1;
const same=(b,t)=>boxOK(b)&&boxOK(t)&&b.every((x,i)=>Math.abs(x-t[i])<.2);
const num=n=>Number.isFinite(n)?String(+n.toFixed(2)):'—';
const coords=b=>boxOK(b)?'['+b.map(num).join(', ')+']':'无矩形';
const kv=(a,b)=>'<div class="kv"><span>'+esc(a)+'</span><b>'+esc(b)+'</b></div>';
const tip=s=>s?'<div class="callout">'+esc(s)+'</div>':'';
const labelRect=f=>f?.roleEvidence?.label?.rect||f?.labelRect||f?.areaEvidence?.sourceRect;
const title=(o,l=layer)=>l==='cells'||l==='grid'?'第 '+(o.r+1)+' 行，第 '+(o.c+1)+' 列　'+(o.text||'无提取文字'):l==='segments'?coords(rect(o)):l==='tables'?o.rows+' 行 × '+o.cols+' 列':l==='evidence'?o.id+'　'+(o.label||o.kind):o.label||o.name||o.text||o.kind||o.id||'未命名';
function notify(msg){$('notice').textContent=msg;$('notice').hidden=!msg}
function loading(on){
 busy=on;$('desk').inert=on;$('compare').inert=on;$('steps').inert=on;
 for(const id of ['open','sample','pg','prev','next'])$(id).disabled=on;
 if(!on){$('prev').disabled=!res||res.page===0;$('next').disabled=!res||res.page+1>=res.pageCount;$('pg').disabled=!res}
 if(on)notify('正在本机读取页面对象…')
}
async function run(body){
 const r=await fetch('/process',{method:'POST',headers:{'X-Demo':token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!r.ok)throw Error('本地服务无法读取文件，请检查大小或重启服务。');
 const a=await r.json();if(a.error)throw Error(a.error);return a
}
// Inspect the decision on each field. Never include editor values in this list.
let compareRows=[],offset=0;
function indexFields(){
 compareRows=[];
 for(const type of groups[3]){
  data[type].forEach((o,i)=>{
   const status=type==='targets'?'保护区':type==='controls'||o.method==='glyphBox'?'需确认':o.key?'已匹配':'未绑定';
   const why=o.reason||o.statusReason||o.bindNote||(type==='controls'?'须确认原值及修改内容':o.method==='glyphBox'?'印刷选项需要逐项确认':o.key?'本地标签或域名匹配':'资料类别不明确，留给用户核对');
   compareRows.push({type,i,o,status,why})
  })
 }
 $('query').value='';$('status').value='';offset=0;listFields()
}
function listFields(){
 const q=$('query').value.trim().toLowerCase(),status=$('status').value;
 const rows=compareRows.filter(x=>(!status||status===x.status)&&(!q||[x.o.id,x.o.label,x.o.key,x.o.section,x.why].join(' ').toLowerCase().includes(q)));
 const subset=rows.slice(offset,offset+8);
 $('records').innerHTML=subset.map(({type,i,o,status,why},j)=>'<tr><td><button data-jump="'+j+'">'+esc(o.label||o.id||'查看位置')+'</button></td><td>'+esc(method[o.method]||o.source||'区域规则')+'</td><td><span class="state '+(status==='保护区'?'hold':status==='已匹配'?'bound':'')+'">'+status+'</span></td><td>'+esc(o.key||'—')+'</td><td>'+esc(why)+'</td></tr>').join('')||'<tr><td colspan="5">没有符合条件的位置。</td></tr>';
 $('records').querySelectorAll('button').forEach(b=>b.onclick=()=>{
  const item=subset[+b.dataset.jump];active=item.o;change(3,item.type);
  $('desk').scrollIntoView({block:'start'})
 });
 $('totalRows').textContent=rows.length?(offset+1)+' – '+(offset+subset.length)+' / '+rows.length:'0 项';
 $('prevRows').disabled=!offset;$('nextRows').disabled=offset+8>=rows.length
}
$('query').oninput=$('status').onchange=()=>{offset=0;listFields()};
$('prevRows').onclick=()=>{offset-=8;listFields()};$('nextRows').onclick=()=>{offset+=8;listFields()};
function headerRect(f){
 const s=f?.structure;
 if(!s||s.member==null)return null;
 return data.tables.find(t=>t.index===s.table)?.members?.find(m=>m.index===s.member)?.rect
}
function updateSource(){
 $('sample').value=src?.key||'';$('pg').value=res?res.page+1:'';$('total').textContent=res?.pageCount??'—';$('pg').max=res?.pageCount||1
}
async function load(s,page=0){
 if(busy)return;if(!Number.isInteger(page)||page<0||(s===src&&page>=res.pageCount)){updateSource();return}
 loading(true);
 try{
  let pdf=s.pdf;
  if(!pdf){
   let f=s.file;if(!f){const resp=await fetch('/samples/'+samples[s.key][1]+'-demo.pdf');if(!resp.ok)throw Error('样张加载失败');f=await resp.blob()}
   if(!f.size||f.size>50*1024*1024)throw Error('请选择 50 MB 以内的非空 PDF');
   pdf=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=()=>fail(Error('文件读取失败'));reader.readAsDataURL(f)})
  }
  const a=await run({pdf,page});
  if(!a.raw||!a.image)throw Error('未返回页面数据');
  src={pdf,key:s.key,name:s.name};res=a;const r=res.raw;
  data={...r,fields:a.fields,controls:a.controls||[],targets:a.targets||[],grid:a.grid||[],cells:(a.logicalTables?.tables||[]).flatMap(x=>x.cells),tables:r.structure?.tables||[],evidence:[]};
  active=data.fields.find(x=>x.id===s.field)||data.controls.find(x=>x.id===s.field)||data.fields.find(x=>x.key==='person.name')||data.fields.find(x=>x.key)||data.fields[0]||data.controls[0];
  indexFields();scale=100;example=false;notify('');$('desk').hidden=false;
  change(s.field?3:0);
 }catch(e){notify('打开失败。'+e.message+(res?' 已保留上一次的分析结果。':''))}
 finally{updateSource();loading(false)}
}
function choose(k){const [name,,i]=samples[k];load({name,key:k},i)}
function pickLayer(n){
 if(n===0&&active?.widgetIndex!=null)return 'widgets';
 return groups[n].find(k=>data[k]?.length)||groups[n][0]
}
// Trace direct references first. Containment is a view-only correlation, never a new field.
function find(l,f){
 if(!f)return -1;
 const a=data[l]||[];
 if(l==='widgets')return a.findIndex(w=>w.index===f.widgetIndex);
 if(groups[3].includes(l))return a.indexOf(f);
 const t=(l==='runs'||l==='glyphs')?labelRect(f):f.rect;if(!boxOK(t))return -1;
 const exact=a.findIndex(o=>same(rect(o),t));if(exact>=0)return exact;
 if(l==='glyphs'||l==='runs')return a.findIndex(o=>boxOK(rect(o))&&contains(t,mid(rect(o))));
 if(groups[2].includes(l))return a.findIndex(o=>boxOK(o.rect)&&contains(o.rect,mid(t)));
 return -1
}
function change(n,l){
 if(!res)return;
 step=n;example=false;data.evidence=[];
 layer=l||(n===3&&data.targets.includes(active)?'targets':n===3&&data.controls.includes(active)?'controls':pickLayer(n));
 let i=find(layer,active);
 if(step===3&&i<0)active=data[layer]?.[0];
 unlinked=i<0&&!!active&&n!==4&&step!==3;
 idx=Math.max(i,0);tab='why';hidden=false;render()
}
function select(i){
 if(i<0||i>=data[layer].length)return;
 idx=i;unlinked=false;
 const o=current(),b=rect(o);
 if(step===3)active=o;
 else if(step!==4){
  if(!boxOK(b))active=null;
  else if(layer==='widgets')active=[...data.fields,...data.controls].find(f=>f.widgetIndex===o.index);
  else if(layer==='glyphs'||layer==='runs')active=data.fields.find(f=>boxOK(labelRect(f))&&contains(labelRect(f),mid(b)));
  else if(layer==='cells'||layer==='grid')active=data.fields.find(f=>same(f.rect,b))||data.fields.find(f=>contains(b,mid(f.rect)));
  else active=null
 }
 render()
}
function bounds(){return example?model.pages[0].bounds:res.raw.bounds}
function paint(scroll=true){
 const el=$('overlay');el.replaceChildren();el.hidden=hidden;$('toggle').textContent=hidden?'显示标框':'看原图';$('toggle').classList.toggle('on',hidden);
 $('sheet').style.width=scale+'%';$('zoom').textContent=scale+'%';
 const [x0,y0,x1,y1]=bounds(),w=x1-x0,h=y1-y0;
 $('units').textContent=num(w)+' × '+num(h)+' pt';
 function mark(b,cl,i,txt){
  if(!boxOK(b))return;
  const e=document.createElement('button');e.className='box '+cl;e.tabIndex=-1;e.title=txt;e.setAttribute('aria-label',txt);
  e.style.cssText='left:'+100*(b[0]-x0)/w+'%;top:'+100*(y1-b[3])/h+'%;width:'+100*Math.max(0,b[2]-b[0])/w+'%;height:'+100*Math.max(0,b[3]-b[1])/h+'%';
  if(i>=0)e.onclick=()=>select(i);el.append(e)
 }
 if(hidden)return;
 const arr=data[layer]||[],start=Math.max(0,Math.min(idx-395,arr.length-800));
 for(let i=start;i<Math.min(arr.length,start+800);i++)mark(rect(arr[i]),i===idx?'hot':'',i,title(arr[i]));
 if(active&&!unlinked&&step<4){
  const b=rect(current());
  for(const u of [labelRect(active),headerRect(active),active.rect,active.areaEvidence?.sourceRect]){
   if(boxOK(u)&&!same(u,b))mark(u,'link',-1,'关联范围')
  }
 }
 if(scroll&&current())requestAnimationFrame(()=>{
  const hot=el.querySelector('.hot'),v=$('view');if(!hot)return;
  const r=hot.getBoundingClientRect(),a=v.getBoundingClientRect();
  if(r.top<a.top+6||r.bottom>a.bottom-6)v.scrollTop+=r.top-a.top+r.height/2-a.height*.42;
  if(r.left<a.left+6||r.right>a.right-6)v.scrollLeft+=r.left-a.left+r.width/2-a.width*.5
 })
}
const how={
 glyphs:['字符与字框','PDFium 逐字提供 Unicode、基线、字框与字体。C++ 保留字符和样式的同序索引，供查看文字来自哪里。','FPDFText_GetUnicode、FPDFText_GetCharBox、FPDFText_GetCharOrigin、FPDFText_GetFontInfo','extract.inc / readGlyphs'],
 segments:['描边路径与线段','提取路径点并应用对象矩阵。端点用于寻找横竖线和交点。单条线可能是表边、填写底线或装饰。','FPDFPath_GetPathSegment、FPDFPathSegment_GetPoint、FPDFPageObj_GetMatrix','extract.inc / paths'],
 shapes:['页面图形','按对象类型和绘制方式记录图像、路径、填色或渐变的范围。图像有边界并不意味着能读懂图中的文字。','FPDFPage_GetObject、FPDFPageObj_GetType、FPDFPath_GetDrawMode','extract.inc / paths'],
 widgets:['原生表单控件','读取 Widget 的注解索引、矩形、字段类型、标志和当前值状态。空文本域与需确认的控件分别处理。','FPDFPage_GetAnnot、FPDFAnnot_GetRect、FPDFAnnot_GetFormFieldName','widget.inc / readWidget，import.inc / analyse'],
 runs:['把相邻字符拼成片段','依照提取顺序跳过普通空格。与上一段的基线差小于 1.3 pt、水平间隙小于 6 pt，且新字符左边不早于片段左边时，扩展片段的包围框。','FPDFText_GetCharOrigin、FPDFText_GetCharBox','extract.inc / readGlyphs'],
 cells:['从表线恢复逻辑格','收集行列边界，核对格子四边。缺少内部边线时尝试还原跨度，合并格只输出一次。通过覆盖检查后才标记完整。','FPDFPathSegment_GetPoint、FPDFPageObj_GetMatrix','layout.inc / grid，tables.inc'],
 tables:['同一页面的表格区域','C++ 归一化描边和细长填色条，找出围合格并按相邻关系分区。成员表还会保留人员列标题、位置与覆盖范围。','FPDFPath_GetDrawMode、FPDFPageObj_GetMatrix','lattice.inc / build，structure.inc / apply'],
 grid:['物理格和文字归属','从线段围合的物理范围提取文字。检查字符中心是否落在格内，再记录起始行列和跨度。','FPDFText_GetCharBox、FPDFPathSegment_GetPoint','layout.inc / grid，extract.inc / Page::inside'],
 fields:['从位置到字段','按同栏标题、同行标签和控件信息判断资料类别。规则检查已有内容、权限与禁填区，再保留可编辑或待核对的位置。','FPDFText_GetCharBox、FPDFAnnot_GetRect、FPDF_RenderPageBitmap','import.inc / analyse、context，roles.inc / bindGuards，structure.inc / apply'],
 controls:['确认后才能修改的控件','已有文本、独立复选框和可用下拉框需要核对旧值并逐项确认。自动填写不会改变这些控件。','FPDFAnnot_GetFormFieldValue、FPDFAnnot_GetRect','controls.inc / offerControl'],
 targets:['保护区域','由标签、区域语义和控件状态等约束生成。下方列出当前结果记录的保护原因，模型无法取消限制。','FPDFText_GetUnicode、FPDFPage_GetAnnot','limits.inc，import.inc / analyse，structure.inc / apply'],
 evidence:['只向模型提供必要证据','通用导入保留本地分析对象。指定合成样张才会生成 gap-v1 请求。语义任务只保留白名单标签与空格编号及范围，不含个人资料、控件值或写入计划。','复用本地提取结果，无推理调用','handoff.inc / reviewPacket，process.inc']
};
const reason=()=>res.blocked||res.logicalTables?.reason||'当前页没有足够的结构证据。';
function info(o){
 const l=layer,b=rect(o);
 if(!o)return step===4?kv('当前文件','本地分析完成，没有生成模型请求。')+kv('调用次数',res.llmCalls??0):kv('本层无对象',res.blocked||(step===2?reason():!data.glyphs.length?'页面没有可提取的文字层。可查看图形，尚未接入 OCR。':'未检测到'+names[l]+'。可切换其他图层。'));
 let body='';
 if(l==='glyphs'){
  const s=data.styles[idx];body=kv('字符',o.text===' '?'空格':o.text)+kv('字体与基线',(s?.font||'未知字体')+'　'+num(s?.pt)+' pt　基线 '+num(o.baseline)+' pt')
 }else if(l==='runs'){
  const chars=data.glyphs.filter(g=>g.text!==' '&&contains(b,mid(g.rect)));
  body=kv('片段文字',o.text)+kv('框内字符中心',chars.slice(0,24).map(x=>x.text).join('  ')+(chars.length>24?' …':'')+'　共 '+chars.length+' 个')
 }else if(l==='widgets'){
  body=kv('控件',o.name||o.alternate||'名称不可读')+kv('索引与状态',o.index+'　'+(o.valueState||'未知')+'　'+(o.reasonCode||'按页复检'))
 }else if(l==='segments'){body=kv('起点与终点',o.map(p=>p.map(num).join(', ')).join(' → '))}
 else if(l==='shapes'){body=kv('类型',o.kind)+kv('绘制方式',[o.fill?'填色':'',o.stroke?'描边':''].filter(Boolean).join('、')||'无独立填色或描边信息')}
 else if(l==='tables'){body=kv('区域规模',o.rows+' 行 × '+o.cols+' 列，'+o.cells+' 格')+kv('人员表头',(o.members||[]).map(x=>x.header).join('、')||'未识别')}
 else if(l==='cells'||l==='grid'){
  body=kv('位置','第 '+(o.r+1)+' 行，第 '+(o.c+1)+' 列　跨 '+(o.rowSpan||o.rs)+' 行、'+(o.colSpan||o.cs)+' 列')+kv('提取文字',o.text||'未提取到文字，仍需检查像素和权限')+kv('标识',o.uid||'grid['+idx+']')
 }else if(step===3){
  body=kv('对象',o.label||o.id)+kv('来源',o.rule||method[o.method]||o.method||o.source||'限制检查')+kv('资料类别',o.key||(l==='targets'?'禁止填写':l==='controls'?'逐项确认':'未绑定，需人工核对'))
 }else if(l==='evidence'){body=kv('证据编号',o.id)+kv('保留信息',o.label||'空格的编号、类型和位置')}
 const size=boxOK(b)?num(b[2]-b[0])+' × '+num(b[3]-b[1])+' pt':'';
 return body+(boxOK(b)?kv('左下右上',coords(b)+'　'+size):'')
}
function explain(o){
 let extra='',note='';
 if(step===0)extra=kv('文件分类',res.classification?.document?.label||'未判定')+kv('本页证据',data.widgets.length+' 个控件，'+data.glyphs.length+' 个字符，'+data.segments.length+' 条线段');
 if(step===1)extra=kv('本页变化',data.glyphs.length+' 个原始字符 → '+data.runs.length+' 段文字');
 if(step===2){
  extra=kv('物理格与逻辑格',data.grid.length+' 个物理格，导出 '+data.cells.length+' 个逻辑格，其中 '+data.cells.filter(c=>c.merged).length+' 个合并格。')+kv('结构检查',reason());
  if(!data.cells.length&&data.fields.length)note='没有完整逻辑表，仍有 '+data.fields.length+' 个候选位置。请看下一步的控件或局部定位证据。'
 }
 if(step===3){
  if(o){
   const e=o.areaEvidence,s=o.structure;
   if(s)extra+=kv('行列线索',[...new Set([s.rowTitle,s.colTitle,s.who].filter(Boolean))].join(' / ')||'局部分段或选项组');
   if(headerRect(o))extra+=kv('人员列范围',coords(headerRect(o)));
   if(e){
    const bound={divider:'竖线左端减 3',text:'下一段文字左端减 3',cap:'标签右端加 165',page:'页宽减 8'};
    extra+=kv('原始证据',coords(e.sourceRect))+kv('边界计算',e.rule==='line'?'横线上方 1 至 18 pt，沿用线段两端。':e.rule==='underline'?e.glyphCount+' 个下划线，取字框顶端上方 0.7 至 16.7 pt。':(e.pairedRows?e.pairedRows+' 对标签对齐。':'')+'从标签右端加 3 起，中心上下各取 9。右界由'+bound[e.rightBy]+' 决定，单位 pt。')
   }
   if(o.widgetIndex!=null)extra+=kv('控件来源','页面注解索引 '+o.widgetIndex+'，采用原生控件矩形。');
   extra+=kv('判断结果',o.reason||o.statusReason||o.bindNote||(o.key?'仅作为本地匹配建议，写回时仍要复核容量。':'需要用户核对。'))
  }
  note=note||'已识别 '+data.fields.length+' 个位置，其中 '+data.fields.filter(x=>x.key).length+' 个已匹配资料类别。另有 '+data.controls.length+' 个需确认控件和 '+data.targets.length+' 个保护区。'
 }
 if(step===4){
  if(!example)extra=kv('本地保留','原文、控件值、个人资料、操作限制和写入计划。')+kv('请求格式','version、task、coordinates、pages。仅对合成样张生成。');
  else extra=kv('T02 合成样例','两个区块标题都为“人员信息”。应先弃答，避免张冠李戴。')+kv('保留证据',data.evidence.filter(x=>x.kind==='label').length+' 个标签，'+data.evidence.filter(x=>x.kind==='emptyCell').length+' 个空格。')+kv('模型职责','只建议区块、标签与空格的证据编号关联，或弃答。不生成用户资料。');
  note=example?'左侧为独立的合成样张。未把用户文件带入此请求，也未调用模型。':'可切到独立的 T02 样例查看真实请求，返回后恢复本页。'
 }
 if(unlinked&&data[layer].length)note='当前字段在本层没有直接匹配，展示本层首项。'+note;
 const related=active&&!unlinked&&step<3?kv('关联字段',(active.label||active.id)+'　'+(active.widgetIndex!=null&&layer==='widgets'?'按控件索引':'按位置对照')):'';
 return '<p>'+esc(how[layer][1])+'</p>'+related+extra+tip(note)
}
function details(){
 const o=current(),h=how[layer];
 for(const id of ['why','json','api'])$(id).classList.toggle('on',id===tab);
 let html='';
 if(tab==='why')html=explain(o);
 else if(tab==='api')html=kv('PDFium',h[2])+kv('C++ 封装',h[3])+kv('数据路径',pathName())+tip('这里列出相关实现入口。位置关联仅用于对照，未记录逐条函数调用。');
 else{
  const v=example?model:step===4?{llmCalls:res.llmCalls,modelAdvice:res.modelAdvice}:!o?[]:layer==='glyphs'?{glyph:o,style:data.styles[idx]}:o;
  html='<p>'+esc(example?'T02 完整请求 · gap-v1':step===4?'仅显示本地状态，当前文件未生成模型请求。':pathName()+'　仅供本地调试，可能含原文。')+'</p><pre>'+esc(JSON.stringify(v,null,2))+'</pre>'
 }
 if(step===4)html+='<button id="modelStart">'+(example?'返回当前 PDF':'查看 T02 去值样例')+'</button>';
 $('detail').innerHTML=html;
 if($('modelStart'))$('modelStart').onclick=()=>example?change(3):showExample()
}
function pathName(){
 return ({glyphs:'raw.glyphs 与 raw.styles',cells:'logicalTables.tables[].cells',tables:'raw.structure.tables',evidence:example?'pages[0].evidence':'通用导入无模型请求'})[layer]||(step<2?'raw.':'')+layer
}
async function showExample(){
 if(busy)return;
 loading(true);
 try{
  if(!model){
   const a=await run({extra:'unclear'}),{version,task,coordinates,pages}=a.needsModel;
   if(version!=='gap-v1'||task!=='semantic'||a.llmCalls!==0||!a.image)throw Error('样例格式不匹配');
   model={version,task,coordinates,pages};modelImage=a.image
  }
  data.evidence=model.pages[0].evidence;example=true;scale=100;idx=0;tab='why';hidden=false;notify('');render()
 }catch(e){notify('样例读取失败。'+e.message)}finally{loading(false)}
}
let modelImage='',lastImage='';
function render(){
 $('compare').hidden=example||!compareRows.length;
 const a=data[layer]||[],h=how[layer];
 const subtitles=[data.glyphs.length+' 字符 / '+data.widgets.length+' 控件',data.runs.length+' 段文字',data.cells.length+' 格 / '+data.tables.length+' 区域',data.fields.length+' 位置 / '+data.targets.length+' 保护区','仅合成样例'];
 $('steps').innerHTML=stages.map((v,i)=>'<button data-step="'+i+'" class="'+(step===i?'on':'')+'"><span>0'+(i+1)+'</span><div><b>'+v+'</b><small>'+esc(subtitles[i])+'</small></div></button>').join('');
 $('steps').querySelectorAll('button').forEach(b=>b.onclick=()=>change(+b.dataset.step));
 $('filename').textContent=example?'T02　独立合成样例 · 角色不明':src.name+'　/　第 '+(res.page+1)+' 页';
 $('layers').innerHTML=groups[step].map(l=>'<button data-layer="'+l+'" class="'+(layer===l?'on':'')+'">'+names[l]+' '+(data[l]?.length||0)+'</button>').join('')||'';
 $('layers').querySelectorAll('button').forEach(b=>b.onclick=()=>{if(!example)change(step,b.dataset.layer)});
 if(step===4&&!example)$('layers').textContent='当前原件只用于本机分析';
 const img=example?modelImage:res.image;
 if(lastImage!==img){lastImage=img;$('image').src='data:image/png;base64,'+img;$('view').scrollTop=0;$('view').scrollLeft=0}
 $('story').innerHTML='<h2>'+esc(h[0])+'</h2>';
 $('pick').hidden=!a.length;
 const selectBox=$('objects');
 if(selectBox.dataset.key!==layer||selectBox._items!==a){
  selectBox._items=a;selectBox.dataset.key=layer;
  const frag=document.createDocumentFragment();
  a.forEach((x,i)=>frag.append(new Option((i+1)+' / '+a.length+'　'+String(title(x)).slice(0,85),String(i))));
  selectBox.replaceChildren(frag)
 }
 selectBox.selectedIndex=idx;$('before').disabled=idx===0;$('after').disabled=idx>=a.length-1;
 $('facts').innerHTML=info(current());details();
 $('advance').textContent=step===4?(example?'返回原件':'打开合成样例'):'下一步　'+stages[step+1]+' ›';
 $('advance').hidden=step===4;
 $('restart').textContent=active&&step>0?'从源头追踪此项':'从头追踪';
 paint();const nav=$('steps'),chosen=nav.querySelector('.on');nav.scrollLeft=chosen.offsetLeft-nav.offsetLeft-(nav.clientWidth-chosen.offsetWidth)/2
}
$('image').onload=()=>{if(res)paint()};
$('objects').onchange=e=>select(+e.target.value);$('before').onclick=()=>select(idx-1);$('after').onclick=()=>select(idx+1);
$('advance').onclick=()=>change(step+1);$('restart').onclick=()=>{active=active||data.fields.find(f=>f.key==='person.name')||data.fields[0]||data.controls[0];change(0)};
for(const id of ['why','json','api'])$(id).onclick=()=>{tab=id;details()};
$('toggle').onclick=()=>{hidden=!hidden;paint(false)};
for(const [id,d] of [['minus',-25],['plus',25],['zoom',0]])$(id).onclick=()=>{scale=d?Math.max(50,Math.min(300,scale+d)):100;paint()};
$('sample').add(new Option('选择样张或导入文件',''));
for(const [key,[name]] of Object.entries(samples))$('sample').add(new Option(name,key));
$('sample').onchange=e=>e.target.value?choose(e.target.value):updateSource();
$('prev').onclick=()=>load(src,res.page-1);$('next').onclick=()=>load(src,res.page+1);
$('pg').onchange=e=>load(src,Number(e.target.value)-1);
$('open').onclick=()=>$('file').click();$('file').onchange=e=>{const file=e.target.files[0];if(file)load({key:'',file,name:file.name});e.target.value=''};
loading(false);
if(location.hash==='#current'&&opener){
 const caller=opener;
 $('back').onclick=e=>{if(!caller.closed){e.preventDefault();caller.focus();window.close()}};
 let timer;const accept=e=>{
  if(e.origin!==location.origin||e.source!==caller||e.data?.type!=='extract-current')return;
  clearTimeout(timer);window.removeEventListener('message',accept);
  const {name,pdf,page,field}=e.data;load({pdf,key:'',name,field},page)
 };
 window.addEventListener('message',accept);
 notify('正在读取工作台原件…');
 timer=setTimeout(()=>{window.removeEventListener('message',accept);notify('未接收到原件，请从工作台重新打开，或直接选择文件。')},8000);
 caller.postMessage({type:'extract-ready'},location.origin)
}else choose('members');
})();
