'use strict';
// Local browser test for the data extraction explorer.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const browsers=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'];
const exe=process.env.PDFKIT_BROWSER||browsers.find(p=>fs.existsSync(p));
if(!exe){throw Error('Edge or Chrome required for extraction validation')}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const sPort=18826,bPort=18827,tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pdfkit-extract-'));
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
   const m=JSON.parse(e.data);if(m.method==='Page.javascriptDialogOpening')send('Page.handleJavaScriptDialog',{accept:m.params.message.includes('更换文件')});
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
  const shot=async name=>fs.writeFileSync(path.join(__dirname,'ui-extract-'+name+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const click=async id=>js('const b=document.getElementById('+JSON.stringify(id)+');if(!b||b.disabled)throw Error("unavailable "+'+JSON.stringify(id)+');b.click()');
  const settle=()=>until("return document.getElementById('loading').hidden",'busy done');
  const content=async id=>js('return document.getElementById('+JSON.stringify(id)+')?.textContent');
  const note=(step,values={})=>{steps.push({step,...values});console.log('ok',step)};
  const ready=()=>until("return !!document.querySelector('#desk:not([hidden])')&&document.querySelector('#notice')?.hidden&&document.querySelector('#image')?.naturalWidth>0",'preview ready',9000);
  const choose=async k=>{await js("let e=document.querySelector('#sample');e.value='"+k+"';e.dispatchEvent(new Event('change'))");await ready()};
  const layer=async k=>js("document.querySelector('[data-layer="+k+"]').click()");
  const stage=async i=>js('document.querySelectorAll("#steps button")['+i+'].click()');
  const has=async(id,label)=>{const s=await content(id);assert(s.includes(label),label+' in '+s.slice(0,230))};
  const trace=home.replace('import.html','extract.html');
  await send('Page.navigate',{url:trace});await ready();await sleep(300);await shot('open');
  await has('facts','中');await click('advance');await has('facts','中文姓名');
  await click('advance');await has('facts','第 2 行');await click('json');await has('detail','colSpan');
  await click('advance');await has('facts','person.name');await has('detail','申请者');await shot('field');
  await click('api');await has('detail','analyse');await click('json');await has('detail','p0_s17');
  note('glyph, text run, merged cell and matching applicant field');
  await click('nextRows');await has('totalRows','9 – 16');
  await js("let s=document.querySelector('#status');s.value='保护区';s.dispatchEvent(new Event('change'))");await has('totalRows','1 – 6');
  await js("document.querySelector('[data-jump]').click()");await has('facts','禁止填写');
  await js("let s=document.querySelector('#status');s.value='已匹配';s.dispatchEvent(new Event('change'));s=document.querySelector('#query');s.value='person.name';s.dispatchEvent(new Event('input'));document.querySelector('[data-jump]').click()");
  await has('facts','person.name');await has('detail','人员列范围');note('search, protection filter, paging and evidence jump');
  await layer('targets');await has('facts','禁止填写');
  await stage(4);await has('facts','没有生成模型请求');await click('modelStart');
  await until("return document.querySelector('#filename').textContent.includes('T02')",'T02');
  await click('json');const req=JSON.parse(await js("return document.querySelector('#detail pre').textContent"));assert.deepEqual(Object.keys(req),['version','task','coordinates','pages']);assert.equal(req.pages[0].evidence.length,33);
  assert.deepEqual(req,JSON.parse(fs.readFileSync(path.join(root,'../03-内网GLM交接/inputs/T02/request.json'),'utf8')));
  await click('modelStart');await has('facts','禁止填写');await stage(4);await has('facts','没有生成模型请求');note('protected zone and independent T02 packet, original restored');
  await choose('free');await stage(3);await has('detail','竖线');await has('facts','person.name');
  await click('plus');await has('zoom','125%');await click('toggle');assert(await js("return document.querySelector('#overlay').hidden"));await click('toggle');
  await js("document.querySelectorAll('.box:not(.link)')[1].click()");await has('facts','person.org');await click('restart');await has('facts','单');await stage(3);await has('facts','person.org');
  await click('next');await ready();await has('filename','第 2 页');await click('prev');await ready();
  await choose('pair');await stage(3);await has('detail','5 对');await choose('type');await stage(3);await has('detail','下划线');
  await choose('lines');await stage(2);await has('detail','8 个候选');note('borderless cases, page navigation, layer selection and zoom');
  await choose('native');await has('facts','Name');await stage(3);await layer('controls');await has('facts','逐项确认');
  await choose('scan');await has('facts','图像');await stage(1);await has('facts','OCR');note('widget index and scan without OCR');
  await choose('assets');await stage(3);await has('detail','45 个位置');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:840,deviceScaleFactor:1,mobile:true});
  assert(await js('return document.documentElement.scrollWidth<=innerWidth+1'));note('asset grid and narrow layout');
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:940,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:home+'#demo8/3'});await until("return !!document.querySelector('#areaSelect')",'import');
  await js("document.querySelectorAll('#overlay [data-id]')[1].click()");
  const pos=await js("let b=document.querySelector('#traceOpen').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}");
  for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,...pos,button:'left',clickCount:1});
  let child;
  for(let i=0;i<60&&!child;i++){await sleep(120);const list=await(await fetch('http://127.0.0.1:'+bPort+'/json')).json();child=list.find(t=>t.url.startsWith(trace));}
  assert(child,'child page');
  const cw=new WebSocket(child.webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{cw.onopen=ok;cw.onerror=fail});
  const peek=()=>new Promise(ok=>{cw.onmessage=e=>ok(JSON.parse(e.data).result.result.value);cw.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:"document.body.innerText",returnByValue:true}}))});
  let value='';for(let j=0;j<60;j++){value=await peek();if(value.includes('other.name'))break;await sleep(100)}
  cw.close();assert(value.includes('other.name')&&value.includes('第 3 页'),value.slice(0,280));note('same-origin original, current page and selected field');
  assert.equal(problems.length,0,problems.join('; '));
  fs.writeFileSync(path.join(__dirname,'ui-extract-results.json'),JSON.stringify({browser:path.basename(exe),steps,browserErrors:problems.length,modelCalls:0},null,2)+'\n');
  cleanup();
 }catch(e){console.error(e);console.error(problems);cleanup();process.exitCode=1}
})();
