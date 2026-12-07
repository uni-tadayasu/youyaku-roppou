import {esc,icon,emptyProgress,sanitizeProgress,dayKey,pronounce,makeMatcher,readingParts,lessonReadingParts} from './core.js?v=3c32628956cf';
import {header,renderHome,renderReader,renderQuiz,renderDictionary,dictionaryResults,renderReview,renderAbout,renderSpeechText,lessonUrl} from './render.js?v=3c32628956cf';
import {MediaSpeech} from './media-speech.js?v=3c32628956cf';
import {createReadingFollower} from './reading-follow.js?v=3c32628956cf';

const BASE=new URL('../',import.meta.url).pathname;
const VERSION=new URL(import.meta.url).searchParams.get('v')||'dev';
const dataUrl=file=>`${BASE}data/${file}?v=${VERSION}`;
const STORAGE='youyaku-roppou:v1';
const main=document.getElementById('main');
let catalog,glossary,progress=emptyProgress(),current=null,routeToken=0,word=null,wordOrigin=null,toastTimer,storageFailed=false;
let dictionaryLimit=60,reviewTab='bookmarks',activeView='home',speechLabel='',searchTimer,auxState=null;
const lawCache=new Map(),dataCache=new Map();
const $=(s,root=document)=>root.querySelector(s);
const $$=(s,root=document)=>[...root.querySelectorAll(s)];
const readingFollow=createReadingFollower();

