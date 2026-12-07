import fs from 'node:fs/promises';
import path from 'node:path';
import {LAW_IDS} from '../core.js';

export async function loadContent(root){
 const laws=await Promise.all(LAW_IDS.map(id=>fs.readFile(path.join(root,'content',`${id}.json`),'utf8').then(JSON.parse)));
 const common=[];
 for(const file of (await fs.readdir(path.join(root,'content'))).filter(f=>/^common(?:-[a-z0-9]+)?\.json$/.test(f)).sort())common.push(...JSON.parse(await fs.readFile(path.join(root,'content',file),'utf8')));
 const glossaryMap=new Map();
 for(const law of laws)for(const term of law.terms){
  const old=glossaryMap.get(term.term);
  if(old){
   if(!old.contexts)old.contexts={[old.laws[0]]:{reading:old.reading,definition:old.definition,example:old.example}};
   old.contexts[law.id]={reading:term.reading,definition:term.definition,example:term.example};
   old.laws.push(law.id);old.aliases=[...new Set([...(old.aliases||[]),...(term.aliases||[])])];
  }else glossaryMap.set(term.term,{...term,laws:[law.id]});
 }
 for(const term of common)if(!glossaryMap.has(term.term))glossaryMap.set(term.term,{...term,laws:[]});
 const glossary=[...glossaryMap.values()].sort((a,b)=>a.reading.localeCompare(b.reading,'ja')||a.term.localeCompare(b.term,'ja'));
 return {laws,common,glossary};
}
