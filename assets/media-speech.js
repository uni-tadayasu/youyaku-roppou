import {ReaderSpeech} from './speech.js?v=3c32628956cf';

const MEDIA_VOICE={voiceURI:'media:mei',name:'要約六法の声',lang:'ja-JP',localService:false};
const validClip=part=>typeof part?.audio?.src==='string'&&part.audio.src.length>0&&Number.isFinite(part.audio.start)&&part.audio.start>=0&&Number.isFinite(part.audio.end)&&part.audio.end>part.audio.start;
const copyParts=parts=>parts.map(part=>({...part,...(part.audio?{audio:{...part.audio}}:{})}));
const nativeSettings=settings=>({...settings,voice:settings.voice==='media:mei'?'':settings.voice});

/** A persistent media element plays bounded cues; unavailable cues use native speech. */
export class MediaSpeech {
 constructor({audio=typeof globalThis.Audio==='function'?new globalThis.Audio():null,audioSession=globalThis.navigator?.audioSession,synth=globalThis.speechSynthesis,Utterance=globalThis.SpeechSynthesisUtterance,onChange=()=>{},onComplete=()=>{},onError=()=>{},setTimer=(callback,delay)=>globalThis.setTimeout(callback,delay),clearTimer=id=>globalThis.clearTimeout(id),now=Date.now}={}){
  this.audio=audio;this.audioSession=audioSession;this.onChange=onChange;this.onComplete=onComplete;this.onError=onError;
  this.setTimer=setTimer;this.clearTimer=clearTimer;this.now=now;
  this.status='idle';this.queue=[];this.index=0;this.kind='lesson';this.settings={rate:1,volume:.85,voice:''};this.sleepDeadline=0;
  this._media=false;this._blocks=[];this._generation=0;this._attempt=0;this._source='';this._resumeTime=null;this._pendingSeek=null;this._listeners=[];this._boundaryTimer=null;this._sleepTimer=null;this._sessionOwned=false;this._suppress=false;
  this.fallback=new ReaderSpeech({synth,Utterance,
   onChange:()=>{if(!this._media&&!this._suppress){this._syncNative();if(this.status!=='playing')this._releaseSession();this.emit();}},
   onComplete:kind=>{if(!this._media){this._releaseSession();this.onComplete(kind);}},
   onError:message=>{if(!this._media){this._releaseSession();this.onError(message);}}
  });
  this.synth=this.fallback.synth;this.Utterance=this.fallback.Utterance;
  if(this.audio){this.audio.preload='auto';this.audio.loop=false;}
 }
 get supported(){return this._hasMedia()||this.fallback.supported;}
 get voices(){return [...(this._hasMedia()?[MEDIA_VOICE]:[]),...this.fallback.voices];}
 get backend(){return this._media?'media':'speech';}
 snapshot(){return {status:this.status,index:this.index,total:this.queue.length,kind:this.kind,block:this.queue[this.index]?.block,target:this.queue[this.index]?.target,sleepDeadline:this.sleepDeadline};}
 emit(){this.onChange(this.snapshot());}
 _hasMedia(){return Boolean(this.audio&&typeof this.audio.play==='function'&&typeof this.audio.pause==='function');}
 _wantsMedia(){return this._hasMedia()&&(!this.settings.voice||this.settings.voice===MEDIA_VOICE.voiceURI)&&this._blocks.length>0&&this._blocks.every(validClip);}
 _syncNative(){for(const key of ['status','queue','index','kind'])this[key]=this.fallback[key];}
 _selectQueue(){
  this._media=this._wantsMedia();
  if(this._media)this.queue=copyParts(this._blocks);
  else{this._suppress=true;try{this.fallback.load(this._blocks,this.kind);this.fallback.configure(nativeSettings(this.settings));this.queue=this.fallback.queue;}finally{this._suppress=false;}}
 }
 load(blocks,kind='lesson'){
  this.stop();this.kind=kind;this._blocks=copyParts(blocks).map((part,i)=>({...part,_sourceIndex:i}));this._selectQueue();this.index=0;this.emit();
 }
 capture(){return {queue:copyParts(this.queue),blocks:copyParts(this._blocks),index:this.index,kind:this.kind,status:this.status,backend:this.backend,mediaTime:this._media?this._position():null};}
 restore(saved){
  this.stop();this.kind=saved.kind;this._blocks=copyParts(saved.blocks||saved.queue).map((part,i)=>({...part,_sourceIndex:part._sourceIndex??i}));this._selectQueue();
  const source=saved.queue[saved.index]?._sourceIndex??saved.index;
  this.index=saved.status==='ended'?this.queue.length:saved.backend===this.backend?Math.min(saved.index,Math.max(0,this.queue.length-1)):Math.max(0,this.queue.findIndex(part=>part._sourceIndex===source));
  this.status=saved.status==='ended'?'ended':'paused';this._resumeTime=this._media&&Number.isFinite(saved.mediaTime)?saved.mediaTime:null;
  if(!this._media){this._suppress=true;try{this.fallback.restore({...saved,queue:this.queue,index:this.index});}finally{this._suppress=false;}}
  this.emit();
 }
 play(){
  if(this.status==='playing'||!this.queue.length)return;
  if(this.sleepDeadline&&this.now()>=this.sleepDeadline){this.pause();this.setSleep(0);return;}
  if(this.index>=this.queue.length){this.index=0;this._resumeTime=null;}
  this._acquireSession();
  if(!this._media){this.fallback.index=this.index;this.fallback.settings=nativeSettings(this.settings);this.fallback.play();return;}
  this.status='playing';this.emit();this._startCurrent(true);
 }
 pause(){
  if(!this._media){this.fallback.pause();this._releaseSession();return;}
  if(this.status!=='playing')return;
  this._resumeTime=this._position();this._invalidate();this.audio.pause();this.status='paused';this._releaseSession();this.emit();
 }
 stop(){
  this._invalidate();this.audio?.pause?.();this._resumeTime=null;this._pendingSeek=null;
  this._suppress=true;try{this.fallback.stop();}finally{this._suppress=false;}
  this.status='idle';this.index=0;this._releaseSession();this.emit();
 }
 toggle(){this.status==='playing'?this.pause():this.play();}
 seek(index){
  const playing=this.status==='playing';this.pause();this.index=Math.max(0,Math.min(this.queue.length-1,Number.isFinite(index)?Math.trunc(index):0));this._resumeTime=null;
  if(!this._media)this.fallback.index=this.index;
  this.emit();if(playing)this.play();
 }
 configure(settings){
  const playing=this.status==='playing',source=this.queue[this.index]?._sourceIndex??this.index,previousMedia=this._media;
  const merged={...this.settings,...settings};merged.rate=Number.isFinite(merged.rate)&&merged.rate>0?Math.min(4,Math.max(.25,merged.rate)):1;merged.volume=Number.isFinite(merged.volume)?Math.min(1,Math.max(0,merged.volume)):.85;
  this.settings=merged;
  if(this._wantsMedia()!==previousMedia){
   this.pause();this._selectQueue();this.index=Math.max(0,this.queue.findIndex(part=>part._sourceIndex===source));this._resumeTime=null;this.status=this.queue.length?'paused':'idle';this.emit();if(playing)this.play();return;
  }
  if(this._media){this._applySettings();if(playing)this._schedule(this._generation);this.emit();}
  else this.fallback.configure(nativeSettings(this.settings));
 }
 setSleep(minutes){
  this.clearTimer(this._sleepTimer);this._sleepTimer=null;this.sleepDeadline=Number.isFinite(minutes)&&minutes>0?this.now()+minutes*60000:0;
  if(this.sleepDeadline)this._sleepTimer=this.setTimer(()=>{this.pause();this.setSleep(0);},minutes*60000);
  this.emit();
 }
 dispose(){this.stop();this.clearTimer(this._sleepTimer);this._sleepTimer=null;this.sleepDeadline=0;}
 _applySettings(){if(this.audio){this.audio.playbackRate=this.settings.rate;this.audio.volume=this.settings.volume;}}
 _acquireSession(){
  if(this._sessionOwned||!this.audioSession)return;
  try{const previous=this.audioSession.type;this.audioSession.type='playback';if(this.audioSession.type==='playback'){this._sessionPrevious=previous;this._sessionOwned=true;}}catch{}
 }
 _releaseSession(){
  if(!this._sessionOwned)return;
  try{if(this.audioSession.type==='playback')this.audioSession.type=this._sessionPrevious||'auto';}catch{}
  this._sessionOwned=false;
 }
 _invalidate(){
  this._generation++;this.clearTimer(this._boundaryTimer);this._boundaryTimer=null;
  for(const [name,listener]of this._listeners)this.audio?.removeEventListener(name,listener);
  this._listeners=[];
 }
 _position(){
  const clip=this.queue[this.index]?.audio,time=this.audio?.currentTime;
  if(!clip)return null;
  if(this.status!=='playing'&&Number.isFinite(this._resumeTime)&&this._resumeTime>=clip.start&&this._resumeTime<clip.end)return this._resumeTime;
  return this._source===clip.src&&Number.isFinite(time)&&time>=clip.start&&time<clip.end?time:clip.start;
 }
 _currentSource(){return !this.audio.currentSrc||this.audio.currentSrc.split('#')[0]===this._source.split('#')[0];}
 _listen(epoch){
  const add=(name,handler)=>{const listener=()=>{if(epoch===this._generation&&this._media&&this.status==='playing'&&this._currentSource())handler();};this.audio.addEventListener(name,listener);this._listeners.push([name,listener]);};
  for(const name of ['timeupdate','playing','seeked','canplay'])add(name,()=>this._check(epoch));
  add('loadedmetadata',()=>{this._trySeek();this._check(epoch);});
  add('pause',()=>{if(this.audio.paused&&!this.audio.ended&&!this.audio.error&&this._pendingSeek===null)this.pause();});
  add('ended',()=>{if(!this.audio.ended)return;this._check(epoch,.12);if(epoch===this._generation&&this.status==='playing')this._fail(epoch,'音声ファイルの途中で再生が終了しました。再生をもう一度押してください。');});
  add('error',()=>{if(this.audio.error)this._fail(epoch,'音声ファイルを再生できませんでした。通信と端末の音量を確認し、再生を押してください。');});
 }
 _trySeek(){
  if(this._pendingSeek===null||!this._currentSource())return;
  try{if(Math.abs(this.audio.currentTime-this._pendingSeek)>.015)this.audio.currentTime=this._pendingSeek;}catch{return;}
  if(this.audio.readyState!==0&&!this.audio.seeking&&Math.abs(this.audio.currentTime-this._pendingSeek)<.08){this._pendingSeek=null;this.audio.muted=false;}
 }
 _startCurrent(resume=false){
  this._invalidate();const epoch=this._generation,part=this.queue[this.index],clip=part.audio;
  const position=resume&&Number.isFinite(this._resumeTime)&&this._resumeTime>=clip.start&&this._resumeTime<clip.end?this._resumeTime:clip.start;
  this._resumeTime=null;this._pendingSeek=position;this._listen(epoch);this.audio.muted=true;
  const changed=this._source!==clip.src;this._source=clip.src;
  if(changed||this.audio.error)this.audio.src=clip.src;
  this._applySettings();this._trySeek();
  const attempt=++this._attempt;
  try{
   // The initial play call stays in the user's event stack, including on iOS.
   const pending=this.audio.play();
   Promise.resolve(pending).then(()=>{if(epoch===this._generation&&attempt===this._attempt)this._check(epoch);else if(!this._media||this.status!=='playing')this.audio.pause();},()=>{if(epoch===this._generation&&attempt===this._attempt)this._fail(epoch,'音声を開始できませんでした。端末の音量を確認し、再生をもう一度押してください。');});
  }catch{this._fail(epoch,'音声を開始できませんでした。再生をもう一度押してください。');}
  if(epoch===this._generation)this._schedule(epoch);
 }
 _check(epoch,tolerance=.005){
  if(epoch!==this._generation||this.status!=='playing'||!this._media)return;
  if(!this._currentSource()){this._schedule(epoch);return;}
  if(this.sleepDeadline&&this.now()>=this.sleepDeadline){this.pause();this.setSleep(0);return;}
  this._trySeek();if(this._pendingSeek!==null){this._schedule(epoch);return;}
  let clip=this.queue[this.index]?.audio,time=this.audio.currentTime;
  if(!Number.isFinite(time)||!clip)return;
  while(time>=clip.end-tolerance){
   const next=this.queue[this.index+1];
   if(!next){this._finish();return;}
   const contiguous=next.audio.src===clip.src&&Math.abs(next.audio.start-clip.end)<.015;
   this.index++;this.emit();
   if(!contiguous){this._startCurrent();return;}
   clip=next.audio;
  }
  this._schedule(epoch);
 }
 _schedule(epoch){
  this.clearTimer(this._boundaryTimer);this._boundaryTimer=null;
  if(epoch!==this._generation||this.status!=='playing'||!this._media)return;
  const remaining=this.queue[this.index].audio.end-this.audio.currentTime;
  const delay=this._pendingSeek!==null?40:Math.max(4,Math.min(200,remaining/this.settings.rate*1000));
  this._boundaryTimer=this.setTimer(()=>this._check(epoch),delay);
 }
 _finish(){
  this._invalidate();this.audio.pause();this._resumeTime=null;this._pendingSeek=null;this.index=this.queue.length;this.status='ended';this._releaseSession();this.emit();this.onComplete(this.kind);
 }
 _fail(epoch,message){
  if(epoch!==this._generation||this.status!=='playing')return;
  this._resumeTime=this._position();this._invalidate();this.audio.pause();this.status='paused';this._releaseSession();this.emit();this.onError(message);
 }
}
