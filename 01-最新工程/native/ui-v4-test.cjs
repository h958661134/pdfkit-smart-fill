'use strict';
// v0.4.0 real-browser run (Edge headless via CDP, real mouse input): A010 / A023 / P017 views and P055 drag + resize of manual frames.
// Own server on 18795, browser debugging on 18796. Skips with exit 0 when no Chromium-based browser is installed.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const browsers=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'];
const exe=process.env.PDFKIT_BROWSER||browsers.find(p=>fs.existsSync(p));
if(!exe){console.log('no browser found, UI test skipped');process.exit(0)}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const sPort=18795,bPort=18796,tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pdfkit-ui4-'));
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
  await send('Page.navigate',{url:'http://127.0.0.1:'+sPort+'/import.html#demo4'});
  await until("return !document.getElementById('desk')?false:!document.getElementById('desk').hidden&&document.querySelectorAll('#overlay .mark').length>0",'v4 demo loaded',30000);
  const shot=async name=>fs.writeFileSync(path.join(root,'native',name),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const note=(step,extra={})=>steps.push({step,...extra});
  // ---- helpers: page coordinates (pt, origin bottom-left, page 600x800) <-> client pixels
  const toClient=async(x,y)=>js(`
   const v=document.getElementById('viewport'),o=document.getElementById('overlay');
   let r=o.getBoundingClientRect(),vr=v.getBoundingClientRect();
   const cy=r.bottom-${y}/800*r.height;
   if(cy<vr.top+40||cy>vr.bottom-40){v.scrollTop+=cy-(vr.top+vr.height/2)}
   r=o.getBoundingClientRect();const cx=r.left+${x}/600*r.width;
   if(cx<vr.left+40||cx>vr.right-40){v.scrollLeft+=cx-(vr.left+vr.width/2)}
   r=o.getBoundingClientRect();return [r.left+${x}/600*r.width,r.bottom-${y}/800*r.height,r.width]`);
  const mouse=(type,x,y)=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  // drag from a client point by a client-pixel delta
  const dragPx=async(cx,cy,dx,dy)=>{
   await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:cx,y:cy});
   await mouse('mousePressed',cx,cy);
   for(let i=1;i<=6;i++)await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:cx+dx*i/6,y:cy+dy*i/6,button:'left',buttons:1});
   await mouse('mouseReleased',cx+dx,cy+dy);await sleep(150);await until("return document.getElementById('loading').hidden",'busy done');
  };
  const notice=()=>js("return document.getElementById('notice').textContent");
  const settle=()=>until("return document.getElementById('loading').hidden",'busy done');
  // read the on-screen rect of a manual frame in pt from its percentage style
  const frames=()=>js(`return [...document.querySelectorAll('#overlay .mark.movable')].map(e=>({id:e.dataset.id,
    l:parseFloat(e.style.left)*6,t:parseFloat(e.style.top)*8,w:parseFloat(e.style.width)*6,h:parseFloat(e.style.height)*8,handles:e.querySelectorAll('.handle').length,text:e.textContent}))`);
  const rect=async()=>{const f=(await frames())[0];return f&&{x0:f.l,x1:f.l+f.w,yTop:800-f.t,yBottom:800-f.t-f.h}};
  const near=(a,b,t=1.2)=>Math.abs(a-b)<=t;

  // ===== 1. A010 / A023 views on the first page
  const v4=await js("return {text:[...document.querySelectorAll('.v4')].map(x=>x.textContent).join(' '),all:[...document.querySelectorAll('.v4 summary')].map(s=>s.textContent),ctl:[...document.querySelectorAll('.ctl-entry strong')].map(x=>x.textContent)}");
  assert(v4.all.some(s=>/必填 4，缺失 4/.test(s)),JSON.stringify(v4.all));
  assert(v4.all.some(s=>/按钮动作 · 4/.test(s)),JSON.stringify(v4.all));
  assert(/提交表单动作/.test(v4.text)&&/重置表单动作/.test(v4.text)&&/其他动作/.test(v4.text));
  assert(!v4.ctl.includes('Newsletter'),'checkbox with a reset action must not be offered');
  assert(!/example\.invalid/.test(await js("return document.body.innerHTML")),'no URL in the page');
  note('A010/A023 cards: 4 required missing, 4 widgets with actions, risky checkbox not offered',{controls:v4.ctl,summaries:v4.all});
  // the misleading names are shown with their real action
  const rows=await js("return [...document.querySelectorAll('.v4 table')][1]?.textContent||''");
  assert(/Reset提交表单动作/.test(rows)&&/Submit重置表单动作/.test(rows),rows);
  // live validation: summary text, focus and draft must survive every edit
  const miss=()=>js("return document.querySelector('#v4box .v4 summary').textContent");
  const nameInput="[...document.querySelectorAll('.entry')].find(x=>x.querySelector('strong')&&x.querySelector('strong').textContent.startsWith('Name')).querySelector('input')";
  assert(/必填 4，缺失 4/.test(await miss()),await miss());
  await js(`const e=${nameInput};e.focus();e.value='Alice';e.dispatchEvent(new Event('input',{bubbles:true}))`);
  assert(/必填 4，缺失 3/.test(await miss()),'typing Name: '+await miss());
  assert.deepEqual(await js(`const e=${nameInput};return [document.activeElement===e,e.value]`),[true,'Alice'],'focus and draft kept');
  assert(/Name.*已填（已改）/.test(await js("return document.getElementById('v4box').textContent")),'row marked edited');
  await js(`const e=${nameInput};e.value='';e.dispatchEvent(new Event('input',{bubbles:true}))`);
  assert(/必填 4，缺失 4/.test(await miss()),'clearing Name: '+await miss());
  assert.equal(await js(`return document.activeElement===${nameInput}`),true,'focus kept after clearing');
  await js(`const e=${nameInput};e.value='Alice';e.dispatchEvent(new Event('input',{bubbles:true}))`);
  assert(/缺失 3/.test(await miss()));
  // native controls count only once confirmed; withdrawing the confirmation or clearing restores the missing state
  const ctl=label=>`[...document.querySelectorAll('.ctl-entry')].find(x=>x.querySelector('strong').textContent==='${label}')`;
  const setCtl=(label,v)=>js(`const e=${ctl(label)}.querySelector('select,input:not([type=checkbox])');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change',{bubbles:true}))`);
  const confirmCtl=label=>js(`${ctl(label)}.querySelector('input[type=checkbox]').click()`);
  await setCtl('Agree','true');
  assert(/缺失 3/.test(await miss()),'unconfirmed change does not count: '+await miss());
  await confirmCtl('Agree');
  assert(/缺失 2/.test(await miss()),'confirmed check: '+await miss());
  await confirmCtl('Agree');
  assert(/缺失 3/.test(await miss()),'withdrawn confirmation: '+await miss());
  await confirmCtl('Agree');await setCtl('City','1');await confirmCtl('City');
  assert(/缺失 1/.test(await miss()),'check + combo confirmed: '+await miss());
  await js(`${ctl('City')}.querySelector('[data-clear]').click()`);
  assert(/缺失 2/.test(await miss()),'cleared combo: '+await miss());
  await js(`${ctl('Agree')}.querySelector('[data-clear]').click()`);
  assert(/必填 4，缺失 3/.test(await miss()),'cleared check: '+await miss());
  assert.equal(await js(`return ${nameInput}.value`),'Alice','Name draft survived control edits');
  note('live validation: Name typed 4→3, cleared 3→4; check/combo count only when confirmed, withdraw and clear restore; focus and draft kept',{summary:await miss()});
  // leave Name filled for the later steps (3 missing)

  // ===== 2. P017 layers on pages 2-4
  const regionsOn=async page=>{
   await js("document.getElementById('pageNo').value="+page+";document.getElementById('pageNo').dispatchEvent(new Event('change',{bubbles:true}))");
   await until("return document.getElementById('pageNo').value==='"+page+"'",'page');await settle();
   await js("const l=document.getElementById('layer');l.value='regions';l.dispatchEvent(new Event('change',{bubbles:true}))");
   await until("return document.querySelectorAll('#overlay .mark[data-region]').length>0",'regions drawn');
   return js("return [...document.querySelectorAll('#overlay .mark[data-region]')].map(e=>e.dataset.region)");
  };
  const p2=await regionsOn(2),p3=await regionsOn(3),p4=await regionsOn(4);
  assert(p2.includes('picture')&&p2.includes('icon')&&p2.includes('text'),p2.join());
  assert.deepEqual(p3,['scanCandidate']);assert.deepEqual(p4,['scanCandidate']);
  await shot('ui-v4-regions.png');
  const summary=await js("document.getElementById('layer').value='fields';document.getElementById('layer').dispatchEvent(new Event('change',{bubbles:true}));return document.querySelector('.v4 summary')?.textContent||''");
  note('P017 layer: page 2 picture+icon+text, page 3 and 4 scan candidates',{p2,p3,p4,summary});

  // ===== 3. back to page 1, draw a manual frame in the free area
  await js("document.getElementById('pageNo').value=1;document.getElementById('pageNo').dispatchEvent(new Event('change',{bubbles:true}))");
  await until("return document.getElementById('pageNo').value==='1'",'page 1');await settle();
  await js("document.getElementById('draw').click()");
  const a=await toClient(80,200),b=await toClient(260,240);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:a[0],y:a[1]});await mouse('mousePressed',a[0],a[1]);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:b[0],y:b[1],button:'left',buttons:1});await mouse('mouseReleased',b[0],b[1]);
  await until("return document.querySelectorAll('#overlay .mark.movable').length===1",'frame drawn');
  await js("const e=document.querySelector('.entry input[placeholder]:not([disabled])');");
  const manualInput="[...document.querySelectorAll('.entry')].find(x=>x.querySelector('strong').textContent.startsWith('补填位置')).querySelector('input')";
  await js(`const e=${manualInput};e.value='Moved text';e.dispatchEvent(new Event('input',{bubbles:true}))`);
  let r0=await rect();assert(near(r0.x0,80,2)&&near(r0.x1,260,2)&&near(r0.yBottom,200,2)&&near(r0.yTop,240,2),JSON.stringify(r0));
  note('manual frame drawn',{rect:r0});

  // generate a copy now so we can prove later edits invalidate it
  await js("document.getElementById('preview').click()");
  await until("return document.getElementById('notice').textContent.includes('验证通过')||document.getElementById('notice').classList.contains('error')",'generation');
  const first=await notice();assert(/验证通过/.test(first)&&/个必填项缺失/.test(first),first);
  assert.equal(await js("return document.getElementById('download').disabled"),false);
  note('draft copy with missing required fields is still generated',{notice:first});
  await js("document.getElementById('draft').click()");

  // ===== 4. drag the frame (zoom 100)
  const body=async()=>{const r=await rect();return toClient((r.x0+r.x1)/2,(r.yBottom+r.yTop)/2)};
  let [cx,cy,w100]=await body();
  const k100=600/w100;
  await dragPx(cx,cy,60,-30);
  let r1=await rect();
  assert(near(r1.x0,r0.x0+60*k100,2.5)&&near(r1.yTop,r0.yTop+30*k100,2.5)&&near(r1.x1-r1.x0,180,1.5),JSON.stringify({r0,r1}));
  assert(/补填框已移动/.test(await notice()),await notice());
  assert.equal(await js("return document.getElementById('download').disabled"),true,'old output copy must be invalidated');
  note('drag at 100% moves the frame and invalidates the old copy',{before:r0,after:r1});

  // ===== 5. resize with handles: select first (click), then east handle
  await js("document.querySelector('#overlay .mark.movable').click()");
  await until("return document.querySelectorAll('#overlay .mark.movable .handle').length===8",'handles');
  const east=await js("const h=document.querySelector('#overlay .mark.movable .h-e').getBoundingClientRect();return [h.left+h.width/2,h.top+h.height/2]");
  await dragPx(east[0],east[1],40,0);
  let r2=await rect();assert(near(r2.x1,r1.x1+40*k100,2.5)&&near(r2.x0,r1.x0,1),JSON.stringify({r1,r2}));
  await until("return document.querySelectorAll('#overlay .mark.movable .handle').length===8",'handles again').catch(()=>{});
  note('east handle resizes the frame',{before:r1,after:r2});

  // ===== 6. zoom in, drag again (coordinates must follow the zoom)
  await js("document.getElementById('plus').click();document.getElementById('plus').click()");
  await sleep(300);
  [cx,cy,w100]=await body();const kz=600/w100;assert(kz<k100-0.05,'zoom changed the scale');
  await dragPx(cx,cy,-50,40);
  let r3=await rect();assert(near(r3.x0,r2.x0-50*kz,2.5)&&near(r3.yTop,r2.yTop-40*kz,2.5),JSON.stringify({r2,r3,kz}));
  note('drag after zoom keeps correct pt coordinates',{zoomScale:kz,before:r2,after:r3});
  await js("document.getElementById('minus').click();document.getElementById('minus').click()");await sleep(300);

  // ===== 7. page switch keeps frame and content
  await js("document.getElementById('next').click()");await until("return document.getElementById('pageNo').value==='2'",'p2');await settle();
  await js("document.getElementById('prev').click()");await until("return document.getElementById('pageNo').value==='1'",'p1');await settle();
  const back=await rect();assert(near(back.x0,r3.x0,.6)&&near(back.yTop,r3.yTop,.6),JSON.stringify({back,r3}));
  assert.equal((await frames())[0].text,'Moved text');
  note('page switch preserves frame rectangle and text',{rect:back});

  // ===== 8. protected area / control: dragging onto the Plain button is rolled back
  let cur=await rect();
  await toClient(250,351);const [fx,fy]=await body();const [pbx,pby]=await toClient(250,351); // Plain button rect 200..300 x 340..362
  await dragPx(fx,fy,pbx-fx,pby-fy);
  const msg=await notice();assert(/已还原/.test(msg)&&/(原生控件|保护区)/.test(msg),msg);
  const afterBlock=await rect();assert(near(afterBlock.x0,cur.x0,.6)&&near(afterBlock.yTop,cur.yTop,.6),JSON.stringify({cur,afterBlock}));
  note('drag onto a control is refused and rolled back',{notice:msg});

  // ===== 9. overlapping a second manual frame is refused
  await js("document.getElementById('draw').click()");
  const c1=await toClient(420,200),c2=await toClient(520,240);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:c1[0],y:c1[1]});await mouse('mousePressed',c1[0],c1[1]);
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:c2[0],y:c2[1],button:'left',buttons:1});await mouse('mouseReleased',c2[0],c2[1]);
  await until("return document.querySelectorAll('#overlay .mark.movable').length===2",'second frame');
  const list=await frames();const second=list.find(f=>f.text==='');assert(second,'second frame');
  const first2=list.find(f=>f.text==='Moved text');
  const sb=await js(`const e=[...document.querySelectorAll('#overlay .mark.movable')].find(x=>x.textContent==='');const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`);
  const fb=await js(`const e=[...document.querySelectorAll('#overlay .mark.movable')].find(x=>x.textContent==='Moved text');const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`);
  await dragPx(sb[0],sb[1],fb[0]-sb[0],fb[1]-sb[1]);
  const msg2=await notice();assert(/已还原/.test(msg2)&&/重叠/.test(msg2),msg2);
  note('overlap between manual frames is refused and rolled back',{notice:msg2});

  // ===== 10. capacity: shrinking the text frame below what the text needs is rolled back by C++
  await js("document.querySelectorAll('#overlay .mark.movable').forEach(e=>{if(e.textContent==='Moved text')e.click()})");
  await until("return document.querySelectorAll('#overlay .mark.movable .handle').length===8",'handles for capacity');
  const west=await js("const e=[...document.querySelectorAll('#overlay .mark.movable')].find(x=>x.querySelector('.handle'));const h=e.querySelector('.h-w').getBoundingClientRect();return [h.left+h.width/2,h.top+h.height/2]");
  const widthBefore=(await frames()).find(f=>f.text==='Moved text').w;
  await dragPx(west[0],west[1],Math.round(widthBefore/kz*0.97),0);
  const msg3=await notice();assert(/已还原/.test(msg3)&&/(放不下|容量|宽度)/.test(msg3),msg3);
  const widthAfter=(await frames()).find(f=>f.text==='Moved text').w;assert(near(widthAfter,widthBefore,.8),JSON.stringify({widthBefore,widthAfter}));
  note('content capacity re-validated by C++, shrink rolled back',{notice:msg3,widthBefore,widthAfter});

  // ===== 11. native frames are not draggable
  const native=await js("const e=[...document.querySelectorAll('#overlay .mark')].find(x=>!x.classList.contains('movable')&&!x.classList.contains('lock')&&!x.classList.contains('ctl'));return e?{cls:e.className,css:e.style.cssText}:null");
  assert(native,'a native frame exists');
  const ncen=await js(`const e=[...document.querySelectorAll('#overlay .mark')].find(x=>!x.classList.contains('movable')&&!x.classList.contains('lock')&&!x.classList.contains('ctl'));const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]`);
  await dragPx(ncen[0],ncen[1],80,40);
  const native2=await js("const e=[...document.querySelectorAll('#overlay .mark')].find(x=>!x.classList.contains('movable')&&!x.classList.contains('lock')&&!x.classList.contains('ctl'));return {cls:e.className,css:e.style.cssText}");
  assert.equal(native2.css,native.css,'native frame must not move');
  note('native/detected frames cannot be dragged',{class:native.cls});

  // ===== 12. remove the helper frame, generate, save, reopen
  await js("[...document.querySelectorAll('.entry')].filter(x=>x.querySelector('input').value==='' && x.querySelector('[data-del]')).forEach(x=>x.querySelector('[data-del]').click())");
  await until("return document.querySelectorAll('#overlay .mark.movable').length===1",'one frame');
  const finalRect=await rect();
  await js("document.getElementById('preview').click()");
  await until("return document.getElementById('notice').textContent.includes('验证通过')||document.getElementById('notice').classList.contains('error')",'final generation');
  const done=await notice();assert(/验证通过/.test(done),done);
  await js("window.__blob=null;URL.createObjectURL=b=>{window.__blob=b;return 'blob:test'};HTMLAnchorElement.prototype.click=function(){};document.getElementById('download').click()");
  const b64=await js("return await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(window.__blob)})");
  await shot('ui-v4-result.png');
  fs.writeFileSync(path.join(root,'native','ui-v4-result.pdf'),Buffer.from(b64,'base64'));
  const {processPDF}=require('../server.cjs');
  const d=await processPDF({pdf:b64,page:0});
  const run=d.raw.runs.find(x=>x.text.includes('Movedtext'));assert(run,'moved text is present in the saved copy');
  const [l,bt,rr,t]=run.rect;
  assert(l>=finalRect.x0-.5&&rr<=finalRect.x1+.5&&bt>=finalRect.yBottom-.5&&t<=finalRect.yTop+.5,JSON.stringify({run:run.rect,finalRect}));
  const nm=d.raw.widgets.find(x=>x.name==='Name');assert.equal(nm.value,'Alice');
  assert.equal(d.validation.missingRequired,3,'reopened copy still reports 3 missing required fields');
  assert.equal(problems.length,0,'browser errors: '+problems.join('; '));
  note('saved copy reopened: text sits inside the moved frame; required state matches',{runRect:run.rect,frame:finalRect,missingRequired:d.validation.missingRequired});
  fs.writeFileSync(path.join(root,'native','ui-v4-results.json'),JSON.stringify({browser:path.basename(exe),steps,browserErrors:problems.length,modelCalls:0},null,2)+'\n');
  console.log({steps:steps.length,browserErrors:problems.length});
  cleanup();
 }catch(e){console.error(e);console.error('browser problems:',problems);cleanup();process.exitCode=1}
})();
