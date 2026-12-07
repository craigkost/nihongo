import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Hash,Pause,Pencil,Play,RotateCcw,X} from 'lucide-react';
import {hasKanji} from '../lib/answer';
import {loadStrokes,type Registry,type StrokeData} from '../lib/data';
import {reducedMotion} from '../lib/util';
import {useKeys,useScrollLock,type KanjiTarget} from './Common';
import {DrawKanji} from './DrawKanji';
import {KanjiBrowse} from './KanjiBrowse';

export function Stroke({target,close,registry}:{target:KanjiTarget;close:()=>void;registry:Registry}) {
  const [drawing,setDrawing]=useState(false),[details,setDetails]=useState(false);
  const detailDialog=useRef<HTMLDialogElement>(null);
  const [index,setIndex]=useState(target.index),[retry,setRetry]=useState(0);
  const [data,setData]=useState<StrokeData|null>(),[error,setError]=useState(false);
  const [count,setCount]=useState(0),[playing,setPlaying]=useState(false),[numbers,setNumbers]=useState(false);
  const closeButton=useRef<HTMLButtonElement>(null),activeFrame=useRef<HTMLButtonElement>(null);
  const chars=[...target.expression],ch=chars[index];
  const total=data?.s.length??0;
  useScrollLock();
  useKeys(event=>{if (!drawing&&!details&&event.key==='Escape') {event.preventDefault();close();}});
  useEffect(()=>{
    const prior=document.activeElement as HTMLElement|null;
    closeButton.current?.focus();
    chars.filter(hasKanji).forEach(char=>void loadStrokes(char).catch(()=>{}));
    return ()=>prior?.focus();
  },[]);
  useLayoutEffect(()=>{
    const modal=detailDialog.current;
    if (!details||!modal) return;
    modal.showModal();
    return ()=>modal.close();
  },[details]);
  useEffect(()=>{
    let live=true;
    setData(undefined);setError(false);setCount(0);setPlaying(false);
    void loadStrokes(ch).then(result=>{
      if (!live) return;
      setData(result);
      if (result) {setCount(reducedMotion()?result.s.length:1);setPlaying(!reducedMotion());}
    }).catch(()=>{if(live) setError(true);});
    return ()=>{live=false;};
  },[ch,retry]);
  useEffect(()=>{
    if (!playing||!total) return;
    const timer=setTimeout(()=>{
      if (count>=total) setPlaying(false); else setCount(count+1);
    },reducedMotion()?120:670);
    return ()=>clearTimeout(timer);
  },[count,playing,total]);
  useEffect(()=>{
    if (activeFrame.current&&matchMedia('(max-height: 550px)').matches) activeFrame.current.scrollIntoView({block:'nearest'});
  },[count]);
  function step(next:number) {setPlaying(false);setCount(Math.max(0,Math.min(next,total)));}
  function play() {
    if (playing) {setPlaying(false);return;}
    if (count===0||count>=total) setCount(1);
    setPlaying(true);
  }
  const repeats=chars.filter(hasKanji).length>1;
  return <div className="drawing-page stroke-overlay" role="dialog" aria-modal="true" aria-label="Kanji stroke order" data-stroke-modal>
    <div className="drawing-content stroke-content">
      <header className="drawing-header">
        <h1>Stroke order</h1>
        <button ref={closeButton} className="round" onClick={close} aria-label="Close stroke order"><X size={20}/></button>
      </header>
      <div className="drawing-word stroke-word" lang="ja">{chars.map((char,at)=>{
        if (!hasKanji(char)) return <span className="muted" key={at}>{char}</span>;
        return repeats?<button key={at} className={at===index?'active':''} onClick={()=>setIndex(at)} aria-pressed={at===index}>{char}</button>:<span className="active" key={at}>{char}</span>;
      })}</div>
      <div className="stroke-meta">
        {target.reading&&<small lang="ja">{target.reading}</small>}
        <button className="link stroke-details-link" onClick={()=>{setPlaying(false);setDetails(true);}}>Kanji details</button>
      </div>
      {error?<div className="stroke-state"><p>Couldn't load the stroke order for {ch}. Check the connection and try again.</p><button onClick={()=>setRetry(value=>value+1)}>Try again</button></div>:
        data===null?<div className="stroke-state">No stroke order data for {ch}.</div>:!data?<div className="drawing-board stroke-drawing pulse" aria-label="Loading stroke order"/>:
        <><svg className="drawing-board stroke-drawing" role="img" aria-label={`Stroke order for ${ch}`} viewBox="0 0 109 109">
          <path className="guides" d="M54.5 0V109M0 54.5H109"/>
          {data.s.map((path,i)=><path key={i} className="ghost" d={path}/>)}
          {data.s.slice(0,count).map((path,i)=><path key={i} className={i===count-1?(playing?'ink drawing':'ink recent'):'ink'} pathLength="1" d={path}/>)}
          {numbers&&data.n.map(([x,y],i)=><text className={i<count?'reached':''} key={i} x={x} y={y}>{i+1}</text>)}
        </svg>
        <div className="drawing-controls stroke-controls"><button className="round" aria-label="Previous stroke" onClick={()=>step(count-1)} disabled={count===0}><ChevronLeft size={18}/></button>
          <button className="primary" onClick={play}>{playing?<Pause size={16}/>:count>=total?<RotateCcw size={16}/>:<Play size={16}/>} {playing?'Pause':count>=total?'Replay':'Play'}</button>
          <button className="round" aria-label="Next stroke" onClick={()=>step(count+1)} disabled={count>=total}><ChevronRight size={18}/></button><span>{count}/{total}</span>
          <button className="round" aria-label="Show stroke numbers" aria-pressed={numbers} onClick={()=>setNumbers(!numbers)}><Hash size={18}/></button></div>
        <div className="stroke-frames">{data.s.map((_,i)=><button key={i} ref={i+1===count?activeFrame:undefined} className={i+1===count?'active':''} aria-label={'Show through stroke '+(i+1)} onClick={()=>step(i+1)}>
          <span>{i+1}</span><svg viewBox="0 0 109 109" aria-hidden="true">{data.s.slice(0,i+1).map((path,j)=><path key={j} className={i===j?'ink recent':'ghost'} d={path}/>)}</svg>
        </button>)}</div>
        <button className="primary stroke-draw-action" onClick={()=>{setPlaying(false);setDrawing(true);}}><Pencil size={16}/> Draw</button></>}
      <footer>Reference strokes from <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noreferrer">KanjiVG</a>
        {' · '}<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>
      </footer>
    </div>
    {details&&<dialog ref={detailDialog} className="drawing-page" aria-label="Kanji details" onCancel={event=>{event.preventDefault();setDetails(false);}}>
      <main className="page narrow kanji-from-stroke">
        <KanjiBrowse registry={registry} initialCharacter={ch} backToStroke={()=>setDetails(false)} onKanji={()=>setDetails(false)}/>
      </main>
    </dialog>}
    {drawing&&<DrawKanji target={{...target,index}} returnLabel="Back to stroke order" close={()=>setDrawing(false)}/>}
  </div>;
}
