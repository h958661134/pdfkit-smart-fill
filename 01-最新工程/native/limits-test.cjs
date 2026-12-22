'use strict';
// v0.5.0 A035 + P006: traceable hard limits and annotation read states. Synthetic PDFs only, no model calls.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {sample,build,recipes,text}=require('./v5-sample.cjs');
(async()=>{
 const {processPDF}=require('../server.cjs');
 const out={items:['A035','P006'],checks:[]};const note=(n,e={})=>out.checks.push({name:n,evidence:e});
 const pdf=sample().toString('base64');
 const get=(p,b=pdf)=>processPDF({pdf:b,page:p});
 const hash=(await get(0)).sourceHash;
 const post=(plans,extra={},b=pdf)=>processPDF({pdf:b,sourceHash:hash,plans,...extra});
 // --- A035: field limits carry source, rule and reason; domain locks do not lock the page
 const a=await get(0);
 assert.equal(a.blocked,'');assert.equal(a.limitSummary.pageLocked,false);
 const by=Object.fromEntries(a.limits.map(l=>[l.source,l]));
 assert.equal(by.label.scope,'field');assert.match(by.label.rule,/审批/);assert(by.label.reason&&by.label.rect.length===4);
 assert.equal(by.widgetFlag.rule,'readOnly');
 assert(a.fields.some(f=>f.key==='person.name'),'unrelated field stays writable');
 note('field-limits-have-source-rule-reason',{limits:a.limits.map(l=>({scope:l.scope,source:l.source,rule:l.rule}))});
 // locked widgets refuse writes even with a model "allow" suggestion
 const advice=[{target:'Opinion',advice:'allow',note:'model says fine'},{target:'Locked',advice:'allow'},{target:'Name',advice:'allow'},{target:'x',advice:'review'}];
 for(const id of ['p0_w1','p0_w2'])
  await assert.rejects(post([{page:0,edits:{[id]:'x'}}],{modelAdvice:advice}),/未识别|不可写|失效/);
 const ok=await post([{page:0,edits:{[a.fields.find(f=>f.key==='person.name').id]:'Alice'}}],{modelAdvice:advice});
 assert.equal(ok.modelAdvice.authority,'none');
 const outcomes=Object.fromEntries(ok.modelAdvice.items.map(i=>[i.target,i.outcome]));
 assert.equal(outcomes.Opinion,'rejected-locked');assert.equal(outcomes.Locked,'rejected-locked');
 assert.equal(outcomes.Name,'ignored-no-authority');assert.equal(outcomes.x,'review-hint');
 note('locked-controls-refuse-model-allow',{outcomes});
 // analysis echo of advice cannot shrink the limits
 const echo=await processPDF({pdf,page:0,modelAdvice:advice});
 assert.equal(echo.limits.length,a.limits.length);assert.equal(echo.modelAdvice.authority,'none');
 // advice is validated, not trusted
 await assert.rejects(post([{page:0,edits:{}}],{modelAdvice:'bad'}),/模型建议|没有填写/);
 note('advice-is-evidence-only',{limitsBefore:a.limits.length,limitsAfter:echo.limits.length});
 // page-scope vs field-scope: forbidding text on the page locks the page and says where
 const textPage=build([{c:text(40,770,14,'仅供查阅，请勿填写')+text(40,700,10,'Name:'),widgets:[{name:'Tn',rect:[110,692,380,716]}]}]).toString('base64');
 const t=await get(0,textPage);
 assert.notEqual(t.blocked,'');assert.equal(t.limitSummary.pageLocked,true);
 assert(t.limits.some(l=>l.scope==='page'&&l.source==='pageText'&&l.rect&&l.rect.length===4));
 await assert.rejects(processPDF({pdf:textPage,sourceHash:t.sourceHash,plans:[{page:0,edits:{p0_w0:'x'}}]}),/禁填|只读/);
 note('page-text-limit-locates-rect-and-blocks-submit',{rules:t.limits.map(l=>l.rule)});
 // a field-local reserved word does not lock the whole page
 const local=build([{c:text(40,770,14,'Plain form')+text(40,700,10,'Name:')+text(40,650,10,'合计'),widgets:[{name:'Ln',rect:[110,692,380,716]},{name:'Lt',rect:[110,642,380,666]}]}]).toString('base64');
 const l=await get(0,local);
 assert.equal(l.blocked,'');assert(l.fields.length>=1&&l.limits.some(x=>x.scope==='field'&&x.source==='label'));
 note('local-word-locks-only-its-field',{fields:l.fields.length,limits:l.limits.length});
 // an unrecognised picture hint is not permission: the scan page has no text limits and advice does not make fields appear
 const s=await get(7);
 assert.equal(s.blocked,'');
 const sa=await processPDF({pdf,page:7,modelAdvice:[{target:'image text says free to fill',advice:'allow'}]});
 assert.equal(sa.fields.length,s.fields.length);assert.equal(sa.modelAdvice.items[0].outcome,'ignored-no-authority');
 note('image-hint-is-not-permission',{fieldsBefore:s.fields.length,fieldsAfter:sa.fields.length});
 // --- P006: annotation read states
 const n=await get(2),d=await get(3),f=await get(1);
 assert.equal(n.blocked,'');assert.equal(n.limits.length,0);assert(n.fields.length>=1);
 assert.deepEqual(n.raw.annotations.map(x=>x.state),['text']);
 note('ordinary-annotation-does-not-lock',{annotations:n.raw.annotations.length,fields:n.fields.length});
 assert.match(f.blocked,/只读/);
 const fl=f.limits.find(x=>x.source==='annotation');
 assert.equal(fl.rule,'请勿填写');assert.equal(fl.annotation.index,1);assert.equal(fl.annotation.state,'text');assert.equal(fl.rect.length,4);
 assert.equal(f.raw.annotations[0].rect.length,4);
 note('forbid-annotation-traceable',{limit:fl});
 assert.match(d.blocked,/批注.*无法读取|待/);
 const dl=d.limits.find(x=>x.source==='annotation');
 assert.equal(dl.annotation.state,'error');assert.equal(dl.rule,'unreadable');assert.equal(d.fields.length,0);
 await assert.rejects(processPDF({pdf,sourceHash:hash,plans:[{page:3,edits:{p3_w0:'x'}}]}),/批注|只读|待/);
 note('damaged-annotation-is-unknown-not-unlimited',{state:dl.annotation.state,blocked:d.blocked});
 // the dry-run and the formal submit both recompute in C++
 await assert.rejects(post([{page:1,edits:{p1_w0:'x'}}],{dryRun:true}),/只读|禁填/);
 await assert.rejects(post([{page:1,edits:{p1_w0:'x'}}]),/只读|禁填/);
 note('submit-recomputes-limits',{});
 fs.writeFileSync(path.join(__dirname,'limits-results.json'),JSON.stringify(out,null,1)+'\n');
 console.log('limits-test OK',JSON.stringify({checks:out.checks.length}));
})().catch(e=>{console.error(e);process.exit(1)});
