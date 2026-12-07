/** Pure, shared helpers. No dependencies, network, or browser globals. */
export const LAW_IDS = ['constitution', 'civil', 'criminal', 'commercial', 'civil-procedure', 'criminal-procedure'];
export const COLORS = {constitution:'#796548',civil:'#45665b',criminal:'#8b4d42',commercial:'#3e5b6e','civil-procedure':'#6e6077','criminal-procedure':'#757046'};
export const ICONS = {
 book:'<path d="M3 4.5c3-1 6-1 9 1 3-2 6-2 9-1v15c-3-1-6-1-9 1-3-2-6-2-9-1z"/><path d="M12 5.5v15"/>',
 headphones:'<path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="12" width="4" height="8" rx="2"/><rect x="17" y="12" width="4" height="8" rx="2"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
 play:'<path d="m9 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
 pause:'<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" stroke="none"/>',
 previous:'<path d="M5 5v14M19 5 8 12l11 7z"/>',
 next:'<path d="M19 5v14M5 5l11 7-11 7z"/>',
 stop:'<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" stroke="none"/>',
 bookmark:'<path d="M6 3h12v18l-6-4-6 4z"/>',
 check:'<path d="m5 12 4 4L19 6"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 chevron:'<path d="m7 10 5 5 5-5"/>',
 repeat:'<path d="M3 10V6h14l3 3M21 14v4H7l-3-3M3 6l3-3M21 18l-3 3"/>',
 settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
 volume:'<path d="m11 4-6 5H2v6h3l6 5zM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
 external:'<path d="M14 3h7v7M21 3 11 13M11 5H4v15h15v-7"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M5 19l1-1M18 6l1-1"/>',
 moon:'<path d="M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11z"/>',
 review:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/><path d="M12 7v5l3 2"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>'
};
export const icon = (name, cls='') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]||ICONS.book}</svg>`;
export const esc = s => String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const normalize = s => String(s||'').normalize('NFKC').toLowerCase().replace(/[\s・、。]/g,'').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
// Only complete legal expressions belong here. Dictionary noun stems must not
// rewrite inflected text (e.g. 支払う, 引渡し, 売上げ).
const speechReadings={'民事訴訟法':'みんじそしょうほう','刑事訴訟法':'けいじそしょうほう','国民主権':'こくみんしゅけん','基本的人権':'きほんてきじんけん','不同意性交等罪':'ふどういせいこうとうざい','不同意わいせつ罪':'ふどういわいせつざい','拘禁刑':'こうきんけい','拘留':'こうりゅう','勾留':'こうりゅう','瑕疵':'かし','遺留分':'いりゅうぶん','遺贈':'いぞう','嫡出推定':'ちゃくしゅつすいてい','債権':'さいけん','債務':'さいむ','弁済':'べんさい','占有':'せんゆう','相殺':'そうさい','認諾':'にんだく','釈明':'しゃくめい','忌避':'きひ','留置権':'りゅうちけん','先取特権':'さきどりとっけん','質権':'しちけん','抵当権':'ていとうけん','根抵当権':'ねていとうけん','商行為':'しょうこうい','訴訟':'そしょう','弁論':'べんろん','公序良俗':'こうじょりょうぞく','善意':'ぜんい','悪意':'あくい','準占有':'じゅんせんゆう','公正証書':'こうせいしょうしょ','遺言':'ゆいごん','判例':'はんれい','既判力':'きはんりょく','求償権':'きゅうしょうけん','過料':'かりょう','科料':'かりょう'};
const speechPattern=new RegExp(Object.keys(speechReadings).sort((a,b)=>b.length-a.length).join('|'),'g');
export const pronounce = text => String(text).replace(speechPattern,word=>speechReadings[word]);
export function matchesQuery(value, query) { return normalize(value).includes(normalize(query)); }
export function splitSpeech(text, max=85) {
  const segments=[];
  for(const sentence of String(text).replace(/\s+/g,' ').match(/[^。！？!?\n]+[。！？!?]?/g)||[]) {
    let rest=sentence.trim();
    while(rest.length>max) {
      const boundary=Math.max(rest.lastIndexOf('、',max),rest.lastIndexOf('，',max),rest.lastIndexOf(' ',max));
      const end=boundary>max/2?boundary+1:max;
      segments.push(rest.slice(0,end)); rest=rest.slice(end);
    }
    if(rest)segments.push(rest);
  }
  return segments;
}
export function readingParts(text, block, matcher=null, max=48) {
  const input=String(text??''),limit=Math.max(1,Number.isFinite(max)?Math.floor(max):48);
  let ranges=[];
  if(matcher?.re){
    matcher.re.lastIndex=0;
    try{ranges=[...input.matchAll(matcher.re)].map(m=>[m.index,m.index+m[0].length]);}
    finally{matcher.re.lastIndex=0;}
  }
  const parts=[];
  for(let start=0;start<input.length;){
    const cap=Math.min(start+limit,input.length),slice=input.slice(start,cap);
    const sentence=slice.search(/[。！？!?\n]/u);
    let end=sentence<0?cap:start+sentence+1;
    if(sentence<0&&cap<input.length){
      const comma=Math.max(slice.lastIndexOf('、'),slice.lastIndexOf('，'),slice.lastIndexOf(' '),slice.lastIndexOf('\t'));
      if(comma>=limit/2)end=start+comma+1;
    }
    const term=ranges.find(([from,to])=>from<end&&end<to);
    if(term)end=term[0]>start?term[0]:term[1];
    if(end<input.length&&/[\uDC00-\uDFFF]/u.test(input[end])&&/[\uD800-\uDBFF]/u.test(input[end-1]))end++;
    parts.push({block,target:`${block}-${parts.length}`,text:input.slice(start,end)});
    start=end;
  }
  return parts;
}
export function lessonReadingParts(lesson, mode='full', matcher=null) {
  const headings={takeaway:'ひとことで言うと。',summary:'もう少し、くわしく。',example:'たとえば、こんな場面。',remember:'覚えるなら、この一文。'};
  const parts=readingParts(lesson.title,'title',matcher);
  for(const block of mode==='short'?['takeaway']:['takeaway','summary','example','remember']){
    parts.push({block,target:`${block}-heading`,text:headings[block]},...readingParts(lesson[block],block,matcher));
  }
  return parts;
}
export function makeMatcher(terms) {
  const lookup=new Map();
  for (const t of terms) for (const word of [t.term,...(t.aliases||[])]) if(word && !lookup.has(word)) lookup.set(word,t);
  const words=[...lookup.keys()].sort((a,b)=>b.length-a.length||a.localeCompare(b,'ja'));
  const escaped=words.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  return {lookup,re:escaped.length?new RegExp(escaped.join('|'),'gu'):null};
}
export function annotate(text,matcher) {
  const input=String(text||'');
  if(!matcher?.re)return esc(input);
  matcher.re.lastIndex=0;
  let out='',last=0,m;
  while((m=matcher.re.exec(input))!==null){
    const term=matcher.lookup.get(m[0]);
    out+=esc(input.slice(last,m.index))+`<button type="button" class="term" data-term="${esc(term.term)}" aria-label="${esc(m[0])}の意味">${esc(m[0])}</button>`;
    last=m.index+m[0].length;
  }
  return out+esc(input.slice(last));
}
export function studyMinutes(lesson){return Math.max(1,Math.ceil([lesson.takeaway,lesson.summary,lesson.example,lesson.remember].join('').length/330));}
export function dayKey(date=new Date()) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; }
export function streak(days, now=new Date()) {
  const dates=new Set(days||[]);const d=new Date(now.getFullYear(),now.getMonth(),now.getDate());let count=0;
  if(!dates.has(dayKey(d)))d.setDate(d.getDate()-1);
  while(dates.has(dayKey(d))){count++;d.setDate(d.getDate()-1);}
  return count;
}
export const emptyProgress = () => ({version:1,completed:[],bookmarks:[],words:[],history:[],days:[],quiz:{},last:null,settings:{rate:1,volume:0.85,continuous:true,loop:false,mode:'full',voice:'',font:1,theme:'light'}});
export function sanitizeProgress(raw, validIds, validWords) {
 const out=emptyProgress(), ids=new Set(validIds||[]), words=validWords?new Set(validWords):null;
 if(!raw||raw.version!==1)return out;
 for(const key of ['completed','bookmarks'])out[key]=[...new Set((Array.isArray(raw[key])?raw[key]:[]).filter(x=>typeof x==='string'&&ids.has(x)))];
 out.words=[...new Set((Array.isArray(raw.words)?raw.words:[]).filter(x=>typeof x==='string'&&x.length<80&&(!words||words.has(x))))];
 out.history=(Array.isArray(raw.history)?raw.history:[]).filter(x=>ids.has(x)).slice(0,100);
 out.days=[...new Set((Array.isArray(raw.days)?raw.days:[]).filter(x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)))].slice(-1000);
 out.last=ids.has(raw.last)?raw.last:null;
 for(const [id,val]of Object.entries(raw.quiz||{}))if(ids.has(id)&&typeof val==='boolean')out.quiz[id]=val;
 const s=raw.settings||{};
 for(const key of ['continuous','loop'])if(typeof s[key]==='boolean')out.settings[key]=s[key];
 if(Number.isFinite(s.rate)&&s.rate>=0.5&&s.rate<=2)out.settings.rate=s.rate;
 if(Number.isFinite(s.volume)&&s.volume>=0&&s.volume<=1)out.settings.volume=s.volume;
 if([1,1.125,1.25].includes(s.font))out.settings.font=s.font;
 if(['full','short'].includes(s.mode))out.settings.mode=s.mode;
 if(['light','dark'].includes(s.theme))out.settings.theme=s.theme;
 if(typeof s.voice==='string')out.settings.voice=s.voice.slice(0,200);
 return out;
}
