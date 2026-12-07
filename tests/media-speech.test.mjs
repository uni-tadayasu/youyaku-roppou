import test from 'node:test';
import assert from 'node:assert/strict';
import {MediaSpeech} from '../media-speech.js';

class FakeAudio {
 constructor(){this._time=0;this._src='';this.readyState=4;this.seeking=false;this.paused=true;this.muted=false;this.volume=1;this.playbackRate=1;this.ended=false;this.error=null;this.listeners=new Map();this.plays=0;this.pauses=0;this.seeks=[];this.sources=[];this.pending=[];}
 get currentTime(){return this._time;}
 set currentTime(value){if(this.rejectSeek)throw new Error('metadata missing');this._time=value;this.seeks.push(value);}
 get src(){return this._src;}
 set src(value){this._src=value;this.sources.push(value);this._time=0;this.ended=false;this.error=null;}
 addEventListener(name,listener){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(listener);}
 removeEventListener(name,listener){this.listeners.get(name)?.delete(listener);}
 emit(name){for(const listener of [...(this.listeners.get(name)||[])])listener();}
 play(){this.plays++;if(this.playError)throw this.playError;this.paused=false;return this.pending.shift()||Promise.resolve();}
 pause(){this.pauses++;this.paused=true;}
 at(time,event='timeupdate'){this._time=time;this.emit(event);}
}
class Clock {
 constructor(audio){this.audio=audio;this.time=0;this.next=0;this.jobs=new Map();}
 now=()=>this.time;
 set=(callback,delay)=>{const id=++this.next;this.jobs.set(id,{at:this.time+delay,callback});return id;};
 clear=id=>this.jobs.delete(id);
 advance(ms){
  const target=this.time+ms;
  const step=to=>{if(this.audio&&!this.audio.paused&&this.audio.readyState>0)this.audio._time+=(to-this.time)/1000*this.audio.playbackRate;this.time=to;};
  for(let count=0;count<10000;count++){
   const next=[...this.jobs].sort((a,b)=>a[1].at-b[1].at)[0];
   if(!next||next[1].at>target){step(target);return;}
   step(next[1].at);this.jobs.delete(next[0]);next[1].callback();
  }
  throw new Error('timer loop');
 }
}
const clip=(text,start,end,src='https://example.test/lesson.m4a',target=text)=>({text,block:'summary',target,audio:{src,start,end}});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function setup(options={}){
 const audio=options.audio===undefined?new FakeAudio():options.audio,clock=new Clock(audio),states=[],errors=[],complete=[];
 const session=options.audioSession===undefined?{type:'auto'}:options.audioSession;
 const speech=new MediaSpeech({audio,audioSession:session,synth:null,Utterance:null,setTimer:clock.set,clearTimer:clock.clear,now:clock.now,onChange:s=>states.push(s),onError:e=>errors.push(e),onComplete:k=>complete.push(k),...options});
 return {speech,audio,clock,session,states,errors,complete};
}

test('default timer wrappers retain the global receiver required by browser timer APIs',()=>{
 const originalSet=globalThis.setTimeout,originalClear=globalThis.clearTimeout;
 let speech,scheduled=0,cleared=0;
 try{
  globalThis.setTimeout=function(callback,delay){assert.equal(this,globalThis);assert.equal(typeof callback,'function');assert.ok(Number.isFinite(delay));return ++scheduled;};
  globalThis.clearTimeout=function(){assert.equal(this,globalThis);cleared++;};
  speech=new MediaSpeech({audio:new FakeAudio(),audioSession:null,synth:null,Utterance:null});
  speech.load([clip('ブラウザで再生。',0,3)]);speech.play();speech.setSleep(1);speech.stop();speech.dispose();
  assert.ok(scheduled>=2);assert.ok(cleared>=2);
 }finally{
  speech?.dispose();globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;
 }
});

