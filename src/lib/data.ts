import {memo,LEVELS,delay} from './util';
export interface Word {id:string;e:string;r:string;m:string}
export interface Example {jp:string;en:string}
export interface Deck {id:string;name:string;description:string;source:string;createdAt:string;entries:{id:string;example?:Example}[]}
export interface GrammarPoint {id:string;level:number;pattern:string;meaning:string;notes:string;examples:Example[]}
export function parseCloze(jp:string) {
  const match=/\{([^{}]+)\}/.exec(jp);
  if (!match) return {before:jp,answers:[],after:''};
  return {before:jp.slice(0,match.index),answers:match[1].split('|'),after:jp.slice(match.index+match[0].length)};
}
export function fillCloze(jp:string) {
  const {before,answers,after}=parseCloze(jp);
  return before+(answers[0] ?? '')+after;
}
async function getJson<T>(path:string):Promise<T> {
  const response=await fetch(import.meta.env.BASE_URL+path);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response.json();
}
export const loadRegistry=memo(async()=>{
  const [lists,custom,collection]=await Promise.all([
    Promise.all(LEVELS.map(level=>getJson<Word[]>(`data/vocab-n${level}.json`))),
    getJson<Word[]>('data/words-custom.json'),getJson<{decks:Deck[]}>('data/decks.json'),
  ]);
  const words=new Map<string,Word>(), levels=new Map<string,number>(), examples=new Map<string,Example>();
  lists.forEach((list,index)=>list.forEach(word=>{words.set(word.id,word);levels.set(word.id,LEVELS[index]);}));
  custom.forEach(word=>{if (!words.has(word.id)) words.set(word.id,word);});
  const decks=collection.decks.map(deck=>({...deck,entries:deck.entries.filter(entry=>words.has(entry.id))}));
  decks.forEach(deck=>deck.entries.forEach(entry=>{
    if (entry.example&&!examples.has(entry.id)) examples.set(entry.id,entry.example);
  }));
  return {words,levels,lists,decks,examples};
});
export type Registry=Awaited<ReturnType<typeof loadRegistry>>;
export interface StrokeData {s:string[];n:[number,number][]}
export class StrokeLoadError extends Error {}
const strokes=new Map<string,Promise<StrokeData|null>>();
export function loadStrokes(ch:string) {
  const cached=strokes.get(ch);
  if (cached) return cached;
  const path='kanji/'+ch.codePointAt(0)?.toString(16).padStart(5,'0')+'.json';
  async function attempt():Promise<StrokeData|null> {
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    try {
      const response=await fetch(import.meta.env.BASE_URL+path,{signal:controller.signal});
      if (response.status===404) return null;
      if (!response.ok) throw new Error(String(response.status));
      return await response.json();
    } finally {clearTimeout(timer);}
  }
  const pending=attempt().catch(async()=>{
    await delay(600);
    try {return await attempt();} catch (cause) {
      strokes.delete(ch);
      throw new StrokeLoadError(`Couldn't load the stroke order for ${ch}`,{cause});
    }
  });
  strokes.set(ch,pending);
  return pending;
}
