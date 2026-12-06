import {hasKanji} from './answer';
import {GRAMMAR} from '../data/grammar';
import {DAILY_DECK_ID,type Deck,type Example,type Registry,type Word} from './data';
import {type Item,type Settings} from './db';
import {LEVELS} from './util';

export interface QueuedWord {word:Word;level:number;example?:Example;deck?:string;queued?:boolean;byEar?:boolean}
export const isStudyable=(word:Word,settings:Settings)=>!settings.excludeKanaOnlyWords||hasKanji(word.e);
export const itemsById=(items:Item[])=>new Map(items.map(item=>[item.id,item]));
export function nextNewWords(registry:Registry,items:Map<string,Item>,settings:Settings,limit:number):QueuedWord[] {
  if (limit<=0) return [];
  const result:QueuedWord[]=[], seen=new Set<string>();
  function add(word:Word,extra:Partial<QueuedWord>={}) {
    if (seen.has(word.id)||result.length>=limit) return;
    seen.add(word.id);
    result.push({word,level:registry.levels.get(word.id) ?? 0,example:registry.examples.get(word.id),...extra});
  }
  for (const list of registry.lists) for (const word of list) {
    const item=items.get(word.id);
    if (item?.status==='queued') add(word,{queued:true,byEar:item.byEar});
    if (result.length>=limit) return result;
  }
  for (const id of [DAILY_DECK_ID,...settings.customDecks.filter(id=>id!==DAILY_DECK_ID)]) {
    const deck=registry.decks.find(candidate=>candidate.id===id);
    if (!deck) continue;
    for (const entry of deck.entries) {
      const word=registry.words.get(entry.id);
      if (word&&!items.has(entry.id)) add(word,{deck:deck.name,example:entry.example ?? registry.examples.get(word.id)});
      if (result.length>=limit) return result;
    }
  }
  if (settings.includeJlpt) for (const level of LEVELS.filter(level=>level<=settings.vocabLevel)) {
    for (const word of registry.lists[5-level]) {
      if (!items.has(word.id)&&isStudyable(word,settings)) add(word);
      if (result.length>=limit) return result;
    }
  }
  return result;
}
export const nextNewGrammar=(items:Map<string,Item>,settings:Settings,limit:number)=>
  GRAMMAR.filter(point=>point.level>=settings.grammarLevel&&!items.has('g:'+point.id)).slice(0,Math.max(0,limit));

function progress(ids:string[],items:Map<string,Item>) {
  let known=0,learning=0;
  ids.forEach(id=>{
    if (items.get(id)?.status==='known') known++;
    if (items.get(id)?.status==='learning') learning++;
  });
  return {known,learning,total:ids.length};
}
export const customProgress=(deck:Deck,items:Map<string,Item>)=>progress(deck.entries.map(entry=>entry.id),items);
export function deckProgress(registry:Registry,items:Map<string,Item>,settings:Settings) {
  return {
    custom:registry.decks.map(deck=>({id:deck.id,label:deck.name,active:deck.id===DAILY_DECK_ID||settings.customDecks.includes(deck.id),...customProgress(deck,items)})),
    words:LEVELS.map(level=>({id:'w'+level,label:'N'+level,active:settings.includeJlpt&&level<=settings.vocabLevel,
      ...progress(registry.lists[5-level].filter(word=>isStudyable(word,settings)).map(word=>word.id),items)})),
    grammar:LEVELS.map(level=>({id:'g'+level,label:'N'+level,active:level>=settings.grammarLevel,
      ...progress(GRAMMAR.filter(point=>point.level===level).map(point=>'g:'+point.id),items)})),
  };
}