test('media starts synchronously and contiguous cues track targets without seeking or replaying',()=>{
 const {speech,audio,clock,session,complete}=setup();
 speech.load([clip('一文目。',0,1),clip('二文目。',1,2)]);
 speech.play();
 assert.equal(audio.plays,1);assert.equal(session.type,'playback');assert.equal(speech.snapshot().target,'一文目。');
 clock.advance(1000);
 assert.equal(speech.index,1);assert.equal(speech.snapshot().target,'二文目。');assert.equal(audio.plays,1);assert.equal(audio.seeks.length,0);
 clock.advance(1000);
 assert.equal(speech.status,'ended');assert.equal(speech.index,2);assert.equal(audio.paused,true);assert.equal(session.type,'auto');assert.deepEqual(complete,['lesson']);assert.equal(clock.jobs.size,0);
 speech.dispose();
});

test('the final endpoint pauses a longer file before unrelated sprite audio',()=>{
 const {speech,audio,clock,complete}=setup();
 speech.load([clip('意味。',10,11)],'term');speech.play();
 assert.equal(audio.currentTime,10);clock.advance(2000);
 assert.equal(speech.status,'ended');assert.ok(audio.currentTime<=11.01);assert.equal(audio.paused,true);assert.deepEqual(complete,['term']);
 speech.dispose();
});

test('discontinuous ranges seek deliberately and different sources reuse the same element',()=>{
 const {speech,audio,clock}=setup();
 speech.load([clip('最初。',0,1),clip('飛ばして次。',5,6),clip('別ファイル。',2,3,'https://example.test/second.m4a')]);speech.play();
 clock.advance(1000);assert.equal(speech.index,1);assert.equal(audio.currentTime,5);assert.deepEqual(audio.seeks,[5]);
 clock.advance(1000);assert.equal(speech.index,2);assert.ok(Math.abs(audio.currentTime-2)<.001);assert.deepEqual(audio.sources,['https://example.test/lesson.m4a','https://example.test/second.m4a']);
 clock.advance(1000);assert.equal(speech.status,'ended');assert.equal(speech.audio,audio);speech.dispose();
});

test('pause/resume and a glossary interruption restore the original clip and playback position',()=>{
 const {speech,audio,clock}=setup();
 speech.load([clip('本文。',0,3),clip('続き。',3,6)]);speech.play();clock.advance(1500);speech.pause();
 assert.equal(speech.status,'paused');assert.equal(audio.currentTime,1.5);speech.play();assert.equal(audio.currentTime,1.5);
 const saved=speech.capture();speech.load([clip('用語。',0,1,'https://example.test/term.m4a')],'term');speech.play();
 speech.restore(saved);assert.equal(speech.kind,'lesson');assert.equal(speech.status,'paused');assert.equal(audio.paused,true);
 assert.equal(speech.capture().mediaTime,1.5);
 speech.play();assert.equal(audio.src,'https://example.test/lesson.m4a');assert.equal(audio.currentTime,1.5);assert.equal(speech.snapshot().target,'本文。');
 speech.seek(1);assert.equal(audio.currentTime,3);assert.equal(speech.status,'playing');speech.dispose();
});

test('late promises and old media handlers cannot pause, advance or fail a replacement queue',async()=>{
 const audio=new FakeAudio(),old=deferred(),current=deferred();audio.pending.push(old.promise,current.promise);
 const {speech,errors,complete}=setup({audio});
 speech.load([clip('古い音声。',0,1)]);speech.play();const oldEnded=[...audio.listeners.get('ended')][0],oldError=[...audio.listeners.get('error')][0];
 speech.load([clip('新しい音声。',0,2,'https://example.test/new.m4a')],'term');speech.play();
 old.reject(new Error('old rejection'));oldEnded();oldError();await Promise.resolve();
 assert.equal(speech.status,'playing');assert.equal(speech.index,0);assert.equal(audio.paused,false);assert.deepEqual(errors,[]);assert.deepEqual(complete,[]);
 current.resolve();await Promise.resolve();assert.equal(speech.status,'playing');speech.dispose();
});

