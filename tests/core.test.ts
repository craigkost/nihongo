import 'fake-indexeddb/auto';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync,existsSync} from 'node:fs';
import {acceptedForms,checkCloze,checkReading,checkWriting,displayForm,normalize} from '../src/lib/answer';
import {fillCloze,loadRegistry,loadStrokes,parseCloze,StrokeLoadError,withDailyEntries,type Registry,type Word} from '../src/lib/data';
import {db,defaults,exportBackup,getSettings,importBackup,resetEverything,recordKanjiDrawing,saveDailyEntry,editDailyEntry,deleteDailyEntry} from '../src/lib/db';
import {kanjiSubjects} from '../src/lib/kanji';
import {furigana} from '../src/lib/furigana';
import {findHighlight} from '../src/lib/highlight';
import {applyPlacement,continues,recommendLevel,sampleWords,summarizePlacement} from '../src/lib/placement';
import {itemsById,nextNewGrammar,nextNewWords} from '../src/lib/queue';
import {formatDuration,pickStep,summarize,type SessionEvent} from '../src/lib/session';
import {activeReviewCards,formatInterval,introduceGrammar,introduceWord,introducedToday,previewIntervals,recordReview,undoIntroduce,undoReview} from '../src/lib/srs';
import {LEVELS,memo,shuffledFrom,startOfDay} from '../src/lib/util';
import {GRAMMAR} from '../src/data/grammar';

const word=(e:string,r:string):Word=>({id:e+'|'+r,e,r,m:e});
const apple=word('林檎','りんご'),meet=word('会う','あう'),book=word('本','ほん'),kana=word('これ','これ'),other=word('天気','てんき');
const lists=LEVELS.map(level=>JSON.parse(readFileSync(`public/data/vocab-n${level}.json`,'utf8')) as Word[]);
const now=new Date(2026,3,6,10);

describe('answers and Japanese display',()=>{
  it('normalizes kana, punctuation, alternatives, and optional phrases',()=>{
    expect(normalize(' ﾀﾍﾞﾙ！「コーヒー」')).toBe('たべるこーひー');
    expect(acceptedForms('けっこん（する）、(はなを～) いける')).toEqual(['けっこん','けっこんする','いける','はなをいける']);
    expect(displayForm('～結婚 (する);婚姻')).toBe('結婚');
  });
  it('grades reading, writing and cloze answers',()=>{
    expect(checkReading('あ','あう')).toBe('wrong');
    expect(checkReading('たべろ','たべる')).toBe('close');
    expect(checkReading(' ','あう')).toBe('skipped');
    expect(checkWriting('あう','会う','あう')).toBe('kana');
    expect(checkWriting('会う','会う','あう')).toBe('correct');
    expect(checkWriting('合う','会う','あう')).toBe('wrong');
    for (const input of ['たい','飲みたい','たいです','飲みたいです']) expect(checkCloze(input,['たい'],'水を飲み','です。')).toBe('correct');
    expect(checkCloze('飲みたいでした',['たい'],'水を飲み','です。')).toBe('wrong');
  });
  it('aligns furigana and highlights conjugated stems',()=>{
    expect(furigana('食べ物','たべもの')).toEqual([{text:'食',rt:'た'},{text:'べ'},{text:'物',rt:'もの'}]);
    expect(furigana('会う','あう')).toEqual([{text:'会',rt:'あ'},{text:'う'}]);
    expect(furigana('食べる','しょく')).toEqual([{text:'食べる',rt:'しょく'}]);
    expect(findHighlight('魚を食べた','食べる','たべる')).toEqual([2,4]);
    expect(findHighlight('あいう','あ','あ')).toBeNull();
  });
  it('accepts an authored form of every vocabulary word and covers all ideographs',()=>{
    const seen=new Set<string>(),chars=new Set<string>();
    for (const entry of lists.flat()) {
      expect(seen.has(entry.id)).toBe(false);
      seen.add(entry.id);
      expect(checkReading(acceptedForms(entry.r)[0],entry.r),entry.id).toBe('correct');
      expect(checkWriting(acceptedForms(entry.e)[0],entry.e,entry.r),entry.id).toBe('correct');
      [...entry.e].filter(char=>/\p{Unified_Ideograph}/u.test(char)).forEach(char=>chars.add(char));
    }
    for (const char of chars) expect(existsSync('public/kanji/'+char.codePointAt(0)!.toString(16).padStart(5,'0')+'.json'),char).toBe(true);
  });
  it('checks grammar IDs, patterns, and example syntax',()=>{
    const ids=new Set(), patterns=new Set();
    for (const point of GRAMMAR) {
      expect(point.id).toMatch(new RegExp('^n'+point.level+'-[a-z0-9-]+$'));
      expect(ids.has(point.id)).toBe(false);
      expect(patterns.has(point.pattern)).toBe(false);
      ids.add(point.id);
      patterns.add(point.pattern);
      expect(point.meaning&&point.notes&&point.pattern).toBeTruthy();
      expect(point.examples).toHaveLength(2);
      for (const example of point.examples) {
        expect(example.jp).toMatch(/^[^{}]*\{[^{}]+\}[^{}]*$/);
        expect(example.en).toBeTruthy();
        const {before,answers,after}=parseCloze(example.jp);
        expect(answers.every(Boolean)).toBe(true);
        expect(fillCloze(example.jp)).toBe(before+answers[0]+after);
      }
    }
  });
});

