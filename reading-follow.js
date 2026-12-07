/** Return a minimal vertical scroll adjustment, or null when no move is needed. */
export function readingScrollTop({rect,top,bottom,scrollTop=0,maxScrollTop=Infinity}) {
 if(!rect||![rect.top,rect.bottom,top,bottom,scrollTop].every(Number.isFinite)||bottom<=top)return null;
 if(rect.top>=top&&rect.bottom<=bottom)return null;
 const delta=rect.bottom-rect.top>bottom-top||rect.top<top?rect.top-top:rect.bottom-bottom;
 const next=Math.max(0,Math.min(Math.max(0,maxScrollTop),scrollTop+delta));
 return Math.abs(next-scrollTop)>1?next:null;
}

/** Follow stable reading targets without changing keyboard focus or modal context. */
export function createReadingFollower({document=globalThis.document,window=globalThis.window,requestFrame,cancelFrame}={}) {
 const request=requestFrame||window?.requestAnimationFrame?.bind(window)||(fn=>setTimeout(fn,16));
 const cancel=cancelFrame||window?.cancelAnimationFrame?.bind(window)||clearTimeout;
 let state=null,frame=null,generation=0,highlighted=null;
 const clear=()=>{highlighted?.classList.remove('is-current-reading');highlighted=null;};
 const invalidate=()=>{generation++;if(frame!==null){cancel(frame);frame=null;}};
 const isPlaying=()=>state?.status==='playing'&&(state.kind==='lesson'||state.kind==='term')&&typeof state.target==='string'&&state.target.length>0;
 function follow(){
  if(!isPlaying()||!document||!window){clear();return;}
  const wordDialog=document.querySelector('#word-dialog'),settingsDialog=document.querySelector('#settings-dialog');
  const dialog=state.kind==='term'?wordDialog:null;
  if(settingsDialog?.open||(state.kind==='lesson'&&document.querySelector('dialog[open]'))||(state.kind==='term'&&!dialog?.open)){clear();return;}
  const scope=dialog||document;
  const target=[...scope.querySelectorAll('[data-speech-target]')].find(el=>el.dataset.speechTarget===state.target&&el.isConnected!==false);
  if(!target){clear();return;}
  if(highlighted!==target){clear();target.classList.add('is-current-reading');highlighted=target;}
  const viewport=window.visualViewport,viewTop=viewport?.offsetTop||0;
  const viewBottom=viewTop+(viewport?.height||window.innerHeight||document.documentElement?.clientHeight||0);
  let top=viewTop,bottom=viewBottom,scroller=window;
  if(dialog){
   const bounds=dialog.getBoundingClientRect(),header=dialog.querySelector('.dialog-header')?.getBoundingClientRect();
   top=Math.max(top,bounds.top,header?.bottom??bounds.top);bottom=Math.min(bottom,bounds.bottom);scroller=dialog;
  }else{
   const header=document.querySelector('.site-header')?.getBoundingClientRect(),player=document.querySelector('#player');
   if(header&&header.bottom>viewTop&&header.top<viewBottom)top=Math.max(top,header.bottom);
   const controls=player&&!player.hidden?player.getBoundingClientRect():null;
   if(controls&&controls.bottom>viewTop&&controls.top<viewBottom&&controls.bottom>controls.top)bottom=Math.min(bottom,controls.top);
  }
  const root=dialog||document.scrollingElement||document.documentElement;
  const scrollTop=dialog?dialog.scrollTop:(window.scrollY??root?.scrollTop??0);
  const maxScrollTop=root&&Number.isFinite(root.scrollHeight)&&Number.isFinite(root.clientHeight)?Math.max(0,root.scrollHeight-root.clientHeight):Infinity;
  const next=readingScrollTop({rect:target.getBoundingClientRect(),top:top+16,bottom:bottom-20,scrollTop,maxScrollTop});
  if(next!==null&&target.isConnected!==false)scroller.scrollTo({top:next,behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 }
 function refresh(){
  invalidate();if(!isPlaying()){clear();return;}
  const pending=generation;
  frame=request(()=>{if(pending!==generation)return;frame=null;follow();});
 }
 function update(next){
  const same=state&&next&&['status','kind','target','block','index'].every(key=>state[key]===next[key]);
  state=next?{...next}:null;
  if(!same)refresh();
 }
 function stop(){state=null;invalidate();clear();}
 return {update,refresh,stop};
}