function toast(message){const el=$('#toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.hidden=true;},5200);}
function storageWarning(){if(storageFailed)return;storageFailed=true;const div=document.createElement('div');div.className='storage-warning';div.setAttribute('role','status');div.textContent='この環境では学習記録を保存できません。学習は続けられます。マイノートから記録を保存してください。';$('#header-root').after(div);}
function save(){try{localStorage.setItem(STORAGE,JSON.stringify(progress));}catch{storageWarning();}}
function applyAppearance(){document.body.dataset.theme=progress.settings.theme;document.documentElement.style.setProperty('--reading-scale',progress.settings.font);readingFollow.refresh();}
function touchDay(){const today=dayKey();if(!progress.days.includes(today))progress.days.push(today);}
async function getData(file){if(dataCache.has(file))return dataCache.get(file);const p=fetch(dataUrl(file)).then(r=>{if(!r.ok)throw new Error(`HTTP ${r.status}`);return r.json();}).catch(e=>{dataCache.delete(file);throw e;});dataCache.set(file,p);return p;}
async function getGlossary(){if(!glossary)glossary=await getData('glossary.json');return glossary;}
async function getLaw(id){if(!lawCache.has(id))lawCache.set(id,await getData(`${id}.json`));return lawCache.get(id);}
function route(){const path=decodeURI(location.pathname).slice(BASE.length).split('/').filter(Boolean),params=new URLSearchParams(location.search);return {view:path[0]==='learn'?'reader':path[0]||'home',lawId:path[1],lessonId:path[2],query:params.get('q')||'',filter:params.get('law')||'all'};}
function setTitle(title,path=location.pathname){document.title=title==='要約六法'?'要約六法｜聴いて、わかる。六法を、もっと身近に。':`${title}｜要約六法`;const c=$('link[rel=canonical]');if(c)c.href=`https://uni-tadayasu.github.io${path}`;}
function syncHeader(view){$('#header-root').innerHTML=header(BASE,view);}
function syncContents(){const d=$('.contents-menu');if(d)d.open=matchMedia('(min-width: 761px)').matches;}
function cacheOpened(){if(!navigator.serviceWorker?.controller)return;const urls=[location.pathname,dataUrl('catalog.json')];if(glossary)urls.push(dataUrl('glossary.json'));if(current)urls.push(dataUrl(`${current.law.id}.json`));navigator.serviceWorker.controller.postMessage({type:'CACHE_URLS',urls});}
function rememberAudio(){if(!auxState&&speech.kind==='lesson'&&speech.queue.length&&speech.status!=='idle')auxState={saved:speech.capture(),label:speechLabel};speech.pause();}
function restoreAudio(){if(auxState){speechLabel=auxState.label;speech.restore(auxState.saved);auxState=null;}else if(speech.kind==='term')speech.stop();}
function syncHead(view){const desc=current?current.lesson.takeaway:view==='dictionary'?'法律用語・熟語の意味、読み方、使い方を調べて、音声で覚えられる辞典。':'六法の大切なところを、短く、深く。やさしい要約、音声読み上げ、タッチで引ける用語辞典で学ぶ無料の法律学習アプリ。';for(const key of ['description','twitter:description'])$(`meta[name="${key}"]`)?.setAttribute('content',desc);$('meta[property="og:description"]')?.setAttribute('content',desc);$('meta[property="og:title"]')?.setAttribute('content',document.title);$('meta[name="twitter:title"]')?.setAttribute('content',document.title);$('meta[property="og:url"]')?.setAttribute('content',`https://uni-tadayasu.github.io${location.pathname}`);$('meta[property="og:type"]')?.setAttribute('content',current?'article':'website');$('meta[name=robots]')?.setAttribute('content',view==='review'?'noindex,follow':'index,follow');const ld=$('script[type="application/ld+json"]');if(ld)ld.textContent=JSON.stringify({'@context':'https://schema.org','@type':current?'LearningResource':'WebPage',name:document.title,description:desc,url:`https://uni-tadayasu.github.io${location.pathname}`,inLanguage:'ja',isAccessibleForFree:true,publisher:{'@type':'Organization',name:'KASAI SOLUTIONS'},...(current?{citation:current.lesson.sourceUrl||current.law.sourceUrl,dateModified:current.law.reviewedAt}:{} )});}

const mediaElement=document.createElement('audio');
mediaElement.id='narration-audio';mediaElement.preload='none';mediaElement.hidden=true;
mediaElement.setAttribute('playsinline','');document.body.append(mediaElement);
const speech=new MediaSpeech({audio:mediaElement,
 onChange:s=>updatePlayer(s),
 onError:msg=>{toast(msg);const content=$('#word-dialog').open?$('#word-content'):$('#settings-dialog').open?$('#settings-content'):null;if(content){let el=$('.audio-error',content);if(!el){el=document.createElement('p');el.className='audio-error';el.setAttribute('role','status');content.append(el);}el.textContent=msg;}},
 onComplete:async kind=>{
  if(kind==='term'){toast('用語の読み上げが終わりました。');return;}
  if(!current)return;
  if(!progress.completed.includes(current.lesson.id))progress.completed.push(current.lesson.id);
  touchDay();save();updateCompletion();
  if(progress.settings.loop){speech.index=0;speech.play();return;}
  if(progress.settings.continuous){const next=current.law.lessons[current.index+1];if(next){await navigate(lessonUrl(BASE,current.law.id,next.id),{play:true});return;}}
  toast('この単元の読み上げが終わりました。');
 }
});
function updatePlayer(state){
 const player=$('#player');if(!player)return;
 for(const b of $$('[data-action="aux-toggle"]')){b.disabled=state.status==='idle'||state.kind!=='term';b.innerHTML=`${icon(state.status==='playing'?'pause':'play')}${state.status==='playing'?'一時停止':'再開'}`;}
 if(!state.total||state.status==='idle'){player.hidden=true;document.body.classList.remove('has-player');$$('.is-speaking').forEach(x=>x.classList.remove('is-speaking'));readingFollow.update(state);return;}
 player.hidden=false;document.body.classList.add('has-player');
 $('#player-title').textContent=speechLabel||'音声読み上げ';
 $('#player-kind').textContent=state.kind==='term'?'ことばを聴く':`${current?.law.name||'要約六法'} · ${progress.settings.mode==='short'?'ひとことで言うと':'解説も聴く'}`;
 $('#player-status').textContent=`${state.status==='playing'?'読み上げ中':state.status==='ended'?'再生完了':'一時停止'} · ${Math.min(state.index+1,state.total)} / ${state.total} 文${state.sleepDeadline?` · あと約${Math.ceil((state.sleepDeadline-Date.now())/60000)}分で停止`:''}`;
 $('#player-play').innerHTML=icon(state.status==='playing'?'pause':'play');$('#player-play').setAttribute('aria-label',state.status==='playing'?'一時停止':'再生');
 $('#player-bar').style.width=`${state.status==='ended'?100:(state.index/state.total)*100}%`;
 $('#player-rate').value=String(progress.settings.rate);
 $('#player-loop').setAttribute('aria-pressed',String(progress.settings.loop));$('#player-loop').classList.toggle('active',progress.settings.loop);
 $('#player-continuous').checked=progress.settings.continuous;
 $$('[data-speech-block]').forEach(el=>el.classList.toggle('is-speaking',state.kind==='lesson'&&state.status==='playing'&&el.dataset.speechBlock===state.block));
 readingFollow.update(state);
}
function spokenText(text){
 return pronounce(text);
}
function withMedia(parts,track){
 if(!track)return parts;
 const cues=new Map(track.cues.map(([target,start,end])=>[target,{src:new URL(BASE+track.src,location.origin).href,start,end}]));
 return parts.map(part=>({...part,audio:cues.get(part.target)}));
}
function voiceOptions(){
 const native=speech.voices.filter(v=>v.voiceURI!=='media:mei');
 return '<option value="">要約六法の声（マナーモード対応）</option>'+(native.length?'<optgroup label="端末の声（マナーモードでは消音される場合があります）">'+native.map(v=>`<option value="${esc(v.voiceURI)}" ${v.voiceURI===progress.settings.voice?'selected':''}>${esc(v.name)}</option>`).join('')+'</optgroup>':'');
}
function lessonBlocks(){
 if(!current)return[];
 return withMedia(lessonReadingParts(current.lesson,progress.settings.mode,makeMatcher(glossary)).map(b=>({...b,text:spokenText(b.text)})),current.lesson.audio);
}
function startLesson(){if(!current)return;speechLabel=current.lesson.title;speech.configure(progress.settings);speech.load(lessonBlocks(),'lesson');speech.play();}
function updateCompletion(){if(!current)return;const btn=$('[data-action=complete]');if(!btn)return;const done=progress.completed.includes(current.lesson.id);btn.setAttribute('aria-pressed',String(done));btn.className=`button ${done?'secondary':'primary'}`;btn.innerHTML=`${icon('check')}${done?'学習済み':'学習済みにする'}`;const link=$(`.contents-category a[aria-current] .chapter-status`);if(link){link.classList.toggle('is-done',done);link.innerHTML=done?icon('check'):'<i></i>';}}

async function renderRoute({scroll=true,play=false,focus=true}={}){
 clearTimeout(searchTimer);auxState=null;
 const token=++routeToken,r=route();activeView=r.view;
 speech.stop();current=null;
 try{
  main.setAttribute('aria-busy','true');
  if(r.view==='reader'){
   if(!catalog.laws.some(l=>l.id===r.lawId))throw new Error('unknown-law');
   const [law,terms]=await Promise.all([getLaw(r.lawId),getGlossary()]);if(token!==routeToken)return;
   const lesson=law.lessons.find(l=>l.id===r.lessonId)||(r.lessonId?null:law.lessons[0]);if(!lesson)throw new Error('unknown-lesson');
   current={law,lesson,index:law.lessons.indexOf(lesson)};
   progress.last=lesson.id;progress.history=[lesson.id,...progress.history.filter(x=>x!==lesson.id)].slice(0,100);save();
   main.innerHTML=renderReader(law,lesson,terms,progress,BASE);setTitle(`${lesson.title}｜${law.name}`);
  }else if(r.view==='dictionary'){
   const terms=await getGlossary();if(token!==routeToken)return;dictionaryLimit=60;
   main.innerHTML=renderDictionary(catalog,terms,progress,BASE,r.query,r.filter,dictionaryLimit);setTitle('法律用語辞典');
  }else if(r.view==='review'){
   main.innerHTML=renderReview(catalog,progress,glossary,BASE,reviewTab);setTitle('マイノート');
  }else if(r.view==='about'){
   main.innerHTML=renderAbout(catalog,BASE);setTitle('このサイトについて・出典');
  }else if(r.view==='home'){
   main.innerHTML=renderHome(catalog,progress,BASE);setTitle('要約六法');
  }else{
   main.innerHTML=`<section class="wrap error-panel"><h1>ページが見つかりません。</h1><p>六法の目次から、読みたい単元をお選びください。</p><a class="button primary" href="${BASE}" data-nav>六法の目次へ</a></section>`;setTitle('ページが見つかりません');
  }
  syncHeader(r.view);applyAppearance();syncContents();syncHead(r.view);cacheOpened();
  if(scroll){if(location.hash){requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView());}else window.scrollTo({top:0,behavior:'instant'});}
  if(focus){const h=$('h1',main);if(h){h.tabIndex=-1;h.focus({preventScroll:true});}}
  if(play)startLesson();
 }catch(e){
  if(token!==routeToken)return;
  if(String(e.message).startsWith('unknown-'))main.innerHTML=`<section class="wrap error-panel"><h1>この単元は見つかりませんでした。</h1><a class="button primary" href="${BASE}" data-nav>六法の目次へ</a></section>`;
  else{toast('教材を読み込めませんでした。通信を確認して、再読み込みしてください。');if(!main.textContent.trim())main.innerHTML=`<section class="wrap error-panel"><h1>教材を読み込めませんでした。</h1><p>未保存の教材を開くには通信が必要です。</p><button class="button primary" data-action="retry">もう一度読み込む</button></section>`;}
 }finally{if(token===routeToken)main.removeAttribute('aria-busy');}
}
async function navigate(url,opts={}){clearTimeout(searchTimer);const target=new URL(url,location.href);if(target.pathname===location.pathname&&target.search===location.search&&target.hash&&!opts.play){history.pushState({},'',target);document.getElementById(target.hash.slice(1))?.scrollIntoView();return;}history.pushState({},'',target);await renderRoute(opts);}

function renderTerm(t){
 const saved=progress.words.includes(t.term);
 const sources=[...new Set((t.laws||[]).map(id=>catalog.laws.find(l=>l.id===id)).filter(Boolean))];
 const contextLabel=t.contexts&&t.activeLaw?catalog.laws.find(l=>l.id===t.activeLaw)?.name:'';
 $('#word-content').innerHTML=`<span class="term-reading">${esc(t.reading||'')}</span><h2 id="word-title" data-speech-target="word-title">${esc(t.term)}</h2>${contextLabel?`<p class="context-label">${esc(contextLabel)}での意味</p>`:''}<p class="word-definition">${renderSpeechText(t.definition,'word-definition')}</p>${t.example?`<div class="word-example"><span data-speech-target="word-example-heading">たとえば</span>${renderSpeechText(t.example,'word-example')}</div>`:''}${t.contexts?`<div class="term-contexts">${Object.entries(t.contexts).filter(([id])=>id!==t.activeLaw).map(([id,c])=>`<details><summary>${esc(catalog.laws.find(l=>l.id===id)?.name||id)}での意味</summary><p>${esc(c.definition)}</p></details>`).join('')}</div>`:''}<div class="word-dialog-actions"><button class="button primary" data-action="speak-word">${icon('volume')}意味を聴く</button><button class="button secondary" data-action="save-current-word" aria-pressed="${saved}">${icon('bookmark')}${saved?'単語帳に保存済み':'単語帳に保存'}</button></div><div class="aux-audio-controls"><button class="text-link" data-action="aux-toggle" disabled>再開</button><button class="text-link" data-action="aux-stop">音声を止める</button></div><p class="word-dialog-source">${sources.length?`関連する法律：${sources.map(l=>`<a href="${esc(l.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(l.name)}</a>`).join(' ')}。`:'学習を助ける一般的なことばの説明です。'}文脈により意味や適用は変わります。</p>`;
 readingFollow.refresh();
}
async function openWord(term,origin){
 try{const openingRoute=routeToken;const terms=await getGlossary();if(openingRoute!==routeToken)return;const entry=terms.find(t=>t.term===term||t.aliases?.includes(term));if(!entry){toast('このことばの解説が見つかりませんでした。用語辞典から検索してください。');return;}const activeLaw=current?.law.id||(route().filter!=='all'?route().filter:null)||entry.laws?.[0];word={...entry,...(entry.contexts?.[activeLaw]||{}),activeLaw};rememberAudio();wordOrigin=origin||document.activeElement;renderTerm(word);$('#word-dialog').showModal();readingFollow.refresh();}
 catch{toast('用語の読み込みに失敗しました。通信を確認してください。');}
}
function toggleWord(term){const idx=progress.words.indexOf(term);idx<0?progress.words.push(term):progress.words.splice(idx,1);save();toast(idx<0?'単語帳に保存しました。':'単語帳から外しました。');if(word&&$('#word-dialog').open)renderTerm(word);$$('[data-action="save-word"]').filter(x=>x.dataset.word===term).forEach(btn=>{const saved=progress.words.includes(term);btn.setAttribute('aria-pressed',String(saved));btn.classList.toggle('active',saved);});if(activeView==='review'&&reviewTab==='words')main.innerHTML=renderReview(catalog,progress,glossary,BASE,reviewTab);}
function openSettings(){
 const s=progress.settings;
 $('#settings-content').innerHTML=`<h2 id="settings-title">自分のペースで。</h2><div class="setting-row"><label for="settings-rate">読み上げ速度</label><select id="settings-rate" class="setting-select">${[0.5,0.75,1,1.25,1.5,1.75,2].map(v=>`<option value="${v}" ${s.rate===v?'selected':''}>${v}倍${v===1?'（標準）':''}</option>`).join('')}</select></div><div class="setting-row voice-setting"><label for="settings-voice">日本語の声<small>標準の声はスピーカーでも聴けます</small></label><select id="settings-voice" class="setting-select">${voiceOptions()}</select></div><div class="setting-row"><label for="settings-volume">読み上げの音量</label><input id="settings-volume" type="range" min="0" max="1" step="0.05" value="${s.volume}" aria-label="読み上げの音量"></div><div class="setting-row"><label for="settings-continuous">次の単元も続けて聴く</label><input type="checkbox" id="settings-continuous" ${s.continuous?'checked':''}></div><div class="setting-row"><label for="settings-loop">同じ単元を繰り返す<small>繰り返しは連続再生より優先します</small></label><input type="checkbox" id="settings-loop" ${s.loop?'checked':''}></div><div class="setting-row"><label for="settings-sleep">スリープタイマー</label><select id="settings-sleep" class="setting-select"><option value="0">${speech.sleepDeadline?'現在設定中 · 解除する':'オフ'}</option>${[5,10,15,30,60].map(v=>`<option value="${v}">${v}分後に停止</option>`).join('')}</select></div><div class="setting-row"><span>本文の文字サイズ</span><div class="font-options">${[[1,'標準'],[1.125,'大'],[1.25,'特大']].map(([v,label])=>`<button data-action="font-size" data-size="${v}" aria-pressed="${s.font===v}">${label}</button>`).join('')}</div></div><div class="setting-row"><label for="settings-theme">画面の色</label><select id="settings-theme" class="setting-select"><option value="light" ${s.theme==='light'?'selected':''}>明るい紙</option><option value="dark" ${s.theme==='dark'?'selected':''}>夜の読書室</option></select></div><p class="settings-note">標準の「要約六法の声」は、マナーモード中も動画・音楽と同じ音量で再生します。音量は端末の音量ボタンでも調整してください。Bluetooth接続中は接続先から音が出ます。標準音声は一時停止した位置から再開します。画面を閉じると音声が止まることがあります。</p><div class="aux-audio-controls"><button class="text-link" data-action="test-voice">${icon('volume')}音声を試す</button><button class="text-link" data-action="aux-stop">音声を止める</button></div>`;
 $('#settings-dialog').showModal();readingFollow.refresh();
}
function refreshDictionary(){if(activeView!=='dictionary'||!$('#dictionary-results'))return;const r=route();$('#dictionary-results').innerHTML=dictionaryResults(glossary,progress,r.query,r.filter,dictionaryLimit);$$('[data-action=filter]').forEach(b=>{const on=b.dataset.filter===r.filter;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});}
function searchWords(query,filter=route().filter){if(activeView!=='dictionary'||!$('#dictionary-results'))return;dictionaryLimit=60;const url=new URL(`${BASE}dictionary/`,location.origin);if(query.trim())url.searchParams.set('q',query.trim());if(filter!=='all')url.searchParams.set('law',filter);history.replaceState({},'',url);refreshDictionary();}
function updateSetting(key,value){progress.settings[key]=value;save();applyAppearance();if(['voice','rate','volume'].includes(key))speech.configure(progress.settings);updatePlayer(speech.snapshot());readingFollow.refresh();}
function refreshQuiz(focusTarget){const q=$('.quiz');if(!current||!q)return;q.innerHTML=renderQuiz(current.lesson,glossary,progress);$(focusTarget,q)?.focus({preventScroll:true});}
function handleQuiz(index){if(!current)return;const l=current.lesson;if(Object.hasOwn(progress.quiz,l.id)||!Number.isInteger(index)||index<0||index>=l.quiz.options.length)return;progress.quiz[l.id]=index===l.quiz.answer;touchDay();save();refreshQuiz('.quiz-result');}

document.addEventListener('click',async e=>{
 const term=e.target.closest('[data-term]');if(term){e.preventDefault();await openWord(term.dataset.term,term);return;}
 const link=e.target.closest('a[data-nav]');if(link&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0){const u=new URL(link.href);if(u.origin===location.origin&&u.pathname.startsWith(BASE)){e.preventDefault();await navigate(u.href);return;}}
 const btn=e.target.closest('[data-action]');if(!btn)return;const action=btn.dataset.action;
 if(action==='close-dialog'){$('#'+btn.dataset.dialog).close();return;}
 if(!catalog)return;
 switch(action){
  case 'retry':await renderRoute();break;
  case 'play':startLesson();break;
  case 'player-play':speech.toggle();break;
  case 'player-prev':speech.seek(speech.index-1);break;
  case 'player-next':speech.seek(speech.index+1);break;
  case 'player-stop':speech.stop();break;
  case 'aux-stop':speech.stop();break;
  case 'aux-toggle':speech.toggle();break;
  case 'loop':updateSetting('loop',!progress.settings.loop);toast(progress.settings.loop?'同じ単元を繰り返します。':'繰り返しを解除しました。');break;
  case 'settings':openSettings();break;
  case 'mode':{const mode=btn.dataset.mode;updateSetting('mode',mode);$$('[data-action=mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));if(speech.status==='playing'&&speech.kind==='lesson')startLesson();else speech.stop();break;}
  case 'bookmark':if(current){const id=current.lesson.id,was=progress.bookmarks.includes(id);progress.bookmarks=was?progress.bookmarks.filter(x=>x!==id):[...progress.bookmarks,id];save();btn.setAttribute('aria-pressed',String(!was));btn.classList.toggle('active',!was);btn.setAttribute('aria-label',`この単元をしおり${was?'に保存':'から外す'}`);toast(was?'しおりを外しました。':'しおりを保存しました。');}break;
  case 'complete':if(current){const id=current.lesson.id,was=progress.completed.includes(id);progress.completed=was?progress.completed.filter(x=>x!==id):[...progress.completed,id];if(!was)touchDay();save();updateCompletion();toast(was?'学習済みを解除しました。':'ひとつ、知識が増えました。学習を記録しました。');}break;
  case 'answer':handleQuiz(Number(btn.dataset.index));break;
  case 'quiz-reset':if(current){delete progress.quiz[current.lesson.id];save();refreshQuiz('#quiz-heading');}break;
  case 'speak-word':if(word){speechLabel=word.term;speech.configure(progress.settings);const blocks=[{block:'term',target:'word-title',text:word.reading||word.term},...readingParts(word.definition,'word-definition'),...(word.example?[{block:'term',target:'word-example-heading',text:'たとえば。'},...readingParts(word.example,'word-example')]:[])];speech.load(withMedia(blocks.map(b=>({...b,text:spokenText(b.text)})),word.audio),'term');speech.play();}break;
  case 'save-current-word':if(word)toggleWord(word.term);break;
  case 'save-word':toggleWord(btn.dataset.word);break;
  case 'filter':searchWords($('#word-query').value,btn.dataset.filter);break;
  case 'clear-search':$('#word-query').value='';searchWords('','all');$('#word-query').focus();break;
  case 'more-words':dictionaryLimit+=60;refreshDictionary();break;
  case 'review-tab':reviewTab=btn.dataset.tab;main.innerHTML=renderReview(catalog,progress,glossary,BASE,reviewTab);break;
  case 'font-size':updateSetting('font',Number(btn.dataset.size));$$('[data-action=font-size]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.size)===progress.settings.font)));break;
  case 'test-voice':rememberAudio();speechLabel='音声の試聴';speech.configure(progress.settings);speech.load(withMedia([{block:'test',target:'preview',text:'ようやくろっぽう。聴いて、わかる。六法を、もっと身近に。'}],catalog.audioPreview),'term');speech.play();break;
  case 'export':{const blob=new Blob([JSON.stringify({...progress,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`youyaku-roppou-record-${dayKey()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('学習記録のファイルを保存しました。');break;}
 }
});
document.addEventListener('submit',e=>{if(e.target.id==='dictionary-search'){e.preventDefault();clearTimeout(searchTimer);searchWords($('#word-query').value);}});
document.addEventListener('input',e=>{if(e.target.id==='word-query'){clearTimeout(searchTimer);searchTimer=setTimeout(()=>searchWords(e.target.value),180);}});
document.addEventListener('change',async e=>{
 const el=e.target;
 if(el.id==='player-rate'||el.id==='settings-rate')updateSetting('rate',Number(el.value));
 if(el.id==='settings-volume')updateSetting('volume',Number(el.value));
 if(el.id==='settings-voice')updateSetting('voice',el.value);
 if(el.id==='settings-theme')updateSetting('theme',el.value);
 if(el.id==='settings-loop')updateSetting('loop',el.checked);
 if(el.id==='settings-continuous'||el.id==='player-continuous')updateSetting('continuous',el.checked);
 if(el.id==='settings-sleep'){speech.setSleep(Number(el.value));toast(Number(el.value)?`${el.value}分後に読み上げを停止します。`:'スリープタイマーを解除しました。');}
 if(el.id==='import-progress'){
  const file=el.files?.[0];if(!file)return;
  try{if(file.size>1024*1024)throw new Error('large');const raw=JSON.parse(await file.text());if(raw.version!==1||!Array.isArray(raw.completed)||!Array.isArray(raw.bookmarks))throw new Error('invalid');const clean=sanitizeProgress(raw,catalog.laws.flatMap(l=>l.lessons.map(x=>x.id)),(await getGlossary()).map(t=>t.term));
   progress.completed=[...new Set([...progress.completed,...clean.completed])];progress.bookmarks=[...new Set([...progress.bookmarks,...clean.bookmarks])];progress.words=[...new Set([...progress.words,...clean.words])];progress.days=[...new Set([...progress.days,...clean.days])].sort();progress.quiz={...progress.quiz,...clean.quiz};progress.last=clean.last||progress.last;save();await renderRoute({scroll:false,focus:false});toast('保存済みの記録に、読み込んだ記録を追加しました。');
  }catch{toast('要約六法の学習記録ファイルを選んでください。1MBまで読み込めます。');}finally{el.value='';}
 }
});
for(const dialog of $$('.dialog')){
 dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();}});
}
$('#word-dialog').addEventListener('close',()=>{restoreAudio();wordOrigin?.focus?.({preventScroll:true});readingFollow.refresh();});
$('#settings-dialog').addEventListener('close',()=>{restoreAudio();readingFollow.refresh();});
matchMedia('(min-width: 761px)').addEventListener('change',syncContents);
window.addEventListener('popstate',()=>renderRoute({focus:false}));
window.addEventListener('pagehide',()=>speech.stop());
window.addEventListener('resize',()=>readingFollow.refresh(),{passive:true});
window.visualViewport?.addEventListener('resize',()=>readingFollow.refresh(),{passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&speech.backend==='media'&&speech.kind==='lesson'&&progress.settings.mode==='short')speech.pause();if(!document.hidden)readingFollow.refresh();});
window.addEventListener('online',()=>{$('#offline-label').hidden=true;});
window.addEventListener('offline',()=>{$('#offline-label').hidden=false;});
window.addEventListener('storage',e=>{if(e.key===STORAGE&&catalog){try{progress=sanitizeProgress(JSON.parse(e.newValue),catalog.laws.flatMap(l=>l.lessons.map(x=>x.id)));applyAppearance();toast('別のタブの学習記録を反映しました。');}catch{}}});
speech.synth?.addEventListener?.('voiceschanged',()=>{if($('#settings-dialog').open){const select=$('#settings-voice');if(select)select.innerHTML=voiceOptions();}});

try{
 catalog=await getData('catalog.json');
 try{const raw=localStorage.getItem(STORAGE);if(raw)progress=sanitizeProgress(JSON.parse(raw),catalog.laws.flatMap(l=>l.lessons.map(x=>x.id)));}catch{storageWarning();}
 applyAppearance();speech.configure(progress.settings);await renderRoute({scroll:false,focus:false});
 $('#offline-label').hidden=navigator.onLine;
 if('serviceWorker'in navigator&&location.protocol==='https:'){navigator.serviceWorker.addEventListener('controllerchange',cacheOpened);navigator.serviceWorker.register(`${BASE}sw.js`,{scope:BASE}).then(()=>navigator.serviceWorker.ready).then(cacheOpened).catch(()=>{});}
}catch{
 toast('学習機能を読み込めませんでした。通信を確認してページを再読み込みしてください。');
 const note=document.createElement('div');note.className='storage-warning';note.setAttribute('role','alert');note.textContent='教材の読み込みに失敗しました。本文は読めますが、音声・辞典・学習記録を使うには再読み込みが必要です。';main.prepend(note);
}
