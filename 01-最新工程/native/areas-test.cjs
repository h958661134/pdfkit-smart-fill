'use strict';
// All fixture truth is held here, separate from the PDF and native detector.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {processPDF}=require('../server.cjs'),S=require('./v8-sample.cjs'),{text,line}=require('./v5-sample.cjs');
(async()=>{
 const b=S.sample();assert(!b.includes('/AcroForm'));const pdf=b.toString('base64');
 const person={name:'林晓',age:'28',phone:'13800000000',email:'lin@example.com',org:'青藤示例科技',birthday:'1998-01-01',role:'工程师',postal:'000000'};
 const other={name:'周明',age:'30',phone:'13900000000',email:'zhou@example.com',org:'晴川设计'};
 const system={date:'2026-12-23',time:'09:55',zone:'Asia/Shanghai',language:'zh-CN',os:'Windows',version:'10.0',arch:'x64'};
 const dict={person,other,system},full=(v,k)=>Object.keys(v).map(x=>k+'.'+x);
 const a=full(person,'person'),d=full(other,'other'),dual=d.concat(d.map(k=>k.replace('other','person')));
 const expected=[a.concat('system.date'),dual,dual,a,a,full(system,'system').concat('person.name')];
 const report={pages:[],negative:[],modelCalls:0},plans=[],near=(x,y)=>assert(Math.abs(x-y)<.01);
 let sourceHash;
 for(let page=0;page<6;page++){
  const r=await processPDF({pdf,page});sourceHash=r.sourceHash;
  const edits={},method=['label','label','aligned','line','underline','label'][page];
  assert.deepEqual(r.fields.map(f=>f.key).sort(),[...expected[page]].sort());
  for(const f of r.fields){
   assert.equal(f.method,method);const e=f.areaEvidence;assert.equal(e.rule,method);
   const [l,y,x,t]=e.sourceRect,[L,B,R,T]=f.rect;
   if(page===3){near(L,l);near(R,x);near(B,y+1);near(T,y+18)}
   else if(page===4){near(L,l);near(R,x);near(B,t+.7);near(T,t+16.7);assert.equal(e.glyphCount,24)}
   else{
    near(L,x+3);near(B,(y+t)/2-9);near(T,B+18);near(R,e.boundaryX-({cap:0,divider:3,page:8,text:3}[e.rightBy]));
    if(page===0)near(R,l<200?202:l<380?382:592);
    if(page===1||page===2){assert.equal(L<300,f.key.startsWith('person.'));assert.equal(e.pairedRows,page===2?5:0)}
    if(page===5&&L<240)assert.equal(e.rightBy,'text');
   }
   assert(R>L&&T>B);for(const g of r.fields)if(g!==f){const [a,b,c,d]=g.rect;assert(R<=a||L>=c||T<=b||B>=d)}
   const [who,k]=f.key.split('.');edits[f.id]=dict[who][k]
  }
  plans.push({page,edits});report.pages.push({page:page+1,method,fields:r.fields.length})
 }
 const written=await processPDF({pdf,page:0,sourceHash,plans});
 const truth=Object.assign({},...plans.map(x=>x.edits));
 assert.deepEqual(written.checks.reopenedText,truth);report.reopened=Object.keys(truth).length;assert.equal(report.reopened,53);
 const run=c=>processPDF({pdf:S.plain([c]).toString('base64'),page:0});
 for(const [name,c] of Object.entries({
  noHeading:S.pair('bare',undefined,'身份待核'),tooFew:S.pair('bare',['姓名','年龄']),
  extraText:S.pair()+text(101,534,12,'已有内容'),duplicate:S.pair('bare',['姓名','姓名','年龄']),
  misaligned:S.pair().replace('320 534 Td','340 534 Td'),
  dividerTooClose:text(44,534,13,'姓名：')+line(93,510,93,566)
 })){
  const r=await run(c);assert.equal(r.fields.length,0,name);report.negative.push(name)
 }
 const filled=await run('0.5 0.5 0.5 rg 175 510 1 50 re f\n'+text(44,534,13,'姓名：'));
 near(filled.fields[0].rect[2],172);report.thinFill=true;
 fs.writeFileSync(path.join(__dirname,'areas-results.json'),JSON.stringify(report,null,2)+'\n');console.log(report)
})().catch(e=>{console.error(e);process.exitCode=1})
