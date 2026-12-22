'use strict';
// v0.3.0 feature checks: A021 A022 A036 A038 A045 P050 P052 P062.
// Every input is a synthetic in-memory PDF. No model, network, business data or Python is used.
const fs=require('node:fs'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {sample}=require('./features-sample.cjs');
module.exports={sample};

if(require.main===module)(async()=>{
 const {processPDF}=require('../server.cjs');
 const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
 const cases=[],hashes={};
 const record=(item,name,evidence={})=>cases.push({item,name,evidence});
 const b64=b=>Buffer.from(b).toString('base64');
 const analyse=async(buf,page=0)=>{const pdf=b64(buf),d=await processPDF({pdf,page});return {pdf,d}};
 const submit=(pdf,d,plans,extra={})=>processPDF({pdf,sourceHash:d.sourceHash,plans,...extra});
 const byLabel=(list,label)=>list.find(x=>x.label===label||x.label===label+':');
 const widget=(d,name,i=0)=>d.raw.widgets.filter(w=>w.name===name)[i];
 const reject=async(item,name,promise,match)=>{await assert.rejects(promise,match,item+' '+name);record(item,name,{rejected:String(match)})};
 const chk=(expected,value,extra={})=>({kind:'check',expected,value,confirmed:true,...extra});
 // Minimal PNG decoder for PDFium's RGB8 page snapshots (stb_image_write output).
 function png(b){
  const buf=Buffer.from(b,'base64');let p=8,w=0,h=0;const idat=[];
  while(p<buf.length){const n=buf.readUInt32BE(p),t=buf.toString('latin1',p+4,p+8);
   if(t==='IHDR'){w=buf.readUInt32BE(p+8);h=buf.readUInt32BE(p+12);assert.equal(buf[p+16],8);assert.equal(buf[p+17],2)}
   if(t==='IDAT')idat.push(buf.subarray(p+8,p+8+n));p+=12+n}
  const raw=zlib.inflateSync(Buffer.concat(idat)),stride=w*3,out=Buffer.alloc(h*stride);
  const paeth=(a,b,c)=>{const q=a+b-c,pa=Math.abs(q-a),pb=Math.abs(q-b),pc=Math.abs(q-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c};
  for(let y=0;y<h;y++){const f=raw[y*(stride+1)];
   for(let x=0;x<stride;x++){const v=raw[y*(stride+1)+1+x],a=x>=3?out[y*stride+x-3]:0,u=y?out[(y-1)*stride+x]:0,c=x>=3&&y?out[(y-1)*stride+x-3]:0;
    out[y*stride+x]=(v+(f===0?0:f===1?a:f===2?u:f===3?((a+u)>>1):paeth(a,u,c)))&255}}
  return {w,h,at:(xp,yp)=>{const x=Math.round(xp*2),y=h-1-Math.round(yp*2),i=(y*w+x)*3;return [out[i],out[i+1],out[i+2]]}};
 }
 const dark=(img,r)=>{let n=0;for(let x=r[0];x<r[2];x+=.5)for(let y=r[1];y<r[3];y+=.5)if(Math.min(...img.at(x,y))<200)n++;return n};
 const gradient=(w,h)=>{const a=Buffer.alloc(w*h*3);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*3;a[i]=Math.round(255*x/(w-1));a[i+1]=Math.round(255*y/(h-1));a[i+2]=60}return a};
 const picture=(w,h,rgb=gradient(w,h))=>({kind:'image',width:w,height:h,rgb:rgb.toString('base64')});

 // ---------- reading: A021, A022 ----------
 const base=sample(),{pdf:basePdf,d:baseD}=await analyse(base);hashes.base=sha(base);
 assert.equal(baseD.blocked,'');assert.equal(baseD.llmCalls,0);
 assert(baseD.fields.every(f=>f.method!=='widget'),'controls must stay out of fields');
 assert.deepEqual(baseD.controls.map(c=>c.control).sort(),['check','combo','replace']);
 const news=widget(baseD,'Newsletter');
 assert.deepEqual([news.checked,news.exportValue,news.controlIndex,news.controlCount,news.choiceOK],[false,'Include',0,1,true]);
 const on=await analyse(sample({on:true}));hashes.on=sha(sample({on:true}));
 assert.equal(widget(on.d,'Newsletter').checked,true);assert.equal(on.d.controls.find(c=>c.label==='Newsletter').expected,true);
 record('A021','checkbox state, export value and group size read',{off:[false,'Include',0,1],on:[true,'Include',0,1]});
 const grp=await analyse(sample({group:true}));
 const radios=grp.d.raw.widgets.filter(w=>w.name==='Group');
 assert.deepEqual(radios.map(w=>[w.checked,w.exportValue,w.controlIndex,w.controlCount]),[[true,'A',0,2],[false,'B',1,2]]);
 assert(!grp.d.controls.some(c=>c.label==='Group'),'radio groups are read, never offered for writing');
 await reject('A021','radio group id is never writable',submit(grp.pdf,grp.d,[{page:0,edits:{p0_c4:chk(true,false)}}]),/未识别/);
 record('A021','radio group index and export value read, writing refused',{index:[0,1],count:2,exports:['A','B']});
 const city=widget(baseD,'City');
 assert.deepEqual(city.options.map(o=>o.label),['Shenzhen','Beijing','Shanghai']);
 assert.deepEqual([city.selectedIndices,city.value,city.choiceOK],[[0],'SZ',true]);
 const plain=await analyse(sample({custom:false}));
 assert.equal(widget(plain.d,'City').value,'Shenzhen');
 const empty=await analyse(sample({empty:true}));
 assert.deepEqual(widget(empty.d,'City').selectedIndices,[]);assert.equal(empty.d.controls.find(c=>c.label==='City').expected,-1);
 const list=widget(baseD,'Interests');assert.deepEqual(list.selectedIndices,[0,2]);assert(!baseD.controls.some(c=>c.label==='Interests'));
 record('A022','options, selected index and submitted value read',{label:'Shenzhen',submitted:'SZ',emptyIndex:-1,multiSelectIndices:[0,2],multiSelectOffered:false});

 // ---------- A036 checkbox, forward and reverse ----------
 const ctl=d=>Object.fromEntries(d.controls.map(c=>[c.label,c.id]));
 const ids=ctl(baseD);
 const toggle=async(src,value,expected)=>{
  const id=ctl(src.d).Newsletter;
  return submit(src.pdf,src.d,[{page:0,edits:{[id]:chk(expected,value)}}]);
 };
 const checkedOut=await toggle({pdf:basePdf,d:baseD},true,false);
 assert.equal(checkedOut.checks.reopenedText[ids.Newsletter],'Include');assert.equal(checkedOut.checks.pdfiumDelta.outsideChangedPixels,0);
 let again=await processPDF({pdf:checkedOut.pdf,page:0});
 assert.deepEqual([widget(again,'Newsletter').checked,widget(again,'Newsletter').exportValue],[true,'Include']);
 const uncheckedOut=await toggle({pdf:checkedOut.pdf,d:again},false,true);
 const reopened=await processPDF({pdf:uncheckedOut.pdf,page:0});
 assert.equal(widget(reopened,'Newsletter').checked,false);assert.equal(uncheckedOut.checks.reopenedText[ids.Newsletter],'Off');
 const originallyOn=await toggle(on,false,true),onReopen=await processPDF({pdf:originallyOn.pdf,page:0});
 assert.equal(widget(onReopen,'Newsletter').checked,false);
 for(const out of [checkedOut,uncheckedOut,originallyOn])assert.equal(out.checks.pages[0].outside,0);
 record('A036','check, uncheck and reverse after reopening',{forward:'Include',reverse:'Off',fromChecked:'Off',outsidePixels:0});
 const one=(edit,id=ids.Newsletter)=>submit(basePdf,baseD,[{page:0,edits:{[id]:edit}}]);
 await reject('A036','stale source state',one(chk(true,false)),/原值已变化/);
 await reject('A036','unconfirmed',one({kind:'check',expected:false,value:true}),/确认/);
 await reject('A036','confirmed false',one(chk(false,true,{confirmed:false})),/确认/);
 await reject('A036','confirmed as string',one(chk(false,true,{confirmed:'true'})),/确认/);
 await reject('A036','plain text on a control',one('Include'),/确认/);
 await reject('A036','no change',one(chk(false,false)),/没有变化/);
 await reject('A036','non boolean value',one(chk(false,'yes')),/勾选值无效/);
 await reject('A036','numeric value',one(chk(false,1)),/勾选值无效/);
 await reject('A036','missing value',one({kind:'check',expected:false,confirmed:true}),/缺少/);
 await reject('A036','wrong kind',one({kind:'combo',expected:false,value:true,confirmed:true}),/类型/);
 await reject('A036','extra edit for same control position',submit(basePdf,baseD,[{page:0,edits:{[ids.Newsletter]:chk(false,true),p0_c9:chk(false,true)}}]),/未识别/);

 // ---------- A038 combo ----------
 const combo=(index,expected=0,extra={})=>({kind:'combo',expected,value:index,confirmed:true,...extra});
 const sel=await submit(basePdf,baseD,[{page:0,edits:{[ids.City]:combo(2)}}]);
 const selWrite=sel.writes.find(w=>w.id===ids.City);
 assert.deepEqual([selWrite.selectedIndex,selWrite.submittedValue,selWrite.text],[2,'SH','Shanghai']);
 const selOpen=await processPDF({pdf:sel.pdf,page:0});
 assert.deepEqual([widget(selOpen,'City').selectedIndices,widget(selOpen,'City').value],[[2],'SH']);
 const fromEmpty=await submit(empty.pdf,empty.d,[{page:0,edits:{[ctl(empty.d).City]:combo(1,-1)}}]);
 assert.equal(fromEmpty.writes.find(w=>w.control==='combo').submittedValue,'BJ');
 const plainSel=await submit(plain.pdf,plain.d,[{page:0,edits:{[ctl(plain.d).City]:combo(1)}}]);
 assert.equal(plainSel.writes.find(w=>w.control==='combo').submittedValue,'Beijing');
 record('A038','select from list, from empty and plain options',{label:'Shanghai',submitted:'SH',fromEmpty:'BJ',plainValue:'Beijing',reopenedIndices:[2]});
 const afterOpen=await analyse(Buffer.from(sel.pdf,'base64'));
 const back2=await submit(afterOpen.pdf,afterOpen.d,[{page:0,edits:{[ctl(afterOpen.d).City]:combo(0,2)}}]);
 assert.equal(back2.writes.find(w=>w.control==='combo').submittedValue,'SZ');
 record('A038','reverse selection after reopen',{expected:2,value:0,submitted:'SZ'});
 for(const [name,v,m] of [['negative index',-1,/选项索引无效/],['past end',3,/选项索引无效/],['fraction',1.5,/选项索引无效/],['string index','1',/选项索引无效/],['same option',0,/没有变化/],['null',null,/选项索引无效|没有变化/]])
  await reject('A038',name,submit(basePdf,baseD,[{page:0,edits:{[ids.City]:combo(v)}}]),m);
 await reject('A038','stale selected index',submit(basePdf,baseD,[{page:0,edits:{[ids.City]:combo(2,1)}}]),/原值已变化/);
 await reject('A038','unconfirmed',submit(basePdf,baseD,[{page:0,edits:{[ids.City]:{kind:'combo',expected:0,value:1}}}]),/确认/);
 await reject('A038','text instead of index',submit(basePdf,baseD,[{page:0,edits:{[ids.City]:'Beijing'}}]),/确认/);
 await reject('A038','listbox id is not a control',submit(basePdf,baseD,[{page:0,edits:{p0_c3:combo(1)}}]),/未识别/);

 // ---------- A045 replace existing text ----------
 const rep=(value,expected='Demo-2026',extra={})=>({kind:'replace',expected,value,confirmed:true,...extra});
 const rw=await submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep('改写后 Updated 01')}}]);
 const rwOpen=await processPDF({pdf:rw.pdf,page:0});assert.equal(widget(rwOpen,'Reference').value,'改写后 Updated 01');
 assert.equal(rw.checks.reopenedText[ids.Reference],'改写后 Updated 01');
 record('A045','replace confirmed original value',{from:'Demo-2026',to:'改写后 Updated 01'});
 const rw2=await analyse(Buffer.from(rw.pdf,'base64'));
 const second=await submit(rw2.pdf,rw2.d,[{page:0,edits:{[ctl(rw2.d).Reference]:rep('Second','改写后 Updated 01')}}]);
 assert.equal((await processPDF({pdf:second.pdf,page:0})).raw.widgets.find(w=>w.name==='Reference').value,'Second');
 record('A045','second replacement needs the new original value',{expected:'改写后 Updated 01'});
 await reject('A045','wrong original',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep('X','Other')}}]),/原值已变化/);
 await reject('A045','unconfirmed',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:{kind:'replace',expected:'Demo-2026',value:'X'}}}]),/确认/);
 await reject('A045','plain text refuses silent overwrite',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:'Overwrite'}}]),/确认/);
 await reject('A045','same value',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep('Demo-2026')}}]),/没有变化/);
 await reject('A045','non text value',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep(12)}}]),/文本/);
 await reject('A045','empty value',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep('')}}]),/1–256/);
 await reject('A045','spaces only',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep('   ')}}]),/1–256/);
 await reject('A045','too long',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep('x'.repeat(257))}}]),/1–256/);
 await reject('A045','control character',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep('a\nb')}}]),/单行/);
 await reject('A045','emoji',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep('ok \u{1F600}')}}]),/单行|增补/);
 await reject('A045','exceeds field capacity',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep('W'.repeat(100))}}]),/容量/);
 await reject('A045','auto-fill id for filled field',submit(basePdf,baseD,[{page:0,edits:{p0_w2:'Auto'}}]),/未识别/);

 // ---------- protections: no control is offered where the old rules block text ----------
 const guards={};
 for(const [name,opt] of Object.entries({locked:{locked:true},hidden:{hidden:true},protectedName:{protectedName:true},shared:{shared:true},outside:{outside:true}})){
  const g=await analyse(sample(opt));
  guards[name]={controls:g.d.controls.map(c=>c.label),targets:g.d.targets.length};
  if(name==='outside'){assert(!g.d.controls.some(c=>c.label==='City'));assert(g.d.controls.some(c=>c.label==='Newsletter'))}
  else assert.equal(g.d.controls.length,0,name);
  const probeId=name==='outside'?ctl(baseD).City:'p0_c0';
  await reject('guard','protected '+name,submit(g.pdf,g.d,[{page:0,edits:{[probeId]:chk(false,true)}}]),/未识别/);
 }
 record('guard','locked, hidden, reserved-name, shared-name and out-of-page controls are never offered',guards);
 await reject('guard','changed original',submit(basePdf,baseD,[{page:0,edits:{[ids.Newsletter]:chk(false,true)}}],{sourceHash:'0'.repeat(64)}),/改变/);
 await reject('guard','page out of range',processPDF({pdf:basePdf,page:3}),/页码/);
 await reject('guard','empty plan',submit(basePdf,baseD,[{page:0,edits:{}}]),/没有填写/);

 // ---------- P050 wrapping ----------
 const fields=byLabel.bind(null,baseD.fields);
 const notes=fields('Notes').id,photo=fields('Photo').id,more=fields('More').id;
 const mixed='Hello wonderful world, 这是一个很长的中文和English混排的备注，需要自动换行 and keep words whole.';
 const wrapped=await submit(basePdf,baseD,[{page:0,edits:{[notes]:mixed},styles:{[notes]:{wrap:true,size:12}}}]);
 const ww=wrapped.writes.find(w=>w.id===notes);
 assert(ww.lines>=2&&ww.parts.length===ww.lines);assert.equal(ww.parts.map(p=>p.text).join(''),mixed);
 for(let i=1;i<ww.parts.length;i++){
  const tail=ww.parts[i-1].text.slice(-1),head=ww.parts[i].text[0];
  assert(!(/[A-Za-z0-9]/.test(tail)&&/[A-Za-z0-9]/.test(head)),'English word split across lines: '+tail+head);
 }
 for(const part of ww.parts){assert(part.bounds[0]>=ww.rect[0]&&part.bounds[2]<=ww.rect[2]&&part.bounds[1]>=ww.rect[1]&&part.bounds[3]<=ww.rect[3])}
 assert.equal(wrapped.checks.reopenedText[notes],mixed);assert.equal(wrapped.checks.pdfiumDelta.outsideChangedPixels,0);
 const noWrap=submit(basePdf,baseD,[{page:0,edits:{[notes]:mixed},styles:{[notes]:{size:12,fit:false}}}]);
 await reject('P050','same text without wrap does not fit one line',noWrap,/放不下/);
 const longEnglish='Internationalization '.repeat(3)+'readiness';
 const eng=await submit(basePdf,baseD,[{page:0,edits:{[notes]:longEnglish},styles:{[notes]:{wrap:true,size:14,fit:false}}}]);
 const ew=eng.writes.find(w=>w.id===notes);assert(ew.lines>=2);assert.equal(ew.parts.map(p=>p.text).join(''),longEnglish);
 assert(ew.parts.every(p=>!/Internationalizatio$/.test(p.text.trim())),'long English word was split');
 const cjk=await submit(basePdf,baseD,[{page:0,edits:{[notes]:'中文自动换行测试，'.repeat(8)},styles:{[notes]:{wrap:true,size:14,fit:false}}}]);
 assert(cjk.writes.find(w=>w.id===notes).lines>=2);
 const short=await submit(basePdf,baseD,[{page:0,edits:{[notes]:'Short'},styles:{[notes]:{wrap:true}}}]);
 assert.equal(short.writes.find(w=>w.id===notes).lines,1);
 await reject('P050','too long for the whole cell',submit(basePdf,baseD,[{page:0,edits:{[notes]:'终端用户信息 '.repeat(30)},styles:{[notes]:{wrap:true,size:12,fit:false}}}]),/高度或宽度不足|放不下/);
 await reject('P050','wrap flag must be boolean',submit(basePdf,baseD,[{page:0,edits:{[notes]:'x'},styles:{[notes]:{wrap:'yes'}}}]),/未知样式|无效/);
 const globalWrap=await submit(basePdf,baseD,[{page:0,edits:{[notes]:mixed}}],{style:{wrap:true,size:12}});
 assert(globalWrap.writes.find(w=>w.id===notes).lines>=2);
 record('P050','mixed Chinese/English wrapped, reopened and verified',{lines:ww.lines,parts:ww.parts.map(p=>p.text),englishLines:ew.lines,cjkLines:cjk.writes.find(w=>w.id===notes).lines,singleLine:1,outsidePixels:0});

 // ---------- P052 picture ----------
 const pic=(rect,rgb)=>submit(basePdf,baseD,[{page:0,edits:{[photo]:rgb}}]);
 const wide=await pic(null,picture(80,40));
 const pw=wide.writes.find(w=>w.id===photo);
 const ratio=(pw.bounds[2]-pw.bounds[0])/(pw.bounds[3]-pw.bounds[1]);
 assert(Math.abs(ratio-2)<.02,'aspect ratio '+ratio);
 const [fl,fb,fr,ft]=pw.rect;assert(pw.bounds[0]>=fl+2-.01&&pw.bounds[2]<=fr-2+.01&&pw.bounds[1]>=fb+2-.01&&pw.bounds[3]<=ft-2+.01);
 assert(Math.abs((pw.bounds[0]+pw.bounds[2])/2-(fl+fr)/2)<.01&&Math.abs((pw.bounds[1]+pw.bounds[3])/2-(fb+ft)/2)<.01);
 const shot=png(wide.image);
 const near=(c,e)=>c.every((v,i)=>Math.abs(v-e[i])<12);
 const cornerTL=shot.at(pw.bounds[0]+1.5,pw.bounds[3]-1.5),cornerBR=shot.at(pw.bounds[2]-1.5,pw.bounds[1]+1.5);
 assert(near(cornerTL,[0,0,60]),'top-left '+cornerTL);assert(near(cornerBR,[255,255,60]),'bottom-right '+cornerBR);
 assert.deepEqual(wide.checks.images[photo],pw.bounds);
 const picOpen=await processPDF({pdf:wide.pdf,page:0});
 const tall=await pic(null,picture(30,90));const tw=tall.writes.find(w=>w.id===photo);
 assert(Math.abs((tw.bounds[2]-tw.bounds[0])/(tw.bounds[3]-tw.bounds[1])-1/3)<.01);
 const square=await pic(null,picture(1,1,Buffer.from([10,200,30])));assert.equal(square.writes.find(w=>w.id===photo).imageSize.join('x'),'1x1');
 assert.equal(wide.checks.pdfiumDelta.outsideChangedPixels,0);
 record('P052','picture embedded with aspect ratio kept, centered, readable on reopen',{frame:pw.rect,bounds:pw.bounds,ratio:2,tall:tw.bounds,outsidePixels:0});
 const bad=(name,edit,m)=>reject('P052',name,submit(basePdf,baseD,[{page:0,edits:{[photo]:edit}}]),m);
 await bad('short data',{...picture(10,10),rgb:'AAAA'},/长度/);
 await bad('long data',{...picture(10,10),rgb:picture(10,10).rgb+'AAAA'},/长度/);
 await bad('bad base64',{...picture(10,10),rgb:'*'.repeat(400)},/编码/);
 await bad('zero width',{...picture(10,10),width:0},/尺寸/);
 await bad('too wide',{kind:'image',width:2049,height:1,rgb:''},/尺寸|长度/);
 await bad('too many pixels',{kind:'image',width:2000,height:1001,rgb:'A'.repeat(2000*1001*4)},/尺寸/);
 await bad('fractional size',{...picture(10,10),width:10.5},/参数/);
 await bad('rgb not string',{kind:'image',width:2,height:2,rgb:5},/参数/);
 await bad('missing rgb',{kind:'image',width:2,height:2},/参数/);
 await bad('unknown kind',{...picture(10,10),kind:'file'},/参数/);
 await bad('path style kind',{kind:'image',path:'C:/x.png'},/参数/);
 await bad('too thin',picture(2000,1),/过小|比例/);
 const big=()=>({kind:'image',width:1600,height:1000,rgb:'A'.repeat(1600*1000*4)});
 await reject('P052','four large pictures exceed the batch budget',submit(basePdf,baseD,[{page:0,manual:[{id:'m0_1',rect:[60,20,160,60]},{id:'m0_2',rect:[180,20,280,60]},{id:'m0_3',rect:[300,20,400,60]}],edits:{[photo]:big(),m0_1:big(),m0_2:big(),m0_3:big()}}]),/总像素/);
 await reject('P052','picture into a native control',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:picture(4,4)}}]),/类型|控件/);
 await reject('P052','picture text mixed with style on same id',submit(basePdf,baseD,[{page:0,edits:{[photo]:picture(4,4)},styles:{[photo]:{bold:true}}}]),/样式/);
 await reject('P052','picture over a control rectangle',submit(basePdf,baseD,[{page:0,edits:{[photo]:picture(4,4),[ids.Newsletter]:chk(false,true)},manual:[{id:'m0_a',rect:[185,684,207,706]}]}]),/控件/);
 // a field bound to a source key refuses pictures
 const keyed=await processPDF({pdf:b64(Buffer.from(fs.readFileSync('samples/A-static.pdf'))),page:0});
 const bound=keyed.fields.find(f=>f.key);assert(bound);
 await reject('P052','key bound field refuses a picture',processPDF({pdf:b64(fs.readFileSync('samples/A-static.pdf')),sourceHash:keyed.sourceHash,plans:[{page:0,edits:{[bound.id]:picture(4,4)}}]}),/空白图片框|手动/);
 // manual frame
 const manualRect=[60,20,260,70];
 const man=await submit(basePdf,baseD,[{page:0,manual:[{id:'m0_pic',rect:manualRect}],edits:{m0_pic:picture(20,20)}}]);
 const mw=man.writes.find(w=>w.id==='m0_pic');assert.equal(mw.method,'manual');
 assert(mw.bounds[1]>=manualRect[1]&&mw.bounds[3]<=manualRect[3]&&Math.abs((mw.bounds[2]-mw.bounds[0])-(mw.bounds[3]-mw.bounds[1]))<.01);
 record('P052','manual frame accepts pictures, invalid data and bound fields refused',{manual:mw.bounds,rejectedCases:17});

 // ---------- P062 per-cell style ----------
 const styleRun=await submit(basePdf,baseD,[{page:0,edits:{[more]:'右侧红色粗体',[notes]:'Left plain 默认'},styles:{[more]:{align:'right',bold:true,color:'#cc0000',size:16,underline:true}}}],{style:{size:12,color:'#112233'}});
 const sm=styleRun.writes.find(w=>w.id===more),sn=styleRun.writes.find(w=>w.id===notes);
 assert.deepEqual([sm.style.align,sm.style.bold,sm.style.color,sm.pt],['right',true,'#cc0000',16]);
 assert.deepEqual([sn.style.color,sn.style.size,sn.style.bold],['#112233',12,undefined]);
 assert(sm.bounds[2]>sm.rect[2]-8&&sm.bounds[0]>sm.rect[0]+100,'right aligned');assert(sn.bounds[0]<sn.rect[0]+6,'left aligned');
 const styled=await processPDF({pdf:styleRun.pdf,page:0});
 const colourOf=ch=>styled.raw.styles.find(s=>s.char===ch);
 assert.equal(colourOf('右').color,'#cc0000');assert.equal(colourOf('右').pt,16);assert.equal(colourOf('L').color,'#112233');assert.equal(colourOf('L').pt,12);
 record('P062','two cells with independent size, colour, alignment and underline',{right:[sm.style.align,sm.style.color,sm.pt],left:[sn.style.color,sn.pt],reopenedColours:[colourOf('右').color,colourOf('L').color]});
 await reject('P062','unknown id',submit(basePdf,baseD,[{page:0,edits:{[more]:'x'},styles:{nope:{bold:true}}}]),/样式/);
 await reject('P062','style for an unfilled cell',submit(basePdf,baseD,[{page:0,edits:{[more]:'x'},styles:{[notes]:{bold:true}}}]),/样式/);
 await reject('P062','style for a native control',submit(basePdf,baseD,[{page:0,edits:{[ids.Reference]:rep('Z')},styles:{[ids.Reference]:{bold:true}}}]),/样式/);
 await reject('P062','unknown option',submit(basePdf,baseD,[{page:0,edits:{[more]:'x'},styles:{[more]:{shadow:true}}}]),/未知样式/);
 await reject('P062','size too large',submit(basePdf,baseD,[{page:0,edits:{[more]:'x'},styles:{[more]:{size:40}}}]),/字号/);
 await reject('P062','size not integer',submit(basePdf,baseD,[{page:0,edits:{[more]:'x'},styles:{[more]:{size:12.5}}}]),/字号/);
 await reject('P062','bad colour',submit(basePdf,baseD,[{page:0,edits:{[more]:'x'},styles:{[more]:{color:'red'}}}]),/颜色/);
 await reject('P062','bad alignment',submit(basePdf,baseD,[{page:0,edits:{[more]:'x'},styles:{[more]:{align:'justify'}}}]),/对齐/);
 await reject('P062','styles must be an object',submit(basePdf,baseD,[{page:0,edits:{[more]:'x'},styles:[]}]),/样式/);

 // ---------- combined submission, then reopen ----------
 const all=await submit(basePdf,baseD,[{page:0,
  edits:{[ids.Newsletter]:chk(false,true),[ids.City]:combo(1),[ids.Reference]:rep('Combined 合并'),[notes]:mixed,[photo]:picture(40,30),[more]:'Styled 样式'},
  styles:{[notes]:{wrap:true,size:12},[more]:{align:'center',italic:true,color:'#1f5599'}}}]);
 const checks=all.checks;
 assert.equal(all.writes.length,6);assert.equal(checks.pages[0].count,6);assert.equal(checks.pages[0].outside,0);
 const final=await processPDF({pdf:all.pdf,page:0});
 const f=(n)=>widget(final,n);
 assert.deepEqual([f('Newsletter').checked,f('City').selectedIndices,f('City').value,f('Reference').value],[true,[1],'BJ','Combined 合并']);
 // untouched controls remain exactly as in the source
 for(const n of ['Interests','Group']){
  const a=widget(baseD,n),b=f(n);
  assert.deepEqual([b.value,b.checked,b.selectedIndices],[a.value,a.checked,a.selectedIndices],n+' changed');
 }
 assert.equal(final.raw.runs.filter(r=>r.text.includes('Styled')).length,1);
 // reverse the whole combination in a second round-trip
 const second2=await analyse(Buffer.from(all.pdf,'base64'));
 const c2=ctl(second2.d);
 const rev=await submit(second2.pdf,second2.d,[{page:0,edits:{[c2.Newsletter]:chk(true,false),[c2.City]:combo(0,1),[c2.Reference]:rep('Back','Combined 合并')}}]);
 const revOpen=await processPDF({pdf:rev.pdf,page:0});
 assert.deepEqual([widget(revOpen,'Newsletter').checked,widget(revOpen,'City').value,widget(revOpen,'Reference').value],[false,'SZ','Back']);
 assert(revOpen.raw.runs.some(r=>r.text.includes('Styled')),'static text survives the second save');
 // a stale combination is refused as a whole and writes nothing
 await reject('combo','one stale expectation fails the whole submission',submit(basePdf,baseD,[{page:0,edits:{[ids.Newsletter]:chk(false,true),[ids.City]:combo(1,2)}}]),/原值已变化/);
 // duplicate/overlapping positions
 await reject('combo','two things on one position',submit(basePdf,baseD,[{page:0,manual:[{id:'m0_x',rect:[60,20,200,60]},{id:'m0_y',rect:[100,30,220,70]}],edits:{m0_x:'a',m0_y:'b'}}]),/多份内容|重复/);
 record('combo','controls, wrapped text, picture and style submitted together, reopened and reversed',{writes:6,outsidePixels:0,reopened:{checked:true,city:'BJ',reference:'Combined 合并'},reversed:{checked:false,city:'SZ',reference:'Back'},untouched:['Interests','Group']});

 // ---------- probe scope ----------
 const probe=async(buf)=>processPDF({pdf:b64(buf),page:0,probe:'full'});
 const p1=await probe(base),p2=await probe(sample({demo:true}));
 assert.equal(p1.scope,'emptyNativeText');assert.equal(p1.candidateCount,0);assert.equal(p1.status,'noCandidate');
 assert.equal(p2.candidateCount,1);assert.equal(p2.status,'candidate');assert.equal(p2.widgetCount,7);
 record('probe','fast probe stays limited to empty native text fields',{controlsSample:{status:p1.status,candidates:p1.candidateCount,widgets:p1.widgetCount},demo:{status:p2.status,candidates:p2.candidateCount,widgets:p2.widgetCount},reasons:p2.reasons});

 // ---------- demo document ----------
 const demoBuf=sample({demo:true});
 const demo=await analyse(demoBuf);
 assert.deepEqual(demo.d.controls.map(c=>c.label),['Newsletter','City','Reference','Agree']);
 assert.equal(demo.d.fields.filter(f=>f.method==='widget').length,1);
 const demoStatic=demo.d.fields.filter(f=>f.method!=='widget').map(f=>f.label).sort();
 assert.deepEqual(demoStatic,['More:','Nickname:','Notes:','Photo:','Short:']);
 hashes.demo=sha(demoBuf);
 record('demo','demo sample exposes every control kind and static cells',{controls:demo.d.controls.map(c=>[c.label,c.control]),static:demoStatic,locked:demo.d.targets.map(t=>t.label)});

 const items=[...new Set(cases.map(c=>c.item))].sort();
 const counts=Object.fromEntries(items.map(i=>[i,cases.filter(c=>c.item===i).length]));
 const summary={cases:cases.length,items:counts,modelCalls:0,hashes};
 console.log(summary);
 fs.writeFileSync('native/features-results.json',JSON.stringify({summary,cases},null,2)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1});
