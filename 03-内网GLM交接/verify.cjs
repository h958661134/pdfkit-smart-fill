'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const base=path.resolve(__dirname,'..'),manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'sha256.json'),'utf8'));
let failed=0;
for(const [file,expected] of Object.entries(manifest)){
 const full=path.resolve(base,file);
 try{
  if(!full.startsWith(base+path.sep)||crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex')!==expected)throw Error();
 }catch{console.error('Mismatch:',file);failed++}
}
console.log('Files:',Object.keys(manifest).length,'Mismatches:',failed);
if(failed)process.exitCode=1;
