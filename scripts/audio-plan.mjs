/** Build the exact, pronounce-normalized queues consumed by the media player. */
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {LAW_IDS,lessonReadingParts,readingParts,makeMatcher,pronounce} from '../core.js';
import {loadContent} from './load-content.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
function option(name,fallback){const i=args.indexOf(name);return i<0?fallback:args[i+1];}
const dataOption=option('--data',null);
const data=dataOption?path.resolve(dataOption):null;
const output=path.resolve(option('--output',path.join(root,'..','audio-research','work','plan.json')));
const {laws,glossary}=data?{
  laws:await Promise.all(LAW_IDS.map(id=>fs.readFile(path.join(data,`${id}.json`),'utf8').then(JSON.parse))),
  glossary:JSON.parse(await fs.readFile(path.join(data,'glossary.json'),'utf8')),
}:await loadContent(root);
const matcher=makeMatcher(glossary);
const tracks=new Map();
function register(queue){
  const parts=queue.map(({target,text})=>({target:target||'preview',text:pronounce(text)}));
  if(parts.some(p=>!p.text.trim()))throw new Error('Empty spoken cue');
  const id=createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  if(!tracks.has(id))tracks.set(id,{id,parts});
  return {track:id};
}
const lessons={};
for(const law of laws){
  for(const lesson of law.lessons)lessons[lesson.id]=register(lessonReadingParts(lesson,'full',matcher));
}
function termQueue(term,variant){
  const item={...term,...variant};
  return [{target:'word-title',text:item.reading||term.term},
    ...readingParts(item.definition,'word-definition'),
    ...(item.example?[{target:'word-example-heading',text:'たとえば。'},...readingParts(item.example,'word-example')]:[])];
}
const terms={};
for(const term of [...glossary].sort((a,b)=>a.term<b.term?-1:a.term>b.term?1:0)){
  const item={default:register(termQueue(term)),contexts:{}};
  for(const lawId of Object.keys(term.contexts||{}).sort())item.contexts[lawId]=register(termQueue(term,term.contexts[lawId]));
  terms[term.term]=item;
}
const preview=register([{target:'preview',text:'ようやくろっぽう。聴いて、わかる。六法を、もっと身近に。'}]);
const allTracks=[...tracks.values()].sort((a,b)=>a.id<b.id?-1:1);
const uniqueParts=new Set(allTracks.flatMap(t=>t.parts.map(p=>p.text)));
const stats={lessons:Object.keys(lessons).length,terms:glossary.length,
  contexts:Object.values(terms).reduce((n,t)=>n+Object.keys(t.contexts).length,0),
  tracks:allTracks.length,cues:allTracks.reduce((n,t)=>n+t.parts.length,0),
  uniquePhrases:uniqueParts.size,characters:[...uniqueParts].reduce((n,t)=>n+[...t].length,0)};
const plan={version:1,voice:'mei',
  engine:{package:'pyopenjtalk-plus',version:'0.4.1.post10',speed:1,halfTone:0,sampleRate:48000,
    predictNani:false,useSudachiKanjiYomi:true,normalizeMode:'None'},
  pcm:{leadMs:80,trailMs:120,threshold:12,peak:0.87},
  encoding:{codec:'aac',profile:'aac_low',sampleRate:24000,channels:1,bitrate:32000},
  lessons,terms,preview,tracks:allTracks,stats};
plan.inputHash=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
await fs.mkdir(path.dirname(output),{recursive:true});
await fs.writeFile(output,JSON.stringify(plan));
console.log(JSON.stringify({...stats,inputHash:plan.inputHash,output},null,2));
