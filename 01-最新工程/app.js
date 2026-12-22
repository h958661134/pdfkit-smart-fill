'use strict';
const $=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pretty=x=>esc(JSON.stringify(x,(k,v)=>typeof v==='number'?Math.round(v*100)/100:v,2));
let doc,source,filled,edits={},tab='edit',scale=100,showAfter=false,active=-1,filename='',selected='swap';
const labels={fields:'可填区域',runs:'文字片段',glyphs:'字符',widgets:'原生控件',segments:'描边线段',shapes:'顶层图形',annotations:'有文字的批注'};
const rectText=r=>r.map(n=>Number(n.toFixed(2))).join('，');
const count=k=>doc.raw[k]?.length||0;
const native=()=>doc.raw.carrier==='native';
const fc=()=>doc.fields.length;
const reason=v=>{let s=String(v);for(const [key,txt] of [['unsupported pages','仅支持单页 PDF 和普通 AcroForm。'],['rotation','暂不支持旋转页或非零原点。'],['password','加密或需要密码，无法打开。'],['signed PDF','检测到签名或签名状态未知，禁止编辑。'],['existing','目标已有文字或图形，禁止覆盖。'],['fit with','内容过长，缩小至 8 pt 仍放不下。'],['width exceeds','文本过长，超出控件宽度。'],['font lacks','字体缺少所填字符，请更换。'],['outside writes','写入影响了目标区域以外的内容，已停止。'],['missing keys','无法唯一确定字段对应关系。'],['PDFium open','无法识别 PDF。']])if(s.includes(key))return txt+' '+s;return s};
async function call(body,path='/process'){
 const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Demo':document.querySelector('meta[name=token]').content},body:JSON.stringify(body)});
 if(!r.ok)throw Error('本机服务未响应，请刷新或重新启动。');
 const j=await r.json();if(j.error)throw Error(reason(j.error));return j
}
function msg(s,bad=false){$('notice').textContent=s;$('notice').className=bad?'error':''}
function busy(s=''){$('loading').textContent=s;$('loading').hidden=!s}
function save(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
function rect(node,r){
 const [x,y,X,Y]=r,[,,w,h]=doc.raw.bounds;
 Object.assign(node.style,{left:100*x/w+'%',top:100*(h-Y)/h+'%',width:'max(2px,'+100*(X-x)/w+'%)',height:'max(2px,'+100*(Y-y)/h+'%)'})
}
function pick(i){
 active=i;const f=doc.fields[i];if(!f)return;
 $('inspect').textContent=f.label+'　·　'+f.key+'　｜　'+f.id+'　｜　['+rectText(f.rect)+'] pt';
 document.querySelectorAll('.box').forEach(n=>n.classList.toggle('focus',n.dataset.i===String(i)))
}
function renderLayer(){
 if(!doc)return;
 const root=$('overlay'),mode=$('layer').value;root.replaceChildren();
 if(mode==='none'){$('inspect').textContent=showAfter?'已重开副本 · PDFium 实际渲染':'原件 · PDFium 实际渲染';return}
 const data=mode==='fields'?doc.fields:doc.raw[mode];
 $('inspect').textContent=labels[mode]+'　'+data.length+' 处　·　点击标记查看 PDF 坐标（左下角为原点，单位 pt）'+(data.length>1800?'，仅标前 1800 处':'');
 const add=(r,desc,cl,fn)=>{let n=document.createElement('div');n.className='box '+cl;rect(n,r);n.title=desc;
 n.onclick=()=>{if(fn)fn();else{root.querySelectorAll('.focus').forEach(q=>q.classList.remove('focus'));n.classList.add('focus');$('inspect').textContent=desc+'　｜　['+rectText(r)+'] pt'}};root.append(n);return n};
 data.slice(0,1800).forEach((x,i)=>{
  if(mode==='fields'){
   let n=add(x.rect,x.label+' · '+x.key,i===active?'focus':'',()=>{if(tab!=='edit')switchtab('edit');$('v'+i)?.focus();pick(i)});
   n.dataset.i=i;n.textContent=showAfter?'':edits[x.id]||'';n.style.fontSize=Math.max(9,Math.min(20,$('page').clientWidth*11/doc.raw.bounds[2]))+'px'
  }else if(mode==='segments'){
   const [[a,b],[c,d]]=x;add([Math.min(a,c),Math.min(b,d),Math.max(a,c),Math.max(b,d)],'线段 '+(i+1)+' · '+rectText(x[0])+' → '+rectText(x[1]),'raw')
  }else if(mode==='glyphs'){const g=doc.raw.styles[i];add(x.rect,x.text+(g&&g.char===x.text?' · '+g.font+' · '+g.pt+' pt · '+g.color:''),'raw')}
  else add(x.rect,x.text||x.kind||(x.name+'　值 '+(x.value||'空')+'　字段标志 '+x.fieldFlags),'raw')
 });
 if(mode==='fields'){
  for(const f of doc.targets||[])if(!f.writable&&f.rect)add(f.rect,'保护区 · '+f.label,'lock');
  if(active>=0)pick(active)
 }
}
function layer(key){$('layer').value=key;renderLayer()}
function view(after){
 showAfter=after&&!!filled;
 $('pdf').src='data:image/png;base64,'+(showAfter?filled.image:doc.image);
 $('orig').classList.toggle('on',!showAfter);$('result').classList.toggle('on',showAfter);
 $('result').disabled=!filled;$('download').disabled=!filled;layer(showAfter?'none':fc()?'fields':count('annotations')?'annotations':count('shapes')&&doc.geometry?.rows===0?'shapes':'runs')
}
function dirty(){
 if(filled){filled=null;view(false)}
 $('preview').disabled=!Object.values(edits).some(t=>t.trim())||!fc();
 msg(doc.blocked?'此页只读，仍可查看提取信息。':$('preview').disabled?'输入字段或载入虚构示例后生成副本。':'蓝框仅为编辑草稿。生成副本后查看实际排版。');
 renderLayer()
}
function setValues(values){edits=values;active=-1;dirty();panel();layer('fields')}
function edit(){
 const g=doc.geometry||{}, head=native()?'写入原生表单值':'新增静态文字';
 let html='<h2>'+(doc.blocked?'仅查看提取结果':head)+'</h2>';
 if(doc.blocked)return html+'<div class="warn">'+esc(reason(doc.blocked))+'</div><p>保护或定位检查未通过，已关闭编辑和保存。可在左边切换文字、图形和批注图层。</p><button id="see">查看提取信息</button>';
 html+='<p>'+(native()?'写入 AcroForm 文本域，保存后仍是表单控件。':'在空白区添加文字对象，原页面文字保持不变。')+'</p><div class="line"><button id="fill" class="accent">填入示例数据</button><button id="clear">清空草稿</button></div>';
 if(doc.case==='B')html+='<div class="hint">可写 '+doc.capacity.completeRows+' 条明细，共 '+doc.capacity.openSlots+' 格　<button id="batch">模拟多 1 条</button></div>';
 const groups=[...new Set(doc.fields.map(x=>x.row||x.section))];
 for(const group of groups){
  html+='<div class="row"><h3>'+(typeof group==='number'?'第 '+group+' 行':esc(group))+'</h3><div class="fields '+(doc.case==='B'?'table':'')+'">';
  doc.fields.forEach((f,i)=>{if((f.row||f.section)===group)html+='<label title="'+esc(f.key)+'">'+esc(f.label.replace(/\s/g,''))+'<input id="v'+i+'" maxlength="100" autocomplete="off" placeholder="留空" value="'+esc(edits[f.id]||'')+'"></label>'});
  html+='</div></div>'
 }
 if(doc.case==='B')html+='<div class="line" style="margin-top:14px"><button id="calc">按数量 × 单价重算金额</button></div>';
 if(doc.targets?.some(t=>!t.writable))html+='<div class="warn">已锁定　'+esc(doc.targets.filter(t=>!t.writable).map(t=>t.label).join('、'))+'</div>';
 return html+'<p style="margin-top:14px">点击左侧蓝框可定位字段。留空跳过，已有值不会覆盖。修改后须重新生成副本。</p>'
}
function extract(){
 const g=doc.geometry||{},r=doc.raw;
 let html='<h2>页面里实际有什么</h2><p>原始 PDF 坐标以左下角为原点。点击下方项目可在原件上定位。</p><div class="hint">'+rectText(r.bounds.slice(2)).replace('，',' × ')+' pt　·　'+(native()?'AcroForm':'静态页面')+'　·　签名 '+r.signatures+' 个'+(r.encrypted?'　·　已加密':'')+'</div>';
 html+='<h3>PDFium 直接读取</h3>';
 for(const k of ['glyphs','widgets','annotations','segments','shapes'])html+='<div class="fact"><span>'+labels[k]+'</span><button data-layer="'+k+'">'+count(k)+' 处　↗</button></div>';
 html+='<h3>PDFKit 适配层推断</h3><div class="fact">相邻字符合并<button data-layer="runs">'+count('runs')+' 段　↗</button></div><div class="fact">结构<b>'+esc(({individual_fields:'独立字段',ruled_grid:'有框明细',borderless_fixed_rows:'无框 · 有行依据',borderless_blank_band:'无框 · 行未定'})[g.structureType]||'暂未识别')+'</b></div>';
 if(doc.case==='B')html+='<div class="fact">行 × 列<b>'+(g.rows||'未确定')+' × '+(g.columns||'未确定')+'</b></div>';
 html+='<div class="fact">开放编辑<button data-layer="fields">'+fc()+' 个位置　↗</button></div>';
 if(doc.blocked)html+='<div class="warn">'+esc(reason(doc.blocked))+'</div>';
 html+='<div class="hint">可写 '+doc.capacity.openSlots+' 格'+(doc.case==='B'?' · 完整记录容量 '+doc.capacity.completeRows+' 条':'')+'</div><details><summary>逐字字体、字号与颜色</summary><pre>'+pretty(r.styles.slice(0,200))+'</pre></details>';
 html+='<h3>字段与证据</h3><div class="chips">'+r.runs.slice(0,100).map((t,i)=>'<button data-run="'+i+'">'+esc(t.text)+'</button>').join('')+'</div>';
 for(const [k,data] of [['原生字段名称、值与属性',r.widgets],['批注与限制',r.annotations.concat(g.policyDirectives||[])],['候选区域与位置',doc.targets],['列标题与行定位依据',{headers:g.headerEvidence||g.headers,rows:g.rowEvidence||g.rowAnchors}],['写回核验',filled?.checks]])if(data&&data.length!==0)html+='<details><summary>'+k+'</summary><pre>'+pretty(data)+'</pre></details>';
 return html+'<p>导出的 JSON 含本地原文和坐标，可能含个人信息，仅供授权排查。</p>'
}
function model(){
 let html='<h2>哪些信息需要模型</h2><p>C++ 根据区域、标签和位置确定候选。无法确认的关联可交给模型建议，PDFKit 负责权限、容量和写回。</p>';
 if(doc.needsModel)html+='<pre>'+pretty(doc.needsModel)+'</pre>';
 if(doc.modelRequest)html+='<button id="request" class="accent">导出去值语义请求</button><details><summary>预览模型输入 · p2.1</summary><pre>'+pretty(doc.modelRequest)+'</pre></details>';
 else html+='<p>未通过可写条件或标签白名单，不生成语义请求。</p>';
 if(doc.mapping.length){
  html+='<h3>本页字段 · C++ 本地匹配</h3>';
  for(const m of doc.mapping)html+='<details><summary>'+esc(m.section+' · '+m.label)+'　<small>'+esc(m.approved?'已绑定':'待确认')+'</small></summary><p>本地字段　<code>'+esc(m.approved||'无')+'</code></p><p>'+esc(m.reason)+'</p></details>'
 }else html+='<div class="warn">'+esc(reason(doc.blocked))+'<br>未发布字段映射。</div>';
 for(const [a,b] of [['直接读取 · 无需模型','文字与字框、路径、原生字段值与属性、批注、签名数量由 PDFium 提供。'],['角色与单位 · 文本语义模型','相同的“姓名”属于谁？区分申请人、联系人和审批人。限定返回字段 ID 和白名单键，单位不明时弃答。'],['无框结构 · 视觉语言或表格模型','对去值页图提出列边界和有依据的行区域。底纹与重复方块是重点。全空白带不能根据数据条数猜行。'],['扫描件 · OCR 与版面分析','无文字层时先提取字符、多边形及识别置信度。本演示未接入 OCR。'],['写入安全 · PDFKit 负责','权限、容量、已有内容、文本字宽、坐标换算及重开复核均留在本地。模型不能直接写入文件。']])html+='<h3>'+a+'</h3><p>'+b+'</p>';
 return html+'<div class="hint">未调用 GLM 或外部服务。未测真实业务准确率。</div>'
}
function panel(){
 $('panel').innerHTML=tab==='edit'?edit():tab==='extract'?extract():model();
 if(tab==='edit'&&fc()){
  doc.fields.forEach((f,i)=>{const input=$('v'+i);input.onfocus=()=>{if(showAfter)return;active=i;layer('fields')};input.oninput=()=>{edits[f.id]=input.value;active=i;dirty()}});
  $('fill').onclick=()=>setValues(Object.fromEntries(doc.fields.map(x=>[x.id,x.example])));
  $('clear').onclick=()=>setValues({});
  if($('calc'))$('calc').onclick=()=>{
   for(const f of doc.fields.filter(t=>t.key==='records[].amount')){
    const get=k=>(edits[doc.fields.find(x=>x.row===f.row&&x.key==='records[].'+k)?.id]||'').trim();
    const a=get('qty'),b=get('price');
    if([a,b].every(t=>/^\d{1,9}(\.\d{1,2})?$/.test(t))){
     const n=t=>BigInt(t.split('.')[0])*100n+BigInt((t.split('.')[1]||'').padEnd(2,'0'));
     const cents=(n(a)*n(b)+50n)/100n;edits[f.id]=(cents/100n)+'.'+String(cents%100n).padStart(2,'0')
    }
   }setValues(edits)
  }
 }
 if($('request'))$('request').onclick=()=>save(new Blob([JSON.stringify(doc.modelRequest,null,2)],{type:'application/json'}),'semantic-request.json');
 if($('batch'))$('batch').onclick=async()=>{
  busy('正在按实际行容量检查…');
  try{await call({...source,sourceHash:doc.sourceHash,probeCount:doc.capacity.completeRows+1});msg('本次容量检查未超限。')}
  catch(e){msg(e.message+'（测试未改动草稿或已生成的副本）',true)}finally{busy()}
 };
 if($('see'))$('see').onclick=()=>switchtab('extract');
 document.querySelectorAll('[data-layer]').forEach(n=>n.onclick=()=>{view(false);layer(n.dataset.layer)});
 document.querySelectorAll('[data-run]').forEach(n=>n.onclick=()=>{view(false);layer('runs');const el=$('overlay').children[+n.dataset.run];el?.click();el?.scrollIntoView({block:'nearest'})})
}
function switchtab(key){
 tab=key;document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===key));
 if(!doc)return;panel();$('panel').scrollTop=0;
 if(!showAfter)layer(tab==='edit'&&fc()?'fields':tab==='extract'&&count('widgets')?'widgets':count('annotations')?'annotations':'runs')
}
async function load(q,name){
 busy('PDFium 正在读取页面…');
 try{
  const data=await call(q);
  doc=data;source=q;filename=name;selected=q.sample||'';edits={};active=-1;filled=null;scale=100;
  $('sample').value=selected;$('fileName').textContent=q.sample?'':name;$('meta').textContent=(native()?'原生控件':'静态 PDF')+'　/　'+count('glyphs')+' 字符　/　'+fc()+' 个可编辑位置';
  switchtab('edit');view(false);zoom(0,true);dirty();$('viewport').scrollTop=0;$('viewport').scrollLeft=0
 }catch(e){$('sample').value=selected;msg('未打开新文档。'+e.message+(doc?' 仍显示原文件。':''),true)}finally{busy()}
}
function zoom(n,reset=false){scale=reset?100:Math.max(60,Math.min(220,scale+n));$('page').style.width=scale+'%';$('zoom').textContent=scale+'%';renderLayer()}
$('preview').onclick=async()=>{
 busy('正在写入临时副本，并通过 PDFium 重开核验…');
 try{
  filled=await call({...source,sourceHash:doc.sourceHash,edits});view(true);
  msg('已核验 '+filled.writes.length+' 个位置，PDFium 未发现区域外变化。');if(tab==='extract')panel()
 }catch(e){filled=null;view(false);msg(e.message,true)}finally{busy()}
};
$('download').onclick=()=>{if(filled)save(new Blob([Uint8Array.from(atob(filled.pdf),c=>c.charCodeAt(0))],{type:'application/pdf'}),filename+'-已填写.pdf')};
$('export').onclick=()=>{if(!doc)return;const {image,...report}=doc;save(new Blob([JSON.stringify({...report,checks:filled?.checks,outputHash:filled?.outputHash},null,2)],{type:'application/json'}),filename+'-提取信息.json')};
$('sample').onchange=e=>load({sample:e.target.value},e.target.selectedOptions[0].text);
$('open').onclick=()=>$('file').click();
$('file').onchange=()=>{const f=$('file').files[0];if(f)window.openImportedPDF(f)};
$('orig').onclick=()=>view(false);$('result').onclick=()=>view(true);$('layer').onchange=renderLayer;
$('minus').onclick=()=>zoom(-20);$('plus').onclick=()=>zoom(20);$('zoom').onclick=()=>zoom(0,true);
document.querySelectorAll('[data-tab]').forEach(n=>n.onclick=()=>switchtab(n.dataset.tab));
$('stop').onclick=async()=>{if(confirm('退出本机服务？请先保存需要的副本。')){await call({},'/stop');document.body.textContent='本机服务已退出。双击 start.cmd 可重新打开。'}};
$('preview').disabled=true;
const preferred=[...$('sample').options].find(o=>o.value===location.hash.slice(1))||$('sample').options[0];
load({sample:preferred.value},preferred.text).then(()=>{
 if(!doc||!location.hash)return;
 if(doc.blocked)switchtab('extract');
 else $('fill')?.click();
});