describe('storage and scheduling',()=>{
  beforeEach(async()=>{await resetEverything();});
  it('introduces and schedules each kind and honors the 4am boundary',async()=>{
    await introduceWord(meet.id,5,'new',now);
    await introduceWord(apple.id,5,'byEar',now);
    await introduceWord(book.id,5,'known',now);
    await introduceWord(kana.id,5,'new',now);
    await introduceGrammar('n5-tai',5,2,'new',now);
    const cards=await db.cards.toArray();
    const read=cards.find(card=>card.id==='read:'+meet.id)!;
    expect(+read.due).toBe(+now);
    expect(cards.find(card=>card.id==='read:'+apple.id)!.reps).toBe(1);
    expect(cards.find(card=>card.id==='write:'+meet.id)!.due.getTime()-+now).toBe(86400000);
    expect(cards.filter(card=>card.itemId===kana.id).map(card=>card.kind)).toEqual(['write']);
    expect(cards.some(card=>card.itemId===book.id)).toBe(false);
    expect(cards.filter(card=>card.kind==='grammar').map(card=>+card.due-+now)).toEqual([0,86400000]);
    expect(await introducedToday('word',now)).toBe(3);
    expect(await introducedToday('word',new Date(2026,3,7,3,59))).toBe(3);
    expect(await introducedToday('word',new Date(2026,3,7,4))).toBe(0);
    expect(startOfDay(new Date(2026,3,7,3)).getDate()).toBe(6);
    expect(+previewIntervals(read,now)[4].card.due).toBeGreaterThan(+previewIntervals(read,now)[1].card.due);
    expect(formatInterval(new Date(+now+6*60000),now)).toBe('6m');
  });
  it('pauses paired writing reviews by default without dropping kana or grammar cards',async()=>{
    await introduceWord(meet.id,5,'new',now);
    await introduceWord(kana.id,5,'new',now);
    await introduceGrammar('n5-tai',5,1,'new',now);
    const cards=await db.cards.toArray();
    expect(activeReviewCards(cards,defaults.includeWritingReviews).map(card=>card.id)).toEqual(
      cards.filter(card=>card.id!=='write:'+meet.id).map(card=>card.id),
    );
    expect(activeReviewCards(cards,true)).toEqual(cards);
    expect(await db.cards.toArray()).toEqual(cards);
  });
  it('undoes reviews and restores an exact queued snapshot',async()=>{
    const previous={id:meet.id,type:'word',level:5,status:'queued',byEar:true,updatedAt:12} as const;
    await db.items.add(previous);
    await introduceWord(meet.id,5,'byEar',now);
    await undoIntroduce(meet.id,previous);
    expect(await db.items.get(meet.id)).toEqual(previous);
    expect(await db.cards.count()).toBe(0);
    await introduceWord(meet.id,5,'new',now);
    const before=(await db.cards.get('read:'+meet.id))!;
    await recordReview(before,3,'correct',now);
    await undoReview(before);
    expect(await db.cards.get(before.id)).toEqual(before);
    expect(await db.logs.count()).toBe(0);
  });
  it('round-trips a backup, validates its marker, and rolls back malformed inserts',async()=>{
    await introduceWord(meet.id,5,'new',now);
    const backup=JSON.parse(JSON.stringify(await exportBackup()));
    await resetEverything();
    await importBackup(backup);
    expect((await db.cards.get('read:'+meet.id))?.due).toEqual(now);
    await expect(importBackup({...backup,app:'other'})).rejects.toThrow();
    await expect(importBackup({...backup,cards:[backup.cards[0],backup.cards[0]]})).rejects.toThrow();
    expect(await db.cards.count()).toBe(2);
  });
  it('backs up Daily words and links existing vocabulary without changing progress',async()=>{
    const registry:Registry={words:new Map([[meet.id,meet]]),levels:new Map([[meet.id,5]]),lists:[[meet],[],[],[],[]],decks:[],examples:new Map()};
    await introduceWord(meet.id,5,'new',now);
    const before=await db.cards.toArray();
    await saveDailyEntry({id:meet.id});
    await saveDailyEntry({id:kana.id,word:kana});
    await saveDailyEntry({id:kana.id,word:kana});
    expect(await db.cards.toArray()).toEqual(before);
    const backup=await exportBackup();
    await resetEverything();
    await importBackup(backup);
    const daily=await db.meta.get('daily');
    if (daily?.id!=='daily') throw new Error('Daily entries missing from backup');
    const merged=withDailyEntries(registry,daily.value);
    expect(merged.decks[0].entries.map(entry=>entry.id)).toEqual([meet.id,kana.id]);
    expect(merged.levels.get(meet.id)).toBe(5);
    expect(nextNewWords(merged,itemsById(await db.items.toArray()),defaults,2).map(entry=>entry.word.id)).toEqual([kana.id]);
    await editDailyEntry({id:meet.id,word:{...meet,m:'to meet'},example:{jp:'明日会う。',en:'See you tomorrow.'}});
    const edited=await db.meta.get('daily');
    if (edited?.id!=='daily') throw new Error('Daily edit missing');
    const revised=withDailyEntries(registry,edited.value);
    expect(revised.lists[0][0]).toMatchObject({id:meet.id,m:'to meet'});
    expect(revised.examples.get(meet.id)?.en).toBe('See you tomorrow.');
    expect(await db.cards.toArray()).toEqual(before);
    await introduceWord(kana.id,0,'new',now);
    await deleteDailyEntry(meet.id,true);
    await deleteDailyEntry(kana.id,false);
    const removed=await db.meta.get('daily');
    if (removed?.id!=='daily') throw new Error('Daily removals missing');
    const after=withDailyEntries(registry,removed.value);
    expect(after.decks[0].entries).toEqual([]);
    expect(after.words.get(meet.id)).toEqual(meet);
    expect(after.words.has(kana.id)).toBe(false);
    expect(await db.cards.toArray()).toEqual(before);
  });
  it('records kanji attempts independently and round-trips them through backups',async()=>{
    await introduceWord(meet.id,5,'new',now);
    const cards=await db.cards.toArray();
    await Promise.all([recordKanjiDrawing('会','Wrong',+now),recordKanjiDrawing('会','Almost',+now+1)]);
    await recordKanjiDrawing('本','Correct',+now+2);
    const backup=await exportBackup();
    await resetEverything();
    await importBackup(backup);
    expect(await db.kanjiProgress.get('会')).toMatchObject({attempts:2,lastVerdict:'Almost'});
    expect(await db.kanjiProgress.get('本')).toMatchObject({attempts:1,lastVerdict:'Correct'});
    expect(await db.cards.toArray()).toEqual(cards);
    await importBackup({...backup,kanjiProgress:undefined});
    expect(await db.kanjiProgress.count()).toBe(0);
    expect(await db.cards.toArray()).toEqual(cards);
  });
  it('preserves existing placements, queues misses, and saves the starting level',async()=>{
    await introduceWord(meet.id,5,'new',now);
    const before=await db.items.get(meet.id);
    const answers=[{word:meet,level:5,read:true,byEar:false},{word:apple,level:5,read:false,byEar:true},{word:book,level:5,read:true,byEar:false}];
    expect(summarizePlacement(answers)).toEqual([{level:5,tested:3,read:2,byEar:1}]);
    expect(continues({level:5,tested:12,read:7,byEar:0})).toBe(false);
    expect(recommendLevel([{level:5,tested:12,read:11,byEar:0}])).toBe(4);
    expect(sampleWords([meet,kana])).toEqual([meet]);
    expect(await applyPlacement(answers,4)).toBe(1);
    expect(await db.items.get(meet.id)).toEqual(before);
    expect(await db.items.get(apple.id)).toMatchObject({status:'queued',byEar:true});
    expect(await db.items.get(book.id)).toMatchObject({status:'known'});
    expect(await getSettings()).toMatchObject({vocabLevel:4,placementDone:true});
  });
});

