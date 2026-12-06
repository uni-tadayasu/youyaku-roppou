import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dist=path.join(root,'dist');
const manifestPath=path.join(root,'.pages-manifest.json');
const check=process.argv.includes('--check');
const rootFiles=new Set(['index.html','404.html','.nojekyll','sw.js','manifest.webmanifest','sitemap.xml','robots.txt','build-info.json']);
const safe=p=>typeof p==='string'&&!p.includes('..')&&!path.isAbsolute(p)&&(rootFiles.has(p)||/^(?:learn|dictionary|review|about|data|assets)\/[a-zA-Z0-9_./-]+$/.test(p));
async function walk(dir,prefix=''){
 const files=[];
 for(const entry of await fs.readdir(dir,{withFileTypes:true})){
  const relative=prefix+entry.name;
  if(entry.isDirectory())files.push(...await walk(path.join(dir,entry.name),relative+'/'));
  else if(entry.isFile())files.push(relative);
  else throw new Error(`Unsupported generated entry: ${relative}`);
 }
 return files.sort();
}
const files=await walk(dist);
assert.ok(files.length>180,'Build dist before preparing Pages');
assert.ok(files.every(safe),'Unexpected output path');
let previous=[];
try{previous=JSON.parse(await fs.readFile(manifestPath,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
assert.ok(Array.isArray(previous)&&previous.every(safe),'Invalid Pages manifest');
if(check){
 assert.deepEqual(previous,files,'Run npm run prepare:pages and commit the generated files');
 for(const file of files){
  const [built,published]=await Promise.all([fs.readFile(path.join(dist,file)),fs.readFile(path.join(root,file))]);
  assert.ok(built.equals(published),`Stale published file: ${file}. Run npm run prepare:pages.`);
 }
 console.log(`Pages source verified: ${files.length} files match the build.`);
}else{
 const retained=new Set(files);
 for(const old of previous)if(!retained.has(old))await fs.rm(path.join(root,old),{force:true});
 for(const file of files){
  const target=path.join(root,file);
  await fs.mkdir(path.dirname(target),{recursive:true});
  await fs.copyFile(path.join(dist,file),target);
 }
 await fs.writeFile(manifestPath,JSON.stringify(files,null,2)+'\n');
 console.log(`Prepared ${files.length} files for the existing main/root Pages publication.`);
}
