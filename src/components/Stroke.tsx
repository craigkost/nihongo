import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Hash,Pause,Pencil,Play,RotateCcw,X} from 'lucide-react';
import {hasKanji} from '../lib/answer';
import {loadStrokes,type Registry,type StrokeData} from '../lib/data';
import type {RoutePatch} from '../lib/routes';
import {reducedMotion} from '../lib/util';
import {KanjiPicker,ShareLink,useKeys,useScrollLock,type KanjiTarget} from './Common';
import {DrawKanji} from './DrawKanji';
import {KanjiBrowse} from './KanjiBrowse';

export function Stroke({target,close,registry,onSelect,params,patchRoute}:{
  target:KanjiTarget;close:()=>void;registry:Registry;onSelect:(index:number)=>void;params:URLSearchParams;
  patchRoute:(patch:RoutePatch,mode?:'push'|'replace'|'close')=>void;
}) {
  const drawing=params.get('panel')==='draw',details=params.get('panel')==='details';
  const drawText=params.get('drawText');
  function closePanel() {
    if (drawing&&drawText) patchRoute({panel:'details',drawAt:undefined,drawText:undefined},'close');
    else patchRoute({panel:undefined,drawAt:undefined,drawText:undefined,detail:undefined},'close');
  }
  const detailDialog=useRef<HTMLDialogElement>(null);
  const [retry,setRetry]=useState(0);
  const index=target.index;
  const [data,setData]=useState<StrokeData|null>(),[error,setError]=useState(false);
  const [count,setCount]=useState(0),[playing,setPlaying]=useState(false),[numbers,setNumbers]=useState(false);
  const heading=useRef<HTMLHeadingElement>(null),activeFrame=useRef<HTMLButtonElement>(null);
  const chars=[...target.expression],ch=chars[index];
  const total=data?.s.length??0;
  useScrollLock();
  useKeys(event=>{if (!drawing&&!details&&event.key==='Escape') {event.preventDefault();close();}});
  useEffect(()=>{
    const prior=document.activeElement as HTMLElement|null;
    heading.current?.focus({preventScroll:true});
    chars.filter(hasKanji).forEach(char=>void loadStrokes(char).catch(()=>{}));
    return ()=>prior?.focus();
  },[]);
  useLayoutEffect(()=>{
    const modal=detailDialog.current;
    if (!details||!modal) return;
    modal.querySelector('.drawing-header h1')?.setAttribute('autofocus','');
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
    const frame=activeFrame.current,strip=frame?.parentElement;
    if (!frame||!strip) return;
    const item=frame.getBoundingClientRect(),area=strip.getBoundingClientRect();
    if (item.left<area.left) strip.scrollLeft+=item.left-area.left;
    if (item.right>area.right) strip.scrollLeft+=item.right-area.right;
  },[count]);
  function step(next:number) {setPlaying(false);setCount(Math.max(0,Math.min(next,total)));}
  function play() {
    if (playing) {setPlaying(false);return;}
    if (count===0||count>=total) setCount(1);
    setPlaying(true);
  }
  return <div className="drawing-page stroke-overlay" role="dialog" aria-modal="true" aria-label="Kanji stroke order" data-stroke-modal>
    <div className="drawing-content stroke-content">
      <header className="drawing-header">
        <h1 ref={heading} tabIndex={-1}>Stroke order</h1>
        <div className="screen-actions"><ShareLink/><button className="round" onClick={close} aria-label="Close stroke order"><X size={20}/></button></div>
      </header>
      <KanjiPicker target={target} index={index} onSelect={onSelect}/>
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
        </button>)}</div></>}
      <div className="stroke-actions" role="group" aria-label="Kanji actions">
        <button onClick={()=>{setPlaying(false);patchRoute({panel:'details'});}}>Kanji details</button>
        {data&&!error&&<button onClick={()=>{setPlaying(false);patchRoute({panel:'draw'});}}><Pencil size={16}/> Draw</button>}
      </div>
    </div>
    {details&&<dialog ref={detailDialog} className="drawing-page" aria-label="Kanji details" onCancel={event=>{event.preventDefault();closePanel();}}>
      <main className="page narrow kanji-from-stroke">
        <KanjiBrowse registry={registry} initialCharacter={params.get('detail')??ch} onCharacter={detail=>patchRoute({detail:detail===ch?undefined:detail},'replace')} characters={[...new Set(chars.filter(hasKanji))]} backToStroke={()=>closePanel()}
          openDraw={({expression})=>patchRoute({panel:'draw',drawText:expression})}
          onKanji={({expression})=>{if (expression===ch) closePanel();else patchRoute({panel:undefined,detail:undefined,at:chars.indexOf(expression)||undefined},'replace');}}/>
      </main>
    </dialog>}
    {drawing&&<DrawKanji target={drawText?{expression:drawText,reading:'',index:0}:{...target,index:params.has('drawAt')?Number(params.get('drawAt')):index}}
      returnLabel={drawText?"Back to kanji details":"Back to stroke order"} close={closePanel} onSelect={drawAt=>patchRoute({drawAt},'replace')}/>}
  </div>;
}
