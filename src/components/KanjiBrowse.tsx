import {useEffect,useLayoutEffect,useMemo,useRef,useState,type PointerEvent,type ReactNode} from 'react';
import {liveQuery} from 'dexie';
import {ChevronLeft,ChevronRight,PenLine,Search,X} from 'lucide-react';
import {toHiragana} from 'wanakana';
import {displayForm,normalize} from '../lib/answer';
import {db,type KanjiProgress} from '../lib/db';
import type {Registry,Word} from '../lib/data';
import {kanjiSubjects,loadKanjiReadings,type KanjiReading} from '../lib/kanji';
import {LEVELS} from '../lib/util';
import {LearnWithChatGPT,ShareLink,Tag,type OpenKanji} from './Common';

export function KanjiBrowse({registry,tabs,onKanji,openWord,initialCharacter,closeProfile,characters,route,openDraw,onCharacter}:{
  registry:Registry;tabs?:ReactNode;onKanji:OpenKanji;openWord?:(word:Word,related:Word[])=>void;
  route?:{character?:string;level:number;query:string;select:(character?:string)=>void;setLevel:(level:number)=>void;setQuery:(query:string)=>void};
  openDraw:(target:Parameters<OpenKanji>[0])=>void;
  onCharacter?:(character?:string)=>void;
  initialCharacter?:string;closeProfile?:()=>void;characters?:string[];
}) {
  const [limit,setLimit]=useState(60);
  const level=route?.level??0,query=route?.query??'';
  const [localCharacter,setSelected]=useState(initialCharacter),[relatedLimit,setRelatedLimit]=useState(12);
  const selected=route?route.character:onCharacter?initialCharacter:localCharacter;
  const [dictionary,setDictionary]=useState<Record<string,KanjiReading>>(),[readingError,setReadingError]=useState(false),[retry,setRetry]=useState(0);
  const [progress,setProgress]=useState(new Map<string,KanjiProgress>()),[progressError,setProgressError]=useState(false);
  const profile=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if (!selected) return;
    const container=profile.current?.closest('dialog')??window;
    container.scrollTo(0,0);
  },[selected]);
  const swipe=useRef<{id:number;x:number;y:number}|undefined>(undefined);
  const suppressClick=useRef(false);
  const subjects=useMemo(()=>kanjiSubjects(registry),[registry]);
  useEffect(()=>{
    let live=true;
    void loadKanjiReadings().then(rows=>{if (live) {setDictionary(rows);setReadingError(false);}})
      .catch(()=>{if(live) setReadingError(true);});
    return ()=>{live=false;};
  },[retry]);
  useEffect(()=>{
    const subscription=liveQuery(()=>db.kanjiProgress.toArray()).subscribe({
      next:rows=>{setProgress(new Map(rows.map(row=>[row.character,row])));setProgressError(false);},
      error:()=>setProgressError(true),
    });
    return ()=>subscription.unsubscribe();
  },[]);
  const needle=query.trim().toLowerCase(),kana=normalize(toHiragana(needle));
  const inLevel=subjects.filter(subject=>!level||subject.firstLevel===level);
  const matches=inLevel.filter(({character})=>{
    const reading=dictionary?.[character];
    return !needle||character===needle||reading?.meanings.some(meaning=>meaning.toLowerCase().includes(needle))||
      (kana&&[...(reading?.on??[]),...(reading?.kun??[])].some(value=>normalize(value).includes(kana)));
  });
  const sequence=characters??matches.map(item=>item.character);
  const position=selected===undefined?-1:sequence.indexOf(selected);
  const previous=position>0?sequence[position-1]:undefined;
  const next=position>=0?sequence[position+1]:undefined;
  const subject=subjects.find(item=>item.character===selected)??(selected?{character:selected,words:[],firstLevel:undefined}:undefined);
  const reading=subject&&dictionary?.[subject.character];
  const result=subject&&progress.get(subject.character);
  const kanjiTarget=subject&&{expression:subject.character,reading:'',index:0};
  function relatedWord(word:Word) {
    return <>
      <span lang="ja">{displayForm(word.e)} <small>{displayForm(word.r)}</small></span>
      <span className="muted">{word.m}</span>
      {registry.levels.has(word.id)&&<Tag>N{registry.levels.get(word.id)}</Tag>}
    </>;
  }
  function select(character?:string) {
    setRelatedLimit(12);
    if (route) route.select(character); else if (onCharacter) onCharacter(character); else setSelected(character);
    if (!character) window.scrollTo(0,0);
  }
  function finishSwipe(event:PointerEvent<HTMLDivElement>) {
    const start=swipe.current;
    swipe.current=undefined;
    if (!start||event.pointerId!==start.id) return;
    const x=event.clientX-start.x,y=event.clientY-start.y;
    if (Math.abs(x)<48||Math.abs(x)<Math.abs(y)*1.4) return;
    suppressClick.current=true;
    const destination=x<0?next:previous;
    if (destination) select(destination);
  }
  const dictionaryStatus=readingError?<p className="muted">Kanji readings couldn’t be loaded. <button className="link" onClick={()=>{setReadingError(false);setRetry(value=>value+1);}}>Retry</button></p>:
    !dictionary?<p className="muted" role="status">Loading readings…</p>:null;
  if (subject&&kanjiTarget) return <>
    <div className="kanji-profile" ref={profile}
      onPointerDown={event=>{
        suppressClick.current=false;
        if (event.pointerType==='touch'&&event.isPrimary) swipe.current={id:event.pointerId,x:event.clientX,y:event.clientY};
      }}
      onPointerCancel={()=>{swipe.current=undefined;}}
      onPointerUp={finishSwipe}
      onClickCapture={event=>{if (suppressClick.current&&event.detail>0) {event.preventDefault();event.stopPropagation();}}}>
      <header className="drawing-header">
        <h1 tabIndex={-1}>Kanji details</h1>
        <div className="screen-actions"><ShareLink/><button className="round" aria-label="Close kanji details" onClick={closeProfile??(()=>select())}><X size={20}/></button></div>
      </header>
      {sequence.length>1&&position>=0&&<div className="kanji-profile-nav" role="group" aria-label="Browse kanji">
        <button className="round" aria-label="Previous kanji" disabled={!previous} onClick={()=>previous&&select(previous)}><ChevronLeft size={18}/></button>
        <span aria-live="polite">{position+1} / {sequence.length}</span>
        <button className="round" aria-label="Next kanji" disabled={!next} onClick={()=>next&&select(next)}><ChevronRight size={18}/></button>
      </div>}
      <section className="panel kanji-detail">
        <header className="kanji-summary">
          <h2 lang="ja">{subject.character}</h2>
          <div>{subject.firstLevel?<Tag>First appears in N{subject.firstLevel}</Tag>:<Tag tone="neutral">Custom vocabulary</Tag>}
            {reading?.meanings.length? <p>{reading.meanings.join(', ')}</p>:null}</div>
        </header>
        {dictionaryStatus}
        <dl className="kanji-readings">
          <div><dt>On’yomi</dt><dd lang="ja">{reading?.on.join('、')||'—'}</dd></div>
          <div><dt>Kun’yomi</dt><dd lang="ja">{reading?.kun.join('、')||'—'}</dd></div>
        </dl>
        <LearnWithChatGPT item={{character:subject.character,meanings:reading?.meanings}}/>
      </section>
      <section className="panel kanji-practice" aria-labelledby="kanji-practice-title">
        <h2 id="kanji-practice-title">Drawing practice</h2>
        <div className="button-row">
          <button onClick={()=>onKanji(kanjiTarget)}>Stroke order</button>
          <button className="primary" onClick={()=>openDraw(kanjiTarget)}><PenLine size={16}/> Draw</button>
        </div>
        <h3>Drawing progress</h3>
        <p className="muted">{progressError?'Drawing progress couldn’t be loaded.':result?
          `${result.attempts} ${result.attempts===1?'attempt':'attempts'} · Last result: ${result.lastVerdict}`:'No attempts yet.'}</p>
      </section>
      <section className="panel kanji-related">
        <h2>Related words <small>{subject.words.length}</small></h2>
        <ul>{subject.words.slice(0,relatedLimit).map(word=><li key={word.id}>
          {openWord?<button onClick={()=>openWord(word,subject.words)}>{relatedWord(word)}</button>:
            <div className="kanji-related-word">{relatedWord(word)}</div>}
        </li>)}</ul>
        {relatedLimit<subject.words.length&&<button onClick={()=>setRelatedLimit(value=>value+12)}>Show more words</button>}
      </section>
    </div>
  </>;
  return <>
    <section className="panel browse-controls">
      {tabs}
      <label className="search"><Search size={19}/><input aria-label="Search kanji, readings, or meaning"
        placeholder="Search kanji, readings, or meaning" value={query} onChange={event=>{route?.setQuery(event.target.value);setLimit(60);}}/></label>
      <div className="filter-line"><span>Level</span><div className="chips deck-filters">
        {[0,...LEVELS].map(n=><button key={n} className="pill" aria-pressed={level===n} onClick={()=>{route?.setLevel(n);setLimit(60);}}>{n?'N'+n:'All'}</button>)}
      </div></div>
      <small>Levels show where each kanji first appears in Kizami’s vocabulary.</small>
      {dictionaryStatus}
    </section>
    <p className="result-count">{matches.length.toLocaleString()} kanji
      {!progressError&&<> · {inLevel.filter(({character})=>progress.has(character)).length.toLocaleString()} of {inLevel.length.toLocaleString()} practiced{level?' in N'+level:''}</>}
    </p>
    <div className="kanji-grid">{matches.slice(0,limit).map(({character,firstLevel})=>{
      const last=progress.get(character)?.lastVerdict;
      return <button key={character} className="panel kanji-tile" onClick={()=>select(character)}>
        <strong lang="ja">{character}</strong>
        <small>{dictionary?.[character]?.meanings.slice(0,2).join(', ')}</small>
        <span className="chips">{firstLevel&&<Tag>N{firstLevel}</Tag>}{last&&<Tag tone={last==='Correct'?'green':last==='Almost'?'amber':'neutral'}>{last}</Tag>}</span>
      </button>;
    })}</div>
    {!matches.length&&<p className="muted">No matching kanji.</p>}
    {limit<matches.length&&<button className="show-more" onClick={()=>setLimit(value=>value+60)}>Show more</button>}
  </>;
}
