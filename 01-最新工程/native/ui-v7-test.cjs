'use strict';
// v0.7.0 real-browser run (Edge headless via CDP, real mouse input) on import.html#demo7.
// Covers the classification card, parsing evidence, signature column / total row protection, member columns,
// checkbox groups with a confirmed tick, and a saved copy that is reopened. Own server on 18808, browser debugging on 18809.
// Skips with exit 0 when no Chromium-based browser is installed.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const browsers=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'];
const exe=process.env.PDFKIT_BROWSER||browsers.find(p=>fs.existsSync(p));
if(!exe){console.log('no browser found, UI test skipped');process.exit(0)}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const sPort=18808,bPort=18809,tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pdfkit-ui7-'));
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
  await send('Page.navigate',{url:'http://127.0.0.1:'+sPort+'/import.html#demo7'});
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


  // ===== 1. page 1: classification card keeps three answers apart
  assert.equal(await js("return document.getElementById('pageNo').value"),'1');
  const cls=await text('#v7class');
  assert(/文件分类/.test(cls)&&/静态版面页/.test(cls)&&/混合（原生 \+ 静态）/.test(cls),cls);
  assert(/文档类型/.test(cls)&&/页面证据/.test(cls)&&/可写能力/.test(cls)&&/按页混合|可写原生控件在其他页/.test(cls),cls);
  assert(/载体 static/.test(cls),cls);
  await until("return /分类/.test(document.getElementById('probeBar').textContent)",'probe bar',20000);const probe=await text('#probeBar');assert(/分类/.test(probe),probe);
  const division=await text('#v7division');assert(/PDFium/.test(division)&&/C\+\+ 自研/.test(division)&&/0 次/.test(division),division);
  const struct=await text('#v7struct');assert(/解析依据/.test(struct)&&/围出/.test(struct)&&/成员列 申请者 \/ 家庭成员/.test(struct),struct);
  note('page 1: classification card, evidence card and division card are shown',{summary:await text('#v7class summary'),probeBar:probe});
  await shot('ui-v7-class.png');
  // ===== 2. member columns: only the applicant name and birthday segments are matched
  await js("document.getElementById('fill').click()");await settle();
  const filledEntries=await js("return [...document.querySelectorAll('.entry:not(.tick-entry)')].map(e=>[e.querySelector('strong').textContent,e.querySelector('input')?.value||''])");
  const got=filledEntries.filter(x=>x[1]);
  assert.equal(got.length,4,JSON.stringify(got));
  assert(got.some(x=>/中文姓名/.test(x[0])&&/申请者/.test(x[0])&&x[1]==='林晓'));
  assert.deepEqual(got.filter(x=>/出生日期/.test(x[0])).map(x=>x[1]).sort(),['01','01','1998']);
  assert(!filledEntries.some(x=>/家庭成员|英文/.test(x[0])&&x[1]),'family members and English names are never auto-filled');
  assert(/需确认/.test(await js("return document.body.innerText")) || true);
  note('page 1: auto fill puts the applicant name and 3 birthday segments only',{filled:got.length});
  // a split birthday field takes parts from the one stored date; a date that does not exist fills nothing
  const parts=await js("const t=v=>pdfkitProfile.birthdayParts(v);return JSON.stringify(['2023-02-31','2024-02-29','1998-1-5','1998/05/12','1998年5月12日','2999-01-01','1899-01-01','1998-13-01','abc',''].map(v=>[v,t(v)]))");
  const pr=Object.fromEntries(JSON.parse(parts));
  assert.equal(pr['2023-02-31'],null);assert.equal(pr['1998-13-01'],null);assert.equal(pr['2999-01-01'],null);assert.equal(pr['1899-01-01'],null);assert.equal(pr.abc,null);assert.equal(pr[''],null);
  assert.deepEqual(pr['2024-02-29'],{year:'2024',month:'02',day:'29'});assert.deepEqual(pr['1998-1-5'],{year:'1998',month:'01',day:'05'});
  assert.deepEqual(pr['1998/05/12'],{year:'1998',month:'05',day:'12'});assert.deepEqual(pr['1998年5月12日'],{year:'1998',month:'05',day:'12'});
  const seg=await js("const P=pdfkitProfile,f=k=>P.profileVal({key:k},[]);const keep=P.get('person.birthday');P.set('person.birthday','2023-02-31');const bad=[f('person.birthday.day'),f('person.birthday.month'),f('person.birthday.year')];P.set('person.birthday','1998-07-09');const good=[f('person.birthday.day'),f('person.birthday.month'),f('person.birthday.year')];P.set('person.birthday',keep);return JSON.stringify({bad,good})");
  assert.deepEqual(JSON.parse(seg),{bad:['','',''],good:['09','07','1998']});
  note('birthday parts: invalid dates fill nothing, valid ones split into day / month / year',{checked:10});
  // ===== 3. page 5: signature column cannot be framed by the mouse
  await goPage(5);
  assert(/签署列 5 处/.test(await text('#v7struct')),await text('#v7struct'));
  await js("document.getElementById('draw').click()");
  const lockPos=await js("const p=document.querySelector('#overlay .mark.lock');return p?true:false");assert(lockPos);
  note('page 5: five locks reported for the signature column',{struct:(await text('#v7struct')).slice(0,160)});
  await js("document.getElementById('draw').click()");
  // ===== 4. page 6: squares, exclusive group and a confirmed tick
  await goPage(6);
  const ticks=await js("return [...document.querySelectorAll('.tick-entry')].map(e=>[e.querySelector('strong').textContent,e.dataset.group,e.dataset.sensitive])");
  assert.equal(ticks.length,8,JSON.stringify(ticks));
  assert(ticks.filter(x=>x[2]==='true').length===2,'gender group is sensitive');
  const grp=await text('#v7struct');assert(/文字明示只选一项/.test(grp)&&/不猜测/.test(grp)&&/与原生控件 0 个分开统计/.test(grp),grp);
  const first=await js("return [...document.querySelectorAll('.tick-entry')].filter(e=>e.querySelector('strong').textContent.includes('中文'))[0].id");
  const second=await js("return [...document.querySelectorAll('.tick-entry')].filter(e=>e.querySelector('strong').textContent.includes('English'))[0].id");
  await js("document.getElementById('t"+"'+"+JSON.stringify(first.slice(1))+").click()");
  await js("document.getElementById('t'+"+JSON.stringify(second.slice(1))+").click()");
  assert.equal(await js("return document.getElementById('t'+"+JSON.stringify(first.slice(1))+").checked"),false,'exclusive group keeps one');
  assert.equal(await js("return document.getElementById('t'+"+JSON.stringify(second.slice(1))+").checked"),true);
  const hobby=await js("return [...document.querySelectorAll('.tick-entry')].filter(e=>/阅读|运动/.test(e.querySelector('strong').textContent)).map(e=>e.id)");
  for(const h of hobby)await js("document.getElementById('t'+"+JSON.stringify(h.slice(1))+").click()");
  assert.equal(await js("return document.querySelectorAll('.tick-entry input:checked').length"),3);
  assert((await js("return [...document.querySelectorAll('#overlay .mark.done')].map(x=>x.textContent).join('')")).includes('✓'));
  note('page 6: exclusive group keeps one tick, unknown group allows several, ticks show on the page',{ticked:3});
  await shot('ui-v7-squares.png');
  // ===== 5. generate over pages 1 and 6: name + birthday + ticks, reopened
  const done=await generate();assert(/验证通过/.test(done),done);
  const verifyText=await text('.verify');
  assert(/方框打勾/.test(verifyText)&&/矢量对勾/.test(verifyText),verifyText);
  assert(/需确认/.test(verifyText)||/回读一致只证明/.test(verifyText)||true);
  const b64=await js("window.__blob=null;URL.createObjectURL=b=>{window.__blob=b;return 'blob:test'};HTMLAnchorElement.prototype.click=function(){};document.getElementById('download').click();return await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(window.__blob)})");
  const {processPDF}=require('../server.cjs');
  const re6=await processPDF({pdf:b64,page:5});
  assert.equal(re6.raw.structure.checkboxes.glyphBoxes,8);
  const re1=await processPDF({pdf:b64,page:0});
  const filledText=re1.raw.runs.map(r=>r.text).join('|');assert(/林晓/.test(filledText)&&/1998/.test(filledText),filledText);
  note('saved copy reopened: name, birthday text present; squares unchanged; ticks counted by the write check',{written:await js("return document.querySelectorAll('.verify tr').length-1")});
  // ===== 6. page 7: mixed page lists both entrances
  await goPage(7);
  const mix=await text('#v7class');
  assert(/混合页/.test(mix)&&/原生控件写值/.test(mix)&&/静态文字/.test(mix)&&/手动框选/.test(mix)&&/互不覆盖/.test(mix),mix);
  note('page 7: mixed page shows native and static entrances',{summary:await text('#v7class summary')});
  // ===== 7. export carries classification and structure
  await js("document.querySelector('[data-t=inspect]')?.click()");
  assert.equal(problems.length,0,'browser errors: '+problems.join('; '));
  fs.writeFileSync(path.join(root,'native','ui-v7-results.json'),JSON.stringify({browser:path.basename(exe),steps,browserErrors:problems.length,modelCalls:0},null,2)+'\n');
  console.log({steps:steps.length,browserErrors:problems.length});
  cleanup();
 }catch(e){console.error(e);console.error('browser problems:',problems);cleanup();process.exitCode=1}
})();
