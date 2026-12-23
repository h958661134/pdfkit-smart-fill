'use strict';
const fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto'),http=require('node:http');
const {execFile}=require('node:child_process');
process.chdir(__dirname);
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
if(digest(fs.readFileSync('vendor/pdfium-8057/bin/pdfium.dll'))!=='55e7ebef29a1ec9523d1adb8b260a73e7dfb0f64d3f0285121d20ecd6148ef18')throw Error('PDFium DLL 校验失败');
if(digest(fs.readFileSync('vendor/NotoSansSC[wght].ttf'))!=='a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da')throw Error('中文字库校验失败');
const hashes=require('./sample-digests.json');
const basic=['swap','A-native','A-static','B-native','B-static','bands','markers','scan','d18','note','role'];
const data=require('./samples/example-data.json');
const table=(head,rows)=>rows.map(row=>Object.fromEntries(head.split(' ').map((name,i)=>[name,row[i]])));
const items=table('品名 数量 单价 金额',[['文件夹','2','9.50','19.00'],['白板笔','5','3.00','15.00'],['记事本','4','6.00','24.00'],['复印纸','1','28.00','28.00'],['订书机','2','18.00','36.00']]);
const budget=table('品名 预算/数量 预算/金额 实领/数量 实领/金额',[['复印纸','5','140.00','3','84.00'],['文件夹','6','57.00','2','19.00'],['白板笔','9','27.00','5','15.00']]);
function sample(id){return fs.readFileSync(id==='codex'?'guide/comparison/synthetic.pdf':'samples/'+id+'.pdf')}
const ids=[...basic,...Object.keys(hashes),'codex'];
const catalog=new Map(ids.map(id=>[hashes[id]||digest(sample(id)),id]));
let active=0;
const summaries=new Map(); // In-memory summaries only. Never reused as write authorization.
async function processPDF(body){
  const lab=body.lab===true;
  const id=lab?'grid-lab':body.extra||body.sample||(body.showcase==='codex'?'codex':'');
  if(id&&!lab&&!ids.includes(id))throw Error('未知样张');
  const pdf=id?sample(id):Buffer.from(body.pdf,'base64'),hash=digest(pdf);
  if(id&&!lab&&(Object.hasOwn(hashes,id)?hashes[id]!==hash:catalog.get(hash)!==id))throw Error('样张摘要不匹配');
  const name=id;
  if(!id&&(!body.pdf||pdf.length>50*1024*1024))throw Error('请选择不超过 50 MB 的 PDF');
  const q=id?{hash,lab,data}:{hash,imported:true,page:body.page??0};
  if(!id)for(const k of ['plans','style','dryRun','modelAdvice'])if(Object.hasOwn(body,k))q[k]=body[k];
  for(const k of (lab?['mode','rows','values','align','fit','bold','italic','underline','size','color']:['sourceHash','edits','checkBlocked','probeCount']))if(Object.hasOwn(body,k))q[k]=body[k];
  if(name==='codex'){q.visual=require('./guide/comparison/response.json').tables;q.fill=body.fill===true}
  if(Object.hasOwn(hashes,name)){
    q.extra=name;
    q.records=name==='budget'?budget:['conflict','department'].includes(name)?items.slice(0,4).map((r,i)=>({...r,部门:i<(name==='conflict'?1:2)?'研发部':'设计部'})):['continuation','ambiguous'].includes(name)?items:[];
  }
  let key;
  if(Object.hasOwn(body,'probe')){
    if(id||!['first','full'].includes(body.probe)||!Number.isSafeInteger(q.page)||q.page<0||
       Object.keys(body).some(k=>!['pdf','page','probe'].includes(k)))throw Error('探测请求仅允许文件、页码与模式');
    q.probe=body.probe;
    key=hash+':'+q.page+':'+q.probe;
    if(summaries.has(key)){
      const cached=summaries.get(key);summaries.delete(key);summaries.set(key,cached);
      return {...JSON.parse(cached),cacheHit:true};
    }
  }
  if(active>=2)throw Error('本机忙，请稍后重试');
  active++;
  try {
    const response=await new Promise((resolve,reject)=>{
      const child=execFile('native/pdfkit.exe',[],{windowsHide:true,timeout:120000,maxBuffer:192*1024*1024},(err,out)=>{
        if(err)return reject(Error('C++ 进程退出 '+err.code));
        try{resolve(JSON.parse(out))}catch{reject(Error('C++ 无有效输出'))}
      });
      child.stdin.on('error',()=>{});
      child.stdin.end(Buffer.concat([Buffer.from(JSON.stringify(q)+'\n'),pdf]));
    });
    if(response.error)throw Error(response.error);
    if(key){
      const data=JSON.stringify(response);
      if(response.status!=='unknown'&&data.length<=65536){
        summaries.set(key,data);
        if(summaries.size>32)summaries.delete(summaries.keys().next().value);
      }
      return {...response,cacheHit:false};
    }
    if(name==='support'||(!id&&!response.pdf))response.system={os:os.platform()==='win32'?'Windows':os.platform(),version:os.release(),arch:os.arch()};
    if(name==='codex')response.summary=q.visual.map(x=>({section:x.id,suggestions:x.rowCentersY.length}));
    if(response.pdf)response.outputHash=digest(Buffer.from(response.pdf,'base64'));
    return response;
  }finally{active--}
}
module.exports={processPDF,ids};

