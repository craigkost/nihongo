import type {Registry,Word} from './data';
import {LEVELS,memo} from './util';

export interface KanjiReading {on:string[];kun:string[];meanings:string[]}
export interface KanjiSubject {character:string;firstLevel?:number;words:Word[]}
export const kanjiIn=(text:string)=>[...new Set(text.match(/\p{Unified_Ideograph}/gu)??[])];

export const loadKanjiReadings=memo(async():Promise<Record<string,KanjiReading>>=>{
  const response=await fetch(import.meta.env.BASE_URL+'data/kanjidic.json');
  if (!response.ok) throw new Error('Could not load kanji readings.');
  return response.json();
});

export function kanjiSubjects(registry:Registry):KanjiSubject[] {
  const subjects=new Map<string,KanjiSubject>();
  function add(word:Word,level?:number) {
    for (const character of kanjiIn(word.e)) {
      const existing=subjects.get(character);
      if (existing) existing.words.push(word);
      else subjects.set(character,{character,firstLevel:level,words:[word]});
    }
  }
  registry.lists.forEach((list,index)=>list.forEach(word=>add(word,LEVELS[index])));
  registry.words.forEach(word=>{if (!registry.levels.has(word.id)) add(word);});
  return [...subjects.values()];
}
