import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {isKana,toHiragana} from 'wanakana';

const folder=new URL('../public/data/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name+'.json',folder),'utf8'));
const write=(name,contents)=>{
  const target=new URL(name+'.json',folder),temporary=new URL(name+'.tmp',folder);
  writeFileSync(temporary,JSON.stringify(contents,null,2)+'\n');
  renameSync(temporary,target);
};
const forms=field=>{
  function expand(part) {
    const match=/[（(]([^()（）]*)[）)]/.exec(part);
    if (!match) return [toHiragana(part.normalize('NFKC').replace(/[\s～〜~。、．，.,!?！？・「」『』（）()]/g,''),{passRomaji:true,convertLongVowelMark:false})];
    const start=part.slice(0,match.index),end=part.slice(match.index+match[0].length);
    return [...expand(start+end),...expand(start+match[1]+end)];
  }
  return field.split(/[;；,，、]/).flatMap(expand).filter(Boolean);
};
const matches=(a,b)=>forms(a).some(form=>forms(b).includes(form));
const text=value=>typeof value==='string'&&!!value.trim();
const slug=value=>value.normalize('NFKC').toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu,'-').replace(/^-|-$/g,'');
function validateWord(word) {
  if (!word||![word.e,word.r,word.m].every(text)||!forms(word.r).length||!forms(word.r).every(form=>isKana(form))) throw new Error('Expected a word with e, r (kana), and m. '+JSON.stringify(word));
  if (word.example&&(!text(word.example.jp)||!text(word.example.en))) throw new Error('Examples require jp and en text.');
}
function check(words,collection,official) {
  const ids=new Set(official.map(word=>word.id));
  for (const word of words) {
    validateWord(word);
    if (word.id!==word.e+'|'+word.r||ids.has(word.id)) throw new Error('Invalid or duplicate word ID: '+word.id);
    ids.add(word.id);
  }
  const decks=new Set();
  for (const deck of collection.decks) {
    if (!text(deck.id)||!text(deck.name)||decks.has(deck.id)||!Array.isArray(deck.entries)) throw new Error('Invalid or duplicate deck');
    decks.add(deck.id);
    const entries=new Set();
    for (const entry of deck.entries) {
      if (!ids.has(entry.id)||entries.has(entry.id)) throw new Error('Unknown or duplicate entry: '+entry.id);
      if (entry.example&&(!text(entry.example.jp)||!text(entry.example.en))) throw new Error('Invalid example for '+entry.id);
      entries.add(entry.id);
    }
  }
}
function main([command,arg]) {
  const official=[5,4,3,2,1].flatMap(level=>read('vocab-n'+level));
  const custom=read('words-custom'),collection=read('decks');
  const existing=collection.decks.find(deck=>deck.id===arg);
  if (command==='check') {check(custom,collection,official);console.log(`${collection.decks.length} decks and ${custom.length} custom words valid.`);return;}
  if (command==='list') {collection.decks.forEach(deck=>console.log(`${deck.id}\t${deck.name}\t${deck.entries.length}`));return;}
  if (command==='show'||command==='remove') {
    if (!existing) throw new Error('Deck not found: '+arg);
    if (command==='show') console.log(JSON.stringify(existing,null,2));
    else {
      collection.decks=collection.decks.filter(deck=>deck.id!==arg);
      write('decks',collection);
      console.log('Removed '+arg);
    }
    return;
  }
  if (command!=='add'||!arg) throw new Error('Usage: npm run deck -- add draft.json | check | list | show <id> | remove <id>');
  const draft=JSON.parse(readFileSync(arg,'utf8'));
  if (!text(draft.name)||!Array.isArray(draft.words)||!draft.words.length) throw new Error('A deck draft needs a name and words.');
  const id=draft.id??slug(draft.name);
  if (!text(id)||/^jlpt-n[1-5]$/.test(id)) throw new Error('Choose a unique deck ID.');
  const previous=collection.decks.find(deck=>deck.id===id);
  const entries=new Map((previous?.entries??[]).map(entry=>[entry.id,entry]));
  const registry=[...official,...custom];
  for (const input of draft.words) {
    validateWord(input);
    const {e,r,m}=Object.fromEntries(['e','r','m'].map(key=>[key,input[key].trim()]));
    const sameWriting=registry.filter(word=>matches(e,word.e));
    let word=sameWriting.find(word=>matches(r,word.r));
    if (!word) {
      if (sameWriting.length) console.log('Check: same writing, different reading from '+sameWriting.map(word=>word.id).join(', '));
      if (isKana(e)) {
        const alternatives=registry.filter(word=>!isKana(word.e)&&matches(r,word.r));
        if (alternatives.length) console.log('Check: kana-only; existing kanji words with this reading: '+alternatives.map(word=>word.e).join(', '));
      }
      word={id:e+'|'+r,e,r,m};
      registry.push(word);
      custom.push(word);
    }
    entries.set(word.id,{id:word.id,example:input.example??entries.get(word.id)?.example});
  }
  const deck={id,name:draft.name.trim(),description:draft.description??previous?.description??'',source:draft.source??previous?.source??'',
    createdAt:previous?.createdAt??new Date().toISOString(),entries:[...entries.values()]};
  if (previous) collection.decks[collection.decks.indexOf(previous)]=deck;
  else collection.decks.push(deck);
  check(custom,collection,official);
  write('words-custom',custom);
  write('decks',collection);
  console.log(`${deck.name}: ${deck.entries.length} entries (${deck.id})`);
}
try {main(process.argv.slice(2));} catch (error) {console.error(error.message);process.exitCode=1;}
