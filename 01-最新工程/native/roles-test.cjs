'use strict';
// v0.5.0 P025 + A026: role / label evidence, zone rule, missing heading, conflicts. Synthetic PDFs only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {build,recipes,text,box,line}=require('./v5-sample.cjs');
(async()=>{
 const {processPDF}=require('../server.cjs');
 const out={items:['P025','A026'],checks:[]};const note=(n,e={})=>out.checks.push({name:n,evidence:e});
 const get=async pg=>processPDF({pdf:build([pg]).toString('base64'),page:0});
 const brief=f=>({label:f.label,key:f.key,source:f.keySource,note:f.bindNote||'',role:f.roleEvidence&&f.roleEvidence.role,rule:f.roleEvidence&&f.roleEvidence.rule});
 // 1. two columns, both headings: each name goes to its own owner
 const two=await get(recipes.columns());
 const names=two.fields.filter(f=>f.label==='Name:');
 assert.equal(names.length,2);
 const left=names.find(f=>f.rect[0]<200),right=names.find(f=>f.rect[0]>300);
 assert.equal(left.key,'person.name');assert.equal(right.key,'other.name');
 for(const f of names){
  const ev=f.roleEvidence;assert.equal(ev.rule,'row-zone');assert(ev.heading.rect.length===4&&typeof ev.heading.distance==='number');
  assert(ev.label.text==='Name:'&&ev.label.rect.length===4&&typeof ev.label.distance==='number');
  assert(ev.candidates.length>=1&&Array.isArray(ev.zone));
 }
 assert.equal(left.roleEvidence.heading.text,'申请人资料');assert.equal(right.roleEvidence.heading.text,'紧急联系人');
 assert(right.roleEvidence.candidates.some(c=>c.text==='申请人资料'&&c.inZone===false));
 note('same-label-two-columns-each-bind-own-heading',{left:brief(left),right:brief(right)});
 // 2. right heading removed: the right-hand name must not be bound to the applicant, nor the other way round
 const lone=await get(recipes.columns({rightHeading:false}));
 const loneNames=lone.fields.filter(f=>f.label==='Name:');
 assert(loneNames.every(f=>f.key!=='other.name'));
 const loneRight=loneNames.find(f=>f.rect[0]>300),loneLeft=loneNames.find(f=>f.rect[0]<200);
 assert.equal(loneRight.key,'');assert(loneRight.review);assert.equal(loneRight.keySource,'noHeading');assert(/跨区|缺少角色标题/.test(loneRight.bindNote));
 assert.equal(loneLeft.key,'person.name','the headed left column keeps its own binding');
 const rightPhone=lone.fields.filter(f=>f.label==='Phone:'&&f.rect[0]>300);
 assert(rightPhone.length===1&&rightPhone[0].key===''&&rightPhone[0].review);
 note('missing-heading-never-binds-applicant',{fields:loneNames.map(brief)});
 // 3. heading removed on the left, right heading kept: left name has no heading of its own and must not borrow the right one
 const noLeft=await get(recipes.columns({leftHeading:false}));
 const nl=noLeft.fields.filter(f=>f.label==='Name:');
 const nlLeft=nl.find(f=>f.rect[0]<200);
 assert.notEqual(nlLeft.key,'other.name');assert.notEqual(nlLeft.key,'person.name');
 assert(nlLeft.bindNote);
 note('no-cross-zone-heading-borrowing',{left:brief(nlLeft)});
 // 4. role conflict: heading says applicant, field name says emergency contact
 const conflict=two.fields.find(f=>f.label==='Phone:'&&f.rect[0]<200);
 assert.equal(conflict.key,'');assert(conflict.review);assert(conflict.bindNote);
 note('role-conflict-clears-key',{field:brief(conflict)});
 const conf2=await get({c:text(50,716,12,'紧急联系人')+text(50,676,10,'Name:'),widgets:[{name:'applicant_name',rect:[100,668,260,692]}]});
 assert.equal(conf2.fields[0].key,'');assert.equal(conf2.fields[0].keySource,'roleConflict');
 note('block-vs-field-name-conflict',{field:brief(conf2.fields[0])});
 // 5. fallback name is marked separately
 const fb=two.fields.find(f=>f.label==='email');
 assert.equal(fb.keySource,'fieldName');assert.equal(fb.fallback,true);assert.equal(fb.key,'person.email');
 assert(two.fields.filter(f=>f.label==='Name:').every(f=>f.fallback===false));
 note('fallback-name-marked',{field:brief(fb)});
 // 6. static (no native fields) shares the same evidence: heading-less duplicate label is not the applicant
 const stat=await get({c:text(50,700,10,'Name:')+box(110,692,180,24)+text(50,500,12,'申请人资料')+text(50,460,10,'Name:')+box(110,452,180,24)});
 const sf=stat.fields.filter(f=>f.label==='Name:');
 const above=sf.find(f=>f.rect[1]>600),below=sf.find(f=>f.rect[1]<600);
 assert.equal(below.key,'person.name');assert.equal(below.roleEvidence.heading.text,'申请人资料');
 assert.equal(above.key,'');assert.equal(above.keySource,'noHeading');assert(/缺少角色标题/.test(above.bindNote));
 note('static-fields-share-the-evidence',{above:brief(above),below:brief(below)});
 // 7. a role word without a business definition never becomes the applicant
 const proxy=await get({c:text(50,700,12,'委托人')+text(50,660,10,'Name:')+box(110,652,180,24)});
 const pf=proxy.fields.find(f=>f.label==='Name:');
 assert.equal(pf.key,'');assert.equal(pf.keySource,'undefinedRole');assert(/没有业务定义/.test(pf.bindNote));
 note('undefined-role-not-applicant',{field:brief(pf)});
 // 8. ordinary single-person form without any heading still binds as before
 const plain=await get({c:text(50,700,10,'Name:')+box(110,692,180,24)+text(50,650,10,'Email:')+box(110,642,180,24)});
 assert.deepEqual(plain.fields.map(f=>f.key).sort(),['person.email','person.name']);
 note('plain-single-person-form-unchanged',{keys:plain.fields.map(f=>f.key)});
 // 9. the write path recomputes: a cleared key stays unmapped, and a model cannot supply the owner
 const pdf=build([recipes.columns({rightHeading:false})]).toString('base64');
 const a=await processPDF({pdf,page:0});
 assert.equal(a.fields.find(f=>f.label==='Name:'&&f.rect[0]>300).key,'');assert.equal(a.fields.find(f=>f.label==='Name:'&&f.rect[0]<200).key,'person.name');
 // ---- v0.5.0 review fixes (qa050): column-by-column evidence, explicit role sources, symmetric layouts
 const H=(x,t)=>text(x,716,12,t),Lb=(x,v)=>text(x,676,10,v),Wd=(x,name,tu)=>({name,tu,rect:[x,668,x+157,692]});
 const F=async(c,widgets)=>(await get({c,widgets})).fields;
 // (a) left heading only: the right column has no title and must be cleared, whatever the label
 for(const label of ['Phone:','Name:','Email:']){
  const f=await F(H(50,'紧急联系人')+Lb(50,'Name:')+Lb(320,label),[Wd(100,'l1'),Wd(370,'r1')]);
  const r=f.find(x=>x.rect[0]>300),l=f.find(x=>x.rect[0]<200);
  assert.equal(r.key,'',label+' right column');assert(r.review);assert.equal(r.keySource,'noHeading');assert(r.bindNote);
  assert.equal(l.key,'other.name');
 }
 // static twin of the same layout
 const stf=await F(H(50,'紧急联系人')+Lb(50,'Name:')+box(110,668,150,24)+Lb(320,'Phone:')+box(380,668,150,24),[]);
 assert.equal(stf.find(x=>x.rect[0]>300).key,'');assert.equal(stf.find(x=>x.rect[0]<200).key,'other.name');
 // (b) mirror: heading only on the right, left column untitled
 const mf=await F(Lb(50,'Phone:')+H(320,'申请人资料')+Lb(320,'Name:'),[Wd(100,'m1'),Wd(370,'m2')]);
 assert.equal(mf.find(x=>x.rect[0]<200).key,'');assert(mf.find(x=>x.rect[0]<200).review);
 assert.equal(mf.find(x=>x.rect[0]>300).key,'person.name');
 // (c) a heading without business definition in the same row: its column is not the applicant's, in both orders
 const uf=await F(H(50,'申请人资料')+H(320,'委托人')+Lb(50,'Name:')+Lb(320,'Phone:'),[Wd(100,'u1'),Wd(370,'u2')]);
 assert.equal(uf.find(x=>x.rect[0]>300).key,'');assert.equal(uf.find(x=>x.rect[0]>300).keySource,'undefinedRole');
 assert.equal(uf.find(x=>x.rect[0]<200).key,'person.name');
 const ur=await F(H(50,'委托人')+H(320,'申请人资料')+Lb(50,'Phone:')+Lb(320,'Name:'),[Wd(100,'v1'),Wd(370,'v2')]);
 assert.equal(ur.find(x=>x.rect[0]<200).key,'');assert.equal(ur.find(x=>x.rect[0]>300).key,'person.name');
 // (d) shared label with one heading: only the headed one binds, not through duplicate keys
 const bs=await F(H(50,'紧急联系人')+Lb(50,'Name:')+Lb(320,'Name:'),[Wd(100,'w1'),Wd(370,'w2')]);
 assert.equal(bs.find(x=>x.rect[0]<200).key,'other.name');assert.equal(bs.find(x=>x.rect[0]>300).key,'');
 // (e) ordinary single-person form with two fields on one row still binds
 const sp=await F(H(50,'申请人资料')+Lb(50,'Name:')+Lb(260,'Phone:'),[{name:'s1',rect:[100,668,240,692]},{name:'s2',rect:[310,668,450,692]}]);
 assert.deepEqual(sp.map(f=>f.key).sort(),['person.name','person.phone']);
 note('column-evidence-and-untitled-columns',{cases:['left-only x3 labels','static twin','mirror','undefined-right','undefined-left','shared-label','single-person-row']});
 // ---- explicit role sources: block, label, field name, alternate name are checked one by one
 const clash=await F(H(50,'紧急联系人')+Lb(50,'Name:'),[Wd(100,'applicant_name','emergency_contact')]);
 assert.equal(clash[0].key,'');assert.equal(clash[0].keySource,'roleConflict');
 assert(/域名「applicant_name」=申请人/.test(clash[0].bindNote)&&/区块标题「紧急联系人」=其他人/.test(clash[0].bindNote)&&/备用名「emergency_contact」=其他人/.test(clash[0].bindNote));
 const clash2=await F(H(50,'申请人资料')+Lb(50,'Name:'),[Wd(100,'n1','emergency_contact')]);
 assert.equal(clash2[0].key,'');assert(/备用名「emergency_contact」=其他人/.test(clash2[0].bindNote));
 const sc=await F(H(50,'紧急联系人')+Lb(50,'申请人姓名')+box(110,668,160,24),[]);
 assert.equal(sc[0].key,'');assert.equal(sc[0].keySource,'roleConflict');assert(/标签「申请人姓名」=申请人/.test(sc[0].bindNote));
 const sc2=await F(H(50,'申请人资料')+Lb(50,'紧急联系人姓名:')+box(200,668,160,24),[]);
 assert.equal(sc2[0].key,'');assert.equal(sc2[0].keySource,'roleConflict');
 // positive: every source agrees
 assert.equal((await F(H(50,'紧急联系人')+Lb(50,'Name:'),[Wd(100,'emergency_name','emergency_contact')]))[0].key,'other.name');
 assert.equal((await F(H(50,'申请人资料')+Lb(50,'Name:'),[Wd(100,'applicant_name','applicant')]))[0].key,'person.name');
 assert.notEqual((await F(H(50,'紧急联系人')+Lb(50,'紧急联系人姓名:')+box(200,668,160,24),[]))[0].keySource,'roleConflict');
 note('explicit-role-sources-checked-separately',{conflict:clash[0].bindNote,staticConflict:sc[0].bindNote});
 fs.writeFileSync(path.join(__dirname,'roles-results.json'),JSON.stringify(out,null,1)+'\n');
 console.log('roles-test OK',JSON.stringify({checks:out.checks.length}));
})().catch(e=>{console.error(e);process.exit(1)});
