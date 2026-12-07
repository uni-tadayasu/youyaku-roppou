import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {attachAudio} from './audio-content.mjs';
import {loadContent} from './load-content.mjs';
import {emptyProgress,esc,icon,studyMinutes} from '../core.js';
import {header,footer,renderHome,renderReader,renderDictionary,renderReview,renderAbout,lessonUrl} from '../render.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dist=path.join(root,'dist');
const BASE='/youyaku-roppou/';
const ORIGIN='https://uni-tadayasu.github.io';
const {laws,common,glossary}=await loadContent(root);
const audioManifest=JSON.parse(await fs.readFile(path.join(root,'content/audio/manifest.json'),'utf8'));
const audio=attachAudio(laws,glossary,audioManifest);
const catalog={audioPreview:audio.preview,version:1,reviewedAt:'2026-12-06',lessonCount:laws.reduce((n,l)=>n+l.lessons.length,0),termCount:glossary.length,laws:laws.map(l=>({id:l.id,name:l.name,subtitle:l.subtitle,intro:l.intro,sourceUrl:l.sourceUrl,sources:l.sources,reviewedAt:l.reviewedAt,lessons:l.lessons.map(t=>({id:t.id,title:t.title,category:t.category,article:t.article,takeaway:t.takeaway,minutes:studyMinutes(t),terms:t.terms}))}))};
const sources=await Promise.all(['core.js','render.js','speech.js','media-speech.js','reading-follow.js','app.js','styles.css'].map(f=>fs.readFile(path.join(root,f),'utf8')));
const version=createHash('sha256').update(sources.join('')).update(JSON.stringify(laws)).update(JSON.stringify(common)).update(JSON.stringify(audioManifest)).digest('hex').slice(0,12);
await fs.rm(dist,{recursive:true,force:true});await fs.mkdir(path.join(dist,'data'),{recursive:true});await fs.mkdir(path.join(dist,'assets'),{recursive:true});
for(const name of await fs.readdir(path.join(root,'assets'))){if(/\.(?:svg|png|jpe?g|ico|webp|avif|woff2)$/i.test(name))await fs.copyFile(path.join(root,'assets',name),path.join(dist,'assets',name));}
await fs.mkdir(path.join(dist,'assets/audio'),{recursive:true});
for(const file of audio.files)await fs.copyFile(path.join(root,file),path.join(dist,file));
await fs.copyFile(path.join(root,'assets/audio/LICENSE.txt'),path.join(dist,'assets/audio/LICENSE.txt'));
for(const [i,name] of ['core.js','render.js','speech.js','media-speech.js','reading-follow.js','app.js','styles.css'].entries()){
 let body=sources[i];
 if(name.endsWith('.js'))body=body.replace(/from '(\.\/[^']+\.js)'/g,`from '$1?v=${version}'`);
 else body=body.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\s*([{}:;,])\s*/g,'$1').replace(/\s+/g,' ');
 await fs.writeFile(path.join(dist,'assets',name),body);
}
await fs.writeFile(path.join(dist,'data/catalog.json'),JSON.stringify(catalog));
await fs.writeFile(path.join(dist,'data/glossary.json'),JSON.stringify(glossary));
for(const law of laws)await fs.writeFile(path.join(dist,'data',`${law.id}.json`),JSON.stringify(law));
const description='六法の大切なところを、短く、深く。憲法・民法・刑法・商法・民事訴訟法・刑事訴訟法を、要約と音声読み上げ、タッチで引ける用語辞典で学ぶ無料の法律学習アプリ。';
const json=x=>JSON.stringify(x).replace(/</g,'\\u003c');
function shell({title,desc=description,view='home',url=BASE,content,schema,robots='index,follow'}){
 const fullTitle=title==='要約六法'?'要約六法｜聴いて、わかる。六法を、もっと身近に。':`${title}｜要約六法`;
 const graph=[{'@type':'WebSite','@id':`${ORIGIN}${BASE}#website`,url:`${ORIGIN}${BASE}`,name:'要約六法',inLanguage:'ja',description,publisher:{'@type':'Organization',name:'KASAI SOLUTIONS'}},{'@type':'WebPage','@id':`${ORIGIN}${url}#webpage`,url:`${ORIGIN}${url}`,name:fullTitle,description:desc,inLanguage:'ja',isPartOf:{'@id':`${ORIGIN}${BASE}#website`}},...(schema?[schema]:[])];
 return `<!doctype html><html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(fullTitle)}</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="${robots}"><meta name="theme-color" content="#263e34"><meta name="color-scheme" content="light dark"><meta name="author" content="KASAI SOLUTIONS"><meta name="copyright" content="KASAI SOLUTIONS"><link rel="canonical" href="${ORIGIN}${url}"><link rel="icon" type="image/svg+xml" href="${BASE}assets/mark.svg"><link rel="icon" type="image/png" sizes="32x32" href="${BASE}assets/favicon-32.png"><link rel="apple-touch-icon" href="${BASE}assets/apple-touch-icon.png"><link rel="manifest" href="${BASE}manifest.webmanifest"><meta name="apple-mobile-web-app-title" content="要約六法"><meta name="mobile-web-app-capable" content="yes"><meta property="og:type" content="${view==='reader'?'article':'website'}"><meta property="og:locale" content="ja_JP"><meta property="og:site_name" content="要約六法"><meta property="og:title" content="${esc(fullTitle)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${ORIGIN}${url}"><meta property="og:image" content="${ORIGIN}${BASE}assets/ogp.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="628"><meta property="og:image:alt" content="要約六法。聴いて、わかる。六法を、もっと身近に。KASAI SOLUTIONS"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(fullTitle)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${ORIGIN}${BASE}assets/ogp.jpg"><link rel="stylesheet" href="${BASE}assets/styles.css?v=${version}"><script type="application/ld+json">${json({'@context':'https://schema.org','@graph':graph})}</script><script type="module" src="${BASE}assets/app.js?v=${version}"></script></head><body><div id="header-root">${header(BASE,view)}</div><div class="offline-label" id="offline-label" hidden>オフラインです。一度開いて保存された教材を利用できます。</div><main id="main">${content}</main>${footer(BASE)}<noscript><div class="wrap editorial-note"><p>本文と出典はそのまま読めます。音声、用語解説、検索、学習記録を使うにはJavaScriptを有効にしてください。</p></div></noscript>${dialogs()}${player()}<div class="toast" id="toast" role="status" aria-live="polite" hidden></div></body></html>`;
}
function dialogs(){return `<dialog class="dialog" id="word-dialog" aria-labelledby="word-title"><div class="dialog-header"><span>ことばの解説</span><button class="icon-button" data-action="close-dialog" data-dialog="word-dialog" aria-label="用語の解説を閉じる">${icon('close')}</button></div><div class="dialog-body" id="word-content"></div></dialog><dialog class="dialog" id="settings-dialog" aria-labelledby="settings-title"><div class="dialog-header"><span>音声と表示の設定</span><button class="icon-button" data-action="close-dialog" data-dialog="settings-dialog" aria-label="設定を閉じる">${icon('close')}</button></div><div class="dialog-body" id="settings-content"></div></dialog>`;}
function player(){return `<section class="player" id="player" aria-label="音声プレーヤー" hidden><div class="player-progress" aria-hidden="true"><span id="player-bar"></span></div><div class="player-inner"><div class="player-info"><span id="player-kind">音声で学ぶ</span><div class="player-title" id="player-title"></div><div class="player-status" id="player-status" aria-live="off"></div></div><div class="player-transport"><button class="icon-button" data-action="player-prev" aria-label="前の文へ">${icon('previous')}</button><button class="player-main" id="player-play" data-action="player-play" aria-label="再生">${icon('play')}</button><button class="icon-button" data-action="player-next" aria-label="次の文へ">${icon('next')}</button></div><div class="player-options"><label class="player-continuous"><input type="checkbox" id="player-continuous" checked>連続再生</label><label><span class="sr-only">読み上げ速度</span><select id="player-rate">${[0.5,0.75,1,1.25,1.5,1.75,2].map(v=>`<option value="${v}" ${v===1?'selected':''}>${v}倍</option>`).join('')}</select></label><button class="icon-button" data-action="loop" id="player-loop" aria-label="同じ単元を繰り返す" aria-pressed="false">${icon('repeat')}</button><button class="icon-button" data-action="settings" aria-label="音声と表示の設定">${icon('settings')}</button><button class="icon-button" data-action="player-stop" aria-label="読み上げを終了">${icon('close')}</button></div></div></section>`;}
const entries=[];
async function page(url,opts){const file=url===BASE?'index.html':url.slice(BASE.length)+'index.html';await fs.mkdir(path.dirname(path.join(dist,file)),{recursive:true});await fs.writeFile(path.join(dist,file),shell({...opts,url}));entries.push(url);}
const p=emptyProgress();
await page(BASE,{title:'要約六法',content:renderHome(catalog,p,BASE),schema:{'@type':'WebApplication',name:'要約六法',url:`${ORIGIN}${BASE}`,applicationCategory:'EducationalApplication',operatingSystem:'Web browser',isAccessibleForFree:true,inLanguage:'ja',offers:{'@type':'Offer',price:'0',priceCurrency:'JPY'}}});
for(const law of laws){
 await page(`${BASE}learn/${law.id}/`,{title:`${law.name}の要約・解説`,view:'reader',desc:law.intro,content:renderReader(law,law.lessons[0],glossary,p,BASE,false)});
 for(const lesson of law.lessons){await page(lessonUrl(BASE,law.id,lesson.id),{title:`${lesson.title}｜${law.name}`,view:'reader',desc:lesson.takeaway,content:renderReader(law,lesson,glossary,p,BASE,false),schema:{'@type':'LearningResource',name:lesson.title,description:lesson.takeaway,inLanguage:'ja',learningResourceType:'要約・解説・確認問題',educationalLevel:'入門',isAccessibleForFree:true,dateModified:'2026-12-06',publisher:{'@type':'Organization',name:'KASAI SOLUTIONS'},citation:lesson.sourceUrl||law.sourceUrl}});}
}
await page(`${BASE}dictionary/`,{title:'法律用語辞典',view:'dictionary',desc:'法律用語をやさしく解説。意味、読み方、使い方をその場で確認し、音声で覚えられる用語辞典です。',content:renderDictionary(catalog,glossary,p,BASE)});
await page(`${BASE}review/`,{title:'マイノート',view:'review',robots:'noindex,follow',content:renderReview(catalog,p,glossary,BASE)});
await page(`${BASE}about/`,{title:'このサイトについて・出典',view:'about',content:renderAbout(catalog,BASE)});
await fs.writeFile(path.join(dist,'404.html'),shell({title:'ページが見つかりません',view:'not-found',robots:'noindex,follow',content:`<section class="wrap error-panel"><h1>お探しのページが見つかりません。</h1><p>六法の目次から、読みたい単元をお選びください。</p><a class="button primary" href="${BASE}">六法の目次へ</a></section>`}));
await fs.writeFile(path.join(dist,'manifest.webmanifest'),JSON.stringify({id:BASE,name:'要約六法',short_name:'要約六法',description,lang:'ja',start_url:BASE,scope:BASE,display:'standalone',background_color:'#faf8f3',theme_color:'#263e34',icons:[{src:`${BASE}assets/icon-192.png`,sizes:'192x192',type:'image/png',purpose:'any'},{src:`${BASE}assets/icon-512.png`,sizes:'512x512',type:'image/png',purpose:'any maskable'}]}));
await fs.writeFile(path.join(dist,'robots.txt'),`User-agent: *\nAllow: /\nSitemap: ${ORIGIN}${BASE}sitemap.xml\n`);
await fs.writeFile(path.join(dist,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.filter(u=>!u.includes('/review/')).map(url=>`<url><loc>${ORIGIN}${url}</loc><lastmod>2026-12-06</lastmod></url>`).join('')}</urlset>`);
await fs.writeFile(path.join(dist,'.nojekyll'),'');
const precache=[BASE,`${BASE}data/catalog.json?v=${version}`,`${BASE}assets/styles.css?v=${version}`,...['app','core','render','speech','media-speech','reading-follow'].map(n=>`${BASE}assets/${n}.js?v=${version}`),`${BASE}assets/mark.svg`,`${BASE}assets/icon-192.png`,`${BASE}assets/icon-512.png`,`${BASE}manifest.webmanifest`];
await fs.writeFile(path.join(dist,'sw.js'),`const CACHE='youyaku-roppou-${version}';const BASE=${JSON.stringify(BASE)};const CORE=${JSON.stringify(precache)};
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('youyaku-roppou-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin||!u.pathname.startsWith(BASE)||u.pathname.endsWith('.m4a'))return;e.respondWith(fetch(e.request).then(async r=>{if(r.ok){const c=await caches.open(CACHE);await c.put(e.request,r.clone());}return r;}).catch(async()=>{const exact=await caches.match(e.request);if(exact)return exact;if(e.request.mode==='navigate')return (await caches.match(BASE))||new Response('オフラインです。通信を確認してください。',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});return new Response('',{status:503});}));});
self.addEventListener('message',e=>{if(e.data?.type!=='CACHE_URLS'||!Array.isArray(e.data.urls))return;const urls=e.data.urls.filter(p=>typeof p==='string'&&p.startsWith(BASE)&&!p.includes('..')).slice(0,10);e.waitUntil(caches.open(CACHE).then(c=>Promise.allSettled(urls.map(u=>c.add(u)))));});
`);
await fs.writeFile(path.join(dist,'build-info.json'),JSON.stringify({version,lessons:catalog.lessonCount,terms:catalog.termCount,pages:entries.length,editorialDate:'2026-12-06',audioFiles:audio.files.length,audioCues:audio.cues}));
console.log(JSON.stringify({version,lessons:catalog.lessonCount,terms:catalog.termCount,pages:entries.length,output:dist},null,2));
