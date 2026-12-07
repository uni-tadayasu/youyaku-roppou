import assert from 'node:assert/strict';
import {lessonReadingParts,readingParts,makeMatcher,pronounce} from '../core.js';

export const PREVIEW_TEXT='ようやくろっぽう。聴いて、わかる。六法を、もっと身近に。';
export function termParts(term){
 return [{block:'term',target:'word-title',text:term.reading||term.term},...readingParts(term.definition,'word-definition'),...(term.example?[{block:'term',target:'word-example-heading',text:'たとえば。'},...readingParts(term.example,'word-example')]:[])].map(p=>({...p,text:pronounce(p.text)}));
}

// Check the actual narrated text, not just an item ID, before publishing audio.
// Browser data only needs the URL and small time cues; source text stays here.
export function attachAudio(laws,glossary,manifest){
 assert.equal(manifest.version,1,'Unsupported audio manifest');
 const files=new Set(),matcher=makeMatcher(glossary);
 let tracks=0,cues=0;
 function compact(track,parts,label){
  assert.ok(track&&/^assets\/audio\/[a-zA-Z0-9_-]+\.m4a$/.test(track.src),`Missing audio: ${label}`);
  assert.equal(track.cues?.length,parts.length,`Audio cue count changed: ${label}. Regenerate narration.`);
  let previous=0;
  track.cues.forEach((cue,i)=>{
   assert.equal(cue.text,parts[i].text,`Audio text changed: ${label}/${i}. Regenerate narration.`);
   assert.equal(cue.target??null,parts[i].target??null,`Audio target changed: ${label}/${i}`);
   assert.ok(Number.isFinite(cue.start)&&Number.isFinite(cue.end)&&cue.start>=previous-0.002&&cue.end>cue.start,`Invalid audio times: ${label}/${i}`);
   previous=cue.end;
  });
  files.add(track.src);tracks++;cues+=parts.length;
  return {src:track.src,cues:track.cues.map(c=>[c.target??null,c.start,c.end])};
 }
 for(const law of laws)for(const lesson of law.lessons){
  const parts=lessonReadingParts(lesson,'full',matcher).map(p=>({...p,text:pronounce(p.text)}));
  lesson.audio=compact(manifest.lessons?.[lesson.id],parts,lesson.id);
 }
 for(const term of glossary){
  const source=manifest.terms?.[term.term];
  term.audio=compact(source?.default,termParts(term),term.term);
  for(const [law,context] of Object.entries(term.contexts||{}))context.audio=compact(source?.contexts?.[law],termParts({...term,...context}),`${term.term}/${law}`);
 }
 const preview=compact(manifest.preview,[{block:'test',target:'preview',text:PREVIEW_TEXT}],'preview');
 return {files:[...files].sort(),preview,tracks,cues};
}