test('stale dispatched resource events are ignored after the reused element changes source',()=>{
 const {speech,audio,errors,complete}=setup();speech.load([clip('古い音声。',0,1)]);speech.play();
 speech.load([clip('新しい音声。',0,3,'https://example.test/new.m4a')]);speech.play();
 audio.emit('ended');audio.emit('error');
 assert.equal(speech.status,'playing');assert.deepEqual(errors,[]);
 audio.currentSrc='https://example.test/lesson.m4a';audio.ended=true;audio.error={code:3};audio.emit('ended');audio.emit('error');
 assert.equal(speech.status,'playing');assert.deepEqual(errors,[]);assert.deepEqual(complete,[]);
 audio.currentSrc='https://example.test/new.m4a';audio.error=null;audio.at(3,'ended');
 assert.equal(speech.status,'ended');assert.deepEqual(complete,['lesson']);speech.dispose();
});

test('rejected playback and media errors pause with cleanup and never silently fall back',async()=>{
 const audio=new FakeAudio(),pending=deferred();audio.pending.push(pending.promise);
 const {speech,session,clock,errors,complete}=setup({audio});speech.load([clip('音声。',0,2)]);speech.play();pending.reject(new Error('not allowed'));await Promise.resolve();
 assert.equal(speech.status,'paused');assert.equal(audio.paused,true);assert.equal(session.type,'auto');assert.equal(clock.jobs.size,0);assert.equal(errors.length,1);assert.deepEqual(complete,[]);assert.equal(speech.backend,'media');
 speech.play();audio.error={code:3};audio.emit('error');assert.equal(speech.status,'paused');assert.equal(errors.length,2);assert.deepEqual(complete,[]);speech.dispose();
});

test('an explicit retry reloads a failed resource on the same media element',()=>{
 const {speech,audio,errors}=setup();speech.load([clip('読み直す音声。',0,3)]);speech.play();audio.error={code:2};audio.emit('error');
 assert.equal(speech.status,'paused');assert.equal(errors.length,1);speech.play();
 assert.equal(audio.sources.length,2);assert.equal(audio.error,null);assert.equal(speech.status,'playing');assert.equal(speech.audio,audio);speech.dispose();
});

test('settings update the existing media stream and the sleep timer releases it',()=>{
 const {speech,audio,clock,session,complete}=setup();speech.load([clip('長い音声。',0,120)]);speech.play();
 speech.configure({rate:2,volume:.3});assert.equal(audio.playbackRate,2);assert.equal(audio.volume,.3);assert.equal(audio.plays,1);
 speech.setSleep(.01);clock.advance(600);
 assert.equal(speech.status,'paused');assert.equal(audio.paused,true);assert.equal(speech.sleepDeadline,0);assert.equal(session.type,'auto');assert.equal(clock.jobs.size,0);assert.deepEqual(complete,[]);speech.dispose();
});

test('an external media pause updates the controller and resumes with a single play action',()=>{
 const {speech,audio,clock,session,complete}=setup();speech.load([clip('本文。',0,5)]);speech.play();clock.advance(700);
 audio.pause();audio.emit('pause');
 assert.equal(speech.status,'paused');assert.equal(clock.jobs.size,0);assert.equal(session.type,'auto');assert.deepEqual(complete,[]);
 speech.toggle();assert.equal(speech.status,'playing');assert.ok(Math.abs(audio.currentTime-.7)<.001);assert.equal(audio.paused,false);speech.dispose();
});

test('natural completion and decoding errors are not mistaken for an external pause',()=>{
 const {speech,audio,errors,complete}=setup();speech.load([clip('本文。',0,1)]);speech.play();
 audio._time=1;audio.paused=true;audio.ended=true;audio.emit('pause');audio.emit('ended');
 assert.equal(speech.status,'ended');assert.deepEqual(complete,['lesson']);
 audio.ended=false;speech.load([clip('次の本文。',0,2)]);speech.play();audio.error={code:3};audio.paused=true;audio.emit('pause');audio.emit('error');
 assert.equal(speech.status,'paused');assert.equal(errors.length,1);assert.deepEqual(complete,['lesson']);speech.dispose();
});

