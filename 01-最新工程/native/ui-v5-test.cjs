'use strict';
// v0.5.0 real-browser run (Edge headless via CDP, real mouse input) on import.html#demo5.
// Covers A035/P006 limit cards, P025/A026 role evidence, P033 table export, A030 font evidence after a real save,
// and P049 manual frames on a scan page (accept on white paper, refuse on a stamp) -- positive, negative and refusal paths.
// Own server on 18797, browser debugging on 18798. Skips with exit 0 when no Chromium-based browser is installed.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const browsers=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'];
const exe=process.env.PDFKIT_BROWSER||browsers.find(p=>fs.existsSync(p));
if(!exe){console.log('no browser found, UI test skipped');process.exit(0)}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const sPort=18797,bPort=18798,tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pdfkit-ui5-'));
 const server=spawn(process.execPath,['server.cjs','--silent'],{cwd:root,env:{...process.env,PDFKIT_DEMO_PORT:String(sPort)},stdio:'ignore'});
 const browser=spawn(exe,['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port='+bPort,'--user-data-dir='+path.join(tmp,'profile'),'--window-size=1500,1000','about:blank'],{stdio:'ignore'});
 const cleanup=()=>{server.kill();browser.kill();try{fs.rmSync(tmp,{recursive:true,force:true})}catch{}};
 const problems=[],steps=[];
 try{
  let targets;for(let i=0;i<60;i++){try{targets=await (await fetch('http://127.0.0.1:'+bPort+'/json')).json();if(targets.some(t=>t.type==='page'))break}catch{}await sleep(250)}
  for(let i=0;i<40;i++){try{if((await (await fetch('http://127.0.0.1:'+sPort+'/alive')).text())==='PDFKitLocal-Import')break}catch{}await sleep(250)}
  const ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail});
  let id=0;const waits=new Map();
  ws.onmessage=e=>{
   const m=JSON.parse(e.data);
   if(m.id&&waits.has(m.id)){const [ok,fail]=waits.get(m.id);waits.delete(m.id);m.error?fail(Error(m.error.message)):ok(m.result)}
   else if(m.method==='Runtime.exceptionThrown')problems.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
   else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')problems.push(m.params.args.map(a=>a.value||a.description).join(' '));
  };
  const send=(method,params={})=>new Promise((ok,fail)=>{const n=++id;waits.set(n,[ok,fail]);ws.send(JSON.stringify({id:n,method,params}))});
  const js=async(code)=>{
   const r=await send('Runtime.evaluate',{expression:'(async()=>{'+code+'})()',awaitPromise:true,returnByValue:true});
   if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;
  };
  const until=async(code,label,ms=20000)=>{const t=Date.now();for(;;){if(await js(code))return;if(Date.now()-t>ms)throw Error('timeout: '+label);await sleep(120)}};
  await send('Page.enable');await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1500,height:1000,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:'http://127.0.0.1:'+sPort+'/import.html#demo5'});
  await until("return !document.getElementById('desk')?false:!document.getElementById('desk').hidden&&document.getElementById('pages').textContent.length>0",'v5 demo loaded',30000);
  const shot=async name=>fs.writeFileSync(path.join(root,'native',name),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const note=(step,extra={})=>steps.push({step,...extra});
  const settle=()=>until("return document.getElementById('loading').hidden",'busy done');
  const notice=()=>js("return document.getElementById('notice').textContent");
  const text=sel=>js(`return [...document.querySelectorAll(${JSON.stringify(sel)})].map(x=>x.textContent).join(' | ')`);
  const goPage=async n=>{
   await js(`const i=document.getElementById('pageNo');i.value=${n};i.dispatchEvent(new Event('change',{bubbles:true}))`);
   await until(`return document.getElementById('pageNo').value==='${n}'`,'page '+n);await settle();await sleep(250);
  };
  const toClient=async(x,y)=>js(`
   const v=document.getElementById('viewport'),o=document.getElementById('overlay');
   let r=o.getBoundingClientRect(),vr=v.getBoundingClientRect();
   const cy=r.bottom-${y}/800*r.height;
   if(cy<vr.top+40||cy>vr.bottom-40){v.scrollTop+=cy-(vr.top+vr.height/2)}
   r=o.getBoundingClientRect();const cx=r.left+${x}/600*r.width;
   if(cx<vr.left+40||cx>vr.right-40){v.scrollLeft+=cx-(vr.left+vr.width/2)}
   r=o.getBoundingClientRect();return [r.left+${x}/600*r.width,r.bottom-${y}/800*r.height,r.width]`);
  const mouse=(type,x,y)=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  const drawFrame=async(x0,y0,x1,y1)=>{
   await js("document.getElementById('draw').click()");
   const a=await toClient(x0,y0),b=await toClient(x1,y1);
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:a[0],y:a[1]});await mouse('mousePressed',a[0],a[1]);
   for(let i=1;i<=5;i++)await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:a[0]+(b[0]-a[0])*i/5,y:a[1]+(b[1]-a[1])*i/5,button:'left',buttons:1});
   await mouse('mouseReleased',b[0],b[1]);
   await until("return document.querySelectorAll('#overlay .mark.movable').length>=1",'frame drawn');
  };
  const typeManual=async value=>{
   const input="[...document.querySelectorAll('.entry')].find(x=>x.querySelector('strong').textContent.startsWith('补填位置')).querySelector('input')";
   await js(`const e=${input};e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}))`);
  };
  const generate=async()=>{
   await js("document.getElementById('preview').click()");
   await until("return document.getElementById('notice').textContent.includes('验证通过')||document.getElementById('notice').classList.contains('error')",'generation',30000);
   return notice();
  };
  const grab=async(button)=>{
   await js("window.__blob=null;URL.createObjectURL=b=>{window.__blob=b;return 'blob:test'};HTMLAnchorElement.prototype.click=function(){}");
   await js(button);
   return js("return window.__blob?await window.__blob.text():null");
  };

  // ===== 1. demo5 loads; page 1: limits card, division of labour card
  assert.equal(await js("return document.getElementById('pageNo').value"),'1');
  const pages=await text('#pages');assert(/8/.test(pages),pages);
  const limits1=await text('#v5limits summary');assert(/本页可编辑，页级 0，域级 2/.test(limits1),limits1);
  const rows1=await text('#v5limits tr');
  assert(/禁填词：审批/.test(rows1)&&/readOnly/.test(rows1)&&/域锁定/.test(rows1),rows1);
  assert(/PDFium/.test(await text('#v5division'))&&/C\+\+ 自研/.test(await text('#v5division'))&&/0 次调用/.test(await text('#v5division')));
  note('page 1: field limits show source / rule / reason, page stays editable; division-of-labour card',{summary:limits1,rows:rows1});
  await shot('ui-v5-limits.png');

  // ===== 2. real write of a Chinese value into the native text field -> font evidence card
  await js("const e=[...document.querySelectorAll('.entry')][0].querySelector('input');e.value='林晓 Alice';e.dispatchEvent(new Event('input',{bubbles:true}))");
  const done=await generate();assert(/验证通过/.test(done),done);
  await until("return !!document.getElementById('v5fonts')",'font card');
  const fonts=await text('#v5fonts');
  assert(/含中文/.test(fonts)&&/SimSun/.test(fonts)&&/未嵌入/.test(fonts)&&/未实测/.test(fonts),fonts);
  const verdict=await js("return document.querySelector('#v5fonts tr[data-verdict]').dataset.verdict");assert.equal(verdict,'nonEmbedded');
  const b64=await js("window.__blob=null;URL.createObjectURL=b=>{window.__blob=b;return 'blob:test'};HTMLAnchorElement.prototype.click=function(){};document.getElementById('download').click();return await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(window.__blob)})");
  const {processPDF}=require('../server.cjs');
  const d=await processPDF({pdf:b64,page:0});
  assert.equal(d.raw.widgets.find(w=>w.name==='Name').value,'林晓 Alice');
  assert.equal(d.raw.widgets.find(w=>w.name==='Name').appearance.hasAP,true);
  note('page 1: Chinese value written, saved copy reopened; font card says non-embedded SimSun and "未实测" for second device',{verdict,reopenedValue:'林晓 Alice'});
  await shot('ui-v5-fonts.png');

  // ===== 3. page 2: annotation forbids filling, traceable; page 3: ordinary note does not lock; page 4: damaged note is unknown
  await goPage(2);
  assert(/禁填或审批限制，本页只读/.test(await text('#panel .warn')),await text('#panel'));
  const l2=await text('#v5limits tr');assert(/整页锁定/.test(l2)&&/请勿填写/.test(l2)&&/批注 #1/.test(l2),l2);
  note('page 2: whole page read-only, limit traced to annotation #1 and the word',{rows:l2});
  await goPage(3);
  assert.equal((await text('#panel .warn')),'');assert(/本页可编辑，页级 0/.test(await text('#v5limits summary')));
  assert((await js("return document.querySelectorAll('.entry').length"))>=1);
  note('page 3: an ordinary annotation does not lock the page',{summary:await text('#v5limits summary')});
  await goPage(4);
  const w4=await text('#panel .warn');assert(/批注内容无法读取/.test(w4),w4);
  assert(/unreadable/.test(await text('#v5limits tr'))&&/error/.test(await text('#v5limits tr')));
  note('page 4: damaged annotation shows as unknown and blocks writing',{warn:w4});

  // ===== 4. page 5: two columns
  await goPage(5);
  const roles=await text('#v5roles tr');
  assert(/申请人资料/.test(roles)&&/紧急联系人/.test(roles)&&/person\.name/.test(roles)&&/other\.name/.test(roles),roles);
  assert(/备用域名回退/.test(roles)&&/角色矛盾|标签与域名冲突/.test(roles),roles);
  note('page 5: same label in two columns binds to its own heading; fallback and conflict rows are listed',{rows:roles});
  await shot('ui-v5-roles.png');

  // ===== 5. page 6: logical table export, page 7: broken table
  await goPage(6);
  const t6=await text('#v5tables summary');assert(/完整，4×3，11 格/.test(t6),t6);
  const exported=await grab("document.getElementById('exportTable').click()");
  const tj=JSON.parse(exported);assert.equal(tj.protocol,'pdfkit.logical-table/1');assert.equal(tj.status,'complete');assert.equal(tj.writeScope,'unchanged');
  assert.equal(tj.tables[0].cells.filter(c=>c.merged).length,1);
  note('page 6: logical table exported as JSON (merged cell once)',{summary:t6,cells:tj.tables[0].cells.length});
  await goPage(7);
  const t7=await text('#v5tables');assert(/恢复失败/.test(t7)&&/未生成任何格子/.test(t7),t7);
  const failedExport=JSON.parse(await grab("document.getElementById('exportTable').click()"));
  assert.equal(failedExport.status,'failed');assert.equal(failedExport.tables.length,0);
  note('page 7: broken table reports the reason and exports no cell',{text:t7});

  // ===== 6. page 8: scan page, manual frames with real mouse
  await goPage(8);
  await drawFrame(60,400,300,440);await typeManual('白纸补填');
  const ok=await generate();assert(/验证通过/.test(ok),ok);
  note('page 8: frame on white scan paper accepted and saved',{notice:ok});
  await js("[...document.querySelectorAll('.entry [data-del]')].forEach(b=>b.click())");
  await until("return document.querySelectorAll('#overlay .mark.movable').length===0",'frames cleared');
  await drawFrame(460,660,520,700);await typeManual('盖章处');
  const refused=await generate();
  assert(/像素检查/.test(refused)&&/对象检查/.test(refused)&&/印章|深色/.test(refused),refused);
  assert(!/验证通过/.test(refused));
  note('page 8: frame over the stamp refused, object and pixel reasons reported apart',{notice:refused});
  await shot('ui-v5-scan.png');
  assert.equal(problems.length,0,'browser errors: '+problems.join('; '));
  fs.writeFileSync(path.join(root,'native','ui-v5-results.json'),JSON.stringify({browser:path.basename(exe),steps,browserErrors:problems.length,modelCalls:0},null,2)+'\n');
  console.log({steps:steps.length,browserErrors:problems.length});
  cleanup();
 }catch(e){console.error(e);console.error('browser problems:',problems);cleanup();process.exitCode=1}
})();
