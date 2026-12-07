import {splitSpeech} from './core.js?v=3c32628956cf';

/** Sentence queue: cancellation tokens prevent late browser events advancing a new queue. */
export class ReaderSpeech {
 constructor({synth=globalThis.speechSynthesis,Utterance=globalThis.SpeechSynthesisUtterance,onChange=()=>{},onComplete=()=>{},onError=()=>{}}={}) {
  this.synth=synth;this.Utterance=Utterance;this.onChange=onChange;this.onComplete=onComplete;this.onError=onError;
  this.status='idle';this.queue=[];this.index=0;this.token=0;this.kind='lesson';this.settings={rate:1,volume:0.85,voice:''};this.utterance=null;this.sleepDeadline=0;this.sleepTimer=null;
 }
 get supported(){return Boolean(this.synth&&this.Utterance);}
 get voices(){return this.supported?this.synth.getVoices().filter(v=>/^ja(?:-|_)?/i.test(v.lang)):[];}
 snapshot(){return {status:this.status,index:this.index,total:this.queue.length,kind:this.kind,block:this.queue[this.index]?.block,target:this.queue[this.index]?.target,sleepDeadline:this.sleepDeadline};}
 capture(){return {queue:this.queue.map(x=>({...x})),index:this.index,kind:this.kind,status:this.status};}
 restore(saved){this.stop();this.queue=saved.queue.map(x=>({...x}));this.index=saved.index;this.kind=saved.kind;this.status=saved.status==='ended'?'ended':'paused';this.emit();}
 emit(){this.onChange(this.snapshot());}
 load(blocks,kind='lesson') {
  this.stop();this.kind=kind;this.queue=blocks.flatMap(b=>splitSpeech(b.text).map(text=>({...b,text})));this.index=0;this.emit();
 }
 play() {
  if(!this.supported){this.onError('このブラウザは読み上げに対応していません。本文で学習できます。');return;}
  if(!this.queue.length)return;
  if(this.status==='playing')return;
  if(this.index>=this.queue.length)this.index=0;
  this.status='playing';this.emit();this.speakCurrent();
 }
 speakCurrent() {
  if(this.status!=='playing')return;
  if(this.sleepDeadline&&Date.now()>=this.sleepDeadline){this.pause();this.setSleep(0);return;}
  if(this.index>=this.queue.length){this.status='ended';this.utterance=null;this.emit();this.onComplete(this.kind);return;}
  const token=++this.token,part=this.queue[this.index],u=new this.Utterance(part.text);
  u.lang='ja-JP';u.rate=this.settings.rate;u.volume=this.settings.volume;
  const voices=this.voices;u.voice=voices.find(v=>v.voiceURI===this.settings.voice)||voices.find(v=>v.localService)||voices[0]||null;
  this.utterance=u;
  u.onstart=()=>{if(token===this.token)this.emit();};
  u.onend=()=>{if(token!==this.token||this.status!=='playing')return;this.index++;this.emit();this.speakCurrent();};
  u.onerror=e=>{if(token!==this.token||e.error==='interrupted'||e.error==='canceled')return;this.status='paused';this.emit();this.onError('読み上げを開始できませんでした。日本語音声と端末の音量を確認し、再生を押してください。');};
  try{this.synth.resume();this.synth.speak(u);}catch{this.status='paused';this.emit();this.onError('音声の準備ができませんでした。再生をもう一度押してください。');}
 }
 pause(){if(this.status!=='playing')return;this.token++;this.status='paused';this.synth?.cancel();this.utterance=null;this.emit();}
 stop(){this.token++;this.status='idle';this.synth?.cancel();this.utterance=null;this.index=0;this.emit();}
 toggle(){this.status==='playing'?this.pause():this.play();}
 seek(index){const wasPlaying=this.status==='playing';this.pause();this.index=Math.max(0,Math.min(this.queue.length-1,index));this.emit();if(wasPlaying)this.play();}
 configure(settings){const playing=this.status==='playing';if(playing)this.pause();this.settings={...this.settings,...settings};if(playing)this.play();}
 setSleep(minutes){clearTimeout(this.sleepTimer);this.sleepDeadline=minutes>0?Date.now()+minutes*60000:0;if(minutes>0)this.sleepTimer=setTimeout(()=>{this.pause();this.setSleep(0);},minutes*60000);this.emit();}
}