test('a metadata seek failure stays muted until the intended cue can be selected',()=>{
 const audio=new FakeAudio();audio.readyState=0;audio.rejectSeek=true;
 const {speech}=setup({audio});speech.load([clip('途中からの意味。',15,18)]);speech.play();
 assert.equal(audio.plays,1);assert.equal(audio.muted,true);
 audio.rejectSeek=false;audio.readyState=4;audio.emit('loadedmetadata');
 assert.equal(audio.currentTime,15);assert.equal(audio.muted,false);speech.dispose();
});

test('an unavailable audioSession or a throwing setter does not block media playback',()=>{
 const {speech,audio}=setup({audioSession:{get type(){return 'auto';},set type(value){throw new Error('unsupported');}}});
 speech.load([clip('音声。',0,1)]);assert.doesNotThrow(()=>speech.play());assert.equal(audio.plays,1);speech.dispose();
});

test('missing or invalid descriptors and explicit native voices delegate the whole queue',()=>{
 const spoken=[],synth={getVoices:()=>[{voiceURI:'native:ja',name:'端末の声',lang:'ja-JP',localService:true}],resume(){},cancel(){},speak:u=>spoken.push(u)};
 class Utterance{constructor(text){this.text=text;}}
 const {speech,audio}=setup({synth,Utterance});
 speech.load([clip('ある音声。',0,1),{text:'足りない音声。',target:'missing'}]);speech.play();assert.equal(speech.backend,'speech');assert.equal(audio.plays,0);assert.equal(spoken.at(-1).text,'ある音声。');
 spoken.at(-1).onend();assert.equal(speech.snapshot().target,'missing');
 speech.load([clip('不正な範囲。',2,1)]);speech.play();assert.equal(speech.backend,'speech');assert.equal(spoken.at(-1).text,'不正な範囲。');
 speech.configure({voice:'native:ja'});speech.load([clip('端末の声で。',0,1)]);speech.play();assert.equal(speech.backend,'speech');assert.equal(spoken.at(-1).voice.voiceURI,'native:ja');
 speech.configure({voice:'media:mei'});assert.equal(speech.backend,'media');assert.equal(audio.plays,1);assert.equal(speech.status,'playing');
 assert.ok(speech.voices.some(v=>v.voiceURI==='media:mei'));assert.ok(speech.voices.some(v=>v.voiceURI==='native:ja'));speech.dispose();
});

test('native fallback capture/restore preserves the sentence and does not autoplay',()=>{
 const spoken=[],synth={getVoices:()=>[],resume(){},cancel(){},speak:u=>spoken.push(u)};
 class Utterance{constructor(text){this.text=text;}}
 const {speech,audio}=setup({synth,Utterance});speech.load([{text:'一文目。二文目。',target:'native'}]);speech.play();spoken.at(-1).onend();
 const saved=speech.capture();speech.load([clip('用語。',0,1)],'term');speech.play();speech.restore(saved);
 assert.equal(speech.backend,'speech');assert.equal(speech.index,1);assert.equal(speech.status,'paused');assert.equal(audio.paused,true);
 speech.play();assert.equal(spoken.at(-1).text,'二文目。');speech.dispose();
});

test('completion can synchronously loop or asynchronously load the next lesson',async()=>{
 let speech,round=0;
 const context=setup({onComplete:()=>{round++;if(round===1){speech.index=0;speech.play();}else if(round===2)return Promise.resolve().then(()=>{speech.load([clip('次の単元。',0,1,'https://example.test/next.m4a')]);speech.play();});}});speech=context.speech;
 speech.load([clip('繰り返し。',0,1)]);speech.play();context.clock.advance(1000);assert.equal(round,1);assert.equal(speech.status,'playing');
 context.clock.advance(1000);assert.equal(round,2);await Promise.resolve();assert.equal(speech.status,'playing');assert.equal(context.audio.src,'https://example.test/next.m4a');
 speech.dispose();assert.equal(context.audio.paused,true);assert.equal(context.session.type,'auto');assert.equal(context.clock.jobs.size,0);
});
