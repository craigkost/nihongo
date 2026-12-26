import {useMemo,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {CheckCheck,ChevronDown,ChevronLeft,ChevronRight,ExternalLink,EyeOff,Pencil,Plus,RotateCcw,Search,Shuffle,Sparkles,X} from 'lucide-react';
import {toHiragana} from 'wanakana';
import {GRAMMAR} from '../data/grammar';
import {displayForm,hasKanji,normalize} from '../lib/answer';
import {DAILY_DECK_ID,fillCloze,isSharedDailyWord,type Example,type Registry,type Word} from '../lib/data';
import {deleteDailyEntry,editDailyEntry,saveDailyEntry,type Item,type Settings} from '../lib/db';
import {customProgress,isStudyable} from '../lib/queue';
import {activeReviewCards,formatInterval,introduceWord,markKnown,resetItem} from '../lib/srs';
import {delay,LEVELS,reducedMotion,shuffledFrom} from '../lib/util';
import {ExampleBox,isControl,Japanese,LearnWithChatGPT,ShareLink,Tag,useKeys,useScrollLock,WordAnswer,type OpenKanji} from './Common';
import {DailyForm} from './DailyForm';
import type {RoutePatch} from '../lib/routes';
import {kanjiIn} from '../lib/kanji';
import {KanjiBrowse} from './KanjiBrowse';
import type {DashboardData} from './Home';

type Entry={word:Word;level:number;example?:Example};
type Filter='All'|'Not known'|'New'|'Learning'|'Known';
const filters:Filter[]=['All','Not known','New','Learning','Known'];
const labels={queued:'Up next',learning:'Learning',known:'Known'} as const;
function statusMatches(item:Item|undefined,filter:Filter) {
  if (filter==='Not known') return item?.status!=='known';
  return filter==='All'||(filter==='New'?(!item||item.status==='queued'):item?.status===filter.toLowerCase());
}

export function Browse({registry,settings,data,update,onKanji,studyWord,params,patchRoute,openDraw,openKanjiDraw}:{
  registry:Registry;settings:Settings;data:DashboardData;update:(patch:Partial<Settings>)=>void;
  onKanji:OpenKanji;studyWord:(id:string)=>void;params:URLSearchParams;
  patchRoute:(patch:RoutePatch,mode?:'push'|'replace'|'close')=>void;openDraw:(word:Word)=>void;openKanjiDraw:OpenKanji;
}) {
  const tab=params.get('tab')==='kanji'?'kanji':params.get('tab')==='grammar'?'grammar':'words';
  const query=params.get('q')??'',kanji=params.get('kanji')??undefined,wordId=params.get('word');
  const wordKanji=params.get('wordKanji');
  const defaultDeck=settings.customDecks[0]??'jlpt-n'+settings.vocabLevel;
  const deck=params.get('deck')??defaultDeck;
  const requestedLevel=Number(params.get('level'));
  const level=requestedLevel>=1&&requestedLevel<=5&&Number.isInteger(requestedLevel)?requestedLevel:0;
  const [filter,setFilter]=useState<Filter>('All');
  const [page,setPage]=useState(60),[viewer,setViewer]=useState<Entry[]>();
  const [error,setError]=useState(''),[adding,setAdding]=useState(false),[editing,setEditing]=useState<Entry>();
  const expanded=params.get('grammar')??'';
  function setQuery(q:string) {patchRoute({q},'replace');}
  function setExpanded(grammar:string) {patchRoute({grammar},grammar?'push':'close');}
  function openWord(entries:Entry[],first:Entry) {
    setViewer(entries);
    patchRoute({word:first.word.id,wordKanji:undefined});
  }
  function closeWord() {
    setViewer(undefined);
    patchRoute({word:undefined},'close');
  }
  const deckData=registry.decks.find(candidate=>candidate.id===deck),deckLevel=/^jlpt-n[1-5]$/.test(deck)?Number(deck.slice(-1)):0;
  const dailyIds=useMemo(()=>new Set(registry.decks.find(candidate=>candidate.id===DAILY_DECK_ID)?.entries.map(entry=>entry.id)),[registry]);
  const sharedEdit=!!editing&&isSharedDailyWord(registry,editing.word.id);
  const dueByItem=useMemo(()=>{
    const map=new Map<string,Date>();
    activeReviewCards(data.cards,settings.includeWritingReviews).forEach(card=>{
      const id=card.kind==='grammar'?'g:'+card.itemId:card.itemId;
      if (!map.has(id)) map.set(id,card.due);
    });
    return map;
  },[data.cards,settings.includeWritingReviews]);
  const words=useMemo(()=>{
    const input=query.trim().toLowerCase(), kana=normalize(toHiragana(input));
    let chosen:Entry[];
    const entry=(word:Word,example?:Example)=>({word,level:registry.levels.get(word.id)??0,example:example??registry.examples.get(word.id)});
    if (deckData) chosen=deckData.entries.flatMap(row=>{
      const word=registry.words.get(row.id);
      return word?[entry(word,row.example)]:[];
    });
    else {
      const list=deckLevel?registry.lists[5-deckLevel]:[...registry.words.values()];
      chosen=list.filter(word=>!registry.levels.has(word.id)||isStudyable(word,settings)).map(word=>entry(word));
    }
    return chosen.filter(({word})=>statusMatches(data.items.get(word.id),filter)&&(!input||word.e.includes(input)||word.m.toLowerCase().includes(input)||(kana&&normalize(word.r).includes(kana))));
  },[registry,deckData,deckLevel,data.items,filter,query,settings]);
  const grammar=GRAMMAR.filter(point=>(!level||point.level===level)&&statusMatches(data.items.get('g:'+point.id),filter)&&
    (!query.trim()||[point.pattern,point.meaning].some(text=>text.toLowerCase().includes(query.trim().toLowerCase()))));
  const custom=deckData?customProgress(deckData,data.items):undefined;
  function apply(operation:()=>Promise<unknown>) {
    setError('');
    void operation().catch(failure=>setError(String(failure)));
  }
  function filterReset(action:()=>void) {action();setPage(60);}
  function foot(entry:Entry,markAndAdvance?:()=>void,busy=false) {
    const item=data.items.get(entry.word.id);
    const daily=dailyIds.has(entry.word.id);
    return <Foot item={item} level={deckLevel&&!daily?0:entry.level} daily={daily} due={dueByItem.get(entry.word.id)}
      addDaily={!daily?()=>apply(()=>saveDailyEntry({id:entry.word.id})):undefined}
      edit={deck===DAILY_DECK_ID?()=>{if (wordId) closeWord();setAdding(false);setEditing(entry);}:undefined}
      learn={()=>apply(async()=>{
        await introduceWord(entry.word.id,entry.level,daily?'new':item?.byEar?'byEar':'new',undefined,entry.word.e);
        if (daily) studyWord(entry.word.id);
      })}
      known={markAndAdvance??(()=>apply(()=>markKnown(entry.word.id,entry.level)))} busy={busy} reset={()=>apply(()=>resetItem(entry.word.id))}/>;
  }
  const levelProgress=useMemo(()=>{
    if (!deckLevel) return undefined;
    const list=registry.lists[5-deckLevel].filter(word=>isStudyable(word,settings));
    return {total:list.length,known:list.filter(word=>data.items.get(word.id)?.status==='known').length};
  },[deckLevel,registry,settings,data.items]);
  const count=tab==='words'?words.length:grammar.length;
  const tabs=<div className="browse-tab-row"><div className="segmented browse-tabs">{(['words','grammar','kanji'] as const).map(value=>(
    <button key={value} aria-pressed={tab===value} onClick={()=>filterReset(()=>{patchRoute({tab:value==='words'?undefined:value,q:undefined,level:undefined,kanji:undefined,word:undefined,grammar:undefined,deck:value==='words'?defaultDeck:undefined});})}>{value==='words'?'Words':value==='grammar'?'Grammar':'Kanji'}</button>
  ))}</div><ShareLink/></div>;
  const toEntry=(word:Word):Entry=>({word,level:registry.levels.get(word.id)??0,example:registry.examples.get(word.id)});
  const linkedWord=wordId?registry.words.get(wordId):undefined;
  const fallback=linkedWord&&toEntry(linkedWord);
  const entries=viewer?.some(entry=>entry.word.id===wordId)?viewer:tab==='kanji'&&kanji&&linkedWord
    ?[...registry.words.values()].filter(word=>kanjiIn(word.e).includes(kanji)).map(toEntry):words;
  const matched=entries.find(entry=>entry.word.id===wordId);
  const first=matched??fallback;
  const wordViewer=wordId&&(first
    ?<Viewer entries={matched?entries:[first]} first={first} settings={settings} update={update}
      close={closeWord} foot={foot} onKanji={({expression,index})=>patchRoute({wordKanji:[...expression][index]})} onSelect={word=>patchRoute({word},'replace')}/>
    :<div className="panel" role="status">This word isn’t available on this device. <button onClick={closeWord}>Close</button></div>);
  if (wordKanji&&first) {
    const expression=displayForm(first.word.e),reading=displayForm(first.word.r);
    const characters=kanjiIn(expression);
    if (characters.includes(wordKanji)) return <main className="page browse-page">
      <KanjiBrowse registry={registry} initialCharacter={wordKanji} characters={characters}
        onCharacter={character=>patchRoute({wordKanji:character},'replace')}
        closeProfile={()=>patchRoute({wordKanji:undefined},'close')}
        onKanji={({expression:character})=>onKanji({expression,reading,index:[...expression].indexOf(character)})}
        openDraw={openKanjiDraw} openWord={(word,related)=>openWord(related.map(toEntry),toEntry(word))}/>
    </main>;
  }
  if (tab==='kanji') return <main className="page browse-page">
    <KanjiBrowse registry={registry} tabs={tabs} onKanji={onKanji}
      route={{character:kanji,level,query,select:(character)=>patchRoute({kanji:character},!character?'close':kanji?'replace':'push'),
        setLevel:level=>patchRoute({level:level||undefined}),setQuery}}
      openDraw={openKanjiDraw} openWord={(word,related)=>openWord(related.map(toEntry),toEntry(word))}/>
    {wordViewer}
  </main>;
  return <main className="page browse-page">
    <section className="panel browse-controls">{tabs}
      <label className="search"><Search size={19}/><input value={query} onChange={event=>filterReset(()=>setQuery(event.target.value))} placeholder={tab==='words'?'Search kanji, reading, or English':'Search grammar'} aria-label={tab==='words'?'Search kanji, reading, or English':'Search grammar'}/></label>
      <div className="filter-line"><span>{tab==='words'?'Deck':'Level'}</span><div className="chips deck-filters">
        {tab==='words'?[{id:'all',name:'All'},...LEVELS.map(level=>({id:'jlpt-n'+level,name:'N'+level})),...registry.decks].map(item=>
          <button className="pill" key={item.id} aria-pressed={deck===item.id} onClick={()=>filterReset(()=>{patchRoute({deck:item.id});setEditing(undefined);})}>{item.name}</button>):
          [0,...LEVELS].map(level=><button className="pill" key={level} aria-pressed={requestedLevel===level} onClick={()=>filterReset(()=>patchRoute({level:level||undefined,grammar:undefined}))}>{level?'N'+level:'All'}</button>)}
      </div></div>
      <div className="filter-line"><span>Status</span><div className="chips deck-filters">{filters.map(value=><button className="pill" key={value} aria-pressed={filter===value} onClick={()=>filterReset(()=>setFilter(value))}>{value}</button>)}</div></div>
    </section>
    {tab==='words'&&deckData&&custom&&<section className="panel custom-deck"><h2>{deckData.name}</h2><p>{deckData.description}</p>{/^https?:\/\//.test(deckData.source)&&<a href={deckData.source} target="_blank" rel="noreferrer">Source <ExternalLink size={14}/></a>}
      <p className="muted">{custom.total} words · {custom.known} already known · {custom.learning} learning · {custom.total-custom.known-custom.learning} new</p>
      {deck===DAILY_DECK_ID?(adding?<DailyForm registry={registry} onAdd={async entry=>{
        await saveDailyEntry(entry);
        setAdding(false);setQuery('');setFilter('All');
      }} close={()=>setAdding(false)}/>:<button onClick={()=>setAdding(true)}><Plus size={16}/> Add word</button>):
      <label className="checkbox"><input type="checkbox" checked={settings.customDecks.includes(deck)} onChange={event=>update({customDecks:event.target.checked?[...settings.customDecks,deck]:settings.customDecks.filter(id=>id!==deck)})}/>Study new words from this deck (they come before JLPT words)</label>}
    </section>}
    {editing&&<DailyForm key={editing.word.id} registry={registry} editing={editing}
      onAdd={async entry=>{await editDailyEntry(entry);setEditing(undefined);}}
      close={()=>setEditing(undefined)}
      onDelete={{label:sharedEdit?'Remove from Daily':'Delete word',run:async()=>{
        const name=displayForm(editing.word.e);
        if (!window.confirm(sharedEdit?`Remove ${name} from Daily?`:`Delete ${name} from Daily and stop its reviews?`)) return;
        await deleteDailyEntry(editing.word.id,sharedEdit);
        setEditing(undefined);
      }}}/>}
    {error&&<p role="alert">{error}</p>}
    <p className="result-count">{count.toLocaleString()} {tab==='words'?(count===1?'word':'words'):(count===1?'grammar point':'grammar points')}
      {tab==='words'&&levelProgress&&<> · {levelProgress.known.toLocaleString()} of {levelProgress.total.toLocaleString()} known in N{deckLevel}</>}
    </p>
    <div className="browse-grid">{tab==='words'?words.slice(0,page).map(entry=><article className="panel browse-card" key={entry.word.id}
      onClick={event=>{if (!isControl(event.target)) openWord(words,entry);}}>
      <div className="browse-word-heading">
        <button className="text-open" onClick={()=>openWord(words,entry)} lang="ja">{displayForm(entry.word.e)}</button>
        {hasKanji(displayForm(entry.word.e))&&<button className="pill" aria-label={`Draw kanji for ${displayForm(entry.word.e)}`} onClick={()=>openDraw(entry.word)}><Pencil size={15}/> Draw</button>}
      </div>
      <WordAnswer word={entry.word} example={entry.example} compact/>{foot(entry)}</article>):
      grammar.slice(0,Math.max(page,grammar.findIndex(point=>point.id===expanded)+1)).map(point=>{
        const id='g:'+point.id,open=expanded===point.id;
        return <article className="panel browse-card grammar-list-card" key={id} onClick={event=>{if (!isControl(event.target)) setExpanded(open?'':point.id);}}>
          <button className="text-open" aria-expanded={open} onClick={()=>setExpanded(open?'':point.id)}><span lang="ja">{point.pattern}</span><ChevronDown size={18}/></button>
          <div>{point.meaning}</div>{open&&<><p className="muted">{point.notes}</p>{point.examples.map(example=><ExampleBox key={example.jp} example={{...example,jp:fillCloze(example.jp)}}/>)}</>}
          <LearnWithChatGPT item={point}/>
          <Foot item={data.items.get(id)} level={point.level} known={()=>apply(()=>markKnown(id,point.level))} reset={()=>apply(()=>resetItem(id))}/>
        </article>;
      })}</div>
    {!count&&<div className="panel empty">No matches. Try a different search or filter.</div>}
    {count>page&&<button className="show-more" onClick={()=>setPage(page+60)}>Show more</button>}
    {wordViewer}
  </main>;
}
function Foot({item,level,daily,due,addDaily,edit,learn,known,reset,busy=false}:{item?:Item;level:number;daily?:boolean;due?:Date;addDaily?:()=>void;edit?:()=>void;learn?:()=>void;known?:()=>void;reset:()=>void;busy?:boolean}) {
  return <div className="word-foot"><div className="chips"><Tag tone={item?.status==='known'?'green':item?.status==='learning'?'accent':item?.status==='queued'?'purple':'neutral'}>{item?labels[item.status]:'New'}</Tag>
    {!!level&&<Tag>N{level}</Tag>}{daily&&<Tag tone="purple">Daily</Tag>}{due&&<small>{+due<=Date.now()?'due now':'due '+formatInterval(due)}</small>}</div>
    <div>
      {known&&item?.status!=='known'&&<button disabled={busy} onClick={known}><CheckCheck size={15}/> Known</button>}
      {addDaily&&<button aria-label="Add to Daily" disabled={busy} onClick={addDaily}><Plus size={16} aria-hidden="true"/> Daily</button>}
      {learn&&item?.status!=='learning'&&<button disabled={busy} onClick={learn}><Sparkles size={14}/> {daily?(item?.status==='known'?'Put back into review':'Study now'):'Learn'}</button>}
      {item&&<button aria-label="Reset progress" disabled={busy} onClick={reset}><RotateCcw size={15}/></button>}
      {edit&&<button disabled={busy} onClick={edit}>Edit</button>}
    </div>
  </div>;
}

const viewerGap=10;
const viewerTransitionMs=220;

function Viewer({entries,first,settings,update,close,foot,onKanji,onSelect}:{
  entries:Entry[];first:Entry;settings:Settings;update:(patch:Partial<Settings>)=>void;close:()=>void;foot:(entry:Entry,markAndAdvance:()=>void,busy:boolean)=>React.ReactNode;onKanji:OpenKanji;onSelect:(id:string)=>void;
}) {
  const [order,setOrder]=useState(()=>settings.browseShuffle?shuffledFrom(entries,first):entries);
  const [index,setIndex]=useState(()=>settings.browseShuffle?0:entries.indexOf(first)),[shown,setShown]=useState(false);
  const [dx,setDx]=useState(0),[moving,setMoving]=useState(false),[dragging,setDragging]=useState(false);
  const gesture=useRef<{x:number;y:number;at:number;id:number;axis?:'x'|'y'}|null>(null),lastDrag=useRef(-Infinity),locked=useRef(false);
  const stack=useRef<HTMLDivElement>(null);
  const [error,setError]=useState('');
  const [selection,setSelection]=useState(first.word.id);
  if (selection!==first.word.id) {
    setSelection(first.word.id);
    const next=order.findIndex(entry=>entry.word.id===first.word.id);
    if (next>=0) setIndex(next);
    else {setOrder(entries);setIndex(entries.indexOf(first));}
    setShown(false);
  }
  const entry=order[index],hasNext=index+1<order.length;
  useScrollLock();
  async function move(delta:number,mark=false) {
    if (locked.current||gesture.current) return;
    const next=order[index+delta];
    if (!next&&!mark) {setDx(0);return;}
    locked.current=true;
    setMoving(true);setError('');
    try {
      if (mark) await markKnown(entry.word.id,entry.level);
      if (!next) {close();return;}
      const width=stack.current?.getBoundingClientRect().width;
      if (width&&!reducedMotion()) {
        setDx(-delta*(width+viewerGap));
        await delay(viewerTransitionMs);
      }
      setIndex(index+delta);setShown(false);onSelect(next.word.id);
    } catch (failure) {
      setError(failure instanceof Error?failure.message:String(failure));
    } finally {
      setDx(0);setMoving(false);locked.current=false;
    }
  }
  function toggleShuffle() {
    if (locked.current||gesture.current) return;
    const next=!settings.browseShuffle;
    setOrder(next?shuffledFrom(entries,entry):entries);
    setIndex(next?0:entries.indexOf(entry));
    update({browseShuffle:next});
  }
  useKeys(event=>{
    if (document.querySelector('[data-stroke-modal], dialog[open]')) return;
    if (event.key==='Escape') {close();return;}
    if (event.key==='ArrowLeft'||event.key==='ArrowRight') {event.preventDefault();void move(event.key==='ArrowLeft'?-1:1);}
    if (settings.browseQuiz&&(event.key===' '||event.key==='Enter')&&!isControl(event.target)) {event.preventDefault();setShown(!shown);}
  });
  function down(event:ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary||isControl(event.target)||locked.current) return;
    gesture.current={x:event.clientX,y:event.clientY,at:performance.now(),id:event.pointerId};
  }
  function drag(event:ReactPointerEvent<HTMLDivElement>) {
    const start=gesture.current;
    if (!start||start.id!==event.pointerId) return;
    const x=event.clientX-start.x,y=event.clientY-start.y;
    if (!start.axis&&Math.hypot(x,y)>=8) {
      start.axis=Math.abs(x)>Math.abs(y)?'x':'y';
      if (start.axis==='x') {event.currentTarget.setPointerCapture(event.pointerId);setDragging(true);}
    }
    if (start.axis==='x') setDx(order[index+(x<0?1:-1)]?x:x*.25);
  }
  function finish(event:ReactPointerEvent<HTMLDivElement>,cancel=false) {
    const start=gesture.current;
    if (!start||start.id!==event.pointerId) return;
    gesture.current=null;setDragging(false);
    if (start.axis) lastDrag.current=performance.now();
    const x=event.clientX-start.x,distance=Math.abs(x);
    if (!cancel&&start.axis==='x'&&(distance>90||(distance>20&&distance/Math.max(1,performance.now()-start.at)>.5))) void move(x<0?1:-1);
    else setDx(0);
  }
  return <div className="viewer-overlay" role="dialog" aria-modal="true" aria-label="Word viewer">
    <div className="viewer"><header><span>{index+1} / {order.length}</span><div className="chips">
      <button className="pill" title={settings.browseShuffle?'Random order (tap for list order)':'List order (tap to shuffle)'} aria-pressed={settings.browseShuffle} onClick={toggleShuffle}><Shuffle size={16}/>{settings.browseShuffle?'Shuffled':'Shuffle'}</button>
      <button className="pill" title={settings.browseQuiz?'Quick quiz: tap a card to reveal (tap to show everything)':'Quick quiz: hide the reading and meaning until you tap'} aria-pressed={settings.browseQuiz} onClick={()=>{setShown(false);update({browseQuiz:!settings.browseQuiz});}}><EyeOff size={16}/>Quiz</button></div>
      <div className="screen-actions"><ShareLink/><button className="round" aria-label="Close word viewer" onClick={close}><X size={19}/></button></div></header>
      <div ref={stack} className="viewer-stack">
        {order.slice(Math.max(0,index-1),index+2).map((card,position)=>{
          const offset=position+Math.max(0,index-1)-index;
          const active=offset===0;
          const revealed=!settings.browseQuiz||(active&&shown);
          return <div key={card.word.id} className={`study-card viewer-card${dragging?' dragging':''}`}
            style={{transform:`translate3d(calc(${offset*100}% + ${dx+offset*viewerGap}px), 0, 0)`}}
            inert={!active} aria-hidden={!active}
            onPointerDown={active?down:undefined} onPointerMove={active?drag:undefined}
            onPointerUp={active?event=>finish(event):undefined} onPointerCancel={active?event=>finish(event,true):undefined}
            onClick={active?event=>{if(!moving&&settings.browseQuiz&&!isControl(event.target)&&performance.now()-lastDrag.current>350) setShown(!shown);}:undefined}>
            <div className="stage word-stage"><Japanese expression={card.word.e} reading={card.word.r} onKanji={revealed?onKanji:undefined} kanjiLabel="Kanji details for"/></div>
            {revealed?<WordAnswer word={card.word} example={card.example}/>:
              <button className="reveal-box" onClick={()=>setShown(true)}><EyeOff size={22}/><strong>Tap to reveal</strong><small>reading · meaning · example</small></button>}
            <div className="viewer-foot">{foot(card,()=>void move(1,true),moving)}</div>
          </div>;
        })}
      </div>
      {error&&<p className="viewer-error" role="alert">{error}</p>}
      <footer>
        <button className="round" disabled={moving||!index} aria-label="Previous word" onClick={()=>void move(-1)}><ChevronLeft size={20}/></button>
        <button className="round" disabled={moving||!hasNext} aria-label="Next word" onClick={()=>void move(1)}><ChevronRight size={20}/></button>
      </footer>
    </div>
  </div>;
}
