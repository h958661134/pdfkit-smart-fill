'use strict';
(()=>{
const $=id=>document.getElementById(id);
const token=document.querySelector('meta[name=token]').content;
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const pretty=x=>esc(JSON.stringify(x,null,2));
const label={widget:'原生文本域',grid:'网格配对',cell:'边线围合',box:'独立方框',anchor:'行号定位',line:'横线定位',underline:'下划线',label:'冒号留白',aligned:'双栏对齐',manual:'手动补填',glyphBox:'方框字形'};
const sources={'person.name':'姓名','person.age':'年龄','person.phone':'手机 / 电话','person.email':'邮箱','person.org':'工作单位','person.role':'职务','person.address':'地址','person.postal':'邮编','person.birthday':'出生日期','other.name':'联系人姓名','other.phone':'联系人电话','other.age':'联系人年龄','other.email':'联系人邮箱','other.org':'联系人单位','other.address':'联系人地址','other.postal':'联系人邮编','event.title':'日程名称','event.place':'地点','event.date':'活动日期','event.start':'开始时间','event.end':'结束时间','event.until':'返回日期','system.date':'填表日期','system.time':'填表时间','system.zone':'时区','system.language':'语言','system.os':'系统','system.version':'系统版本','system.arch':'架构'};
const examples=['林晓','28','13800000000','lin@example.com','青藤示例科技','工程师','示例市南路 12 号','000000','1998-01-01','周明','13900000000','30','zhou@example.com','晴川设计','示例市东路 9 号','000001','项目交流','会议室 A','2027-01-08','09:00','10:00','2027-01-09'];
const defaults=()=>{const d=new Date(),date=new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
 return {...Object.fromEntries(Object.keys(sources).map((k,i)=>[k,examples[i]||''])),'system.date':date,'system.time':d.toTimeString().slice(0,5),'system.zone':Intl.DateTimeFormat().resolvedOptions().timeZone,'system.language':navigator.language}};
let profile=defaults(),records='纸张,2,12.30,24.60\n墨水,1,37.00,37.00',sample=true;
let pdf='',fileName='',hash='',count=0,pg=0,cache=new Map(),out=null,tab='edit',layer='fields',drawing=false,selected='',zoom=100,pick=null;
const style={size:12,color:'#184f8b',align:'left',bold:false,italic:false,underline:false,fit:true,wrap:false};
const kindName={check:'复选框',combo:'下拉框',replace:'已有文本值'};
// Control choices, per-cell styles and pictures are drafts. They live apart from the analysis JSON
// so that exporting evidence never carries pictures or pending edits.
const drafts=new Map(),LIMIT_SIDE=1200,LIMIT_PIXELS=6000000;
const draft=(i=pg)=>{let d=drafts.get(i);if(!d){d={ctl:{},styles:{},pics:{},ticks:{}};drafts.set(i,d)}return d};
const page=()=>cache.get(pg);
const all=p=>p.fields.concat(p.manual);
const title=f=>(f.section&&!String(f.label).includes(f.section)?f.section+' · ':'')+(f.row&&f.key.startsWith('records')?'第 '+f.row+' 行 · ':'')+f.label;
const filled=p=>Object.entries(p.edits).filter(([,v])=>v.trim());
// A control change exists only when the chosen value really differs from the original state.
const change=(c,i=pg)=>{
 const s=draft(i).ctl[c.id];if(!s||s.value===undefined||s.value===null)return null;
 if(c.control==='replace'){const v=String(s.value).trim();return v&&v!==c.expected?{...s,value:v}:null}
 return s.value!==c.expected?s:null
};
const confirmedChange=(c,i=pg)=>{const s=change(c,i);return s&&s.confirmed?s:null};
const controls=(p)=>p.controls||[];
const pictureCount=i=>Object.keys(draft(i).pics).length;
const pixelsUsed=()=>[...drafts.values()].reduce((n,d)=>n+Object.values(d.pics).reduce((m,x)=>m+x.width*x.height,0),0);
const amount=()=>[...cache].reduce((n,[i,p])=>n+filled(p).length+controls(p).filter(c=>confirmedChange(c,i)).length+pictureCount(i)+Object.keys(draft(i).ticks).length,0);
const unconfirmed=()=>[...cache].reduce((n,[i,p])=>n+controls(p).filter(c=>change(c,i)&&!change(c,i).confirmed).length,0);
const effective=(p,f)=>({...style,...draft(p.page).styles[f.id]});
const originalText=c=>c.control==='check'?(c.expected?'已勾选':'未勾选')+' · 导出值 '+c.exportValue:
 c.control==='combo'?(c.expected>=0?'第 '+(c.expected+1)+' 项 · 显示 '+c.options[c.expected].label+' · 提交值 '+c.currentValue:'未选择'):'“'+c.expected+'”';
const afterText=(c,s)=>c.control==='check'?(s.value?'勾选':'取消勾选'):c.control==='combo'?'选「'+c.options[s.value].label+'」':'改为“'+s.value+'”';
// Unchanged controls show nothing: PDFium's own page image already draws the original state.
const markText=(c,s)=>!s?'':c.control==='check'?(s.value?'☑':'☐'):c.control==='combo'?c.options[s.value].label:s.value;
const info=(s,error=false)=>{const el=$(pdf?'notice':'error');el.textContent=s;el.classList.toggle('error',error)};
const busy=(s='')=>{$('loading').hidden=!s;$('progress').textContent=s};
async function call(body){
 const r=await fetch('/process',{method:'POST',headers:{'Content-Type':'application/json','X-Demo':token},body:JSON.stringify(body)});
 if(!r.ok)throw Error('本机服务未响应，请刷新页面或重新启动');
 const d=await r.json();if(d.error)throw Error(d.error);return d
}
function save(buffer,mime,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([buffer],{type:mime}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),45000)
}
function boot(file){
 if(!$('pdfkitImport')){
  document.title='PDFKit · 本地 PDF 工作台';
  document.querySelectorAll('link[rel="stylesheet"]').forEach(l=>{if(!l.href.endsWith('import.css'))l.remove()});
  if(!document.querySelector('link[href="/import.css"]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/import.css';document.head.append(l)}
  document.body.innerHTML= `
  <nav id="pdfkitImport"><b>PDF<i>Kit</i></b><span>本地 PDF 工作台</span><a href="/">样张库</a><a href="/brief.html" target="_blank">识别与编辑能力</a><a href="/lab.html" target="_blank">网格编辑实验</a><span class="push"></span><small>仅在本机处理 · 无模型调用</small><button id="traceOpen">数据结构抽取</button><button id="flowOpen" aria-haspopup="dialog">处理流程</button><button id="tourOpen">会务演示</button><button id="browse">选样张</button><button id="open" class="primary">＋ 打开 PDF</button><input type="file" id="file" hidden accept="application/pdf,.pdf"></nav>
  <main id="empty"><div id="drop"><svg width="50" height="52" viewBox="0 0 48 52" fill="none" stroke="#087c71" stroke-width="2"><path d="M8 3h21l10 10v35H8z M29 3v11h10 M15 23h17M15 30h8M15 37h12"/></svg><h1>打开自己的 PDF，试试能填哪些位置</h1><p>拖入文件，或从本机选择。可逐页修改，最后另存副本。</p><button id="choose" class="primary">选择 PDF 文件</button> <button id="quick">仅探测 AcroForm</button> <button id="tourStart">体验三页会务填表</button> <button id="demo">控件与样式演示</button><input type="file" hidden id="quickFile" accept="application/pdf,.pdf"><p id="quickResult" role="status"></p><p class="scope">快速探测只统计「空白原生文本域」。复选框、下拉框、已有文本值和图片位置要打开页面后逐页识别。</p><p id="error">支持多页文件 · 最大 50 MB · 请使用可信 PDF</p></div>
  <div id="intro"><div><b>01　查看识别结果</b><p>检查控件、文字、表线和空格，了解每个位置的识别依据。</p></div><div><b>02　自动或手动填写</b><p>按标签匹配资料，紫框由你确认。漏检和扫描页可以手动画框。</p></div><div><b>03　生成副本</b><p>写入前看草稿，保存前用 PDFium 重新打开，核对文字和区域外变化。</p></div></div></main>
  <dialog id="library"><div class="modalTitle"><strong>选择演示样张</strong><button id="leaveLibrary">关闭</button></div><p>按场景打开对应页。每份样张均为本地合成 PDF。</p><div id="sceneList"></div><a href="/" target="_blank" rel="noopener">浏览更多样张与模型回放 ↗</a></dialog>
  <dialog id="compareBox"><div class="modalTitle"><strong id="compareTitle"></strong><label>同步缩放 <input id="compareZoom" type="range" min="100" max="240" step="10" value="100"></label><button id="leaveCompare">关闭对照</button></div>
  <div id="compareScroll"><div id="comparison"><figure><figcaption>原始文件</figcaption><img id="originalShot" alt="原件渲染"></figure><figure><figcaption>已填写副本 · PDFium 重开</figcaption><img id="resultShot" alt="重开后的实际副本渲染"></figure></div></div></dialog>
  <main id="desk" hidden><article><div id="route" hidden></div>
   <div class="bar"><strong id="filename"></strong><span class="push"></span><button id="prev">上一页</button><input id="pageNo" type="number" min="1" aria-label="页码"><span id="pages"></span><button id="next">下一页</button></div>
   <div class="bar"><button id="orig">原件</button><button id="draft" class="on">填写草稿</button><button id="result" disabled>已填副本</button><button id="compare" disabled>前后对照</button><span class="push"></span><select id="layer" aria-label="分析图层"><option value="fields">填写位置</option><option value="widgets">控件</option><option value="grid">物理格</option><option value="runs">文字</option><option value="glyphs">字框</option><option value="segments">表线</option><option value="shapes">图形</option><option value="regions">图像分区</option><option value="annotations">批注</option><option value="none">无标记</option></select>
   <button id="minus">−</button><button id="zoom">100%</button><button id="plus">＋</button></div>
   <div id="viewport"><div id="sheet"><img id="paper" alt="PDFium 页面"><div id="overlay"></div></div></div>
   <div id="legend"><b style="color:#197dd3">蓝框　可匹配</b><b style="color:#7452ba">紫框　手填</b><b style="color:#008572">绿框　已有草稿</b><b style="color:#a36106">橙框　保护</b><b style="color:#0a7c8c">青框　原生控件（需确认）</b></div>
  </article>
  <aside><div id="summary"></div><div id="probeBar" role="status"></div><div id="tabs"><button id="guideTab" data-t="guide" hidden>演示讲解</button><button data-t="edit">填写编辑</button><button data-t="data">填写资料</button><button data-t="area">区域怎么算</button><button data-t="inspect">识别依据</button></div><div id="panel"></div>
  <div id="actions"><div id="tourAuto" class="row" hidden><button id="autoPage">填写本页</button><button class="primary" id="autoTour">一键填写三页</button></div><div id="notice" role="status"></div><div class="row"><button id="preview" class="primary" disabled>生成并验证副本</button><button id="download" disabled>保存 PDF</button></div></div></aside></main>
  <dialog id="flowBox" aria-label="PDF 处理流程">
   <div class="flowHead"><strong>PDF 处理流程</strong><a href="/flow.svg" target="_blank" rel="noopener">查看大图</a><button id="traceFlow">数据结构抽取</button><button id="flowArea" hidden>查看定位依据</button><button id="flowClose" class="primary" autofocus>关闭</button></div>
   <div id="flowFacts"></div><div class="flowImage"><img src="/flow.svg" alt="提取页面证据，原生和静态分别定位，解析后填写草稿，复检容量并写入副本，再重开验证。模型为可选建议，当前未接入。"></div>
  </dialog>
  <div id="loading" hidden><b id="progress"></b></div>`;
  $('tourOpen').onclick=$('tourStart').onclick=()=>chooseDemo('tour');
  const reset=document.createElement('button');reset.id='tourReset';reset.textContent='重新演示';reset.hidden=true;
  $('filename').after(reset);
  reset.onclick=()=>chooseDemo('tour',0,true);
  $('demo').onclick=()=>chooseDemo('demo');
  $('browse').onclick=openLibrary;
  $('traceOpen').onclick=$('traceFlow').onclick=openExtraction;
  $('flowOpen').onclick=showFlow;
  $('flowClose').onclick=()=>$('flowBox').close();
  $('flowArea').onclick=()=>{$('flowBox').close();pickArea(selected)};
  $('leaveLibrary').onclick=()=>$('library').close();
  $('compare').onclick=comparePage;
  $('leaveCompare').onclick=()=>$('compareBox').close();
  $('compareBox').onclose=()=>{for(const id of ['originalShot','resultShot'])$(id).removeAttribute('src')};
  $('compareZoom').oninput=e=>{$('comparison').style.width=e.target.value+'%'};
  $('autoTour').onclick=()=>fillTour(false);
  $('autoPage').onclick=()=>fillTour(true);
  $('quick').onclick=()=>$('quickFile').click();
  $('quickFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)checkOnly(f)};
  $('open').onclick=$('choose').onclick=()=>$('file').click();
  $('file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)load(f)};
  document.ondragover=e=>{e.preventDefault();$('drop').classList.add('over')};
  document.ondragleave=()=>$('drop').classList.remove('over');
  document.ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');const f=e.dataTransfer.files[0];if(f&&$('loading').hidden)load(f)};
  $('prev').onclick=()=>go(pg-1);$('next').onclick=()=>go(pg+1);
  $('pageNo').onchange=e=>go(Number(e.target.value)-1);
  for(const b of document.querySelectorAll('[data-t]'))b.onclick=()=>{drawing=false;tab=b.dataset.t;if(tab==='area'){layer='fields';panel();view('draft')}else{panel();marks()}};
  $('layer').onchange=e=>{drawing=false;layer=e.target.value;view('draft')};
  $('minus').onclick=()=>scale(zoom-20);$('plus').onclick=()=>scale(zoom+20);$('zoom').onclick=()=>scale(100);
  $('draft').onclick=()=>{layer='fields';view('draft')};
  $('orig').onclick=()=>view('orig');$('result').onclick=()=>showResult();
  $('preview').onclick=generate;
  $('panel').addEventListener('click',e=>{
   if(e.target.id==='exportTable'){const p=page();if(p?.logicalTables)save(JSON.stringify(p.logicalTables,null,2),'application/json','page-'+(pg+1)+'-逻辑表.json')}
  });
  $('download').onclick=()=>{if(out)save(Uint8Array.from(atob(out.pdf),c=>c.charCodeAt(0)),'application/pdf',fileName.replace(/\.pdf$/i,'')+'-已填写.pdf')};
  window.addEventListener('resize',()=>{if(page())marks()});wireDraw();
 }
 if(file)load(file);
 else if(location.hash==='#flow')showFlow();
 else {const match=location.hash.match(/^#(tour|demo8|demo7|demo5|demo4|demo)(?:\/(\d{1,2}))?$/);if(match)chooseDemo(match[1],Number(match[2]||1)-1)}
}
const statusText={none:'没有原生表单，可继续识别静态位置',empty:'有 AcroForm 字典，未找到页面控件',noCandidate:'有控件，无独立空白文本域',protected:'签名或加密限制，仅可预览',xfa:'XFA 表单，仅可预览',unknown:'探测不完整，不能判断是否可填'};
const reasonText={nonText:'非文本',unreadable:'不可读',readOnly:'只读',valueError:'值异常',missingName:'无字段名',hidden:'隐藏',special:'特殊域',hasValue:'已有值',bounds:'边界异常',reserved:'保护区',sharedPages:'跨页联动',samePage:'同页重名',pageRestricted:'受限页面'};
function describe(r,i){
 if(!r)return '正在检查原生表单…';
 if(r.status==='hit')return '第 '+(r.firstPage+1)+' 页发现候选，正在核对全文件同名控件…';
 if(r.status==='candidate')return '独立空白文本域候选 · 全文 '+r.candidateCount+' 个 / 本页 '+(r.byPage[i]||0)+' 个';
 return statusText[r.status]||statusText.unknown
}
let summaryResult;
function renderProbe(){
 const r=summaryResult,bar=$('probeBar');
 bar.textContent=describe(r,pg);
 if(r?.status==='candidate'&&pg!==r.firstPage){
  const b=document.createElement('button');b.textContent='去第 '+(r.firstPage+1)+' 页';b.onclick=()=>go(r.firstPage);bar.append(b)
 }
 if(r?.scanned!=null){
  const sub=document.createElement('small');sub.textContent=(r.classification?'分类 '+(docText[r.classification.document.type]||r.classification.document.type)+(r.classification.document.complete?'':'（未查完整）')+' · ':'')+'已查 '+r.scanned+' 页 · '+r.widgetCount+' 个控件'+(r.cacheHit?' · 命中本机缓存':'')+' · 仅统计空白原生文本域，复选框/下拉框/已有值以逐页识别为准';bar.append(sub);
 }
}
async function probeDocument(bytes,update){
 try{
  let r=await call({pdf:bytes,page:0,probe:'first'});update(r);
  if(r.status==='hit')update(await call({pdf:bytes,page:0,probe:'full'}));
 }catch{update({status:'unknown'})}
}
async function checkOnly(file){
 if(!file||!file.size||file.size>50*1024*1024)return info('请选择 50 MB 以内的非空 PDF',true);
 const el=$('quickResult');el.textContent='正在读取…';$('quick').disabled=true;
 try{
  const bytes=await readPDF(file);
  await probeDocument(bytes,r=>{
    const reasons=Object.entries(r.reasons||{}).map(([k,v])=>(reasonText[k]||k)+' '+v).join('、');
    el.textContent=file.name+(r.classification?' · 分类：'+(docText[r.classification.document.type]||r.classification.document.type)+(r.classification.document.complete?'':'（未查完整）'):'')+' · '+describe(r,0)+(r.status==='candidate'?'，首个在第 '+(r.firstPage+1)+' 页':'')+
      (r.scanned==null?'':'。已查 '+r.scanned+'/'+r.pageCount+' 页，'+r.widgetCount+' 个控件'+(reasons?'（'+reasons+'）':'')+
      (r.cacheHit?' · 本机缓存':' · 本次内核 '+r.elapsedMs.toFixed(1)+' ms'))+'。口径：只统计空白原生文本域，不含复选框、下拉框、已有值和图片位置。未渲染，填写前仍需打开文件核对。'
  })
 }catch(e){el.textContent=e.message}finally{$('quick').disabled=false}
}
function readPDF(file){return new Promise((ok,fail)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=()=>fail(Error('文件读取失败'));r.readAsDataURL(file)})}
// Guided examples share the ordinary import, draft and writeback paths. The guide never supplies positions or writable IDs.
const journey=[
 ['参会人员','原生表单','两栏都有姓名，如何分清本人和联系人？','读取原生文本域、字段标志和可见标题。','核对标签与分区，再分别匹配本人和联系人。审核意见保留只读。','遇到没有业务定义的称呼，才需要角色分类建议。'],
 ['会议安排','静态网格','没有控件，哪些格子可以填写？','提取文字坐标、横线和竖线。','根据合并标题恢复逻辑表。日程取自示例，设备信息在本机读取。','表头含义不清时，可让模型从现有候选中选择。'],
 ['领用明细','换列与核算','单价列在前，金额还能算对吗？','读取表头、行号与网格边界。','按列名分配记录。提交时逐行核对数量、单价和金额，审核行不写。','陌生列名可交模型协助。算术与写入由本地完成。']
];
const demos={
 tour:['会务申请单','tour-demo.pdf',journey.map(x=>x[0])],
 demo8:['无框基础资料','v8-demo.pdf',['无外框三栏','双人无框带冒号','无框无冒号','独立横线','字符下划线','无框本机环境']],
 demo7:['分类与结构','v7-demo.pdf',['成员表（简体）','成员表（繁體）','资产表 9×5','地址分栏与亲属','声明列与签署列','方框字形与分组','混合页']],
 demo5:['限制与结构','v5-demo.pdf',['权限与中文字体','禁填批注','普通批注','异常批注','分栏与角色冲突','逻辑表导出','破损网格','扫描页手动补填']],
 demo4:['原生属性与版面','v4-demo.pdf',['按钮动作与必填','图文混排','整页扫描','隐藏文字层']],
 demo:['控件与样式','features-demo.pdf',['勾选、下拉与插图']]
};
let currentDemo='',previousData=null;
// Read the same page, draft and verified copy as the editor. No PDF bytes leave the workbench.
function openExtraction(){
 if(!$('loading').hidden)return;
 if(!pdf||!page()){window.open('/extract.html','_blank','noopener');return}
 const packet={type:'extract-current',pdf,name:fileName,page:pg,field:selected};
 const child=window.open('/extract.html#current','_blank');
 if(!child)return info('浏览器阻止打开新页，请允许本机工作台打开页面。',true);
 const receive=e=>{
  if(e.origin!==location.origin||e.source!==child||e.data?.type!=='extract-ready')return;
  window.removeEventListener('message',receive);clearTimeout(timer);
  child.postMessage(packet,location.origin)
 };
 const timer=setTimeout(()=>window.removeEventListener('message',receive),10000);
 window.addEventListener('message',receive)
}
function showFlow(){
 const p=page(),c=p?.classification,d=c?.document,g=c?.page;
 const part=(k,v)=>'<div><b>'+esc(k)+'</b><p>'+esc(v)+'</p></div>';
 let html;
 if(!p||!g)html=part('开始演示','打开 PDF 或选择样张后，这里会显示本页定位和整份副本的实际结果。');
 else{
  const cells=p.logicalTables?.tables?.reduce((n,x)=>n+x.cellCount,0)||0,known=p.fields.filter(x=>x.key).length;
  html=part('第 '+(pg+1)+' / '+count+' 页',(docText[d.type]||d.type)+(d.complete?'':'（未查完整）')+'，'+(kindText[g.kind]||g.kind))+
   part('本页定位','原生控件 '+g.widgets+' 个，可自动填文本域 '+g.writableWidgets+' 个。静态位置 '+g.staticFields+' 个，保护区 '+g.protectedAreas+' 个。')+
   part('本页解析','逻辑表导出 '+cells+' 格，'+p.fields.length+' 个候选位置中有 '+known+' 个绑定资料类别。')+
   part('整份文件',p.blocked?'本页受限，'+p.blocked:out?'副本已核验 '+out.writes.length+' 项，区域外变化 '+out.checks.pdfiumDelta.outsideChangedPixels+' 像素。':'草稿 '+amount()+' 项，待确认 '+unconfirmed()+' 项。尚未生成可下载副本。')
 }
 $('flowFacts').innerHTML=html;
 $('flowArea').hidden=!p||!p.raw||!areaFields(p).length;
 $('flowBox').showModal();$('flowBox').scrollTop=0;
}
function openLibrary(){
 const el=$('sceneList');
 el.innerHTML=Object.entries(demos).map(([key,[title,file,names]])=>'<section><h3>'+title+'</h3><div>'+names.map((name,i)=>'<button data-demo="'+key+'" data-pg="'+i+'"><span>0'+(i+1)+'</span>'+name+'</button>').join('')+'</div></section>').join('');
 el.querySelectorAll('[data-demo]').forEach(b=>b.onclick=()=>{$('library').close();chooseDemo(b.dataset.demo,+b.dataset.pg)});
 $('library').showModal()
}
async function chooseDemo(key,i=0,restart=false){
 if(!demos[key]||!Number.isInteger(i)||!demos[key][2][i]||!$('loading').hidden)return;
 if(currentDemo===key&&!restart){await go(i);return}
 const [title,file]=demos[key];busy('正在生成本地合成样张…');
 try{
  const r=await fetch('/samples/'+file);if(!r.ok)throw Error('请重启本地服务以载入新版演示。');
  await load(new File([await r.blob()],key==='tour'?title+'.pdf':file,{type:'application/pdf'}),key,i)
 }catch(e){info(e.message,true)}finally{busy()}
}
function demoTabs(){
 const tour=currentDemo==='tour';
 $('tourReset').hidden=!tour;
 $('desk').classList.toggle('tour',tour);$('route').hidden=!tour;
 $('guideTab').hidden=!tour;
 if(!tour)return;
 $('route').innerHTML=journey.map(([title,type],i)=>{
  const p=cache.get(i),done=p?filled(p).length:0;
  return '<button data-step="'+i+'" aria-current="'+(pg===i?'step':'false')+'"><b>0'+(i+1)+'</b><span>'+title+'<small>'+type+'</small></span>'+(done?'<em>'+done+' 项</em>':'')+'</button>'
 }).join('');
 $('route').querySelectorAll('button').forEach(b=>b.onclick=()=>go(+b.dataset.step))
}
function guide(p,el){
 const [title,type,question,native,kit,model]=journey[pg],t=p.logicalTables?.tables?.[0];
 const rows=records.split(/\r?\n/).filter(x=>x.trim()).map(x=>x.split(/[,，\t]/).map(v=>v.trim()));
 const known=p.fields.filter(f=>f.key),ready=known.filter(f=>profileVal(f,rows)&&!p.edits[f.id]?.trim()&&!draft().pics[f.id]);
 const writes=out?.writes.filter(w=>w.page===pg)||[],warning=out?.fontEvidence?.items?.some(x=>x.hasCJK&&x.verdict==='nonEmbedded');
 const result=out?'<div class="tourProof"><strong>副本已重开 · 全文核对 '+out.writes.length+' 项</strong><p>本页写入 '+writes.length+' 项，目标区域外变化 '+out.checks.pdfiumDelta.outsideChangedPixels+' 像素。</p>'+(warning?'<div class="fontAlert">原生中文字体未嵌入，跨设备显示和打印仍需确认。</div>':'')+'<button id="diffNow">查看本页前后对照</button></div>':'';
 const sourceName=f=>f.key.startsWith('system.')?'本机':f.key.startsWith('event.')?'日程':f.key.startsWith('records[].')?'明细 '+f.row:f.key.startsWith('other.')?'联系人':f.key.startsWith('person.')?'本人':'待确认';
 el.innerHTML=result+'<h2>'+question+'</h2><div class="guideStats">'+
 [[p.fields.length,'识别位置'],[known.length,'资料匹配'],[p.targets.length,'保护位置']].map(([n,s])=>'<div><b>'+n+'</b>'+s+'</div>').join('')+'</div>'+
 '<div class="explainLines">'+[['PDFium',native],['PDFKit',kit],['模型 · 0 次',model]].map(([t,v])=>'<div><strong>'+t+'</strong><span>'+v+'</span></div>').join('')+'</div>'+
 '<div class="row guideTools"><button id="seeGeometry">'+(pg?'查看物理格':'查看控件')+'</button>'+(t?'<button id="exportTable">导出逻辑表</button>':'<button id="seeRole">查看角色证据</button>')+'</div>'+
 '<div class="guideSource"><strong>'+(sample?'示例资料与本机信息':'本次会话资料')+'</strong><button id="sourceTab">修改资料</button></div>'+
 '<p>点击下方字段定位和修改。只补空项，已有输入会保留。</p>'+
 '<div class="guideList">'+p.fields.map(f=>'<button data-field="'+esc(f.id)+'"><span>'+sourceName(f)+'</span><b>'+esc(f.label)+'</b><em>'+esc(p.edits[f.id]||profileVal(f,rows)||'待手填')+'</em></button>').join('')+'</div>';
 if($('diffNow'))$('diffNow').onclick=comparePage;
 $('sourceTab').onclick=()=>{tab='data';panel()};
 $('seeGeometry').onclick=()=>{layer=pg?'grid':'widgets';view('draft');info('当前为定位证据图层，点「填写草稿」返回可编辑视图。')};
 if($('seeRole'))$('seeRole').onclick=()=>{tab='edit';panel();const e=$('v5roles');if(e){e.open=true;e.scrollIntoView({block:'nearest'})}};
 el.querySelectorAll('[data-field]').forEach(b=>b.onclick=()=>{selected=b.dataset.field;layer='fields';view('draft');tab='edit';panel();$('v'+selected)?.focus()});
 $('autoPage').disabled=!ready.length||!!p.blocked;
 $('autoPage').textContent=ready.length?'填写本页 · '+ready.length+' 项':'本页无待补项';
 $('autoTour').disabled=!!out;
}
async function fillTour(single){
 if(currentDemo!=='tour'||!$('loading').hidden)return;
 busy('正在逐页识别并检查资料…');
 try{
  const additions=[];
  const rows=records.split(/\r?\n/).filter(x=>x.trim()).map(x=>x.split(/[,，\t]/).map(v=>v.trim()));
  for(const i of single?[pg]:journey.map((_,j)=>j)){
   if(!cache.has(i))install(await call({pdf,page:i}));
   const p=cache.get(i);if(p.blocked)throw Error('第 '+(i+1)+' 页只读，未批量带入。');
   const detail=p.fields.filter(f=>f.key.startsWith('records[].'));
   if(detail.length&&(rows.some(row=>row.length!==4)||rows.length>new Set(detail.map(f=>f.row)).size))
    throw Error('明细需要每行 4 列，记录数不能超过已识别的可填写行数。');
   for(const f of p.fields){
    const v=profileVal(f,rows);
    if(f.key&&v&&!p.edits[f.id]?.trim()&&!draft(i).pics[f.id])additions.push([p,f.id,v])
   }
  }
  if(!additions.length)return info('没有待补的空项。可直接修改草稿或生成副本。');
  for(const [p,id,v]of additions)p.edits[id]=v;
  drawing=false;dirty();panel();
  info('已补入 '+additions.length+' 项，全文草稿共 '+amount()+' 项。核对后生成副本。')
 }catch(e){info(e.message,true)}finally{busy()}
}
async function comparePage(){
 if(!out||!$('loading').hidden)return;
 busy('正在重新读取本页副本…');
 try{
  const r=await call({pdf:out.pdf,page:pg});
  $('originalShot').src='data:image/png;base64,'+page().image;
  $('resultShot').src='data:image/png;base64,'+r.image;
  $('compareTitle').textContent='第 '+(pg+1)+' 页  /  '+count+'　·　本页写入 '+out.writes.filter(w=>w.page===pg).length+' 项';
  $('compareZoom').value=100;$('comparison').style.width='100%';$('compareBox').showModal();
  $('compareScroll').scrollTo(0,0)
 }catch(e){info(e.message,true)}finally{busy()}
}
// The browser only decodes the picture. PDFKit receives a headerless top-down RGB8 raster on a white
// background, never a file name, path or URL. Size is capped here and checked again by the native side.
async function readPicture(file){
 const head=new Uint8Array(await file.slice(0,8).arrayBuffer());
 const png=head[0]===0x89&&head[1]===0x50&&head[2]===0x4e&&head[3]===0x47,jpeg=head[0]===0xff&&head[1]===0xd8&&head[2]===0xff;
 if(!png&&!jpeg)throw Error('仅支持 PNG 或 JPEG 图片');
 if(!file.size||file.size>20*1024*1024)throw Error('图片应不超过 20 MB');
 let bmp;try{bmp=await createImageBitmap(file)}catch{throw Error('图片无法解码')}
 const k=Math.min(1,LIMIT_SIDE/Math.max(bmp.width,bmp.height));
 const width=Math.max(1,Math.round(bmp.width*k)),height=Math.max(1,Math.round(bmp.height*k));
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const g=canvas.getContext('2d',{willReadFrequently:true});g.fillStyle='#fff';g.fillRect(0,0,width,height);g.drawImage(bmp,0,0,width,height);
 const small=Math.min(1,160/Math.max(width,height)),t=document.createElement('canvas');t.width=Math.max(1,Math.round(width*small));t.height=Math.max(1,Math.round(height*small));
 t.getContext('2d').drawImage(canvas,0,0,t.width,t.height);bmp.close?.();
 const px=g.getImageData(0,0,width,height).data,rgb=new Uint8Array(width*height*3);
 for(let i=0,j=0;i<px.length;i+=4){rgb[j++]=px[i];rgb[j++]=px[i+1];rgb[j++]=px[i+2]}
 let text='';for(let i=0;i<rgb.length;i+=0x8000)text+=String.fromCharCode.apply(null,rgb.subarray(i,i+0x8000));
 return {name:file.name,width,height,rgb:btoa(text),thumb:t.toDataURL('image/jpeg',.85)}
}
async function load(file,key="",start=0){
 if(!file.size||file.size>50*1024*1024)return info('请选择 50 MB 以内的非空 PDF',true);
 if(pdf&&(amount()||unconfirmed()||[...cache.values()].some(p=>p.manual.length))&&!confirm('更换文件将清除当前草稿和副本，继续吗？'))return;
 busy('正在读取控件、文字与页面图形…');
 try{
  const bytes=await readPDF(file);
  const p=await call({pdf:bytes,page:start});
  if(currentDemo==='tour'&&previousData){({profile,records,sample}=previousData);previousData=null}
  if(key==='tour'){
   previousData={profile,records,sample};profile=defaults();sample=true;
   records='纸张,2,12.30,24.60\n墨水,1,37.00,37.00';
  }
  currentDemo=key;
  if(document.body.dataset.import==='yes')history.replaceState(null,'',location.pathname+(key?'#'+key+(start?'/'+(start+1):''):''));
  $('filename').dataset.source=key;

  if(sample&&p.system)for(const k of Object.keys(p.system))profile['system.'+k]=p.system[k];pdf=bytes;hash=p.sourceHash;fileName=file.name;count=p.pageCount;cache=new Map();drafts.clear();out=null;
  summaryResult=null;
  pg=start;tab='edit';zoom=100;
  $('empty').hidden=true;$('desk').hidden=false;$('filename').textContent=fileName;$('filename').title=fileName;
  $('pageNo').max=count;$('pages').textContent='/ '+count;install(p);display();
  // Let the actual page take the first available worker slot, even during a gallery transition.
  const documentCache=cache;
  probeDocument(bytes,r=>{
   if(cache===documentCache){summaryResult=r;renderProbe();if(tab==='inspect')panel()}
  })
 }catch(e){info(e.message,true)}finally{busy()}
}
function install(p){p.manual=[];p.edits={};cache.set(p.page,p)}
async function go(i){
 $('pageNo').value=pg+1;if(i===pg||i<0||i>=count||!Number.isInteger(i))return;
 busy('正在识别第 '+(i+1)+' 页…');
 try{
   if(!cache.get(i)?.image){
    const p=await call({pdf,page:i});if(!cache.has(i))install(p);else Object.assign(cache.get(i),p)
   }
   pg=i;if(currentDemo&&document.body.dataset.import==='yes')history.replaceState(null,'','#'+currentDemo+'/'+(pg+1));display()
 }catch(e){info(e.message,true)}finally{busy()}
}
function display(){
 renderProbe();
 const p=page();$('pageNo').value=pg+1;$('prev').disabled=pg===0;$('next').disabled=pg+1===count;
 selected='';layer='fields';drawing=false;tab=currentDemo==='tour'?'guide':currentDemo==='demo8'?'area':'edit';demoTabs();
 for(const [i,v]of cache)if(currentDemo!=='tour'&&Math.abs(pg-i)>1){delete v.image;delete v.raw;delete v.grid}
 $('viewport').scrollTop=0;$('viewport').scrollLeft=0;scale(zoom);panel();view('draft');actions();
 if(currentDemo==='tour')return info(out?'已生成副本，可查看原件与副本对照。':amount()?'草稿共 '+amount()+' 项。修改后需重新生成副本。':'点蓝框可编辑，也可一键带入示例和本机信息。');
 info(p.blocked||(tab==='area'?'点左侧框查看定位依据，选择「编辑此项」可修改。':'蓝框支持资料匹配，点选框或输入框可修改。只写入有内容的位置。'),!!p.blocked);
}
let mode='draft';
function view(m){
 mode=m;if(m!=='draft')drawing=false;
 for(const id of ['orig','draft','result'])$(id).classList.toggle('on',id===m);
 $('layer').value=m==='draft'?layer:'none';const image=m==='result'?out?.shown:page().image;
 $('paper').onload=marks;$('paper').src='data:image/png;base64,'+image;marks()
}
function scale(n){zoom=Math.max(60,Math.min(300,n));$('zoom').textContent=zoom+'%';$('sheet').style.width=zoom+'%';marks()}
function pos(b){
 const [,,w,h]=page().raw.bounds;
 return 'left:'+100*b[0]/w+'%;top:'+100*(h-b[3])/h+'%;width:'+100*(b[2]-b[0])/w+'%;height:'+100*(b[3]-b[1])/h+'%'
}
function marks(){
 const p=page(),el=$('overlay');if(!p||!p.raw)return;el.replaceChildren();el.classList.toggle('draw',drawing);
 if($('draw'))$('draw').classList.toggle('on',drawing);
 if(mode!=='draft'||layer==='none')return;
 const mark=(b,cl,tip)=>{let e=document.createElement('div');e.className='mark '+cl;e.style.cssText=pos(b);e.title=tip;el.append(e);return e};
 if(layer==='regions'){
  for(const x of p.regions?.regions||[])mark(x.rect,'evidence reg-'+x.type,x.label+' · '+x.basis+' · '+x.rect.map(Math.round).join(' / ')).dataset.region=x.type;
  return
 }
 if(layer!=='fields'){
  const arr=layer==='grid'?p.grid:p.raw[layer]||[];
  for(const [i,x] of arr.slice(0,6000).entries()){
   let rect=x.rect;if(layer==='segments'){let [[a,b],[c,d]]=x;rect=[Math.min(a,c),Math.min(b,d),Math.max(a,c),Math.max(b,d)]}
   if(rect)mark(rect,'evidence',(x.text||x.name||x.kind||layer+' '+(i+1))+' · '+rect.map(Math.round).join(' / '));
  }return
 }
 const d=draft(pg),fontPx=pt=>Math.max(8,$('sheet').clientWidth*pt/p.raw.bounds[2])+'px';
 for(const x of p.targets)mark(x.rect,'lock',x.label);
 if(tab==='area'){
  const f=areaFields(p).find(x=>x.id===selected),a=f&&areaInfo(f);
  if(a?.[4])mark(a[4],'areaSource',a[3])
 }
 for(const c of controls(p)){
  const s=change(c);
  const e=mark(c.rect,'ctl '+(s?s.confirmed?'done':'pend':'')+(selected===c.id?' active':''),c.label+' · '+kindName[c.control]+' · 原值 '+originalText(c)+(s?' → '+afterText(c,s)+(s.confirmed?'（已确认）':'（待确认）'):''));
  e.textContent=markText(c,s);e.dataset.id=c.id;e.style.fontSize=fontPx(c.control==='check'?16:11);
  e.onclick=()=>{if(drawing)return;if(tab==='area')return pickArea(c.id);selected=c.id;tab='edit';panel();const input=$('c'+c.id);input.focus({preventScroll:true});input.scrollIntoView({block:'nearest'})}
 }
 for(const f of all(p)){
  if(f.method==='glyphBox'){
   const on=!!d.ticks[f.id];
   const e=mark(f.rect,'ctl '+(on?'done':'')+(selected===f.id?' active':''),title(f)+' · 方框字形（页面文字，不是控件）'+(on?' · 已确认打勾':' · 点击后在右侧确认'));
   e.textContent=on?'✓':'';e.dataset.id=f.id;e.style.fontSize=fontPx(12);
   e.onclick=()=>{if(drawing)return;if(tab==='area')return pickArea(f.id);selected=f.id;tab='edit';panel();const t=$('t'+f.id);if(t){t.focus({preventScroll:true});t.scrollIntoView({block:'nearest'})}};
   continue
  }
  const v=p.edits[f.id]||'',pic=d.pics[f.id],eff=effective(p,f);
  const e=mark(f.rect,(v||pic?'done':f.key?'':'review')+(selected===f.id?' active':''),title(f)+' · '+label[f.method]+(pic?' · 图片 '+pic.width+'×'+pic.height:''));
  e.dataset.id=f.id;e.style.fontSize=fontPx(f.method==='widget'?11:eff.size);
  if(pic){e.classList.add('pic');e.style.backgroundImage='url('+pic.thumb+')'}
  else e.textContent=v;
  if(v&&f.method!=='widget'){
   e.style.color=eff.color;e.style.justifyContent=({center:'center',right:'flex-end',left:'flex-start'})[eff.align];e.style.fontWeight=eff.bold?700:400;e.style.fontStyle=eff.italic?'italic':'normal';e.style.textDecoration=eff.underline?'underline':'none';
   if(eff.wrap){e.style.whiteSpace='normal';e.style.lineHeight='1.3';e.style.textAlign=eff.align}
  }
  e.onclick=()=>{if(drawing)return;if(justDragged){justDragged=false;return}if(tab==='area')return pickArea(f.id);selected=f.id;tab='edit';panel();const input=$('v'+f.id);input.focus({preventScroll:true});input.scrollIntoView({block:'nearest'})};
  if(f.method==='manual')movable(e,f)
 }
}
// P055: only user-drawn manual frames are movable. Native and detected frames keep the rectangle PDFium analysis gave them.
let justDragged=false,moving=false;
const HANDLES=['nw','n','ne','e','se','s','sw','w'];
function movable(e,f){
 e.classList.add('movable');e.dataset.manual='1';
 if(selected===f.id)for(const h of HANDLES){const d=document.createElement('i');d.className='handle h-'+h;d.dataset.h=h;d.onpointerdown=ev=>frameGesture(ev,f,e,h);e.append(d)}
 e.onpointerdown=ev=>{if(ev.target===e)frameGesture(ev,f,e,'')}
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function contentOf(p,f){
 const d=draft(p.page),edits={},styles={},text=(p.edits[f.id]||'').trim(),pic=d.pics[f.id];
 if(pic)edits[f.id]={kind:'image',width:pic.width,height:pic.height,rgb:pic.rgb};
 else if(text){edits[f.id]=text;if(d.styles[f.id])styles[f.id]=d.styles[f.id]}
 return {edits,styles}
}
function overlapReason(p,f,b){
 const hit=x=>b[0]<x.rect[2]&&b[2]>x.rect[0]&&b[1]<x.rect[3]&&b[3]>x.rect[1];
 if(b[0]<0||b[1]<0||b[2]>p.raw.bounds[2]||b[3]>p.raw.bounds[3])return '超出页面范围';
 if(b[2]-b[0]<12||b[3]-b[1]<10)return '补填框小于最小尺寸（12×10 pt）';
 if(p.targets.some(hit))return '与保护区重叠';
 if(p.raw.widgets.some(hit)||controls(p).some(hit))return '与原生控件重叠';
 if(p.manual.some(m=>m.id!==f.id&&hit(m)))return '与其他补填框重叠';
 if(p.fields.some(x=>(p.edits[x.id]||draft(p.page).pics[x.id])&&hit(x)))return '与已填写位置重叠';
 return ''
}
function frameGesture(ev,f,e,hd){
 if(drawing||moving||ev.button!==0||pick)return;
 ev.preventDefault();ev.stopPropagation();
 const startPg=pg,p=page(),ov=$('overlay'),start=f.rect.slice(),[,,W,H]=p.raw.bounds,sx=ev.clientX,sy=ev.clientY;
 const target=ev.currentTarget;target.setPointerCapture(ev.pointerId);selected=f.id;
 let moved=false,cur=start.slice();
 const calc=c=>{
  const r=ov.getBoundingClientRect(),dx=(c.clientX-sx)*W/r.width,dy=-(c.clientY-sy)*H/r.height;let [l,b,rr,t]=start;
  if(!hd){const w=rr-l,h=t-b;l=clamp(l+dx,0,W-w);b=clamp(b+dy,0,H-h);rr=l+w;t=b+h}
  else{
   if(hd.includes('w'))l=clamp(l+dx,0,rr-12);if(hd.includes('e'))rr=clamp(rr+dx,l+12,W);
   if(hd.includes('s'))b=clamp(b+dy,0,t-10);if(hd.includes('n'))t=clamp(t+dy,b+10,H)
  }
  return [l,b,rr,t]
 };
 target.onpointermove=c=>{
  if(!moved&&Math.hypot(c.clientX-sx,c.clientY-sy)<3)return;
  moved=true;cur=calc(c);e.style.cssText=pos(cur)+';font-size:'+e.style.fontSize
 };
 target.onpointercancel=()=>{moved=false;f.rect=start;marks()};
 target.onpointerup=async c=>{
  target.onpointermove=target.onpointerup=target.onpointercancel=null;
  if(!moved){return}
  justDragged=true;setTimeout(()=>{justDragged=false},0);
  cur=calc(c);const next=cur.map(v=>Math.round(v*100)/100);
  if(next.every((v,i)=>Math.abs(v-start[i])<.05)){marks();return}
  const local=overlapReason(p,f,next);
  if(local){f.rect=start;if(pg===startPg)marks();return info('已还原：'+local+'。',true)}
  moving=true;busy('正在由 C++ 重新校验补填框位置、占用与容量…');
  try{
   f.rect=next;
   const {edits,styles}=contentOf(p,f);
   const plan={page:startPg,edits,manual:p.manual.map(({id,rect})=>({id,rect}))};if(Object.keys(styles).length)plan.styles=styles;
   const r=await call({pdf,sourceHash:hash,page:startPg,plans:[plan],style,dryRun:true});
   if(!r.ok)throw Error('校验未通过');
   dirty();info('补填框已'+(hd?'调整大小':'移动')+'：'+next.map(Math.round).join(' / ')+' pt。旧副本已失效，请重新生成。')
  }catch(err){f.rect=start;if(pg===startPg)marks();info('已还原：'+err.message,true)}
  finally{moving=false;busy()}
 }
}

function actions(){
 const n=amount();$('preview').disabled=!n;$('preview').textContent=n?'生成并验证 · '+n+' 项':'生成并验证副本';
 $('download').disabled=!out;$('result').disabled=!out;$('compare').disabled=!out;if(currentDemo==='tour')demoTabs()
}
// Live validation: re-render only the v4 cards in place, so focus, caret and drafts in the panel are untouched.
function refreshV4(){
 const box=$('v4box'),p=page();if(!box||!p)return;
 const open=[...box.querySelectorAll('details')].map(d=>d.open);
 box.innerHTML=v4Inner(p);
 box.querySelectorAll('details').forEach((d,i)=>{if(i<open.length)d.open=open[i]})
}
function dirty(){
 out=null;layer='fields';if(mode!=='draft')view('draft');else {marks();$('layer').value='fields'}actions();refreshV4();
 const wait=unconfirmed();
 info('全文件草稿 '+amount()+' 项。生成副本后可核对最终排版。'+(wait?'另有 '+wait+' 个控件改动尚未确认，不会写入。':''),!!wait)
}
// A split birthday field takes day / month / year from the one stored date. A date that does not exist (or lies in the future) fills nothing.
const birthdayParts=raw=>{
 const m=String(raw||'').trim().match(/^(\d{4})[-\/.年](\d{1,2})[-\/.月](\d{1,2})日?$/);if(!m)return null;
 const y=+m[1],mo=+m[2],d=+m[3],t=new Date(Date.UTC(y,mo-1,d));
 if(y<1900||t.getUTCFullYear()!==y||t.getUTCMonth()!==mo-1||t.getUTCDate()!==d||t.getTime()>Date.now())return null;
 return {year:String(y),month:String(mo).padStart(2,'0'),day:String(d).padStart(2,'0')};
};
const profileVal=(f,rows)=>{
 if(!f.key)return '';
 const seg=f.key.match(/^person\.birthday\.(day|month|year)$/);
 if(seg){const b=birthdayParts(profile['person.birthday']);return b?b[seg[1]]:''}
 if(f.key.startsWith('records[].'))return rows[f.row-1]?.[['item','qty','price','amount'].indexOf(f.key.slice(10))]||'';
 return String(profile[f.key]||'')
};
window.pdfkitProfile={birthdayParts,profileVal,set:(k,v)=>{profile[k]=v},get:k=>profile[k]};
function auto(){
 const p=page(),rows=records.split(/\r?\n/).filter(s=>s.trim()).map(s=>s.split(/[,，\t]/).map(x=>x.trim()));
 const rowIds=p.fields.filter(f=>f.key.startsWith('records[].')).map(f=>f.row);
 if(rowIds.length&&rows.some(r=>r.length!==4))return info('每行需要品名、数量、单价、金额 4 列，用逗号分隔。',true);
 if(rowIds.length&&Math.min(...rowIds)===1&&count===1&&rows.length>Math.max(...rowIds))return info('资料有 '+rows.length+' 条，当前页只定位到 '+Math.max(...rowIds)+' 行。请减少记录后再填。',true);
 let n=0;
 for(const f of p.fields){
  const v=profileVal(f,rows);
  if(v&&!p.edits[f.id]?.trim()&&!draft().pics[f.id]){p.edits[f.id]=v;n++}
 }
 drawing=false;tab='edit';panel();dirty();info(n?'自动带入 '+n+' 格，保留已有输入。请逐项核对'+(count>1?'，翻页后可继续填写。':'。'):'没有新增内容。请核对填写资料，紫框可点「选资料」，已有输入会保留。')
}
function ctlCard(c){
 const s=draft().ctl[c.id],ch=change(c);let input;
 if(c.control==='check')input='<select id="c'+c.id+'" aria-label="'+esc(c.label)+'"><option value="">保持不变</option><option value="'+!c.expected+'"'+(s&&s.value===!c.expected?' selected':'')+'>改为'+(c.expected?'未勾选':'已勾选')+'</option></select>';
 else if(c.control==='combo')input='<select id="c'+c.id+'" aria-label="'+esc(c.label)+'"><option value="">保持不变</option>'+c.options.filter(o=>o.index!==c.expected).map(o=>'<option value="'+o.index+'"'+(s&&s.value===o.index?' selected':'')+'>'+(o.index+1)+'. '+esc(o.label)+'</option>').join('')+'</select>';
 else input='<input id="c'+c.id+'" maxlength="256" autocomplete="off" aria-label="'+esc(c.label)+'" placeholder="输入新内容替换原值" value="'+esc(s&&s.value!==undefined?s.value:'')+'">';
 return '<div class="entry ctl-entry" id="e'+c.id+'"><div><strong>'+esc(c.label)+'</strong><small>'+kindName[c.control]+'</small></div><p class="was">原值：'+esc(originalText(c))+(c.control==='combo'?'（下拉项显示文字；提交值在写入后读回）':'')+'</p>'+input+
  '<label class="confirm"><input type="checkbox" id="k'+c.id+'">我已核对原值，确认写入此项修改</label><div><small class="state"></small><button data-clear="'+c.id+'">清除</button></div></div>'
}
function syncCtl(c){
 const ch=change(c),card=$('e'+c.id),ok=$('k'+c.id);
 ok.disabled=!ch;ok.checked=!!(ch&&ch.confirmed);
 card.classList.toggle('ready',!!(ch&&ch.confirmed));card.classList.toggle('wait',!!(ch&&!ch.confirmed));
 card.querySelector('.state').textContent=ch?(ch.confirmed?'已确认，将写入：'+afterText(c,ch):'待确认：'+afterText(c,ch)+'。勾选确认后才会写入'):'未选择改动，保持原值'
}
function wireControl(c){
 const input=$('c'+c.id),ok=$('k'+c.id);syncCtl(c);
 const read=()=>{
  if(c.control==='replace')return input.value;
  return input.value===''?undefined:c.control==='check'?input.value==='true':Number(input.value)
 };
 // Editing a choice always withdraws the confirmation, so the user confirms the final value.
 input.oninput=input.onchange=()=>{draft().ctl[c.id]={value:read(),confirmed:false};syncCtl(c);dirty()};
 ok.onchange=()=>{const s=draft().ctl[c.id];if(s&&change(c))s.confirmed=ok.checked;syncCtl(c);dirty()};
 input.onfocus=()=>{selected=c.id;drawing=false;layer='fields';if(mode!=='draft')view('draft');else marks();
  document.querySelectorAll('.entry.hot').forEach(v=>v.classList.remove('hot'));$('e'+c.id).classList.add('hot');
  info(kindName[c.control]+' · 原值 '+originalText(c)+' · 需手动确认后才写入')};
 $('e'+c.id).querySelector('[data-clear]').onclick=()=>{delete draft().ctl[c.id];input.value='';syncCtl(c);dirty()}
}
const cellFlag=[['wrap','自动换行'],['bold','粗体'],['italic','斜体'],['underline','下划线'],['fit','缩小适配']];
function wireCell(p,f,input){
 const head=input.parentNode.firstElementChild,d=()=>draft(),extra=document.createElement('div');extra.className='extra';input.after(extra);
 const tri=(k,text)=>{
  const cur=d().styles[f.id]?.[k];
  return '<label>'+text+'<select data-k="'+k+'"><option value="">沿用</option><option value="1"'+(cur===true?' selected':'')+'>开</option><option value="0"'+(cur===false?' selected':'')+'>关</option></select></label>'
 };
 const st=d().styles[f.id]||{};
 const styleBox=document.createElement('div');styleBox.className='cellstyle';styleBox.hidden=true;
 styleBox.innerHTML='<div class="form">'+
  '<label>字号<select data-k="size"><option value="">沿用</option>'+[8,9,10,11,12,14,16,18,20,22,24].map(n=>'<option '+(st.size===n?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'+
  '<label>对齐<select data-k="align"><option value="">沿用</option>'+[['left','左'],['center','中'],['right','右']].map(([v,t])=>'<option value="'+v+'"'+(st.align===v?' selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
  cellFlag.map(([k,t])=>tri(k,t)).join('')+
  '<label>单独颜色<input type="checkbox" data-k="own"'+(st.color?' checked':'')+'><input type="color" data-k="color" value="'+(st.color||style.color)+'"'+(st.color?'':' disabled')+'></label></div><div class="row"><button data-k="reset">恢复沿用全局</button></div>';
 const refresh=()=>{btn.textContent=d().styles[f.id]?'样式 ●':'样式'};
 const write=(k,v)=>{
  const m=d().styles,o={...(m[f.id]||{})};
  if(v===undefined)delete o[k];else o[k]=v;
  if(Object.keys(o).length)m[f.id]=o;else delete m[f.id];refresh();dirty()
 };
 const btn=document.createElement('button');btn.title='只对这一格覆盖字号、颜色、对齐、换行等样式';head.append(btn);refresh();
 btn.onclick=()=>{styleBox.hidden=!styleBox.hidden};
 styleBox.addEventListener('change',e=>{
  const t=e.target,k=t.dataset.k;if(!k)return;
  if(k==='size')write(k,t.value?+t.value:undefined);
  else if(k==='align')write(k,t.value||undefined);
  else if(k==='own'){const c=styleBox.querySelector('[data-k=color]');c.disabled=!t.checked;write('color',t.checked?c.value:undefined)}
  else if(k==='color')write(k,t.value);
  else if(k!=='reset')write(k,t.value===''?undefined:t.value==='1')
 });
 styleBox.querySelector('[data-k=reset]').onclick=()=>{delete d().styles[f.id];styleBox.querySelectorAll('select').forEach(s=>s.value='');const o=styleBox.querySelector('[data-k=own]');o.checked=false;styleBox.querySelector('[data-k=color]').disabled=true;refresh();dirty()};
 extra.append(styleBox);
 if(f.key)return;
 // Pictures are only offered where no source key is bound: blank frames and manual frames.
 const pic=d().pics[f.id],pickBtn=document.createElement('button'),file=document.createElement('input');
 file.type='file';file.hidden=true;file.accept='image/png,image/jpeg';pickBtn.textContent=pic?'换图片':'图片';pickBtn.title='从本机选择 PNG 或 JPEG，等比嵌入此框';head.append(pickBtn);
 pickBtn.onclick=()=>file.click();
 file.onchange=async()=>{
  const chosen=file.files[0];file.value='';if(!chosen)return;
  if((p.edits[f.id]||'').trim())return info('该位置已有文字，请先清空文字再插图。',true);
  busy('正在读取图片并转换为 RGB…');
  try{
   const r=await readPicture(chosen),old=d().pics[f.id];
   if(pixelsUsed()-(old?old.width*old.height:0)+r.width*r.height>LIMIT_PIXELS)throw Error('各页图片累计超过 600 万像素，请移除其他图片或选择较小的图');
   d().pics[f.id]=r;panel();dirty()
  }catch(e){info(e.message,true)}finally{busy()}
 };
 extra.append(file);
 if(pic){
  const row=document.createElement('div');row.className='picrow';
  const img=document.createElement('img');img.src=pic.thumb;img.alt='所选图片预览';
  const text=document.createElement('span');text.textContent=pic.name+' · '+pic.width+'×'+pic.height+' · 白底 RGB，等比嵌入';
  const rm=document.createElement('button');rm.textContent='移除图片';rm.onclick=()=>{delete d().pics[f.id];panel();dirty()};
  row.append(img,text,rm);extra.append(row)
 }
}
// A010 / A023 / P017 views. Everything below is read from the C++ result; nothing here is a verdict about pages that were not analysed.
const stateText={missing:'缺失',filled:'已填',optional:'非必填',unreadable:'无法读取',unsupported:'暂不校验',notApplicable:'不适用'};
const actionText={submit:'提交表单动作',reset:'重置表单动作',other:'其他动作',unknown:'动作无法确定',none:'无动作'};
const pageText={pureText:'纯文字页',scan:'扫描页',scanWithTextLayer:'扫描页（含不可见文字层）',scanMixed:'扫描候选 + 可见文字',textOverImage:'整页底图上叠文字',mixed:'图文混排页',pictureOnly:'仅图片页',decorativeOnly:'仅装饰小图',blank:'空白页'};
function liveItems(p){
 const v=p.validation;if(!v)return [];
 return v.items.map(it=>{
  const f=p.fields.find(x=>x.widgetIndex===it.widgetIndex),c=controls(p).find(x=>x.widgetIndex===it.widgetIndex);
  let touched=null;
  if(f&&(p.edits[f.id]||'').trim())touched=true;
  if(c){const s=confirmedChange(c,p.page);if(s)touched=c.control==='check'?s.value===true:true}
  if(touched===null||['unreadable','unsupported','notApplicable'].includes(it.state))return it;
  return {...it,before:it.state,edited:true,state:it.required===false?'optional':touched?'filled':'missing'}
 })
}
function missingTotal(){
 let n=0,pages=0;for(const [,p] of cache){if(!p.validation)continue;pages++;n+=liveItems(p).filter(i=>i.required===true&&i.state==='missing').length}
 return {n,pages}
}
const actionRows=p=>p.raw?.widgets?.filter(w=>w.action).map(w=>({name:w.name,action:actionText[w.action.kind],types:w.action.types,notes:w.action.notes,executed:false}))||[];
function v4HTML(p){return '<div id="v4box">'+v4Inner(p)+'</div>'}
const srcName={label:'标签/禁填词',widgetFlag:'控件标志',fieldName:'域名/跨页同名',occupied:'已有内容',layout:'版面保护区',pageText:'页面文字',annotation:'批注',document:'文档状态'};
const keySrcName={label:'标签',fieldName:'备用域名回退',conflict:'标签与域名冲突',roleConflict:'角色矛盾',ambiguous:'多人同名',noHeading:'缺少角色标题',undefinedRole:'角色未定义',none:'无'};
const verdictText={embedded:'字体已嵌入',nonEmbedded:'字体未嵌入，跨设备可能字形不同',standard:'标准字体',unknown:'未知，需渲染对照'};
const tableName={complete:'完整',incomplete:'不完整',failed:'恢复失败',none:'无表格',notAttempted:'未尝试'};
function v5Inner(p){
 let html='';
 const L=p.limits||[],sum=p.limitSummary;
 if(sum)html+='<details class="v4 v5" id="v5limits" open><summary>限制来源 · '+(sum.pageLocked?'整页只读':'本页可编辑')+'，页级 '+sum.pageLimits+'，域级 '+sum.fieldLimits+'</summary>'+
  (L.length?'<table>'+L.map(l=>'<tr data-scope="'+l.scope+'"><td>'+(l.scope==='page'?'整页锁定':'域锁定')+'</td><td>'+esc(srcName[l.source]||l.source)+'</td><td>'+esc(l.rule)+(l.annotation?' · 批注 #'+l.annotation.index+'（'+l.annotation.state+'）':'')+'</td><td>'+esc(l.reason)+'</td></tr>').join('')+'</table>':'<p>没有发现限制。</p>')+
  '<p>'+esc(sum.note)+'</p><p>模型只能增加复核提示，不能放行已锁定项，也不能决定授权。</p></details>';
 const bound=(p.fields||[]).filter(f=>f.roleEvidence&&(f.roleEvidence.heading||f.bindNote||f.fallback));
 if(bound.length)html+='<details class="v4 v5" id="v5roles"><summary>角色与标签证据 · '+bound.length+' 个位置</summary><table>'+bound.map(f=>{
   const ev=f.roleEvidence,h=ev.heading;
   return '<tr data-source="'+esc(f.keySource||'')+'"><td>'+esc(f.label)+'</td><td>'+esc(f.key||'（未绑定）')+'</td><td>'+esc(keySrcName[f.keySource]||f.keySource||'')+(f.fallback?'（备用名回退）':'')+'</td><td>'+(h?esc(h.text)+' 距 '+h.distance+'pt · '+(ev.rule==='row-zone'?'并列分区':'单标题'):'无标题')+(f.bindNote?'<br><small>'+esc(f.bindNote)+'</small>':'')+'</td></tr>'}).join('')+'</table><p>左右并列标题按分区各管各的栏，不会跨区借标题；缺标题、角色矛盾或多人同名时清空键并等你确认。</p></details>';
 const t=p.logicalTables;
 if(t)html+='<details class="v4 v5" id="v5tables"><summary>逻辑表 · '+(tableName[t.status]||t.status)+(t.tables?.length?'，'+t.tables[0].rows+'×'+t.tables[0].cols+'，'+t.tables[0].cellCount+' 格':'')+'</summary><p>'+esc(t.reason)+'</p>'+
  (t.tables?.length?'<p>行 '+t.tables[0].rowList.map(r=>r.id).join('、')+'；列 '+t.tables[0].colList.map(r=>r.id).join('、')+'。唯一标识 = 页号 + 本页 ID（如 '+t.tables[0].cells[0].uid+'）。</p><table>'+t.tables[0].cells.map(c=>'<tr><td>'+c.id+'</td><td>'+(c.merged?'合并 '+c.rowIds.join('+')+' × '+c.colIds.join('+'):c.rowId+' × '+c.colId)+'</td><td>'+esc(c.text||'')+'</td></tr>').join('')+'</table>':'')+
  '<p>只读导出：不改变可写范围，也不代表任意表都能识别。<button id="exportTable">导出逻辑表 JSON</button></p></details>';
 html+='<details class="v4 v5" id="v5division"><summary>分工 · PDFium / C++ 自研 / 模型</summary><table>'+
  '<tr><td>PDFium</td><td>页面渲染、文字与线框读取、原生控件读写、保存与重新打开</td></tr>'+
  '<tr><td>C++ 自研</td><td>限制来源判定、批注读取状态、分区角色证据、逻辑表恢复、字体与外观读取、补填冲突复核；提交时在 C++ 重算</td></tr>'+
  '<tr><td>模型</td><td>本次 0 次调用。日后只能追加复核提示，不能解除锁定，不能决定授权</td></tr></table></details>';
 return html
}
const groupName={exclusive:'互斥（文字明示只选一项）',multiple:'可多选（文字明示）',unknown:'单选/多选未说明，逐项确认'};
const statusName={editable:'可编辑',needsConfirm:'需确认',protected:'受保护'};
function tickCards(p){
 const g=p.fields.filter(f=>f.method==='glyphBox');if(!g.length)return '';
 const d=draft(pg);
 return '<h3>方框字形 · 逐项确认打勾</h3><p>这些方框是页面上印出来的字形（不是表单控件）。系统不会代选：选项含义和单选、多选规则只来自版面文字；确认后只在框内画一个矢量对勾，不改任何文字。</p>'+g.map(f=>
  '<div class="entry tick-entry" id="e'+f.id+'" data-group="'+f.group+'" data-sensitive="'+!!f.sensitive+'"><div><strong>'+esc(title(f))+'</strong><small>'+(f.sensitive?'敏感项 · ':'')+esc(groupName[f.groupType]||f.groupType)+'</small></div>'+
  '<label class="confirm"><input type="checkbox" id="t'+f.id+'"'+(d.ticks[f.id]?' checked':'')+'>我已核对，确认在此框打勾</label><small class="state">'+(d.ticks[f.id]?'已确认，将画对勾':'未勾选，保持原样')+'</small></div>').join('')
}
function wireTicks(p){
 for(const f of p.fields.filter(x=>x.method==='glyphBox')){
  const box=$('t'+f.id);if(!box)continue;
  box.onchange=()=>{
   const d=draft(pg);
   if(box.checked){
    if(f.groupType==='exclusive')for(const o of p.fields)if(o.method==='glyphBox'&&o.group===f.group&&o.id!==f.id&&d.ticks[o.id]){delete d.ticks[o.id];info('该组文字明示只选一项，已取消同组其他勾选。')}
    d.ticks[f.id]=true
   }else delete d.ticks[f.id];
   panel();dirty()
  };
  box.onfocus=()=>{selected=f.id;drawing=false;layer='fields';if(mode!=='draft')view('draft');else marks()}
 }
}
const docText={plain:'普通 PDF',emptyAcroForm:'AcroForm 字典无控件',native:'原生表单',nativeLocked:'原生控件存在但不可写',mixed:'混合（原生 + 静态）',restricted:'受限',xfa:'XFA（只预览）',unknown:'探测未完成'};
const kindText={native:'原生控件页',nativeLocked:'控件均不可写',nativeUnresolved:'有控件，写入资格未查明',mixed:'混合页',static:'静态版面页',manualOnly:'无自动位置（仅手动框选）',restricted:'受限页（只读）'};
function v7Inner(p){
 const c=p.classification;let html='';
 if(c){
  const d=c.document,g=c.page,cap=c.capability,ev=d.evidence;
  html+='<details class="v4 v7" id="v7class" open><summary>文件分类 · '+esc(docText[d.type]||d.type)+(d.complete?'':'（未查完整）')+' ／ 本页：'+esc(kindText[g.kind]||g.kind)+'</summary>'+
   '<table><tr><td>文档类型</td><td>'+esc(d.label)+(d.writableKind==='confirmOnly'?'；只有需逐项确认的控件（复选框、下拉框、已有值替换），不是“不可写”':'')+(d.complete?'':'；探测未完成，不能当作“无控件”')+'</td></tr>'+
   '<tr><td>页面证据</td><td>控件 '+g.widgets+'（自动填文本域 '+g.writableWidgets+'，需确认控件 '+(g.confirmControls||0)+'，被锁 '+g.lockedWidgets+(g.unexplainedWidgets?'，未查明 '+g.unexplainedWidgets:'')+'）· 静态位置 '+g.staticFields+' · 保护区 '+g.protectedAreas+' · 载体 '+esc(p.raw.carrier)+(p.raw.formDict&&p.raw.carrier==='static'?'（有表单字典，本页无控件）':'')+'</td></tr>'+
   '<tr><td>可写能力</td><td>'+(cap.writeEntrances.length?cap.writeEntrances.map(esc).join('<br>'):'没有写入入口（只读）')+(cap.mixed?'<br>混合页：两类入口并存，静态位置避开原生控件，互不覆盖':'')+'</td></tr>'+
   '<tr><td>字典证据</td><td>表单类型 '+esc(ev.formTypeName)+' · AcroForm 字典 '+(ev.acroFormDict?'有':'无')+' · Fields '+esc(ev.fieldsEntry)+(ev.fieldsListed>0?'（'+ev.fieldsListed+' 项）':'')+' · 已查 '+ev.pagesScanned+'/'+ev.pageCount+' 页 · 控件 '+ev.controls+' · 可写候选 '+ev.writableCandidates+' · 签名 '+ev.signatures+' · '+(ev.encrypted?'已加密':'未加密')+'</td></tr></table>'+
   '<ul>'+d.reasons.concat(g.reasons).map(r=>'<li>'+esc(r)+'</li>').join('')+'</ul></details>'
 }
 const st=p.raw?.structure;
 if(st&&!st.error){
  const fs=p.fields||[],cnt=k=>fs.filter(f=>f.status===k).length,cb=st.checkboxes||{};
  const tables=(st.tables||[]).map(t=>'<tr><td>表 '+(t.index+1)+'</td><td>'+t.rows+'×'+t.cols+' 格网，'+t.cells+' 格'+(t.members?.length?'；成员列 '+t.members.map(m=>esc(m.header)).join(' / '):'；无成员表头')+(t.skippedRows?'；跳过 '+t.skippedRows+' 个自由行':'')+'</td></tr>').join('');
  html+='<details class="v4 v7" id="v7struct"><summary>解析依据 · 表格 '+(st.tableCount||0)+' · 分栏间隙 '+(st.gutters||0)+' · 签署列锁 '+(st.columnLocks||0)+' · 方框字形 '+(cb.glyphBoxes||0)+'</summary>'+
   '<table><tr><td>线条</td><td>描边 '+st.strokes+' 条 + 细填色条 '+st.thinFills+' 条 归一为 '+st.hLines+' 横 / '+st.vLines+' 竖，围出 '+st.cells+' 格</td></tr>'+tables+
   '<tr><td>已排除</td><td>分栏间隙 '+(st.gutters||0)+' 格，空表头/角格 '+(st.headerCellsRemoved||0)+' 格，行标题区空格 '+(st.titleCellsRemoved||0)+' 格（不是输入位）</td></tr>'+
   '<tr><td>已保护</td><td>签署列 '+(st.columnLocks||0)+' 处，合计/审批行 '+(st.locked-st.columnLocks-(st.rowLocks||0))+' 处，同行左侧标题或求和公式 '+(st.rowLocks||0)+' 处；括号内的长备注不当作标题'+(st.labelLocksReleased?'（据此撤回 '+st.labelLocksReleased+' 处由文字碎片造成的误锁）':'')+'</td></tr>'+
   '<tr><td>分段</td><td>日期子标签 '+(st.segments||0)+' 格，日期提示分段 '+(st.dateSegments||0)+' 格，括号分段 '+(st.parens||0)+' 处，标记格 '+(st.markers||0)+' 格</td></tr>'+
   '<tr><td>方框</td><td>字形方框 '+(cb.glyphBoxes||0)+' 个，绘制方格 '+(cb.drawnSquares||0)+' 个；与文本候选重叠而撤回 '+(st.tickOverlapRemoved||0)+' 处</td></tr>'+
   '<tr><td>字段含义</td><td>可编辑 '+cnt('editable')+' · 需确认 '+cnt('needsConfirm')+' · 受保护 '+(p.targets||[]).length+'。写入后“回读一致”只说明副本文字与输入相同；字段含义是否正确看这里的状态。</td></tr></table>'+
   ((cb.groups||[]).length?'<table><tr><td><b>方框组</b></td><td><b>选项</b></td><td><b>规则</b></td></tr>'+cb.groups.slice(0,40).map(x=>'<tr data-group-type="'+x.type+'"><td>'+esc(x.title||'（无标题）')+(x.sensitive?' · 敏感':'')+'</td><td>'+x.options.map(o=>esc(o.option)).join(' / ')+'</td><td>'+esc(x.typeNote)+'</td></tr>').join('')+'</table><p>'+esc(cb.note)+'。共 '+cb.groups.length+' 组 / '+cb.glyphBoxes+' 个，与原生控件 '+cb.nativeControls+' 个分开统计。</p>':'')+
   linkText(p)+'</details>'
 }
 html+='<details class="v4 v7" id="v7division"><summary>能力分工 · PDFium → C++ 自研 → 模型</summary><table><tr><td><b>环节</b></td><td><b>PDFium</b></td><td><b>C++ 自研</b></td><td><b>模型</b></td></tr>'+
  '<tr><td>文件分类</td><td>表单类型、控件注解、签名与加密状态</td><td>三层分离：文档类型 / 页面证据 / 可写能力；探测未完成不当作无控件</td><td>0 次，不参与</td></tr>'+
  '<tr><td>版面结构</td><td>路径对象、字符框</td><td>描边与细填色条归一，按区域多表重建，表头与行标题推出成员列</td><td>0 次，不参与</td></tr>'+
  '<tr><td>误填保护</td><td>—</td><td>繁简归一、英文姓名与中文全名分开、家庭成员/亲属/地址不套用本人、签署列与合计行锁定</td><td>0 次，只能追加复核提示</td></tr>'+
  '<tr><td>方框字形</td><td>文字层字符</td><td>方框从控件中区分、邻近选项分组、互斥/多选只认版面文字</td><td>0 次，不代选</td></tr>'+
  '<tr><td>写入回读</td><td>写入对象、保存与重开渲染</td><td>提交时重算全部判断，矢量对勾重开定位，区域外像素差为 0</td><td>0 次</td></tr></table></details>';
 return html
}
const memberSig=p=>JSON.stringify((p.raw?.structure?.memberSignatures||[]));
function linkText(p){
 const mine=memberSig(p);if(mine==='[]')return '';
 const same=[...cache].filter(([i,q])=>i!==p.page&&memberSig(q)===mine).map(([i])=>i+1);
 return same.length?'<p>跨页关联线索：第 '+same.join('、')+' 页的成员表头顺序与本页相同（证据：表头文字和顺序一致）。这只是线索，不等于同一批人；跨页内容不会自动互相填写。</p>':'<p>成员表头：'+esc(JSON.parse(mine).map(x=>x.join(' / ')).join('；'))+'。其他已分析页没有相同表头，不做跨页关联。</p>'
}
function v4Inner(p){
 let html='';
 const items=liveItems(p),req=items.filter(i=>i.required===true);
 if(items.length){
  const miss=req.filter(i=>i.state==='missing').length,m=missingTotal();
  html+='<details class="v4" open><summary>必填与多行 · 本页必填 '+req.length+'，缺失 '+miss+'</summary><table>'+items.map(i=>'<tr data-state="'+i.state+'"><td>'+esc(i.label||i.name)+'</td><td>'+(i.required===true?'必填':i.required===null?'必填未知':'')+(i.multiline===true?' 多行':'')+'</td><td class="st-'+i.state+'">'+stateText[i.state]+(i.edited?'（已改）':'')+'</td></tr>').join('')+'</table>'+
   '<p>多行属性仅作识别：原生多行排版写入未实现，仍按单行容量校验。</p>'+
   '<p>已分析 '+m.pages+' / '+count+' 页，合计缺失 '+m.n+' 项。未分析页的必填项没有检查，不代表通过。缺项不影响保存草稿副本。</p></details>'
 }
 const acts=actionRows(p).filter(a=>a.action!=='无动作');
 if(acts.length)html+='<details class="v4" open><summary>按钮动作 · '+acts.length+' 个控件带动作</summary><table>'+acts.map(a=>'<tr><td>'+esc(a.name)+'</td><td>'+esc(a.action)+'</td><td>'+esc((a.types||[]).join('、')||(a.notes||[]).join('；'))+'</td></tr>').join('')+'</table><p>只做静态识别，不执行动作、不联网、不提交；不展示地址或脚本内容。带动作的复选框不开放点击修改。</p></details>';
 if(p.regions)html+='<details class="v4"><summary>页面类型 · '+(pageText[p.regions.pageType]||p.regions.pageType)+'</summary><p>'+esc(p.regions.basis)+'。分区 '+p.regions.regions.length+' 个，可在图层中选「图像分区」。</p><p>'+esc(p.regions.scope)+'</p></details>';
 return html+v7Inner(p)+v5Inner(p)
}
function exportAnalysis(){
 const pages=[...cache].map(([i,p])=>({page:i,classification:p.classification,structure:p.raw?.structure,pageType:p.regions?.pageType,regions:p.regions?.regions,validation:liveItems(p),actions:actionRows(p)}));
 save(JSON.stringify({file:fileName,pageCount:count,analysedPages:pages.map(x=>x.page),unanalysedPages:count-pages.length,
  note:'仅覆盖已分析页；未分析页未检查。不含 URL 与脚本内容。',pages},null,2),'application/json','analysis.json')
}
function verifyHTML(){
 if(!out)return '';
 const rows=out.report.map(r=>'<tr><td>'+esc(r.label)+'</td><td>'+esc(r.kind)+'</td><td>'+esc(r.result)+'</td></tr>').join('');
 const fe=out.fontEvidence?.items||[];
 const fonts=fe.length?'<details class="v5" id="v5fonts" open><summary>字体与外观证据 · '+fe.length+' 个原生文本域</summary><table><tr><td><b>字段</b></td><td><b>写前</b></td><td><b>写后字体</b></td><td><b>结论</b></td></tr>'+fe.map(i=>'<tr data-verdict="'+i.verdict+'"><td>'+esc(i.id)+(i.hasCJK?'（含中文）':'')+'</td><td>'+(i.before.hasAP?'有外观':'无外观')+'</td><td>'+i.after.fonts.map(f=>esc(f.baseFont)+(f.embedded?' 已嵌入':f.standard?' 标准字体':' 未嵌入')).join('，')+'</td><td>'+esc(verdictText[i.verdict]||i.verdict)+'<br><small>'+esc(i.reason)+'；渲染墨点 '+i.ink.before+' → '+i.ink.after+'</small></td></tr>').join('')+'</table><p>'+esc(out.fontEvidence.crossDevice)+'</p></details>':'';
 return fonts+'<details class="verify" open><summary>保存后核验 · '+out.report.length+' 项已用 PDFium 重新打开读回</summary><table><tr><td><b>位置</b></td><td><b>类型</b></td><td><b>读回结果</b></td></tr>'+rows+'</table>'+(out.writes.some(w=>w.status&&w.status!=='editable')?'<p>其中 '+out.writes.filter(w=>w.status&&w.status!=='editable').length+' 项的字段含义仍是“需确认”：回读一致只证明副本里的文字与输入相同，不证明填对了位置。</p>':'')+'</details>'
}
// Geometry comes from the native result. Keep it independent of editor drafts and zoom.
const fmtPt=x=>Number(x.toFixed(2)).toString();
const ptRect=r=>r.map(fmtPt).join(', ');
function areaInfo(f){
 const e=f.areaEvidence||{},m=f.control?'widget':f.method;
 const chars='FPDFText_GetUnicode / FPDFText_GetCharBox',path='FPDFPageObj_GetMatrix / FPDFPath_GetPathSegment / FPDFPathSegment_GetPoint';
 const bounds={cap:'标签右端 + 165',page:'页面右端 − 8',text:'下一段文字左端 − 3',divider:'竖分隔线左端 − 3'};
 if(e.rule==='label'||e.rule==='aligned'){
  const r=e.sourceRect,y=(r[1]+r[3])/2;
  return [chars+' · '+path,'extract → readGlyphs / paths → analyse → freeAreas → context',
   (e.pairedRows?'双角色标题下有 '+e.pairedRows+' 行同名标签对齐。':'识别到带冒号的资料标签。')+
   '从标签右端 '+fmtPt(r[2])+' 加 3 起笔，纵向中心 '+fmtPt(y)+' 上下各取 9。右端取最小值，本格由「'+bounds[e.rightBy]+'」决定，边界参考值 '+fmtPt(e.boundaryX)+'。净宽须大于 30。',
   '标签字框',r]
 }
 if(e.rule==='line')return [path,'extract → paths → analyse → localBoxes → context','横线两端决定左右边界。从线高 '+fmtPt(e.sourceRect[1])+' 上移 1 到 18，得到 17 高的文字区。还需匹配左侧标签。','归一化横线',e.sourceRect];
 if(e.rule==='underline')return [chars,'extract → readGlyphs → analyse → context','合并 '+e.glyphCount+' 个连续下划线字符，至少 3 个且总宽至少 15。左右取字符范围，下边和上边分别高出字符顶端 0.7 和 16.7。','下划线字框',e.sourceRect];
 const types={
  widget:['FPDFPage_GetAnnot / FPDFAnnot_GetRect / FPDFAnnot_GetFormFieldName','extract → analyse','原生控件已经定义矩形。标签和域名辅助匹配资料，位置直接取自控件。只读、动作和已有值另行检查。'],
  grid:[path+' · '+chars,'paths → grid → pairs / detail → analyse','横竖线交点组成物理格，结合相邻标签或列标题确定目标格。合并格需要核对跨度。'],
  cell:[path+' · '+chars,'paths → localBoxes / lattice::build → structure::apply','从边线及细长填色条围出空格，结合行列标题和保护区筛选。'],
  box:[path,'paths → basic / analyse','提取页面矩形路径，以框的范围定位空白区，结合邻近标签判断用途。'],
  line:[path+' · '+chars,'paths → analyse → structure::apply','依据局部边线、相邻文字和分段标记确定范围，分段字段只占其中一段。'],
  anchor:[chars,'readGlyphs → basic → analyse','列标题决定列间分界，连续行号中心上下各取 11。没有行号时不按资料条数平分。'],
  glyphBox:[f.shape==='drawnSquare'?path:chars,'extract → structure::apply','通过方框字形或路径定位选项，结合附近文字分组。勾选需本人确认。'],
  manual:['FPDF_RenderPageBitmap · '+chars,'浏览器坐标换算 → manual → objectProbe / pixelProbe','从鼠标框选换算到 PDF 页面。预检会核对文字、其他对象、像素占用和保护区。']
 };
 const desc=types[m]||[chars,'extract → analyse','使用本地解析返回的候选矩形。'];
 const src=m==='widget'?f.rect:f.roleEvidence?.label?.rect||f.labelRect;
 return [...desc,m==='widget'?'控件矩形':'关联文字',src]
}
function areaFields(p){return [...all(p),...controls(p)]}
function pickArea(id){
 selected=id;layer='fields';tab='area';drawing=false;panel();view('draft');
 document.querySelector('#overlay .active')?.scrollIntoView({block:'nearest',inline:'nearest'})
}
function areaPanel(p,el){
 const list=areaFields(p),f=list.find(x=>x.id===selected)||list[0];
 if(!f){
  el.innerHTML='<h3>本页没有可演示的填写位置</h3><p>请在「识别依据」查看控件、文字、路径和保护区。扫描图、受限文件和缺少定位依据的空白都可能没有候选框。</p>';
  return
 }
 selected=f.id;
 const [api,chain,rule,source,rect]=areaInfo(f),r=f.rect;
 const name=f=>f.control?f.label:title(f);
 const method=f=>f.control?kindName[f.control]:label[f.method]||f.method;
 const fact=(k,v)=>'<div class="afact"><b>'+esc(k)+'</b><span>'+esc(v)+'</span></div>';
 const native=f.control||f.method==='widget';
 const cells=p.logicalTables?.tables?.reduce((n,t)=>n+t.cellCount,0)||0;
 el.innerHTML='<div class="apick"><select id="areaSelect" aria-label="选择填写位置">'+list.map((x,i)=>'<option value="'+esc(x.id)+'" '+(f.id===x.id?'selected':'')+'>'+(i+1)+'　'+esc(name(x))+' · '+esc(method(x))+'</option>').join('')+'</select></div>'+
 '<div class="ageo"><strong>'+esc(method(f))+'　'+fmtPt(r[2]-r[0])+' × '+fmtPt(r[3]-r[1])+' pt</strong><p>蓝色选框为填写区'+(rect?'，玫红线标出'+source:'')+'。可直接点左页换框。</p>'+
 '<div class="row"><button id="areaEdit">编辑此项</button><button id="areaAuto" class="primary">自动填写本页</button></div></div>'+
 '<h3>01　这个框怎么算</h3><p>'+esc(rule)+'</p>'+
 (rect?fact(source,ptRect(rect)):'')+fact('最终矩形',ptRect(r))+
 '<p class="ahint">页面左下角为原点，按左、下、右、上排列，单位 pt。显示取两位小数。</p>'+
 '<h3>02　底层调用与封装</h3>'+fact('PDFium',api)+fact('C++ 路径',chain)+
 '<p>以上为相关内部函数。'+(native?'写回走原生表单交互接口。':f.method==='glyphBox'?'确认后绘制矢量勾。':'静态文字由 fillPage / tryPlace 排版，调用 FPDFPageObj_CreateTextObj 和 FPDFPage_GenerateContent。')+'</p>'+
 (f.areaEvidence?'<p class="ahint">本页识别 '+p.fields.length+' 个填写位置。逻辑表导出'+(cells?'仅统计闭合网格，本页 '+cells+' 格。':'未恢复闭合网格。')+'文字或横线仍可单独定位。</p>':'')+
 '<h3>03　能否带入资料</h3>'+fact('字段编号',f.id)+fact('资料匹配',f.control||f.method==='glyphBox'?'逐项确认':f.key||'未绑定，请人工核对')+
 (f.section?fact('所属区域',f.section):'')+(f.bindNote?fact('核对说明',f.bindNote):'')+
 '<p>本次定位未调用模型。'+(native?'控件权限与确认状态由端侧判断。':'自动候选还会检查占用与保护范围。')+'生成副本前重新分析原页，保存后重开核验。位置成立不保证任意内容都能放下。</p>';
 $('areaSelect').onchange=e=>pickArea(e.target.value);
 $('areaEdit').onclick=()=>{tab='edit';panel();marks();document.querySelector('#overlay .active')?.click()};
 $('areaAuto').onclick=()=>{auto();pickArea(f.id)};
}
function panel(){
 const p=page(),el=$('panel'),known=p.fields.filter(f=>f.key).length,widgets=p.fields.filter(f=>f.method==='widget').length;
 $('summary').innerHTML='<strong>第 '+(pg+1)+' 页 · 识别 '+p.fields.length+' 个位置</strong><p>原生 '+widgets+'　静态 '+(p.fields.length-widgets)+'　可匹配 '+known+'　保护 '+p.targets.length+'　补填 '+p.manual.length+'　需确认控件 '+controls(p).length+'</p>';
 document.querySelectorAll('[data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===tab));
 el.scrollTop=0;
 $('tourAuto').hidden=tab!=='guide'||currentDemo!=='tour'||!!out;
 if(tab==='guide'&&currentDemo==='tour')return guide(p,el);
 if(tab==='area')return areaPanel(p,el);
 if(tab==='data'){
  el.innerHTML='<div class="tip">资料仅用于本机草稿，不会交给模型。姓名等默认使用虚构示例，系统信息和时间来自本机。会务演示使用独立资料，切出后恢复之前的资料。</div><div class="row"><button id="emptyData">清空资料</button><button id="defaults">恢复示例</button></div><h3>个人与联系人</h3><div class="form">'+Object.entries(sources).map(([k,v])=>'<label>'+v+'<input data-key="'+k+'" autocomplete="off" value="'+esc(profile[k])+'"></label>').join('')+'</div><h3>明细记录</h3><p>每行按品名、数量、单价、金额填写，用逗号分隔。明细按识别到的行号取值。</p><textarea id="rows">'+esc(records)+'</textarea><div class="row"><button id="apply" class="primary">自动填写本页空项</button></div>';
  $('emptyData').onclick=()=>{profile={};records='';sample=false;panel()};
  $('defaults').onclick=()=>{profile=defaults();if(p.system)for(const k of Object.keys(p.system))profile['system.'+k]=p.system[k];records='纸张,2,12.30,24.60\n墨水,1,37.00,37.00';sample=true;panel()};
  el.querySelectorAll('[data-key]').forEach(input=>input.oninput=()=>{profile[input.dataset.key]=input.value.trim();sample=false});
  $('rows').oninput=()=>{records=$('rows').value;sample=false};
  $('apply').disabled=!!p.blocked;$('apply').onclick=auto;return
 }
 if(tab==='inspect'){
  const r=p.raw;
  const rows=[['PDFium 原生',r.widgets.length+' 个控件 · '+r.glyphs.length+' 个字符 · '+r.shapes.length+' 个图形 · '+r.segments.length+' 条线段 · '+r.annotations.length+' 个批注'],
    ['C++ 封装','恢复 '+p.grid.length+' 个物理格，识别 '+p.fields.length+' 个可填位置，'+known+' 个有来源键。网格按相邻标签或表头配对，未匹配时保留可手填框。'],
    ['编辑方式',widgets+' 个文本域保持原生交互。静态和补填位置新增文字对象，可全局或逐格调样式，并可自动换行或等比插入图片。'+controls(p).length+' 个复选框、下拉框或已有文本值只能逐项确认后修改，不会被自动填写。未开放任意合并或拆分。'],
    ['模型能力','本次调用 0 次。'+(!r.glyphs.length?'缺少文字层。扫描图需 OCR，当前可在空白处手动补填。':'角色或版面不明时需要语义或视觉建议，当前由你确认。')],
    ['写后复核',out?'已重开检查 '+out.writes.length+' 格。写入区域外变化 0 像素。':'将复核提交页的文字、控件值及像素差。']];
  el.innerHTML='<table>'+rows.map(([k,v])=>'<tr><td>'+k+'</td><td>'+esc(v)+'</td></tr>').join('')+'</table><h3>本页证据</h3><p>左侧切换图层可查看位置。坐标单位 pt，原点在左下。</p><div class="row"><button id="export">导出本页识别 JSON</button><button id="exportAll">导出全文件分析摘要</button><button id="exportLimits">导出限制与角色证据</button></div><p>导出包含本页原始文字，请在本机妥善保管。</p>'+
   [['全文件 AcroForm 探测',summaryResult?[summaryResult]:[]],['候选位置与来源',p.fields],['原生控件（需逐项确认）',p.controls],['手动补填',p.manual],['保护与跳过',p.targets],['物理格',p.grid],['必填与多行校验',liveItems(p)],['按钮动作',actionRows(p)],['图像分区',p.regions?.regions],['控件与标志',r.widgets],['文字片段',r.runs],['字号与颜色',r.styles],['本次校验',out?.checks?.pages]].filter(x=>x[1]?.length).map(([k,v])=>'<details><summary>'+k+' · '+v.length+'</summary><pre>'+pretty(v.slice(0,120))+'</pre></details>').join('');
  // Drafts (control choices, picture bytes, cell styles) are stored outside the page, so evidence stays clean.
  $('exportAll').onclick=exportAnalysis;
  $('exportLimits').onclick=()=>save(JSON.stringify({page:pg+1,limitSummary:p.limitSummary,limits:p.limits,roleEvidence:p.fields.filter(f=>f.roleEvidence).map(f=>({id:f.id,label:f.label,key:f.key,keySource:f.keySource,bindNote:f.bindNote,fallback:f.fallback,roleEvidence:f.roleEvidence})),annotations:p.raw.annotations},null,2),'application/json','page-'+(pg+1)+'-限制与角色证据.json');
  $('export').onclick=()=>{const {image,edits,...evidence}=p;save(JSON.stringify(evidence,null,2),'application/json','page-'+(pg+1)+'-识别.json')};return
 }
 if(p.blocked){el.innerHTML='<div class="warn">'+esc(p.blocked)+'</div><p>可以切换图层或查看识别依据。其他可编辑页面的草稿会保留。</p>'+v4HTML(p);return}
 el.innerHTML='<div class="row"><button id="fill" class="primary">自动填写本页</button><button id="draw">＋ 框选补填</button></div><p>'+(sample?'默认使用示例与本机信息。':'当前使用本次会话的资料。')+'在「填写资料」中修改来源。自动填写仅补空项，不会改动复选框、下拉框、已有文本值和图片。</p>'+verifyHTML()+
 v4HTML(p)+(controls(p).length?'<h3>原生控件 · 逐项确认</h3><p>这些位置已有状态。先选择新值，再勾选「确认」才会写入，保存后会重开核对。</p>'+controls(p).map(ctlCard).join(''):'')+
 (!p.fields.length&&!controls(p).length?'<div class="tip">'+(!p.raw.glyphs.length?'没有可读文字层，未调用 OCR。':'未识别到确定的填写框。')+'点「框选补填」，在页面空白处拖出矩形后输入文字。</div>':'')+
 (p.raw.limited?'<div class="warn">页面对象较多，已限制自动分析，可继续补填。</div>':'')+
 (p.targets.some(t=>t.reasonCode)?'<div class="warn">'+[...new Set(p.targets.filter(t=>t.reasonCode).map(t=>t.label.split(' · ')[0]))].map(esc).join('、')+'。详见「识别依据」。</div>':'')+
 '<details id="styleBox"><summary>静态文字样式 · '+style.size+' pt</summary><p>应用于全文件的静态和补填文字，原生域沿用表单外观。单格可在各条目的「样式」中单独覆盖。</p><div class="row"><select id="size" aria-label="字号">'+[8,9,10,11,12,14,16,18,20,22,24].map(n=>'<option '+(n===style.size?'selected':'')+'>'+n+'</option>').join('')+'</select><input id="color" type="color" aria-label="文字颜色" value="'+style.color+'"><select id="align" aria-label="对齐">'+['left','center','right'].map((v,i)=>'<option value="'+v+'" '+(v===style.align?'selected':'')+'>'+['左对齐','居中','右对齐'][i]+'</option>').join('')+'</select></div><div class="row">'+['bold','italic','underline','fit','wrap'].map((k,i)=>'<label><input id="'+k+'" type="checkbox" '+(style[k]?'checked':'')+'>'+['粗体','斜体','下划线','缩小适配','自动换行'][i]+'</label>').join('')+'</div></details>'+
 '<div class="row"><button id="clear">清空本页草稿</button><button id="inspectBtn">查看识别依据</button></div>'+
 tickCards(p)+all(p).filter(f=>f.method!=='glyphBox').map(f=>'<div class="entry" id="e'+f.id+'"><div><strong>'+esc(title(f))+'</strong><small>'+label[f.method]+'</small>'+(f.method==='manual'?'<button data-del="'+f.id+'">移除</button>':'')+'</div><input autocomplete="off" id="v'+f.id+'" aria-label="'+esc(title(f))+'" maxlength="256"'+(draft().pics[f.id]?' disabled':'')+' placeholder="'+esc(draft().pics[f.id]?'已选图片，移除图片后可输入文字':f.key?(sources[f.key]||f.key)+' · 可自动匹配':'待确认 · 手动输入')+'" value="'+esc(p.edits[f.id])+'"></div>').join('');
 for(const c of controls(p))wireControl(c);
 $('fill').onclick=auto;$('fill').disabled=!known;
 $('inspectBtn').onclick=()=>{tab='inspect';panel()};
 $('clear').onclick=()=>{
  const d=draft(),has=filled(p).length||p.manual.length||Object.keys(d.ctl).length||Object.keys(d.pics).length||Object.keys(d.styles).length;
  if(has&&confirm('清空本页输入、控件选择、图片、单格样式和手动画框？')){p.edits={};p.manual=[];drafts.delete(pg);drawing=false;panel();dirty()}
 };
 $('draw').onclick=()=>{drawing=!drawing;layer='fields';view('draft');info(drawing?'在空白处按住鼠标拖出矩形。按 Esc 取消。':'已取消框选')};
 for(const k of Object.keys(style))$(k).onchange=()=>{style[k]=$(k).type==='checkbox'?$(k).checked:k==='size'?+$(k).value:$(k).value;el.querySelector('#styleBox summary').textContent='静态文字样式 · '+style.size+' pt';dirty()};
 el.querySelectorAll('[data-del]').forEach(btn=>btn.onclick=()=>{
  const id=btn.dataset.del,d=draft();p.manual=p.manual.filter(f=>f.id!==id);delete p.edits[id];delete d.pics[id];delete d.styles[id];panel();dirty()
 });
 wireTicks(p);
 for(const f of all(p).filter(f=>f.method!=='glyphBox')){
  const input=$('v'+f.id);
  const source=document.createElement('button');source.textContent='选资料';source.title='为这个位置手动选择一个资料值';
  input.parentNode.firstElementChild.append(source);
  if(f.method!=='widget')wireCell(p,f,input);
  source.onclick=()=>{
    const old=input.parentNode.querySelector('select');if(old){old.remove();return}
    const sel=document.createElement('select');sel.style.width='100%';sel.style.marginTop='6px';sel.ariaLabel='为此处选择资料';
    sel.add(new Option('选择资料填入此处…',''));for(const [k,t]of Object.entries(sources))if(profile[k])sel.add(new Option(t+' · '+profile[k],k));
    input.after(sel);sel.focus();sel.onchange=()=>{if(sel.value){input.value=profile[sel.value];input.oninput();input.focus()}sel.remove()}
  };
  input.onfocus=()=>{selected=f.id;drawing=false;layer='fields';if(mode!=='draft')view('draft');else marks();
   document.querySelectorAll('.entry.hot').forEach(v=>v.classList.remove('hot'));$('e'+f.id).classList.add('hot');
   $('overlay').querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
   info(label[f.method]+' · '+(f.key||'用户确认')+' · '+f.rect.map(Math.round).join(' / ')+' pt')
  };
  input.oninput=()=>{p.edits[f.id]=input.value;dirty()}
 }
}
function wireDraw(){
 const el=$('overlay');
 function point(e){const r=el.getBoundingClientRect(),[,,w,h]=page().raw.bounds;return [Math.max(0,Math.min(w,(e.clientX-r.left)*w/r.width)),Math.max(0,Math.min(h,(r.bottom-e.clientY)*h/r.height))]}
 function rect(e){const [x,y]=point(e),[a,b]=pick.xy;return [Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)]}
 el.onpointerdown=e=>{if(!drawing||pick||e.button!==0)return;e.preventDefault();el.setPointerCapture(e.pointerId);
 const box=document.createElement('div');box.className='mark pick';el.append(box);pick={xy:point(e),box}};
 el.onpointermove=e=>{if(pick)pick.box.style.cssText=pos(rect(e))};
 el.onpointerup=e=>{
  if(!pick)return;const b=rect(e),p=page();pick.box.remove();pick=null;
  if(b[2]-b[0]<12||b[3]-b[1]<10)return info('框选区域太小，请按住拖动，给文字留出足够高度。',true);
  if([...p.targets,...p.raw.widgets,...p.manual,...p.fields.filter(f=>p.edits[f.id]||draft().pics[f.id]),...controls(p)].some(f=>b[0]<f.rect[2]&&b[2]>f.rect[0]&&b[1]<f.rect[3]&&b[3]>f.rect[1]))return info('框选区域与控件、保护区或已填写位置重叠。',true);
  const f={id:'m'+pg+'_'+Date.now(),rect:b,method:'manual',label:'补填位置 '+(p.manual.length+1),key:'',page:pg};
  p.manual.push(f);drawing=false;selected=f.id;panel();dirty();$('v'+f.id).focus()
 };
 document.onkeydown=e=>{if(e.key==='Escape'&&drawing){drawing=false;pick=null;marks();info('已取消框选')}};
 el.onpointercancel=()=>{pick=null;marks()}
}
async function generate(){
 const wait=unconfirmed();
 if(wait)return info('还有 '+wait+' 个控件改动尚未确认。请在对应条目勾选「确认」，或点「清除」放弃这项改动。',true);
 const plans=[],expected={},kinds={};
 for(const [page,p] of cache){
  const d=draft(page),edits={},styles={};
  for(const [id,v] of filled(p)){edits[id]=v.trim();expected[id]=v.trim()}
  for(const c of controls(p)){
   const s=confirmedChange(c,page);if(!s)continue;
   edits[c.id]={kind:c.control,expected:c.expected,value:s.value,confirmed:true};
   expected[c.id]=c.control==='check'?(s.value?c.exportValue:'Off'):c.control==='combo'?c.options[s.value].label:s.value;
  }
  for(const [id,on] of Object.entries(d.ticks))if(on&&p.fields.some(f=>f.id===id)){edits[id]={kind:'mark',mark:'tick',confirmed:true};expected[id]='[mark]'}
  for(const [id,pic] of Object.entries(d.pics)){
   if(edits[id]!==undefined)return info('「'+title(all(p).find(f=>f.id===id)||{label:id,key:''})+'」同时有文字和图片，请保留其中一种。',true);
   edits[id]={kind:'image',width:pic.width,height:pic.height,rgb:pic.rgb};expected[id]='[image]';
  }
  for(const [id,st] of Object.entries(d.styles))if(typeof edits[id]==='string')styles[id]=st;
  if(!Object.keys(edits).length)continue;
  const plan={page,edits,manual:p.manual.filter(f=>edits[f.id]!==undefined).map(({id,rect})=>({id,rect}))};
  if(Object.keys(styles).length)plan.styles=styles;
  plans.push(plan);
 }
 if(!plans.length)return;
 busy('正在写入副本并逐页核对文字、控件状态、图片和像素…');
 try{
  const r=await call({pdf,sourceHash:hash,page:pg,plans,style});
  const images=Object.keys(expected).filter(id=>expected[id]==='[image]');
  if(!r.pdf||Object.keys(expected).length!==r.writes.length||Object.keys(expected).some(id=>expected[id]!==r.checks.reopenedText[id])||
     images.some(id=>!r.checks.images?.[id])||r.checks.pdfiumDelta.outsideChangedPixels)throw Error('副本核对失败');
  out=r;out.shown=r.image||page().image;
  out.report=r.writes.map(w=>({label:w.label,
   kind:w.method==='glyphBox'?'方框打勾':w.control?kindName[w.control]:w.imageSize?'图片':w.parts?'多行文字（'+w.lines+' 行）':'文字',
   result:w.method==='glyphBox'?'已画矢量对勾，重开后按位置找到 1 个标记':w.imageSize?'图片 '+w.imageSize.join('×')+'，位置 '+w.bounds.map(x=>Math.round(x)).join('/'):
    w.control==='combo'?'选中第 '+(w.selectedIndex+1)+' 项，显示「'+r.checks.reopenedText[w.id]+'」，提交值 '+w.submittedValue:
    w.control==='check'?(w.checked?'已勾选，导出值 '+w.exportValue:'未勾选'):r.checks.reopenedText[w.id]}));
  actions();view('result');tab=currentDemo==='tour'?'guide':'edit';panel();
  const n={control:r.writes.filter(w=>w.control).length,image:images.length,wrapped:r.writes.filter(w=>w.parts).length};
  const miss=r.validation?.missingRequired||0;
  info('验证通过 · '+plans.length+' 页写入 '+r.writes.length+' 项（控件 '+n.control+'、图片 '+n.image+'、多行文字 '+n.wrapped+'），区域外变化 0 像素。'+(miss?'提交页仍有 '+miss+' 个必填项缺失，这是草稿副本；':'')+(r.validation?.complete?'':'未分析页的必填项未检查。')+'可保存副本。')
 }catch(e){out=null;actions();view('draft');info('未保存。'+e.message,true)}finally{busy()}
}
async function showResult(){
 if(!out)return;if(out.page===pg&&out.image){out.shown=out.image;view('result');return}busy('读取已填副本…');
 try{out.shown=(await call({pdf:out.pdf,page:pg})).image;view('result')}catch(e){info(e.message,true)}finally{busy()}
}
window.openImportedPDF=boot;
if(document.body.dataset.import==='yes')boot()
})();
