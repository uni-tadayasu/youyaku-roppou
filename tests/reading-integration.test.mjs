import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {LAW_IDS,emptyProgress,makeMatcher,lessonReadingParts,pronounce} from '../core.js';
import {renderReader} from '../render.js';
import {ReaderSpeech} from '../speech.js';

const laws=LAW_IDS.map(id=>JSON.parse(fs.readFileSync(new URL(`../content/${id}.json`,import.meta.url),'utf8')));
const common=fs.readdirSync(new URL('../content/',import.meta.url)).filter(f=>/^common(?:-[a-z0-9]+)?\.json$/.test(f)).flatMap(f=>JSON.parse(fs.readFileSync(new URL(`../content/${f}`,import.meta.url),'utf8')));
const glossary=[...laws.flatMap(l=>l.terms),...common],matcher=makeMatcher(glossary);

test('every spoken target exists exactly once in all 169 rendered lessons, in both reading modes',()=>{
 for(const law of laws)for(const lesson of law.lessons){
  const html=renderReader(law,lesson,glossary,emptyProgress(),'/youyaku-roppou/');
  const targets=[...html.matchAll(/data-speech-target="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(targets).size,targets.length,lesson.id);
  for(const mode of ['short','full']){
   const speech=new ReaderSpeech({synth:null,Utterance:null});
   speech.load(lessonReadingParts(lesson,mode,matcher).map(p=>({...p,text:pronounce(p.text)})));
   for(const part of speech.queue)assert.ok(targets.includes(part.target),`${lesson.id}: ${part.target}`);
  }
 }
});

test('pronunciation splitting, pause, glossary interruption and restoration preserve visual targets',()=>{
 const spoken=[],states=[];
 const synth={getVoices:()=>[],resume(){},cancel(){},speak(u){spoken.push(u);}};
 class Utterance{constructor(text){this.text=text;}}
 const speech=new ReaderSpeech({synth,Utterance,onChange:s=>states.push(s)});
 speech.load([{block:'summary',target:'summary-0',text:pronounce('国民主権'.repeat(20))},{block:'summary',target:'summary-1',text:'次の説明。'}]);
 assert.ok(speech.queue.length>2);
 assert.ok(speech.queue.slice(0,-1).every(p=>p.target==='summary-0'));
 speech.play();speech.seek(speech.queue.length-1);
 assert.equal(speech.snapshot().target,'summary-1');
 const saved=speech.capture(),cancelled=spoken.at(-1);
 speech.load([{block:'term',target:'word-definition-0',text:'用語の意味。'}],'term');speech.play();
 cancelled.onend();assert.equal(speech.snapshot().target,'word-definition-0');
 speech.restore(saved);assert.equal(speech.snapshot().target,'summary-1');assert.equal(speech.status,'paused');
 speech.play();assert.equal(states.at(-1).target,'summary-1');
 spoken.at(-1).onend();assert.equal(speech.status,'ended');assert.equal(speech.snapshot().target,undefined);
});