if(require.main===module){
 const port=Number(process.env.PDFKIT_DEMO_PORT||18766),host='127.0.0.1:'+port,url='http://'+host;
 const token=crypto.randomBytes(24).toString('hex');
 const root=['extract.js','extract.css','flow.svg','parse-flow.html','parse-flow.svg','import.js','import.css','show.js','sources.js','show.css','more.css','app.js','style.css','lab.js','lab.html','compare.html','brief.html','samples/grid-lab.pdf',
 ...['blank.png','score.json','prompt.txt','schema.json','response.json','synthetic.pdf','filled.pdf','replay.json'].map(t=>'guide/comparison/'+t),
 ...['merge2.pdf','split2.pdf','plain4.pdf','swap-semantic.json','A-native-semantic.json','checks.json'].map(t=>'guide/experiments/'+t)];
 const mime={svg:'image/svg+xml',html:'text/html',js:'text/javascript',css:'text/css',pdf:'application/pdf',json:'application/json',txt:'text/plain',png:'image/png'};
 const server=http.createServer(async(req,res)=>{
   function send(data='',ext='json',status=200){
     res.writeHead(status,{'Content-Type':mime[ext]+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
     res.end(data);
   }
   try{
    const route=req.url,h=req.headers;
    if(h.host!==host)return send('','txt',403);
    if(req.method==='GET'){
     if(route==='/extract.html')return send(fs.readFileSync('extract.html','utf8').replace('__KEY__',token),'html');
     if(route==='/alive')return send('PDFKitLocal-Import','txt');
     if(route==='/'||route==='/work.html'||route==='/import.html')return send(fs.readFileSync(route==='/'?'show.html':route==='/import.html'?'import.html':'index.html','utf8').replace('__KEY__',token),'html');
     if(route.startsWith('/thumb/')&&ids.includes(route.slice(7)))return send(fs.readFileSync('guide/thumbs/'+route.slice(7)+'.png'),'png');
     // The v0.3.0 demo is synthesized on request from literals, so no binary fixture has to be tracked.
     if(route==='/samples/features-demo.pdf')return send(require('./native/features-sample.cjs').sample({demo:true}),'pdf');
     if(route==='/samples/v4-demo.pdf')return send(require('./native/v4-sample.cjs').sample(),'pdf');
     if(route==='/samples/tour-demo.pdf')return send(require('./native/tour-sample.cjs').sample(),'pdf');
     if(route==='/samples/v5-demo.pdf')return send(require('./native/v5-sample.cjs').sample(),'pdf');
     if(route==='/samples/v8-demo.pdf')return send(require('./native/v8-sample.cjs').sample(),'pdf');
     if(route==='/samples/v7-demo.pdf')return send(require('./native/v7-sample.cjs').sample(),'pdf');
     if(root.includes(route.slice(1)))return send(fs.readFileSync(route.slice(1)),route.split('.').pop());
     return send('','txt',404);
    }
    if(req.method!=='POST'||h.origin!==url||h['x-demo']!==token)return send('','txt',403);
    if(route==='/stop'){send('{}');server.close();return}
    if(route!=='/process')return send('','txt',404);
    if(!(Number(h['content-length'])>0&&Number(h['content-length'])<=71500000))return send('','txt',413);
    const chunks=[];for await(const c of req)chunks.push(c);
    send(JSON.stringify(await processPDF(JSON.parse(Buffer.concat(chunks).toString()))));
   }catch(e){send(JSON.stringify({error:e.message}))}
 });
 function open(){console.log(url);if(!process.argv.includes('--silent'))execFile('rundll32.exe',['url.dll,FileProtocolHandler',url+'/import.html#tour'],{windowsHide:true})}
 server.on('error',async e=>{if(e.code==='EADDRINUSE'&&await (await fetch(url+'/alive')).text()==='PDFKitLocal-Import')open();else throw e});
 server.listen(port,'127.0.0.1',open)
}

