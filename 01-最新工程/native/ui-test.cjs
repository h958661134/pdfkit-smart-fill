'use strict';
// Real browser run of the local workbench (Edge headless, Chrome DevTools Protocol over Node's built-in WebSocket).
// Starts its own server on a private port. Skips with exit code 0 when no Chromium-based browser is installed.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const browsers=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'];
const exe=process.env.PDFKIT_BROWSER||browsers.find(p=>fs.existsSync(p));
if(!exe){console.log('no browser found, UI test skipped');process.exit(0)}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function png(w,h){
 const raw=Buffer.alloc((w*3+1)*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*(w*3+1)+1+x*3;raw[i]=Math.round(255*x/(w-1));raw[i+1]=Math.round(255*y/(h-1));raw[i+2]=90}
 const crcT=[...Array(256)].map((_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
 const crc=b=>{let c=~0;for(const v of b)c=crcT[(c^v)&255]^(c>>>8);return ~c>>>0};
 const chunk=(t,d)=>{const h=Buffer.alloc(8);h.writeUInt32BE(d.length);h.write(t,4);const c=Buffer.alloc(4);c.writeUInt32BE(crc(Buffer.concat([h.subarray(4),d])));return Buffer.concat([h,d,c])};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
(async()=>{
 const sPort=18792,bPort=18793,tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pdfkit-ui-'));
 const server=spawn(process.execPath,['server.cjs','--silent'],{cwd:root,env:{...process.env,PDFKIT_DEMO_PORT:String(sPort)},stdio:'ignore'});
 const browser=spawn(exe,['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port='+bPort,'--user-data-dir='+path.join(tmp,'profile'),'--window-size=1500,1000','about:blank'],{stdio:'ignore'});
 const cleanup=()=>{server.kill();browser.kill();try{fs.rmSync(tmp,{recursive:true,force:true})}catch{}};
 const problems=[];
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
  const until=async(code,label,ms=20000)=>{const t=Date.now();for(;;){if(await js(code))return;if(Date.now()-t>ms)throw Error('timeout: '+label);await sleep(150)}};
  await send('Page.enable');await send('Runtime.enable');await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1500,height:1000,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:'http://127.0.0.1:'+sPort+'/import.html'});
  await until("return !!document.getElementById('demo')",'page boot');
  const steps=[];
  // 1. open the built-in synthetic demo from the workbench
  await js("document.getElementById('demo').click()");
  await until("return !document.getElementById('desk').hidden&&document.querySelectorAll('.ctl-entry').length>0",'demo loaded');
  const cards=await js("return [...document.querySelectorAll('.ctl-entry strong')].map(x=>x.textContent)");
  assert.deepEqual(cards,['Newsletter','City','Reference','Agree']);steps.push({step:'demo opens with 4 confirm-only controls',cards});
  const marks=await js("return document.querySelectorAll('#overlay .mark.ctl').length");assert.equal(marks,4);
  // 2. auto-fill must leave controls alone and must not touch the filled Reference
  await js("document.getElementById('fill').click()");
  await until("return document.getElementById('notice').textContent.includes('自动带入')",'auto fill');
  const afterAuto=await js("return {ctl:[...document.querySelectorAll('.ctl-entry')].map(e=>e.className),refInput:document.getElementById('cp0_c2').value,preview:document.getElementById('preview').textContent}");
  assert(afterAuto.ctl.every(c=>!/ready|wait/.test(c)),'auto fill changed a control');assert.equal(afterAuto.refInput,'');
  steps.push({step:'auto fill leaves controls and filled value untouched',preview:afterAuto.preview});
  // 3. choose changes without confirming: generation must be refused
  const setSel=(id,v)=>js(`const e=document.getElementById('${id}');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change',{bubbles:true}))`);
  await setSel('cp0_c0','true');
  await js("document.getElementById('cp0_c2').value='界面改写 UI';document.getElementById('cp0_c2').dispatchEvent(new Event('input',{bubbles:true}))");
  await js("document.getElementById('preview').click()");
  const refused=await js("return document.getElementById('notice').textContent");assert(/尚未确认/.test(refused),refused);
  steps.push({step:'unconfirmed control change blocks generation',notice:refused});
  // 4. confirm every choice
  await setSel('cp0_c1','1');
  await setSel('cp0_c5','false');
  for(const c of ['cp0_c0','cp0_c1','cp0_c2','cp0_c5'])await js(`const k=document.getElementById('k${c.slice(1)}');k.click()`);
  const ready=await js("return [...document.querySelectorAll('.ctl-entry')].map(e=>e.classList.contains('ready'))");assert.deepEqual(ready,[true,true,true,true]);
  // editing a confirmed choice withdraws its confirmation
  await setSel('cp0_c1','2');
  assert.equal(await js("return document.getElementById('kp0_c1').checked"),false);
  await js("document.getElementById('kp0_c1').click()");
  steps.push({step:'check, uncheck, combo and replace all confirmed; editing withdraws confirmation'});
  // 5. static cells: wrapped notes, picture, per-cell style
  const field=label=>`[...document.querySelectorAll('.entry')].find(e=>e.querySelector('strong')&&e.querySelector('strong').textContent.startsWith('${label}'))`;
  const type=(label,text)=>js(`const e=${field(label)}.querySelector('input');e.value=${JSON.stringify(text)};e.dispatchEvent(new Event('input',{bubbles:true}))`);
  await type('Notes','Hello wonderful world, 这是一个很长的中文和English混排的备注，需要自动换行 and keep words whole.');
  const styleButtons=await js(`return [...${field('Notes')}.querySelectorAll('.entry>div button')].map(b=>b.textContent)`);
  assert(styleButtons.some(t=>t.startsWith('样式')));
  await js(`[...${field('Notes')}.querySelectorAll('.entry>div button')].find(b=>b.textContent.startsWith('样式')).click();const s=${field('Notes')}.querySelector('[data-k=wrap]');s.value='1';s.dispatchEvent(new Event('change',{bubbles:true}))`);
  await type('More','右侧红色粗体');
  await js(`[...${field('More')}.querySelectorAll('.entry>div button')].find(b=>b.textContent.startsWith('样式')).click();
   const q=k=>${field('More')}.querySelector('[data-k='+k+']');
   let a=q('align');a.value='right';a.dispatchEvent(new Event('change',{bubbles:true}));
   a=q('bold');a.value='1';a.dispatchEvent(new Event('change',{bubbles:true}));
   a=q('size');a.value='16';a.dispatchEvent(new Event('change',{bubbles:true}));
   a=q('own');a.click();a=q('color');a.value='#cc0000';a.dispatchEvent(new Event('change',{bubbles:true}))`);
  const photoFile=path.join(tmp,'photo.png');fs.writeFileSync(photoFile,png(80,40));
  const doc=await send('DOM.getDocument',{depth:-1});
  const inputs=await send('DOM.querySelectorAll',{nodeId:doc.root.nodeId,selector:'.entry input[type=file]'});
  // the first file input in the Photo entry
  const photoNode=await (async()=>{
   for(const nodeId of inputs.nodeIds){
    const r=await send('DOM.resolveNode',{nodeId});
    const owner=(await send('Runtime.callFunctionOn',{objectId:r.object.objectId,functionDeclaration:"function(){return this.closest('.entry').querySelector('strong').textContent}",returnByValue:true})).result.value;
    if(owner.startsWith('Photo'))return nodeId;
   }
  })();
  assert(photoNode,'photo input');
  await send('DOM.setFileInputFiles',{nodeId:photoNode,files:[photoFile]});
  await until("return !!document.querySelector('.picrow img')",'picture decoded');
  const pic=await js("return document.querySelector('.picrow span').textContent");assert(/80×40/.test(pic),pic);
  assert.equal(await js(`return ${field('Photo')}.querySelector('input:not([type=file])').disabled`),true);
  steps.push({step:'notes wrapped, photo chosen from a local PNG, cell style set',picture:pic});
  const total=await js("return document.getElementById('preview').textContent");
  assert.match(total,/8 项/,total);
  await js(`${field('More')}.scrollIntoView();${field('More')}.querySelector('.cellstyle').hidden=false`);
  fs.writeFileSync(path.join(root,'native','ui-cells.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await js("document.getElementById('panel').querySelector('h3').scrollIntoView();document.getElementById('draft').click()");
  fs.writeFileSync(path.join(root,'native','ui-draft.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  // 6. generate, read verification and capture result
  await js("document.getElementById('preview').click()");
  await until("return document.getElementById('notice').textContent.includes('验证通过')||document.getElementById('notice').classList.contains('error')",'generation');
  const notice=await js("return document.getElementById('notice').textContent");assert(/验证通过/.test(notice),notice);
  const report=await js("return [...document.querySelectorAll('.verify tr')].slice(1).map(r=>[...r.children].map(c=>c.textContent))");
  assert.equal(report.length,8);
  assert(report.some(r=>r[0]==='City'&&/提交值 SH/.test(r[2])),JSON.stringify(report));
  steps.push({step:'generated and re-opened by PDFium',notice,report});
  // 7. save the copy exactly as the user would, then inspect it independently
  await js("window.__blob=null;URL.createObjectURL=b=>{window.__blob=b;return 'blob:test'};HTMLAnchorElement.prototype.click=function(){};document.getElementById('download').click()");
  const b64=await js("return await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(window.__blob)})");
  const shot=await send('Page.captureScreenshot',{format:'png'});
  const saved=Buffer.from(b64,'base64');
  fs.writeFileSync(path.join(root,'native','ui-result.pdf'),saved);
  fs.writeFileSync(path.join(root,'native','ui-result.png'),Buffer.from(shot.data,'base64'));
  const {processPDF}=require('../server.cjs');
  const d=await processPDF({pdf:b64,page:0});
  const w=n=>d.raw.widgets.find(x=>x.name===n);
  assert.deepEqual([w('Newsletter').checked,w('City').value,w('City').selectedIndices[0],w('Reference').value,w('Agree').checked],[true,'SH',2,'界面改写 UI',false]);
  assert.deepEqual([w('Name').value,w('Interests').selectedIndices,w('Group').checked],['林晓',[0,2],true]);
  assert(d.raw.runs.some(r=>r.text.includes('右侧红色粗体')));
  const style=d.raw.styles.find(s=>s.char==='右');assert.deepEqual([style.color,style.pt],['#cc0000',16]);
  assert.equal(problems.length,0,'browser errors: '+problems.join('; '));
  steps.push({step:'saved copy re-read independently',Newsletter:true,City:'SH',Reference:'界面改写 UI',Agree:false,Name:w('Name').value});
  fs.writeFileSync(path.join(root,'native','ui-results.json'),JSON.stringify({browser:path.basename(exe),steps,browserErrors:problems.length,modelCalls:0},null,2)+'\n');
  console.log({steps:steps.length,browserErrors:problems.length});
  cleanup();
 }catch(e){console.error(e);console.error('browser problems:',problems);cleanup();process.exitCode=1}
})();
