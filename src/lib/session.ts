import type {Choice,Grade,CardKind} from './db';
export const LESSON_SIZE=5;
export function pickStep({lessonPos,due,newWord,newGrammar}:{lessonPos:number;due:unknown;newWord:unknown;newGrammar:unknown}) {
  const newItem=newGrammar&&(!newWord||lessonPos===LESSON_SIZE-1)?'grammar':newWord?'word':null;
  if (newItem&&lessonPos>0&&lessonPos<LESSON_SIZE) return newItem;
  if (due) return 'review';
  return newItem ?? 'done';
}
type EventInfo={itemId:string;title:string;reading?:string;meaning:string};
export type SessionEvent=EventInfo&({type:'intro';kind:'word'|'grammar';choice:Choice}|{type:'review';kind:CardKind;cardId:string;grade:Grade});
export function summarize(events:SessionEvent[]) {
  const intros=events.filter(event=>event.type==='intro');
  const answers=events.filter(event=>event.type==='review');
  const first=new Map<string,Grade>(), missed=new Map<string,(typeof answers)[number]>(), byGrade={1:0,2:0,3:0,4:0};
  for (const answer of answers) {
    if (!first.has(answer.cardId)) first.set(answer.cardId,answer.grade);
    if (answer.grade===1&&!missed.has(answer.itemId)) missed.set(answer.itemId,answer);
    byGrade[answer.grade]++;
  }
  return {learned:intros.filter(event=>event.choice!=='known').map(event=>({...event,byEar:event.choice==='byEar'})),
    known:intros.filter(event=>event.choice==='known').length,answers:answers.length,cards:first.size,
    accuracy:first.size?[...first.values()].filter(grade=>grade!==1).length/first.size:null,byGrade,missed:[...missed.values()]};
}
export function formatDuration(ms:number) {
  const seconds=Math.floor(ms/1000);
  if (seconds<60) return seconds+' s';
  const minutes=Math.floor(seconds/60);
  if (minutes<60) return minutes+' min';
  return Math.floor(minutes/60)+' h'+(minutes%60?' '+minutes%60+' min':'');
}
