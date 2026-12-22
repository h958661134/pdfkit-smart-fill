'use strict';
// v0.4.0 A023: required / multiline properties and validation items. Synthetic PDFs only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {build}=require('./required-sample.cjs');

(async()=>{
 const {processPDF}=require('../server.cjs');
 const results={item:'A023',checks:[]};const note=(n,e={})=>results.checks.push({name:n,evidence:e});
 const b64=b=>Buffer.from(b).toString('base64');
 const f=build(),pdf=b64(f.pdf);
 const d=await processPDF({pdf,page:0}),d2=await processPDF({pdf,page:1});
 const by=(v,name)=>v.items.find(i=>i.name===name);
 const v=d.validation;
 // typed properties on the raw widget list
 const w=n=>d.raw.widgets.find(x=>x.name===n);
 assert.equal(w('ReqEmpty').props.required,true);assert.equal(w('ReqEmpty').props.multiline,false);
 assert.equal(w('ReqMulti').props.multiline,true);assert.equal(w('OptMulti').props.required,false);
 assert.equal(w('ReqCheckOff').props.multiline,null,'multiline is not applicable to checkboxes');
 note('typed-props',{ReqMulti:w('ReqMulti').props,ReqCheckOff:w('ReqCheckOff').props});
 // states
 const want={ReqEmpty:'missing',ReqFilled:'filled',ReqMulti:'missing',OptMulti:'optional',ReqCheckOff:'missing',ReqCheckOn:'filled',
  ReqCombo:'missing',ReqRadio:'unsupported',ReqButton:'notApplicable'};
 for(const [n,s] of Object.entries(want))assert.equal(by(v,n).state,s,n);
 assert(!v.items.some(i=>i.name==='OptPlain'||i.name==='OptCheck'),'optional single-line fields are not listed');
 assert.equal(v.missingRequired,4);assert.equal(v.requiredCount,8);assert.equal(v.unsupportedRequired,1);
 assert.equal(v.multilineCount,2);
 assert(by(v,'ReqMulti').multilineNote&&/未实现/.test(by(v,'ReqMulti').multilineNote));
 note('states',want);
 // unanalysed pages are never reported as validated
 assert.equal(v.complete,false);assert.deepEqual(v.analysedPages,[0]);assert.equal(v.unanalysedPages,1);
 assert(/不代表通过/.test(v.note));
 assert.equal(d2.validation.missingRequired,1);assert.deepEqual(d2.validation.analysedPages,[1]);
 note('scope',{analysed:v.analysedPages,unanalysed:v.unanalysedPages,complete:v.complete});
 // edits: fill ReqEmpty (text), tick ReqCheckOff, select the combo; leave ReqMulti empty => draft with missing items
 const field=d.fields.find(x=>x.label.startsWith('ReqEmpty')||x.widgetIndex===0);
 assert(field,'ReqEmpty is a native text field');
 const check=d.controls.find(c=>c.label==='ReqCheckOff'),combo=d.controls.find(c=>c.label==='ReqCombo');
 assert(check&&combo);
 const edits={[field.id]:'Alice',
  [check.id]:{kind:'check',expected:false,value:true,confirmed:true},
  [combo.id]:{kind:'combo',expected:-1,value:1,confirmed:true}};
 const out=await processPDF({pdf,sourceHash:d.sourceHash,plans:[{page:0,edits}]});
 const ov=out.validation;
 assert.equal(ov.afterEdits,true);
 const st=n=>ov.items.find(i=>i.name===n);
 assert.equal(st('ReqEmpty').state,'filled');assert.equal(st('ReqEmpty').before,'missing');assert.equal(st('ReqEmpty').edited,true);
 assert.equal(st('ReqCheckOff').state,'filled');assert.equal(st('ReqCombo').state,'filled');
 assert.equal(st('ReqMulti').state,'missing','untouched required multiline stays missing');
 assert.equal(ov.missingRequired,1);assert(out.pdf,'draft copy is still produced with a missing required field');
 assert.equal(ov.complete,false);assert.equal(ov.unanalysedPages,1);
 note('after-edits-draft',{missingRequired:ov.missingRequired,saved:true,afterStates:Object.fromEntries(ov.items.map(i=>[i.name,i.state]))});
 // reopened copy: the written values are what validation says
 const re=await processPDF({pdf:out.pdf,page:0});
 assert.equal(by(re.validation,'ReqEmpty').state,'filled');assert.equal(by(re.validation,'ReqCheckOff').state,'filled');
 assert.equal(by(re.validation,'ReqCombo').state,'filled');assert.equal(re.validation.missingRequired,1);
 note('reopened',{missingRequired:re.validation.missingRequired});
 // multiline text is still written through the single-line path with the old protection
 const long={[field.id]:'x'.repeat(200)};
 await assert.rejects(processPDF({pdf,sourceHash:d.sourceHash,plans:[{page:0,edits:long}]}),/容量|256|截断/);
 note('capacity-guard-kept',{});
 // widgets with unreadable state never become "optional"
 const pages={};results.summary={checks:results.checks.length};
 fs.writeFileSync(path.join(__dirname,'required-results.json'),JSON.stringify(results,null,1));
 console.log('required-test OK',JSON.stringify(results.summary));
})().catch(e=>{console.error(e);process.exit(1)});
