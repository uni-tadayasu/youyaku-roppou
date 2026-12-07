import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const root=path.resolve('dist'),base='/youyaku-roppou/';
async function walk(p){const results=[];for(const e of await fs.readdir(p,{withFileTypes:true})){const f=path.join(p,e.name);if(e.isDirectory())results.push(...await walk(f));else results.push(f);}return results;}
const files=await walk(root);let htmlCount=0;const checked=new Set();
for(const f of files){if(f.endsWith('.js'))execFileSync(process.execPath,['--check',f]);if(!f.endsWith('.html'))continue;htmlCount++;const html=await fs.readFile(f,'utf8');assert.match(html,/<html lang="ja">/);assert.match(html,/<title>[^<]+<\/title>/);assert.match(html,/name="description"/);assert.match(html,/rel="canonical"/);assert.match(html,/KASAI SOLUTIONS/);assert.match(html,/<h1[ >]/);assert.match(html,/application\/ld\+json/);for(const match of html.matchAll(/(?:href|src)="([^"#]+)"/g)){const ref=match[1].split(/[?#]/)[0];if(!ref.startsWith(base))continue;let file=path.join(root,ref.slice(base.length));if(ref.endsWith('/'))file=path.join(file,'index.html');if(!checked.has(file)){await fs.access(file);checked.add(file);}}for(const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))JSON.parse(m[1]);}
const info=JSON.parse(await fs.readFile(path.join(root,'build-info.json'),'utf8'));assert.ok(htmlCount>150);assert.ok(info.lessons>=150);const manifest=JSON.parse(await fs.readFile(path.join(root,'manifest.webmanifest'),'utf8'));assert.equal(manifest.start_url,base);for(const i of manifest.icons)await fs.access(path.join(root,i.src.slice(base.length)));
const budgetFiles=['assets/app.js','assets/core.js','assets/render.js','assets/speech.js','assets/reading-follow.js','assets/styles.css','data/catalog.json'];let initialBytes=0;for(const f of budgetFiles)initialBytes+=(await fs.stat(path.join(root,f))).size;assert.ok(initialBytes<300_000,`initial text resources too large: ${initialBytes}`);
console.log(JSON.stringify({status:'passed',htmlPages:htmlCount,linksChecked:checked.size,initialTextBytes:initialBytes,...info},null,2));
