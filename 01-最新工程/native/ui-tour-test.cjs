'use strict';
// Local browser test of the three-page walkthrough and the unmodified PDF import route.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const browsers=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'];
const exe=process.env.PDFKIT_BROWSER||browsers.find(p=>fs.existsSync(p));
if(!exe){throw Error('Edge or Chrome required for tour validation')}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const sPort=18806,bPort=18807,tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pdfkit-tour-'));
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
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:940,deviceScaleFactor:1,mobile:false});
  const home='http://127.0.0.1:'+sPort+'/import.html';
  const shot=async name=>fs.writeFileSync(path.join(__dirname,'ui-tour-'+name+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const click=async id=>js('const b=document.getElementById('+JSON.stringify(id)+');if(!b||b.disabled)throw Error("unavailable "+'+JSON.stringify(id)+');b.click()');
  const settle=()=>until("return document.getElementById('loading').hidden",'busy done');
  const content=async id=>js('return document.getElementById('+JSON.stringify(id)+')?.textContent');
  const note=(step,values={})=>{steps.push({step,...values});console.log('ok',step)};
  const goto=async hash=>{
   await send('Page.navigate',{url:home+hash});
   await until("return !!document.querySelector('#desk.tour:not([hidden]) .guideStats')",'tour loaded',16000);
   await settle();await sleep(280);
  };
  await goto('#tour');
  await shot('start');
  assert.equal(await js("return document.querySelectorAll('#overlay .mark[data-id]').length"),10);
  note('original PDF rendered with ten writable native text fields');
  await click('autoTour');await settle();await sleep(120);
  assert((await content('preview')).includes('30'),await content('notice'));
  await shot('draft');note('batch fill builds a 30-item draft from local data');
  await js("document.querySelector('.guideList button').click()");
  assert.equal(await js("return document.activeElement.value"),'林晓');
  await js("let e=document.activeElement;e.value='陈同学';e.dispatchEvent(new Event('input',{bubbles:true}))");
  await click('guideTab');await click('autoTour');await settle();
  assert((await content('panel')).includes('陈同学'));
  note('refill preserves a manual override');
  await js("document.querySelector('[data-step=\"1\"]').click()");await settle();
  assert((await content('panel')).includes('Asia/')||(await content('panel')).includes('本地时区'));
  await shot('grid');note('schedule and local system fields');
  await js("document.querySelector('[data-step=\"2\"]').click()");await settle();
  const labels=await js("return [...document.querySelectorAll('.guideList em')].map(x=>x.textContent)");
  assert.deepEqual(labels.slice(0,4),['纸张','12.30','2','24.60']);
  note('reordered price and quantity columns');
  await click('preview');await settle();await sleep(240);
  assert(!(await js("return document.getElementById('download').disabled")),await content('notice'));
  assert((await content('notice')).includes('30 项'));
  note('verified PDF copy available');
  await click('compare');await settle();await sleep(270);
  assert(await js("return document.querySelector('#compareBox').open&&document.querySelector('#originalShot').src!==document.querySelector('#resultShot').src"));
  await shot('compare');await click('leaveCompare');
  note('side-by-side comparison of original and reloaded copy');
  await js("document.querySelector('[data-step=\"0\"]').click()");await settle();
  await click('diffNow');await settle();await sleep(150);
  assert((await content('compareTitle')).includes('本页写入 10'));
  await click('leaveCompare');await click('draft');
  await js("document.querySelector('.guideList button').click()");
  assert.equal(await js("return document.activeElement.value"),'陈同学');
  await js("let e=document.activeElement;e.value='林晓';e.dispatchEvent(new Event('input',{bubbles:true}))");
  assert(await js("return document.getElementById('compare').disabled&&document.getElementById('download').disabled"));
  note('page-aware comparison and stale-copy invalidation');
  await click('browse');await sleep(100);await shot('library');
  assert.equal(await js("return document.querySelectorAll('#sceneList button').length"),23);// v0.7.0: the library lists the 7 pages of the new demo7 as well (was 16)
  await click('leaveLibrary');
  await send('Page.navigate',{url:'http://127.0.0.1:'+sPort+'/'});
  await until("return !!document.querySelector('.tourLink')&&!!document.querySelector('#pages img')&&document.getElementById('loading').hidden",'sample gallery');
  await send('Page.navigate',{url:home+'#demo5/6'});
  await until("return document.getElementById('pageNo')?.value==='6'&&document.querySelector('#v5tables')?.textContent.includes('11 格')",'direct jump to v5 grid');
  note('gallery shortcut and deep link to logical table');
  await click('browse');await js("document.querySelector('[data-demo=demo4][data-pg=\"2\"]').click()");await settle();
  assert.equal(await js("return document.getElementById('pageNo').value"),'3');note('switch to scan sample by name');
  assert.equal(problems.length,0,problems.join('; '));
  fs.writeFileSync(path.join(__dirname,'ui-tour-results.json'),JSON.stringify({browser:path.basename(exe),steps,browserErrors:problems.length,modelCalls:0},null,2)+'\n');
  cleanup();
 }catch(e){console.error(e);console.error(problems);cleanup();process.exitCode=1}
})();