it('bundles valid attributed examples and preserves the approved sentence pairs',()=>{
  const examples=JSON.parse(readFileSync('public/data/tatoeba-examples.json','utf8')) as Record<string,import('../src/lib/data').Example>;
  const ids=new Set(lists.flat().map(word=>word.id));
  for (const [id,example] of Object.entries(examples)) {
    expect(ids.has(id)).toBe(true);
    expect(example.match&&example.jp.includes(example.match)).toBeTruthy();
    expect(example.en.length).toBeGreaterThan(0);
    expect(example.source?.jpId).toBeGreaterThan(0);
    expect(example.source?.enId).toBeGreaterThan(0);
  }
  expect(examples['切符|きっぷ'].source?.jpId).toBe(142091);
  expect(examples['間に合う|まにあう']).toMatchObject({match:'間に合った',source:{jpId:225775,enId:63113}});
  expect(examples['そろそろ|そろそろ'].source?.jpId).toBe(204462);
  expect(examples['アイスクリーム|アイスクリーム'].source?.jpId).toBe(234693);
  expect(examples['立ち寄る|たちよる']).toMatchObject({match:'立ち寄った',source:{jpId:111920,enId:291758}});
});

it('groups each kanji once by first vocabulary level and links words across levels',()=>{
  const later=word('会議','かいぎ'),custom=word('再会','さいかい');
  const registry:Registry={words:new Map([meet,later,custom].map(value=>[value.id,value])),
    levels:new Map([[meet.id,5],[later.id,3]]),lists:[[meet],[],[later],[],[]],decks:[],examples:new Map()};
  expect(kanjiSubjects(registry).find(entry=>entry.character==='会')).toMatchObject({firstLevel:5,words:[meet,later,custom]});
  expect(kanjiSubjects(registry).find(entry=>entry.character==='議')?.firstLevel).toBe(3);
  expect(kanjiSubjects(registry).find(entry=>entry.character==='再')?.firstLevel).toBeUndefined();
});

