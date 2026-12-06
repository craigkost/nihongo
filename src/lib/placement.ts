import {hasKanji} from './answer';
import type {Registry,Word} from './data';
import {db,getSettings,saveSettings,type PlacementLevel} from './db';
import {shuffle,LEVELS} from './util';
export const WORDS_PER_LEVEL=12, START_THRESHOLD=.85, STOP_THRESHOLD=.6;
export interface PlacementAnswer {word:Word;level:number;read:boolean;byEar:boolean}
export const sampleWords=(words:Word[])=>shuffle(words.filter(word=>hasKanji(word.e))).slice(0,WORDS_PER_LEVEL);
export function summarizePlacement(answers:PlacementAnswer[]):PlacementLevel[] {
  return LEVELS.flatMap(level=>{
    const group=answers.filter(answer=>answer.level===level);
    return group.length?[{level,tested:group.length,read:group.filter(answer=>answer.read).length,byEar:group.filter(answer=>answer.byEar).length}]:[];
  });
}
export const continues=(level:PlacementLevel)=>level.read/level.tested>=STOP_THRESHOLD;
export function recommendLevel(levels:PlacementLevel[]) {
  return levels.find(level=>level.read/level.tested<START_THRESHOLD)?.level ?? Math.max(1,(levels.at(-1)?.level ?? 6)-1);
}
export const levelSample=(registry:Registry,level:number)=>sampleWords(registry.lists[5-level] ?? []);
export async function applyPlacement(answers:PlacementAnswer[],startLevel:number) {
  return db.transaction('rw',db.items,db.meta,async()=>{
    const now=Date.now();
    let queued=0;
    for (const answer of answers) {
      const id=answer.word.id, existing=await db.items.get(id);
      if (existing&&existing.status!=='queued') continue;
      await db.items.put({id,type:'word',level:answer.level,status:answer.read?'known':'queued',byEar:answer.byEar,updatedAt:now});
      if (!answer.read) queued++;
    }
    await db.meta.put({id:'placement',value:{at:now,levels:summarizePlacement(answers)}});
    await saveSettings({...await getSettings(),vocabLevel:startLevel,placementDone:true});
    return queued;
  });
}
