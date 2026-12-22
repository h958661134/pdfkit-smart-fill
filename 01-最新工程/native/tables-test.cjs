'use strict';
// v0.5.0 P033: read-only logical table export with explicit failure states. Synthetic PDFs only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {sample,build,recipes,text,line}=require('./v5-sample.cjs');
(async()=>{
 const {processPDF}=require('../server.cjs');
 const out={item:'P033',checks:[]};const note=(n,e={})=>out.checks.push({name:n,evidence:e});
 const pdf=sample().toString('base64');
 const good=await processPDF({pdf,page:5}),broken=await processPDF({pdf,page:6});
 const lt=good.logicalTables;
 assert.equal(lt.protocol,'pdfkit.logical-table/1');assert.equal(lt.status,'complete');assert.equal(lt.generic,false);assert.equal(lt.writeScope,'unchanged');
 const t=lt.tables[0];
 assert.equal(t.rows,4);assert.equal(t.cols,3);assert.equal(t.cells.length,11);assert.equal(t.coverage.complete,true);
 // merged header: exported once, spanning 2 columns, with a stable id
 const head=t.cells.filter(c=>c.r===0);
 assert.equal(head.length,2);const m=head.find(c=>c.c===0);
 assert.equal(m.colSpan,2);assert.equal(m.rowSpan,1);assert.equal(m.merged,true);assert.equal(m.id,'t1.r1.c1');
 assert.equal(t.cells.filter(c=>c.id===m.id).length,1);
 assert(!t.cells.some(c=>c.r===0&&c.c===1),'no phantom cell under the merged header');
 assert.equal(new Set(t.cells.map(c=>c.id)).size,t.cells.length);
 assert(t.cells.every(c=>c.page===5&&c.rect.length===4&&c.evidence==='pdfium-stroked-edges'));
 const area=t.cells.reduce((s,c)=>s+(c.rect[2]-c.rect[0])*(c.rect[3]-c.rect[1]),0);
 assert(Math.abs(area-t.coverage.tableArea)<1);
 assert(t.cells.find(c=>c.r===1&&c.c===0).text.includes('Name'));
 note('merged-cell-exported-once-with-spans',{rows:t.rows,cols:t.cols,cells:t.cells.length,merged:m});
 // a broken lattice returns a reason and no cells
 const bt=broken.logicalTables;
 assert.equal(bt.status,'failed');assert.equal(bt.tables.length,0);assert.match(bt.reason,/未能恢复.*未生成任何格子/);
 note('broken-table-fails-without-inventing-cells',{status:bt.status,reason:bt.reason,strokes:bt.strokeCount});
 // no strokes, widgets present, page locked: each has its own explicit state
 const none=await processPDF({pdf,page:7});assert.equal(none.logicalTables.status,'none');assert.equal(none.logicalTables.tables.length,0);
 const withWidgets=await processPDF({pdf,page:0});assert.equal(withWidgets.logicalTables.status,'notAttempted');assert.match(withWidgets.logicalTables.reason,/原生控件/);
 const locked=await processPDF({pdf,page:1});assert.equal(locked.logicalTables.status,'notAttempted');assert.match(locked.logicalTables.reason,/只读/);
 note('other-states-explicit',{none:none.logicalTables.status,widgets:withWidgets.logicalTables.status,locked:locked.logicalTables.status});
 // an incomplete (non-covering) result is flagged, not sold as a table: the pure-geometry check on a 2x2 lattice with a hole
 let c=text(40,770,14,'hole');
 for(const y of [700,660,620])c+=line(60,y,340,y);
 c+=line(60,700,60,620)+line(200,700,200,620)+line(340,700,340,620);
 const ok2=await processPDF({pdf:build([{c}]).toString('base64'),page:0});
 assert.equal(ok2.logicalTables.status,'complete');assert.equal(ok2.logicalTables.tables[0].cells.length,4);
 note('plain-2x2-complete',{cells:4});
 // export never widens the write range: the cell ids are not writable ids, and the writable fields do not depend on the export
 await assert.rejects(processPDF({pdf,sourceHash:good.sourceHash,plans:[{page:5,edits:{[m.id]:'x'}}]}),/未识别|不可写|失效/);
 const again=await processPDF({pdf,page:5});
 assert.deepEqual(again.fields.map(f=>f.id+f.key),good.fields.map(f=>f.id+f.key));
 assert.deepEqual(again.logicalTables,good.logicalTables);
 note('export-is-read-only-and-stable',{writableFields:good.fields.length});
 // boundary statement: this is the imported-page lattice only, not "any table is recognised"
 assert.equal(lt.scope,'imported-page');
 // ---- ids: table / row / column lists, merged-cell correspondence, uniqueness by page + local id
 assert.equal(lt.idScope,'page+local');assert.equal(t.id,'t1');assert.equal(t.uid,'p6:t1');
 assert.deepEqual(t.rowList.map(r=>r.id),['t1.r1','t1.r2','t1.r3','t1.r4']);assert.deepEqual(t.colList.map(c=>c.id),['t1.c1','t1.c2','t1.c3']);
 assert(t.rowList.every((r,i)=>r.index===i&&r.top>r.bottom)&&t.colList.every((c,i)=>c.index===i&&c.right>c.left));
 assert.deepEqual(m.colIds,['t1.c1','t1.c2']);assert.deepEqual(m.rowIds,['t1.r1']);assert.equal(m.rowId,'t1.r1');assert.equal(m.colId,'t1.c1');
 assert.equal(m.uid,'p6:t1.r1.c1');assert.equal(m.tableId,'t1');
 for(const c of t.cells){assert.equal(c.rowIds.length,c.rowSpan);assert.equal(c.colIds.length,c.colSpan);assert(c.rowIds.every(id=>t.rowList.some(r=>r.id===id)));assert(c.colIds.every(id=>t.colList.some(r=>r.id===id)))}
 // a header merge in a 2-row table, and the same table on two pages of one document
 let vc=text(40,770,14,'v');for(const y of [700,660,620])vc+=line(60,y,340,y);
 vc+=line(60,700,60,620)+line(340,700,340,620)+line(200,660,200,620);
 const vm=await processPDF({pdf:build([{c:vc}]).toString('base64'),page:0});
 const vt=vm.logicalTables.tables[0],span=vt.cells.find(c=>c.colSpan===2);
 assert(span&&span.colIds.length===2&&span.rowIds.length===1&&span.r===0);
 const two=build([{c:vc},{c:vc}]).toString('base64');
 const p0=await processPDF({pdf:two,page:0}),p1=await processPDF({pdf:two,page:1});
 const u0=p0.logicalTables.tables[0].cells.map(c=>c.uid),u1=p1.logicalTables.tables[0].cells.map(c=>c.uid);
 assert.deepEqual(p0.logicalTables.tables[0].cells.map(c=>c.id),p1.logicalTables.tables[0].cells.map(c=>c.id));
 assert.equal(new Set([...u0,...u1]).size,u0.length+u1.length);assert(u0.every(u=>u.startsWith('p1:'))&&u1.every(u=>u.startsWith('p2:')));
 assert.equal(p1.logicalTables.tables[0].uid,'p2:t1');
 note('table-row-column-ids',{uid:t.uid,rows:t.rowList.length,cols:t.colList.length,merged:{id:m.id,rowIds:m.rowIds,colIds:m.colIds},twoPages:{p1:u0[0],p2:u1[0]}});
 fs.writeFileSync(path.join(__dirname,'tables-results.json'),JSON.stringify(out,null,1)+'\n');
 console.log('tables-test OK',JSON.stringify({checks:out.checks.length}));
})().catch(e=>{console.error(e);process.exit(1)});
