import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {LAW_IDS} from '../core.js';
const laws=LAW_IDS.map(id=>JSON.parse(fs.readFileSync(new URL(`../content/${id}.json`,import.meta.url),'utf8')));
const allTerms=new Set(laws.flatMap(l=>l.terms.flatMap(t=>[t.term,...(t.aliases||[])])));
test('all six fields have substantive lessons and official primary sources',()=>{
 for(const law of laws){assert.ok(law.lessons.length>=20,law.id);assert.ok(law.terms.length>=75,law.id);assert.ok(/^https:\/\/(laws\.e-gov\.go\.jp|elaws\.e-gov\.go\.jp)\//.test(law.sourceUrl),law.sourceUrl);assert.ok(law.sources.length>0);assert.equal(law.reviewedAt,'2026-12-06');}
});
test('lesson and glossary schemas have usable text and unique identities',()=>{
 const ids=new Set();for(const law of laws){const localTerms=new Set();for(const t of law.terms){assert.ok(t.term&&t.reading&&t.definition&&t.example,`${law.id}: ${t.term}`);assert.ok(!localTerms.has(t.term),`duplicate term: ${law.id}/${t.term}`);localTerms.add(t.term);}
 for(const l of law.lessons){assert.ok(!ids.has(l.id),`duplicate lesson ${l.id}`);ids.add(l.id);assert.ok(l.id.startsWith(law.id+'-'));for(const k of ['title','category','article','takeaway','summary','example','remember'])assert.ok(typeof l[k]==='string'&&l[k].trim(),`${l.id} ${k}`);assert.ok(l.summary.length>=80,`${l.id} explanation too short`);assert.equal(l.quiz.options.length,3);assert.equal(new Set(l.quiz.options).size,3);assert.ok(Number.isInteger(l.quiz.answer)&&l.quiz.answer>=0&&l.quiz.answer<3);assert.ok(l.quiz.explanation);for(const t of l.terms)assert.ok(allTerms.has(t),`${l.id} missing definition: ${t}`);}
 }
});
test('current criminal terminology includes custodial sentence',()=>{const criminal=laws.find(l=>l.id==='criminal');assert.ok(criminal.terms.some(t=>t.term==='拘禁刑'));assert.ok(criminal.lessons.some(l=>l.summary.includes('拘禁刑')));});
