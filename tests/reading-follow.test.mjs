import test from 'node:test';
import assert from 'node:assert/strict';
import {createReadingFollower,readingScrollTop} from '../reading-follow.js';

const rect=(top,bottom)=>({top,bottom});
test('reading geometry respects both overlays and only adjusts offscreen text',()=>{
 assert.equal(readingScrollTop({rect:rect(140,200),top:116,bottom:500,scrollTop:100}),null);
 assert.equal(readingScrollTop({rect:rect(450,550),top:116,bottom:500,scrollTop:100}),150);
 assert.equal(readingScrollTop({rect:rect(80,160),top:116,bottom:500,scrollTop:100}),64);
 assert.equal(readingScrollTop({rect:rect(200,800),top:116,bottom:500,scrollTop:100}),184);
 assert.equal(readingScrollTop({rect:rect(116,800),top:116,bottom:500,scrollTop:100}),null);
 assert.equal(readingScrollTop({rect:rect(600,700),top:116,bottom:500,scrollTop:900,maxScrollTop:950}),950);
 assert.equal(readingScrollTop({rect:rect(0,20),top:116,bottom:100,scrollTop:100}),null);
});

function harness(){
 let frameId=0;const pending=new Map(),allFrames=new Map(),windowMoves=[],dialogMoves=[];
 const element=(id,bounds)=>({dataset:{speechTarget:id},isConnected:true,bounds,classes:new Set(),
  classList:{add(value){this.owner.classes.add(value);},remove(value){this.owner.classes.delete(value);}},
  getBoundingClientRect(){return this.bounds;},focus(){throw new Error('Reading must not steal focus');}});
 const first=element('lesson-1',rect(650,730)),second=element('lesson-2',rect(800,880)),term=element('word-definition',rect(440,510));
 for(const el of [first,second,term])el.classList.owner=el;
 const wordDialog={open:false,scrollTop:40,scrollHeight:900,clientHeight:400,
  getBoundingClientRect:()=>rect(50,450),querySelector:()=>({getBoundingClientRect:()=>rect(50,110)}),
  querySelectorAll:()=>[term],scrollTo(value){dialogMoves.push(value);this.scrollTop=value.top;}};
 const settingsDialog={open:false},header={getBoundingClientRect:()=>rect(0,100)},player={hidden:false,getBoundingClientRect:()=>rect(600,800)};
 const root={scrollTop:100,scrollHeight:3000,clientHeight:800};
 const document={documentElement:root,scrollingElement:root,
  querySelector(selector){return ({'#word-dialog':wordDialog,'#settings-dialog':settingsDialog,'.site-header':header,'#player':player})[selector]||(selector==='dialog[open]'?(settingsDialog.open?settingsDialog:wordDialog.open?wordDialog:null):null);},
  querySelectorAll:()=>[first,second,term]};
 const window={scrollY:100,innerHeight:800,visualViewport:null,reduced:false,
  matchMedia(){return {matches:this.reduced};},scrollTo(value){windowMoves.push(value);this.scrollY=value.top;}};
 const follower=createReadingFollower({document,window,requestFrame(fn){pending.set(++frameId,fn);allFrames.set(frameId,fn);return frameId;},cancelFrame:id=>pending.delete(id)});
 const flush=()=>{const callbacks=[...pending.values()];pending.clear();callbacks.forEach(fn=>fn());};
 const playing=(target='lesson-1',kind='lesson',index=0)=>({status:'playing',kind,target,index,block:'summary'});
 return {follower,flush,playing,pending,allFrames,first,second,term,wordDialog,settingsDialog,window,windowMoves,dialogMoves,player};
}