describe('queues and session reports',()=>{
  it('prioritizes placements then custom decks and applies level and kana settings',()=>{
    const registry:Registry={lists:[[meet,apple],[book,kana,other],[],[],[]],
      words:new Map([meet,apple,book,kana,other].map(entry=>[entry.id,entry])),
      levels:new Map([[meet.id,5],[apple.id,5],[book.id,4],[kana.id,4],[other.id,4]]),examples:new Map(),
      decks:[{id:'custom',name:'Custom',entries:[{id:apple.id},{id:kana.id},{id:book.id}],description:'',source:'',createdAt:''}]};
    const items=itemsById([{id:apple.id,type:'word',level:5,status:'queued',byEar:true,updatedAt:0}]);
    const settings={...defaults,vocabLevel:4,customDecks:['custom']};
    expect(nextNewWords(registry,items,settings,6).map(entry=>entry.word.id)).toEqual([apple.id,kana.id,book.id,other.id]);
    expect(nextNewWords(registry,items,{...settings,customDecks:[],excludeKanaOnlyWords:true},6).map(entry=>entry.word.id)).toEqual([apple.id,book.id,other.id]);
    expect(nextNewWords(registry,items,{...settings,customDecks:[]},6).map(entry=>entry.word.id)).toContain(kana.id);
    expect(nextNewGrammar(items,{...settings,grammarLevel:5},1000).every(point=>point.level===5)).toBe(true);
  });
  it('uses grammar in slot five and reviews between lessons',()=>{
    const state={due:true,newWord:true,newGrammar:true};
    expect(pickStep({...state,lessonPos:0})).toBe('review');
    expect(pickStep({...state,lessonPos:1})).toBe('word');
    expect(pickStep({...state,lessonPos:4})).toBe('grammar');
    expect(pickStep({...state,lessonPos:5})).toBe('review');
    expect(pickStep({...state,lessonPos:0,due:false,newWord:false})).toBe('grammar');
  });
  it('tracks first-attempt accuracy and deduplicates missed items',()=>{
    const event={type:'review',cardId:'read:'+meet.id,itemId:meet.id,kind:'read',title:meet.e,meaning:meet.m} as const;
    const events:SessionEvent[]=[{...event,grade:1},{...event,grade:3},{...event,cardId:'write:'+meet.id,kind:'write',grade:4}];
    expect(summarize(events)).toMatchObject({accuracy:.5,answers:3,cards:2,byGrade:{1:1,2:0,3:1,4:1},missed:[events[0]]});
    expect(formatDuration(4500000)).toBe('1 h 15 min');
    expect(shuffledFrom([1,2,3],3)[0]).toBe(3);
  });
});

