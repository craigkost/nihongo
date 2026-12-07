import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent} from 'react';
import {Check,Eraser,Undo2,X} from 'lucide-react';
import {hasKanji} from '../lib/answer';
import {loadStrokes,type StrokeData} from '../lib/data';
import {recordKanjiDrawing} from '../lib/db';
import {kanjiIn} from '../lib/kanji';
import {drawingSize,gradeDrawing,type DrawingGrade,type Point,type Trace} from '../lib/handwriting';
import {useScrollLock,type KanjiTarget} from './Common';

export function DrawKanji({target,close,returnLabel='Back to Browse'}:{target:KanjiTarget;close:()=>void;returnLabel?:string}) {
  const characters=[...new Set([...target.expression].filter(hasKanji))];
  const selected=[...target.expression][target.index];
  const [character,setCharacter]=useState(characters.includes(selected)?selected:characters[0]);
  const dialog=useRef<HTMLDialogElement>(null);
  useScrollLock();
  useLayoutEffect(()=>{
    const modal=dialog.current;
    if (!modal) return;
    modal.showModal();
    return ()=>modal.close();
  },[]);
  return <dialog ref={dialog} className="drawing-page" aria-labelledby="drawing-title"
    onCancel={event=>{event.preventDefault();close();}}>
    <main className="drawing-content">
      <header className="drawing-header">
        <h1 id="drawing-title">Draw kanji</h1>
        <button className="round" aria-label={returnLabel} onClick={close}><X size={20}/></button>
      </header>
      <div className="drawing-word"><span lang="ja">{target.expression}</span> <small lang="ja">{target.reading}</small></div>
      {characters.length>1&&<div className="chips drawing-choices" aria-label="Choose a character">
        {characters.map(char=><button key={char} aria-pressed={char===character} onClick={()=>setCharacter(char)} lang="ja">{char}</button>)}
      </div>}
      <DrawingBoard key={character} character={character}/>
      <footer>Reference strokes from <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noreferrer">KanjiVG</a>
        {' · '}<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>
      </footer>
    </main>
  </dialog>;
}

