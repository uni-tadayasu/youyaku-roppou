import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {LAW_IDS,readingParts,lessonReadingParts,makeMatcher,annotate} from '../core.js';

test('reading parts preserve exact original text, punctuation, spaces and Unicode',()=>{
  const text='  第一文。\n\t第二文！　第三文？\r\n長い文、'+('法律を学ぶ😀 '.repeat(9))+'終わり。  ';
  const parts=readingParts(text,'summary',null,12);
  assert.equal(parts.map(p=>p.text).join(''),text);
  assert.ok(parts.every(p=>p.text.length>0&&p.text.isWellFormed()));
  assert.deepEqual(parts.map(p=>p.target),parts.map((_,i)=>`summary-${i}`));
  assert.deepEqual(readingParts('','summary'),[]);
  assert.deepEqual(readingParts('第一文。第二文！第三文？','example').map(p=>p.text),['第一文。','第二文！','第三文？']);
});

test('long phrases prefer a comma or space after halfway',()=>{
  const prefix='あ'.repeat(26);
  for(const separator of ['、',' ','\t']){
    const text=prefix+separator+'い'.repeat(60);
    const parts=readingParts(text,'summary');
    assert.equal(parts[0].text,prefix+separator);
    assert.ok(parts.every(p=>p.text.length<=48));
    assert.equal(parts.map(p=>p.text).join(''),text);
  }
});

test('glossary matches and aliases stay intact even across a planned split',()=>{
  const term='離婚後の共同親権と親権の単独行使',long='法律'.repeat(30),alias='特別な別の名称';
  const matcher=makeMatcher([{term},{term:long},{term:'別称',aliases:[alias]}]);
  const text='あ'.repeat(40)+term+'。'+long+'。'+'い'.repeat(45)+alias+'。';
  matcher.re.lastIndex=17;
  const parts=readingParts(text,'summary',matcher);
  assert.equal(matcher.re.lastIndex,0);
  assert.equal(parts.map(p=>p.text).join(''),text);
  assert.ok(parts.some(p=>p.text.includes(term)));
  assert.ok(parts.some(p=>p.text.includes(long)));
  assert.ok(parts.some(p=>p.text.includes(alias)));
  const whole=annotate(text,matcher).match(/data-term=/g).length;
  const split=parts.reduce((n,p)=>n+(annotate(p.text,matcher).match(/data-term=/g)||[]).length,0);
  assert.equal(split,whole);
  matcher.re.lastIndex=7;
  assert.deepEqual(readingParts(text,'summary',matcher),parts);
  assert.equal(matcher.re.lastIndex,0);
});

test('short and full lessons use stable targets and the prescribed section headings',()=>{
  const lesson={title:'題名。',takeaway:'要約です。',summary:'詳しい解説。',example:'具体例です。',remember:'覚える文。'};
  const short=lessonReadingParts(lesson,'short'),full=lessonReadingParts(lesson);
  assert.deepEqual(short.map(p=>p.target),['title-0','takeaway-heading','takeaway-0']);
  assert.deepEqual(full.filter(p=>p.target.endsWith('-heading')), [
    {block:'takeaway',target:'takeaway-heading',text:'ひとことで言うと。'},
    {block:'summary',target:'summary-heading',text:'もう少し、くわしく。'},
    {block:'example',target:'example-heading',text:'たとえば、こんな場面。'},
    {block:'remember',target:'remember-heading',text:'覚えるなら、この一文。'}
  ]);
  assert.deepEqual(full.slice(0,short.length),short);
  assert.equal(new Set(full.map(p=>p.target)).size,full.length);
  assert.equal(full.filter(p=>p.block==='title').map(p=>p.text).join(''),lesson.title);
});

test('every published lesson preserves all blocks and glossary buttons in both reading modes',()=>{
  const folder=new URL('../content/',import.meta.url);
  const laws=LAW_IDS.map(id=>JSON.parse(fs.readFileSync(new URL(`${id}.json`,folder),'utf8')));
  const common=fs.readdirSync(folder).filter(f=>/^common(?:-[a-z0-9]+)?\.json$/.test(f)).flatMap(f=>JSON.parse(fs.readFileSync(new URL(f,folder),'utf8')));
  const matcher=makeMatcher([...laws.flatMap(l=>l.terms),...common]);
  for(const lesson of laws.flatMap(l=>l.lessons))for(const mode of ['short','full']){
    const parts=lessonReadingParts(lesson,mode,matcher);
    assert.equal(new Set(parts.map(p=>p.target)).size,parts.length,lesson.id);
    const blocks=mode==='short'?['title','takeaway']:['title','takeaway','summary','example','remember'];
    for(const block of blocks){
      const content=parts.filter(p=>p.block===block&&!p.target.endsWith('-heading'));
      assert.equal(content.map(p=>p.text).join(''),lesson[block],`${lesson.id}: ${block}`);
      const expected=(annotate(lesson[block],matcher).match(/data-term=/g)||[]).length;
      assert.equal(content.reduce((n,p)=>n+(annotate(p.text,matcher).match(/data-term=/g)||[]).length,0),expected,`${lesson.id}: ${block} glossary`);
    }
    assert.equal(matcher.re.lastIndex,0);
  }
});
