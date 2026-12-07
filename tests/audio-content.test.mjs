import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {loadContent} from '../scripts/load-content.mjs';
import {attachAudio} from '../scripts/audio-content.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const manifest=JSON.parse(await fs.readFile(path.join(root,'content/audio/manifest.json'),'utf8'));

test('every lesson, term, context and preview has matching text, visual cues and a real independent audio file',async()=>{
 const {laws,glossary}=await loadContent(root);
 const result=attachAudio(laws,glossary,manifest);
 assert.equal(laws.reduce((n,l)=>n+l.lessons.length,0),169);
 assert.equal(glossary.length,2099);
 assert.ok(result.files.length>2200);
 let totalBytes=0;
 for(let i=0;i<result.files.length;i+=32){
  await Promise.all(result.files.slice(i,i+32).map(async file=>{
   const data=await fs.readFile(path.join(root,file));totalBytes+=data.length;
   assert.equal(data.toString('ascii',4,8),'ftyp',`Not an MPEG-4 audio container: ${file}`);
   assert.equal(path.basename(file,'.m4a'),createHash('sha256').update(data).digest('hex'),`Audio bytes changed: ${file}`);
   assert.ok(data.length>500&&data.length<10_000_000);
  }));
 }
 assert.ok(totalBytes<800_000_000,'Narration exceeds the static-site audio budget');
 for(const term of glossary){
  assert.equal(term.audio.cues[0][1],0,'Each term starts in its own audio file');
  for(const context of Object.values(term.contexts||{}))assert.equal(context.audio.cues[0][1],0);
 }
 assert.ok(laws[0].lessons[0].audio.cues.every(c=>c.length===3),'Do not send duplicated narration text to the browser');
});

test('publishing rejects changed wording and mismatched timing instead of playing stale narration',async()=>{
 const {laws,glossary}=await loadContent(root);
 laws[0].lessons[0].title+='。変更後の本文';
 assert.throws(()=>attachAudio(laws,glossary,manifest),/Audio (cue count|text) changed/);
 const fresh=await loadContent(root),bad=structuredClone(manifest);
 bad.lessons[fresh.laws[0].lessons[0].id].cues[0].end=0;
 assert.throws(()=>attachAudio(fresh.laws,fresh.glossary,bad),/Invalid audio times/);
});

test('the generated narration carries its voice attribution and license',async()=>{
 const credit=await fs.readFile(path.join(root,'assets/audio/LICENSE.txt'),'utf8');
 assert.match(credit,/Nagoya Institute of Technology/);
 assert.match(credit,/creativecommons\.org\/licenses\/by\/3\.0/);
 assert.match(credit,/KASAI SOLUTIONS/);
});