function DrawingBoard({character}:{character:string}) {
  const [data,setData]=useState<StrokeData|null>(),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
  const [strokes,setStrokes]=useState<Trace[]>([]),[active,setActive]=useState<Trace>();
  const [saveError,setSaveError]=useState(false);
  const [grade,setGrade]=useState<DrawingGrade>(),[reference,setReference]=useState(false);
  const paths=useRef<SVGGElement>(null);
  const pointer=useRef<{id:number;points:Trace}|null>(null);
  useEffect(()=>{
    let live=true;
    void loadStrokes(character).then(value=>{if(live) setData(value);}).catch(()=>{if(live) setFailed(true);});
    return ()=>{live=false;};
  },[character,retry]);

  function point(event:PointerEvent<SVGSVGElement>):Point {
    const box=event.currentTarget.getBoundingClientRect();
    return {
      x:Math.max(0,Math.min(drawingSize,(event.clientX-box.left)/box.width*drawingSize)),
      y:Math.max(0,Math.min(drawingSize,(event.clientY-box.top)/box.height*drawingSize)),
    };
  }
  function start(event:PointerEvent<SVGSVGElement>) {
    if (!data||pointer.current||!event.isPrimary||event.button!==0||strokes.length>=data.s.length+8) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const points=[point(event)];
    pointer.current={id:event.pointerId,points};
    setGrade(undefined);setActive(points);
  }
  function track(event:PointerEvent<SVGSVGElement>) {
    const captured=pointer.current;
    if (!captured||captured.id!==event.pointerId) return;
    const next=point(event),last=captured.points.at(-1)!;
    if (Math.hypot(next.x-last.x,next.y-last.y)<.5) return;
    captured.points=[...captured.points,next];
    setActive(captured.points);
  }
  function end(event:PointerEvent<SVGSVGElement>,cancel=false) {
    const captured=pointer.current;
    if (!captured||captured.id!==event.pointerId) return;
    pointer.current=null;
    if (!cancel) {
      const last=captured.points.at(-1)!,final=point(event);
      const points=Math.hypot(final.x-last.x,final.y-last.y)>=.5?[...captured.points,final]:captured.points;
      setStrokes(previous=>[...previous,points]);
    }
    setActive(undefined);
  }
  function check() {
    if (!paths.current||grade) return;
    const expected=Array.from(paths.current.querySelectorAll('path'),path=>{
      const length=path.getTotalLength();
      return Array.from({length:65},(_,i)=>{
        const {x,y}=path.getPointAtLength(i*length/64);
        return {x,y};
      });
    });
    const result=gradeDrawing(strokes,expected);
    setGrade(result);setReference(true);setSaveError(false);
    if (kanjiIn(character).length) void recordKanjiDrawing(character,result.verdict).catch(()=>setSaveError(true));
  }
  function clear(all:boolean) {
    setStrokes(previous=>all?[]:previous.slice(0,-1));
    setGrade(undefined);setReference(false);
  }

  if (failed) return <div className="panel"><p>Couldn’t load the reference for {character}.</p>
    <button onClick={()=>{setFailed(false);setRetry(value=>value+1);}}>Try again</button></div>;
  if (data===null) return <p>No drawing reference is available for {character}.</p>;
  if (!data) return <p role="status">Loading strokes…</p>;
  return <>
    <p className="drawing-instruction">Draw <strong lang="ja">{character}</strong> one stroke at a time.</p>
    <svg className="drawing-board" viewBox={`0 0 ${drawingSize} ${drawingSize}`} role="img" aria-label={`Drawing grid for ${character}`}
      onPointerDown={start} onPointerMove={track} onPointerUp={end}
      onPointerCancel={event=>end(event,true)} onLostPointerCapture={event=>end(event,true)}>
      <path className="guides" d="M54.5 0v109M0 54.5h109"/>
      <g ref={paths} opacity={reference?1:0} className="drawing-reference">
        {data.s.map((stroke,index)=><path key={index} d={stroke}/>)}
      </g>
      <g className="drawing-traces">
        {(active?[...strokes,active]:strokes).map((stroke,index)=>stroke.length>1
          ?<polyline key={index} points={stroke.map(({x,y})=>`${x},${y}`).join(' ')}/>
          :<circle key={index} cx={stroke[0].x} cy={stroke[0].y} r="1.3"/>)}
      </g>
      {grade&&reference&&data.n.map(([x,y],index)=><text className="drawing-number" key={index} x={x} y={y}>{index+1}</text>)}
    </svg>
    <div className="drawing-status"><span>{strokes.length} / {data.s.length} strokes</span>
      <button className="link" aria-pressed={reference} onClick={()=>setReference(!reference)}>{reference?'Hide reference':'Show reference'}</button>
    </div>
    <div className="drawing-controls">
      <button disabled={!strokes.length||!!active} onClick={()=>clear(false)}><Undo2 size={16}/> Undo</button>
      <button disabled={!strokes.length||!!active} onClick={()=>clear(true)}><Eraser size={16}/> Clear</button>
      <button disabled={!strokes.length||!!active||!!grade} className="primary" onClick={check}><Check size={16}/> Check</button>
    </div>
    {saveError&&<p role="alert">Drawing progress couldn’t be saved.</p>}
    {grade&&<section className="panel drawing-result" aria-live="polite">
      <h2 className="drawing-verdict" data-verdict={grade.verdict}>{grade.verdict}</h2>
      <div className="drawing-scores">
        <div><strong>{grade.order}%</strong><small>Order</small></div>
        <div><strong>{grade.direction}%</strong><small>Direction</small></div>
        <div><strong>{grade.shape}%</strong><small>Shape</small></div>
      </div>
      {strokes.length!==data.s.length&&<p>Try using {data.s.length} strokes.</p>}
      <ul>{grade.strokes.map((stroke,index)=>stroke.expected===null
        ?<li key={index}>Stroke {index+1}: no close match.</li>
        :stroke.expected!==index||stroke.reversed||stroke.quality<75
          ?<li key={index}>Stroke {index+1}: {[
            stroke.expected!==index?`reference stroke ${stroke.expected+1}`:null,
            stroke.reversed?'reverse the direction':null,
            stroke.quality<75?'adjust the shape or placement':null,
          ].filter(Boolean).join(' · ')}.</li>:null)}</ul>
    </section>}
  </>;
}
