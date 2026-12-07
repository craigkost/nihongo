import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {liveQuery} from 'dexie';
import {ArrowLeft,PenLine,Search} from 'lucide-react';
import {toHiragana} from 'wanakana';
import {displayForm,normalize} from '../lib/answer';
import {db,type KanjiProgress} from '../lib/db';
import type {Registry,Word} from '../lib/data';
import {kanjiSubjects,loadKanjiReadings,type KanjiReading} from '../lib/kanji';
import {LEVELS} from '../lib/util';
import {Tag,type OpenKanji} from './Common';
import {DrawKanji} from './DrawKanji';

export function KanjiBrowse({registry,tabs,onKanji,openWord,initialCharacter,backToStroke}:{
  registry:Registry;tabs?:ReactNode;onKanji:OpenKanji;openWord?:(word:Word,related:Word[])=>void;
  initialCharacter?:string;backToStroke?:()=>void;
}) {
  const [level,setLevel]=useState(0),[query,setQuery]=useState(''),[limit,setLimit]=useState(60);
  const [selected,setSelected]=useState(initialCharacter),[drawing,setDrawing]=useState(false),[relatedLimit,setRelatedLimit]=useState(12);
  const [dictionary,setDictionary]=useState<Record<string,KanjiReading>>(),[readingError,setReadingError]=useState(false),[retry,setRetry]=useState(0);
  const [progress,setProgress]=useState(new Map<string,KanjiProgress>()),[progressError,setProgressError]=useState(false);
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
    setRelatedLimit(12);setSelected(character);window.scrollTo(0,0);
  }
  const attribution=<small className="kanji-credit">Readings and meanings from EDRDG’s <a href="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project" target="_blank" rel="noreferrer">KANJIDIC2</a>
    {' · '}<a href={import.meta.env.BASE_URL+'data/kanjidic-LICENSE.txt'} target="_blank" rel="noreferrer">CC BY-SA 4.0</a></small>;
  const dictionaryStatus=readingError?<p className="muted">Kanji readings couldn’t be loaded. <button className="link" onClick={()=>{setReadingError(false);setRetry(value=>value+1);}}>Retry</button></p>:
    !dictionary?<p className="muted" role="status">Loading readings…</p>:null;
  if (subject&&kanjiTarget) return <>
    <button onClick={backToStroke??(()=>select())}><ArrowLeft size={17}/> {backToStroke?'Back to stroke viewer':'Back to Kanji'}</button>
    <section className="panel kanji-detail">
      <header className="kanji-summary">
        <h1 lang="ja">{subject.character}</h1>
        <div>{subject.firstLevel?<Tag>First appears in N{subject.firstLevel}</Tag>:<Tag tone="neutral">Custom vocabulary</Tag>}
          {reading?.meanings.length? <p>{reading.meanings.join(', ')}</p>:null}</div>
      </header>
      {dictionaryStatus}
      <dl className="kanji-readings">
        <div><dt>On’yomi</dt><dd lang="ja">{reading?.on.join('、')||'—'}</dd></div>
        <div><dt>Kun’yomi</dt><dd lang="ja">{reading?.kun.join('、')||'—'}</dd></div>
      </dl>
      <div className="button-row">
        <button onClick={()=>onKanji(kanjiTarget)}>Stroke order</button>
        <button className="primary" onClick={()=>setDrawing(true)}><PenLine size={16}/> Draw</button>
      </div>
      <h2>Drawing progress</h2>
      <p className="muted">{progressError?'Drawing progress couldn’t be loaded.':result?
        `${result.attempts} ${result.attempts===1?'attempt':'attempts'} · Last result: ${result.lastVerdict}`:'No attempts yet.'}</p>
      {attribution}
    </section>
    <section className="panel kanji-related">
      <h2>Related words <small>{subject.words.length}</small></h2>
      <ul>{subject.words.slice(0,relatedLimit).map(word=><li key={word.id}>
        {openWord?<button onClick={()=>openWord(word,subject.words)}>{relatedWord(word)}</button>:
          <div className="kanji-related-word">{relatedWord(word)}</div>}
      </li>)}</ul>
      {relatedLimit<subject.words.length&&<button onClick={()=>setRelatedLimit(value=>value+12)}>Show more words</button>}
    </section>
    {drawing&&<DrawKanji target={kanjiTarget} returnLabel="Back to kanji details" close={()=>setDrawing(false)}/>}
  </>;
  return <>
    <section className="panel browse-controls">
      {tabs}
      <label className="search"><Search size={19}/><input aria-label="Search kanji, readings, or meaning"
        placeholder="Search kanji, readings, or meaning" value={query} onChange={event=>{setQuery(event.target.value);setLimit(60);}}/></label>
      <div className="filter-line"><span>Level</span><div className="chips deck-filters">
        {[0,...LEVELS].map(n=><button key={n} className="pill" aria-pressed={level===n} onClick={()=>{setLevel(n);setLimit(60);}}>{n?'N'+n:'All'}</button>)}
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
    {attribution}
  </>;
}
