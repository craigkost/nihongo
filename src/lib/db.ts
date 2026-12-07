import type {DailyEntry} from './data';
import {drawingVerdicts,type DrawingVerdict} from './handwriting';
import Dexie,{type Table} from 'dexie';
import type {Card} from 'ts-fsrs';
export type CardKind='read'|'write'|'grammar';
export type Grade=1|2|3|4;
export type Choice='new'|'byEar'|'known';
export interface StoredCard extends Card {id:string;kind:CardKind;itemId:string;example?:number;level:number;createdAt:number}
export interface Item {id:string;type:'word'|'grammar';level:number;status:'queued'|'learning'|'known';byEar?:boolean;introducedAt?:number;updatedAt:number}
export interface ReviewLogRow {id?:number;cardId:string;kind:CardKind;rating:Grade;result:string;at:number}
export interface Settings {
  vocabLevel:number;includeJlpt:boolean;customDecks:string[];grammarLevel:number;newWordsPerDay:number;newGrammarPerDay:number;
  includeWritingReviews:boolean;retention:number;excludeKanaOnlyWords:boolean;theme:'system'|'light'|'dark';answerMode:'type'|'speed';browseShuffle:boolean;
  browseQuiz:boolean;silentModeReminder:boolean;placementDone:boolean;
}
export const defaults:Settings={
  vocabLevel:5,includeJlpt:true,customDecks:[],grammarLevel:4,newWordsPerDay:10,newGrammarPerDay:2,retention:.9,
  includeWritingReviews:false,excludeKanaOnlyWords:false,theme:'system',answerMode:'type',browseShuffle:false,browseQuiz:false,silentModeReminder:true,placementDone:false,
};
export interface PlacementLevel {level:number;tested:number;read:number;byEar:number}
export interface PlacementResult {at:number;levels:PlacementLevel[]}
type Meta={id:'settings';value:Settings}|{id:'placement';value:PlacementResult}|{id:'daily';value:DailyEntry[]};
export interface KanjiProgress {character:string;attempts:number;lastVerdict:DrawingVerdict;lastPracticedAt:number}

class KotobaDB extends Dexie {
  cards!:Table<StoredCard,string>;
  items!:Table<Item,string>;
  logs!:Table<ReviewLogRow,number>;
  meta!:Table<Meta,string>;
  kanjiProgress!:Table<KanjiProgress,string>;
  constructor() {
    super('kotoba-srs');
    this.version(1).stores({cards:'id, kind, itemId, level, due, state',items:'id, type, level, status, introducedAt',logs:'++id, cardId, at',meta:'id'});
    this.version(2).stores({kanjiProgress:'character'});
  }
}
export const db=new KotobaDB();
export async function getSettings():Promise<Settings> {
  const row=await db.meta.get('settings');
  return {...defaults,...(row?.id==='settings'?row.value:{})};
}
export const saveSettings=(value:Settings)=>db.meta.put({id:'settings',value});
async function changeDailyEntry(entry:DailyEntry,replace:boolean) {
  const row=await db.meta.get('daily');
  const entries=row?.id==='daily'?row.value:[];
  const current=entries.find(existing=>existing.id===entry.id);
  if (replace||!current||current.removed) {
    const updated=current?entries.map(existing=>existing.id===entry.id?entry:existing):[...entries,entry];
    await db.meta.put({id:'daily',value:updated});
  }
}
export const saveDailyEntry=(entry:DailyEntry)=>db.transaction('rw',db.meta,()=>changeDailyEntry(entry,false));
export const editDailyEntry=(entry:DailyEntry)=>db.transaction('rw',db.meta,()=>changeDailyEntry(entry,true));
export const deleteDailyEntry=(id:string,shared:boolean)=>db.transaction('rw',db.meta,db.cards,db.items,async()=>{
  await changeDailyEntry({id,removed:true},true);
  if (!shared) {
    await db.cards.where('itemId').equals(id).filter(card=>card.kind!=='grammar').delete();
    await db.items.delete(id);
  }
});
export function recordKanjiDrawing(character:string,lastVerdict:DrawingVerdict,lastPracticedAt=Date.now()) {
  return db.transaction('rw',db.kanjiProgress,async()=>{
    const previous=await db.kanjiProgress.get(character);
    const progress={character,attempts:(previous?.attempts??0)+1,lastVerdict,lastPracticedAt};
    return db.kanjiProgress.put(progress);
  });
}
export const tables=[db.cards,db.items,db.logs,db.meta,db.kanjiProgress] as const;
export async function exportBackup() {
  return db.transaction('r',[...tables],async()=>({
    app:'kotoba-srs',version:1,exportedAt:new Date().toISOString(),
    kanjiProgress:await db.kanjiProgress.toArray(),
    cards:await db.cards.toArray(),items:await db.items.toArray(),logs:await db.logs.toArray(),meta:await db.meta.toArray(),
  }));
}
export async function importBackup(raw:unknown) {
  if (!raw||typeof raw!=='object') throw new Error('Invalid backup');
  const backup=raw as Awaited<ReturnType<typeof exportBackup>>;
  if (backup.app!=='kotoba-srs'||backup.version!==1||![backup.cards,backup.items,backup.logs,backup.meta].every(Array.isArray)) throw new Error('Invalid Kizami backup');
  const kanjiProgress=backup.kanjiProgress===undefined?[]:backup.kanjiProgress;
  if (!Array.isArray(kanjiProgress)||kanjiProgress.some(row=>!row||
      typeof row.character!=='string'||!/^\p{Unified_Ideograph}$/u.test(row.character)||
      !Number.isSafeInteger(row.attempts)||row.attempts<1||
      !drawingVerdicts.includes(row.lastVerdict)||!Number.isFinite(row.lastPracticedAt))) throw new Error('Invalid kanji progress');
  const cards=backup.cards.map(card=>{
    const due=new Date(card.due), last_review=card.last_review?new Date(card.last_review):undefined;
    if (!card.id||!Number.isFinite(+due)||(last_review&&!Number.isFinite(+last_review))) throw new Error('Invalid card');
    return {...card,due,last_review};
  });
  if (backup.items.some(item=>!item?.id||!['queued','learning','known'].includes(item.status)) ||
      backup.logs.some(log=>!log?.cardId||!Number.isFinite(log.at)||![1,2,3,4].includes(log.rating)) ||
      backup.meta.some(row=>!row?.value||!['settings','placement','daily'].includes(row.id)||
        (row.id==='daily'&&(!Array.isArray(row.value)||row.value.some(entry=>!entry?.id||
          (entry.word&&(entry.word.id!==entry.id||typeof entry.word.e!=='string'||typeof entry.word.r!=='string'||typeof entry.word.m!=='string'))||
          (entry.example!=null&&(typeof entry.example.jp!=='string'||typeof entry.example.en!=='string'))))))) throw new Error('Invalid backup records');
  await db.transaction('rw',[...tables],async()=>{
    await Promise.all(tables.map(table=>table.clear()));
    await Promise.all([db.cards.bulkAdd(cards),db.items.bulkAdd(backup.items),db.logs.bulkAdd(backup.logs),db.meta.bulkAdd(backup.meta),db.kanjiProgress.bulkAdd(kanjiProgress)]);
  });
}
export const resetEverything=()=>db.transaction('rw',[...tables],()=>Promise.all(tables.map(table=>table.clear())));
