import test from 'node:test';
import assert from 'node:assert/strict';
import {annotate,makeMatcher,splitSpeech,normalize,sanitizeProgress,emptyProgress,streak,pronounce} from '../core.js';
import {ReaderSpeech} from '../speech.js';
test('glossary chooses the longest term and never creates unsafe markup',()=>{
 const matcher=makeMatcher([{term:'善意',reading:'ぜんい'},{term:'善意無過失',reading:'ぜんいむかしつ'},{term:'第三者',reading:'だいさんしゃ',aliases:['第三者等']}]);
 const html=annotate('善意無過失の第三者等 <img src=x onerror=alert(1)>',matcher);
 assert.equal((html.match(/data-term=/g)||[]).length,2);assert.match(html,/data-term="善意無過失"/);assert.ok(!html.includes('<img'));assert.match(html,/&lt;img/);
 assert.equal(annotate('善意',matcher),annotate('善意',matcher));
});
test('speech segmentation preserves content and keeps utterances short',()=>{
 const text='契約は、申込みと承諾の合致で成立します。'+('とても長い文章、'.repeat(35))+'終わりです。';
 const parts=splitSpeech(text,85);assert.ok(parts.length>3);assert.ok(parts.every(x=>x.length<=85));assert.equal(parts.join(''),text);
});
test('kana search accepts width and script differences',()=>{assert.equal(normalize('ゼンイ'),normalize('ぜんい'));assert.equal(normalize('ｻｲﾊﾞﾝ'),normalize('さいばん'));});
test('legal pronunciation leaves inflected general words intact',()=>{assert.equal(pronounce('支払う。引渡し、売上げ、貸付け。'), '支払う。引渡し、売上げ、貸付け。');assert.equal(pronounce('債権の相殺と請求の認諾'),'さいけんのそうさいと請求のにんだく');});
test('backup import rejects unknown IDs and invalid settings without executing input',()=>{
 const raw={...emptyProgress(),completed:['c-01','unknown','c-01'],bookmarks:[{}],words:['善意','x'.repeat(100)],quiz:{'c-01':true,unknown:true},last:'bad',settings:{rate:99,volume:-1,font:100,theme:'evil',continuous:'yes'}};
 const p=sanitizeProgress(raw,['c-01']);assert.deepEqual(p.completed,['c-01']);assert.deepEqual(p.bookmarks,[]);assert.deepEqual(p.words,['善意']);assert.equal(p.settings.rate,1);assert.equal(p.settings.volume,.85);assert.equal(p.last,null);assert.deepEqual(p.quiz,{'c-01':true});
});
test('streak continues through yesterday and is zero after a missed day',()=>{
 assert.equal(streak(['2026-12-04','2026-12-05'],new Date(2026,11,6,12)),2);
 assert.equal(streak(['2026-12-03'],new Date(2026,11,6,12)),0);
 assert.equal(streak(['2026-12-04','2026-12-05','2026-12-06'],new Date(2026,11,6,12)),3);
});
class FakeUtterance{constructor(text){this.text=text;}}
function speaker(){const events=[],synth={getVoices:()=>[{lang:'ja-JP',voiceURI:'jp',localService:true}],resume(){},cancel(){},speak(u){events.push(u);}};return {events,synth};}
test('late cancelled speech cannot advance a replacement queue',()=>{
 const {events,synth}=speaker();let done=0;const s=new ReaderSpeech({synth,Utterance:FakeUtterance,onComplete:()=>done++});
 s.load([{text:'最初の文。次の文。',block:'summary'}]);s.play();const old=events[0];s.load([{text:'新しい用語。',block:'term'}],'term');s.play();old.onend();assert.equal(s.index,0);assert.equal(done,0);events.at(-1).onend();assert.equal(done,1);assert.equal(s.status,'ended');
});
test('pause resumes from the same sentence, and errors never mark completion',()=>{
 const {events,synth}=speaker();let done=0,error=0;const s=new ReaderSpeech({synth,Utterance:FakeUtterance,onComplete:()=>done++,onError:()=>error++});
 s.load([{text:'ひとつ。ふたつ。',block:'summary'}]);s.play();events[0].onend();assert.equal(s.index,1);s.pause();events[1].onend();assert.equal(s.index,1);s.play();assert.equal(events[2].text,'ふたつ。');events[2].onerror({error:'synthesis-failed'});assert.equal(s.status,'paused');assert.equal(done,0);assert.equal(error,1);
});
test('unsupported speech reports a useful error',()=>{let error='';const s=new ReaderSpeech({synth:null,Utterance:null,onError:x=>error=x});s.load([{text:'テスト。'}]);s.play();assert.match(error,/対応していません/);});
test('a glossary interruption restores the original lesson and position without autoplay',()=>{const {events,synth}=speaker();const s=new ReaderSpeech({synth,Utterance:FakeUtterance});s.load([{text:'本文です。続きです。',block:'summary'}]);s.play();events[0].onend();const saved=s.capture();s.load([{text:'用語の意味です。',block:'term'}],'term');s.play();s.restore(saved);assert.equal(s.kind,'lesson');assert.equal(s.index,1);assert.equal(s.status,'paused');s.play();assert.equal(events.at(-1).text,'続きです。');});
