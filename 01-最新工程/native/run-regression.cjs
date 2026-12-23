'use strict';
// Runs every regression script in order and keeps a committable summary. Usage: node native/run-regression.cjs
// Server-based UI tests use their own ports (ui 18792/18793, ui-v4 18795/18796, ui-v5 18797/18798, ui-v7 18808/18809, ui-v8 18816/18817, ui-extract 18826/18827); the 18766 service is never touched.
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const tests=['features-test','cross-page-test','widget-test','probe-test','import-test','actions-test','required-test','regions-test','frames-test',
 'limits-test','conflict-test','roles-test','tables-test','appearance-test','tour-test','test','ui-test','ui-v4-test','ui-v5-test','ui-tour-test',
 'classify-test','structure-test','checkbox-test','ui-v7-test','areas-test','ui-v8-test','ui-extract-test'];
const results=[];let failed=0;
for(const t of tests){
 const started=Date.now();
 const r=spawnSync(process.execPath,[path.join(__dirname,t+'.cjs')],{cwd:__dirname,encoding:'utf8',timeout:290000,maxBuffer:64<<20});
 const lines=(r.stdout||'').trim().split(/\r?\n/);
 const ok=r.status===0;if(!ok)failed++;
 results.push({test:t,ok,seconds:Math.round((Date.now()-started)/100)/10,last:ok?lines.slice(-1)[0].slice(0,160):((r.stderr||'').trim().split(/\r?\n/)[0]||'').slice(0,200)});
 console.log((ok?'PASS ':'FAIL ')+t);
}
const exe=path.join(__dirname,'pdfkit.exe');
fs.writeFileSync(path.join(__dirname,'regression-results.json'),JSON.stringify({exeSha256:crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex'),total:tests.length,failed,results},null,1)+'\n');
process.exitCode=failed?1:0;
