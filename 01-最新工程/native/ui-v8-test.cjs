'use strict';
// Local browser test of area explanations and all six borderless pages.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const browsers=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'];
const exe=process.env.PDFKIT_BROWSER||browsers.find(p=>fs.existsSync(p));
if(!exe){throw Error('Edge or Chrome required for v8 validation')}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const sPort=18816,bPort=18817,tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pdfkit-v8-'));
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
  const shot=async name=>fs.writeFileSync(path.join(__dirname,'ui-v8-'+name+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const click=async id=>js('const b=document.getElementById('+JSON.stringify(id)+');if(!b||b.disabled)throw Error("unavailable "+'+JSON.stringify(id)+');b.click()');
  const settle=()=>until("return document.getElementById('loading').hidden",'busy done');
  const content=async id=>js('return document.getElementById('+JSON.stringify(id)+')?.textContent');
  const note=(step,values={})=>{steps.push({step,...values});console.log('ok',step)};
  const flow=async()=>{
   await until("return !!document.querySelector('#flowBox[open] img')?.naturalWidth",'flow image');
   return content('flowFacts')
  };
  await send('Page.navigate',{url:home+'#flow'});
  assert((await flow()).includes('开始演示'));await click('flowClose');
  await send('Page.navigate',{url:'about:blank'});
  await until("return location.href==='about:blank'",'leave introduction');
  await send('Page.navigate',{url:home+'#demo8'});
  await until("return !!document.querySelector('#areaSelect')",'demo8 area tab');
  for(const [i,num] of [9,10,10,8,8,8].entries()){
   if(i){await click('next');await settle()}
   await until("return document.getElementById('pageNo').value==='"+(i+1)+"'&&!!document.querySelector('#areaSelect')",'new page');
   assert.equal(await js("return document.querySelectorAll('#areaSelect option').length"),num);
   const msg=await content('panel');
   if(i===0||i===3)assert(msg.includes(i===0?'本页 1 格':'未恢复闭合网格'));
   for(const term of ['最终矩形','FPDF','analyse',['竖分隔线','标签右端 + 165','5 行同名','横线两端','24 个连续','下一段文字'][i]])assert(msg.includes(term),term);
   assert(await js("return !!document.querySelector('#overlay .areaSource')"));
   if(!i){
    await shot('start');
    await click('flowOpen');const facts=await flow();
    assert(facts.includes('静态位置 9 个')&&facts.includes('逻辑表导出 1 格'),facts);
    await shot('flow');await click('flowArea');
    await js("document.querySelectorAll('#overlay [data-id]')[1].click()");
    assert.equal(await js("return document.querySelector('#areaSelect').selectedIndex"),1);
    await js("const s=document.querySelector('#areaSelect');s.selectedIndex=0;s.dispatchEvent(new Event('change'))");
    assert.equal(await js("return document.querySelector('#overlay .active').dataset.id"),'p0_s0');
    await click('areaEdit');assert.equal(await js("return document.activeElement.id"),'vp0_s0');
    await js("document.querySelector('[data-t=area]').click()");
    note('select field on page, select in list, edit and return')
   }
   await click('areaAuto');await settle();
   assert.equal(await js("return document.querySelectorAll('#overlay .done').length"),num,await content('notice'));
   if(i===3){await click('flowOpen');const f=await flow();assert(f.includes('逻辑表导出 0 格')&&f.includes('草稿 37 项'),f);await click('flowClose')}
   note('page '+(i+1)+' trace and autofill',{num})
  }
  await click('preview');await settle();await sleep(300);
  assert(!(await js("return document.getElementById('download').disabled")),await content('notice'));
  assert((await content('notice')).includes('53 项'),await content('notice'));note('save and reopen 53 fields');
  await click('flowOpen');assert((await flow()).includes('副本已核验 53 项'));await click('flowClose');
  await js("document.querySelector('[data-t=area]').click()");
  assert(await js("return !!document.querySelector('#overlay .areaSource')"));note('return from result to trace');
  await click('browse');await js("document.querySelector('[data-demo=demo][data-pg=\"0\"]').click()");await settle();
  await js("document.querySelector('[data-t=area]').click()");
  await until("return !!document.querySelector('#areaSelect')",'native demo');
  await js("const s=document.querySelector('#areaSelect');s.selectedIndex=s.options.length-1;s.dispatchEvent(new Event('change'))");
  assert((await content('panel')).includes('FPDFAnnot_GetRect'));note('native widget geometry');
  await click('flowOpen');const nativeFacts=await flow();assert(nativeFacts.includes('可自动填文本域 1 个'),nativeFacts);
  await click('flowClose');
  note('flow diagram before import, static positions, draft, verified copy and native controls');
  assert.equal(problems.length,0,problems.join('; '));
  fs.writeFileSync(path.join(__dirname,'ui-v8-results.json'),JSON.stringify({browser:path.basename(exe),steps,browserErrors:problems.length,modelCalls:0},null,2)+'\n');
  cleanup();
 }catch(e){console.error(e);console.error(problems);cleanup();process.exitCode=1}
})();
