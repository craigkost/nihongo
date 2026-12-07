import {createEmptyCard, fsrs,generatorParameters,State} from 'ts-fsrs';
import {db,type CardKind,type Choice,type Grade,type Item,type StoredCard} from './db';
import {hasKanji} from './answer';
import {startOfDay} from './util';
export const DAY=86400000;
export function activeReviewCards(cards:StoredCard[],includeWritingReviews:boolean) {
  if (includeWritingReviews) return cards;
  const reading=new Set(cards.filter(card=>card.kind==='read').map(card=>card.itemId));
  return cards.filter(card=>card.kind!=='write'||!reading.has(card.itemId));
}
export const GRADES=[1,2,3,4] as const;
export const gradeNames={1:'Again',2:'Hard',3:'Good',4:'Easy'} as const;
let scheduler=fsrs(generatorParameters({enable_fuzz:true,request_retention:.9}));
export function configureScheduler(retention:number) {
  scheduler=fsrs(generatorParameters({enable_fuzz:true,request_retention:retention}));
}
export function newCard(kind:CardKind,itemId:string,level:number,due:Date,example?:number,now=new Date()):StoredCard {
  return {...createEmptyCard(due),id:`${kind}:${itemId}${example===undefined?'':'#'+example}`,kind,itemId,level,example,createdAt:+now};
}
export const schedule=(card:StoredCard,grade:Grade,now=new Date()):StoredCard=>({...card,...scheduler.next(card,now,grade).card});
export const previewIntervals=(card:StoredCard,now=new Date())=>scheduler.repeat(card,now);
export function formatInterval(due:Date,now=new Date()) {
  const minutes=Math.max(1,Math.round((+due-+now)/60000));
  if (minutes<60) return minutes+'m';
  if (minutes<1440) return Math.round(minutes/60)+'h';
  const days=minutes/1440;
  if (days<30) return Math.round(days)+'d';
  if (days<365) return Number((days/30).toFixed(1))+'mo';
  return Number((days/365).toFixed(1))+'y';
}
export function recordReview(card:StoredCard,grade:Grade,result:string,now=new Date(),overrideDue?:Date) {
  const updated=schedule(card,grade,now);
  if (overrideDue) updated.due=overrideDue;
  return db.transaction('rw',db.cards,db.logs,async()=>{
    await db.cards.put(updated);
    return db.logs.add({cardId:card.id,kind:card.kind,rating:grade,result,at:+now});
  });
}
export const nextDueNow=(now=new Date())=>db.cards.where('due').belowOrEqual(now).first();
export const countDue=(now=new Date())=>db.cards.where('due').belowOrEqual(now).count();
export const nextDueTime=async()=> (await db.cards.orderBy('due').first())?.due;
export const learnAhead=(now=new Date())=>db.cards.where('due').between(now,new Date(+now+20*60000),false,true).filter(card=>card.state===State.Learning||card.state===State.Relearning);
export const nextLearnAhead=(now=new Date())=>learnAhead(now).first();
export const introducedToday=(type:Item['type'],now=new Date())=>db.items.where('introducedAt').aboveOrEqual(+startOfDay(now)).filter(item=>item.type===type).count();
function itemFor(id:string,type:Item['type'],level:number,choice:Choice,previous:Item|undefined,now:Date):Item {
  return {id,type,level,status:choice==='known'?'known':'learning',byEar:choice==='byEar'||previous?.byEar,
    introducedAt:choice==='known'?undefined:previous?.introducedAt ?? +now,updatedAt:+now};
}
export function introduceWord(id:string,level:number,choice:Choice,now=new Date(),writtenForm=id.split('|')[0]) {
  return db.transaction('rw',db.items,db.cards,async()=>{
    const previous=await db.items.get(id);
    const item=itemFor(id,'word',level,choice,previous,now);
    await db.items.put(item);
    if (choice==='known') {await db.cards.where('itemId').equals(id).filter(card=>card.kind!=='grammar').delete();return;}
    const hasWrittenKanji=hasKanji(writtenForm);
    if (hasWrittenKanji) {
      const read=newCard('read',id,level,now,undefined,now);
      if (!await db.cards.get(read.id)) await db.cards.add(choice==='byEar'?schedule(read,3,now):read);
    }
    const write=newCard('write',id,level,hasWrittenKanji?new Date(+now+DAY):now,undefined,now);
    if (!await db.cards.get(write.id)) await db.cards.add(write);
  });
}
export function introduceGrammar(pointId:string,level:number,exampleCount:number,choice:Choice,now=new Date()) {
  const id='g:'+pointId;
  return db.transaction('rw',db.items,db.cards,async()=>{
    await db.items.put(itemFor(id,'grammar',level,choice,await db.items.get(id),now));
    if (choice==='known') {await db.cards.where('itemId').equals(pointId).filter(card=>card.kind==='grammar').delete();return;}
    for (let example=0;example<exampleCount;example++) {
      const card=newCard('grammar',pointId,level,new Date(+now+example*DAY),example,now);
      if (!await db.cards.get(card.id)) await db.cards.add(choice==='byEar'&&example===0?schedule(card,3,now):card);
    }
  });
}
const itemCards=(id:string)=>db.cards.where('itemId').equals(id.startsWith('g:')?id.slice(2):id).filter(card=>(card.kind==='grammar')===id.startsWith('g:'));
export function markKnown(id:string,level?:number) {
  return db.transaction('rw',db.items,db.cards,async()=>{
    const previous=await db.items.get(id);
    await itemCards(id).delete();
    await db.items.put(itemFor(id,id.startsWith('g:')?'grammar':'word',level ?? previous?.level ?? 0,'known',previous,new Date()));
  });
}
export const resetItem=(id:string)=>db.transaction('rw',db.items,db.cards,async()=>{await itemCards(id).delete();await db.items.delete(id);});
export const itemSnapshot=(id:string)=>db.items.get(id);
export const undoIntroduce=(id:string,previous:Item|undefined)=>db.transaction('rw',db.items,db.cards,async()=>{
  await itemCards(id).delete();
  if (previous) await db.items.put(previous); else await db.items.delete(id);
});
export const undoReview=(before:StoredCard,logId?:number)=>db.transaction('rw',db.cards,db.logs,async()=>{
  await db.cards.put(before);
  const row=logId ?? (await db.logs.where('cardId').equals(before.id).last())?.id;
  if (row!==undefined) await db.logs.delete(row);
});