test('follow waits for layout, deduplicates repeated snapshots, and refreshes geometry',()=>{
 const h=harness();h.follower.update(h.playing());assert.equal(h.windowMoves.length,0);h.flush();
 assert.deepEqual(h.windowMoves,[{top:250,behavior:'smooth'}]);assert.ok(h.first.classes.has('is-current-reading'));
 h.follower.update(h.playing());h.flush();assert.equal(h.windowMoves.length,1);
 h.first.bounds=rect(30,110);h.follower.refresh();h.flush();assert.equal(h.windowMoves.at(-1).top,164);
});

test('pause and stop cancel pending and already-delivered stale callbacks without focus',()=>{
 const h=harness();h.follower.update(h.playing());const stale=[...h.allFrames.values()][0];
 h.follower.update({...h.playing(),status:'paused'});stale();h.flush();assert.equal(h.windowMoves.length,0);
 h.follower.update(h.playing());h.flush();assert.ok(h.first.classes.has('is-current-reading'));
 h.follower.update({...h.playing(),status:'paused'});assert.ok(!h.first.classes.has('is-current-reading'));
 h.follower.update(h.playing('lesson-2'));const stopped=[...h.allFrames.values()].at(-1);h.follower.stop();stopped();h.flush();assert.equal(h.windowMoves.length,1);
});

test('only the newest connected target is followed, including arbitrary target strings',()=>{
 const h=harness();h.follower.update(h.playing());const stale=[...h.allFrames.values()][0];h.follower.update(h.playing('lesson-2', 'lesson',1));stale();h.flush();
 assert.ok(!h.first.classes.has('is-current-reading'));assert.ok(h.second.classes.has('is-current-reading'));assert.equal(h.windowMoves.length,1);
 h.second.isConnected=false;h.follower.refresh();h.flush();assert.ok(!h.second.classes.has('is-current-reading'));assert.equal(h.windowMoves.length,1);
 h.follower.update(h.playing('x"] [data-evil="1'));h.flush();assert.equal(h.windowMoves.length,1);
});

test('modal dialogs suppress background follow and term reading scrolls only the word dialog',()=>{
 const h=harness();h.wordDialog.open=true;h.follower.update(h.playing());h.flush();assert.equal(h.windowMoves.length,0);
 h.follower.update(h.playing('word-definition','term'));h.flush();assert.equal(h.windowMoves.length,0);assert.deepEqual(h.dialogMoves,[{top:120,behavior:'smooth'}]);assert.ok(h.term.classes.has('is-current-reading'));
 h.settingsDialog.open=true;h.follower.refresh();h.flush();assert.equal(h.dialogMoves.length,1);assert.ok(!h.term.classes.has('is-current-reading'));
 h.settingsDialog.open=false;h.wordDialog.open=false;h.follower.refresh();h.flush();assert.equal(h.dialogMoves.length,1);
 h.follower.update(h.playing());h.flush();assert.equal(h.windowMoves.length,1);
});

test('visual viewport bounds, reduced motion, and ended state are respected',()=>{
 const h=harness();h.window.visualViewport={offsetTop:120,height:350};h.window.reduced=true;h.first.bounds=rect(400,510);
 h.follower.update(h.playing());h.flush();assert.deepEqual(h.windowMoves,[{top:160,behavior:'auto'}]);
 h.follower.update({...h.playing(),status:'ended'});h.follower.refresh();h.flush();assert.equal(h.windowMoves.length,1);assert.ok(!h.first.classes.has('is-current-reading'));
});

test('a paused same-target resume rechecks visibility, while missing term targets leave the page still',()=>{
 const h=harness();h.first.bounds=rect(140,200);h.follower.update(h.playing());h.flush();assert.equal(h.windowMoves.length,0);
 h.follower.update({...h.playing(),status:'paused'});h.first.bounds=rect(650,730);h.follower.update(h.playing());h.flush();assert.equal(h.windowMoves.length,1);
 h.wordDialog.open=true;h.follower.update(h.playing('voice-test','term'));h.flush();assert.equal(h.windowMoves.length,1);assert.equal(h.dialogMoves.length,0);
});