describe('asset loading',()=>{
  it('memoizes successful loads and clears rejected promises',async()=>{
    const loader=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(5);
    const load=memo(loader);
    await expect(load()).rejects.toThrow('offline');
    expect(await load()).toBe(5);
    expect(await load()).toBe(5);
    expect(loader).toHaveBeenCalledTimes(2);
  });
  it('resolves deck entries and ignores unknown IDs',async()=>{
    const fetcher=vi.fn(async(path:string)=>new Response(JSON.stringify(path.endsWith('decks.json')?
      {decks:[{id:'sample',entries:[{id:meet.id},{id:'unknown'}]}]}:path.endsWith('vocab-n5.json')?[meet]:[])));
    vi.stubGlobal('fetch',fetcher);
    try {
      const registry=await loadRegistry();
      expect(registry.decks[0].entries).toEqual([{id:meet.id}]);
      expect(registry.levels.get(meet.id)).toBe(5);
    } finally {vi.unstubAllGlobals();}
  });
  it('retries errors, caches 404s, and times out hanging requests',async()=>{
    vi.useFakeTimers();
    const data={s:['M1 2'],n:[]};
    const fetcher=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(new Response(JSON.stringify(data)))
      .mockResolvedValueOnce(new Response(null,{status:404}));
    vi.stubGlobal('fetch',fetcher);
    try {
      const retry=loadStrokes('水');
      await vi.advanceTimersByTimeAsync(600);
      expect(await retry).toEqual(data);
      expect(await loadStrokes('火')).toBeNull();
      expect(await loadStrokes('火')).toBeNull();
      expect(fetcher).toHaveBeenCalledTimes(3);
      fetcher.mockImplementation((_path:string,{signal}:{signal:AbortSignal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason))));
      const hanging=expect(loadStrokes('空')).rejects.toBeInstanceOf(StrokeLoadError);
      await vi.advanceTimersByTimeAsync(16600);
      await hanging;
      fetcher.mockResolvedValueOnce(new Response(JSON.stringify(data)));
      expect(await loadStrokes('空')).toEqual(data);
    } finally {vi.useRealTimers();vi.unstubAllGlobals();}
  });
});
