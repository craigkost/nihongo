import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {BookText,CalendarClock,Check,CheckCheck,Clock,Ear,ExternalLink,Eye,Info,Keyboard,PartyPopper,Sparkles,Undo2,X,Zap} from 'lucide-react';
import {GRAMMAR_BY_ID} from '../data/grammar';
import {checkCloze,checkReading,checkWriting,displayForm,type Result} from '../lib/answer';
import {fillCloze,parseCloze,type GrammarPoint,type Registry} from '../lib/data';
import {db,type Choice,type Grade,type Settings,type StoredCard} from '../lib/db';
import {itemsById,nextNewGrammar,nextNewWords,type QueuedWord} from '../lib/queue';
import {formatDuration,LESSON_SIZE,pickStep,summarize,type SessionEvent} from '../lib/session';
import {activeReviewCards,formatInterval,GRADES,gradeNames,introduceGrammar,introduceWord,introducedToday,learnAhead,previewIntervals,recordReview,undoIntroduce,undoReview} from '../lib/srs';
import {delay,reducedMotion,tomorrow,useTip} from '../lib/util';
import {AnswerInput,Audio,ExampleBox,isControl,Japanese,Progress,Tag,useKeys,WordAnswer,type OpenKanji} from './Common';

type Step={type:'word';value:QueuedWord}|{type:'grammar';value:GrammarPoint}|{type:'review';card:StoredCard}|
  {type:'waiting';cards:StoredCard[]}|{type:'done';next?:Date};
type Active=Extract<Step,{type:'word'|'grammar'|'review'}>;
type ReviewFace={result:Result|'self';input:string;at:number};
type Undo={step:Active;pos:number;remaining:number;restore:()=>Promise<void>;face?:ReviewFace};
type Swipe={x:number;y:number;id:number;at:number;dragged:boolean};
const gradeTone=['','again','hard','good','easy'];
const suggested:Partial<Record<Result|'self',Grade>>={correct:3,close:2,kana:1,wrong:1};
const arrows=['','←','↓','→','↑'];
function swipeGrade(x:number,y:number):Grade {return Math.abs(x)>=Math.abs(y)?(x<0?1:3):(y>0?2:4);}
function flight(grade:Grade) {
  return {x:grade===1?-innerWidth*1.2:grade===3?innerWidth*1.2:0,y:grade===2?innerHeight:grade===4?-innerHeight:0};
}

export function Study({registry,settings,update,home,onKanji,firstWord}:{
  registry:Registry;settings:Settings;update:(patch:Partial<Settings>)=>void;home:()=>void;onKanji:OpenKanji;firstWord?:string;
}) {
  const [step,setStep]=useState<Step>(),[events,setEvents]=useState<SessionEvent[]>([]),[remaining,setRemaining]=useState(0);
  const [early,setEarly]=useState(false),[undo,setUndo]=useState<Undo>(),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const [failure,setFailure]=useState(''),[more,setMore]=useState(false),[serial,setSerial]=useState(0),[restored,setRestored]=useState<ReviewFace>();
  const pos=useRef(0),extra=useRef({words:0,grammar:0}),pulled=useRef(new Set<string>()),misses=useRef(new Map<string,number>());
  const preferredWord=useRef(firstWord);
  const started=useRef(Date.now()),locked=useRef(false),initial=useRef(false),latest=useRef(settings);
  latest.current=settings;

  async function advance() {
    setFailure('');
    const current=latest.current;
    const [rawItems,allCards,wordsCount,grammarCount]=await Promise.all([
      db.items.toArray(),db.cards.orderBy('due').toArray(),introducedToday('word'),introducedToday('grammar'),
    ]);
    const now=new Date();
    const valid=activeReviewCards(allCards,current.includeWritingReviews).filter(card=>card.kind==='grammar'?!!GRAMMAR_BY_ID.get(card.itemId)?.examples[card.example??0]:registry.words.has(card.itemId));
    const originalDue=valid.filter(card=>card.due<=now);
    const immediate=originalDue.find(card=>card.kind!=='grammar'&&card.itemId===preferredWord.current);
    preferredWord.current=undefined;
    const due=immediate ?? originalDue[0] ?? valid.find(card=>pulled.current.has(card.id));
    const items=itemsById(rawItems),wordLimit=Math.max(0,current.newWordsPerDay+extra.current.words-wordsCount);
    const grammarLimit=Math.max(0,current.newGrammarPerDay+extra.current.grammar-grammarCount);
    const [newWord]=nextNewWords(registry,items,current,wordLimit),[newGrammar]=nextNewGrammar(items,current,grammarLimit);
    setMore(!!nextNewWords(registry,items,current,1).length||!!nextNewGrammar(items,current,1).length);
    setRemaining(originalDue.length+(newWord?wordLimit:0)+(newGrammar?grammarLimit:0));
    let choice=pickStep({lessonPos:pos.current,due,newWord,newGrammar});
    if ((choice==='grammar'||choice==='word')&&pos.current>=LESSON_SIZE) {
      pos.current=0;
      choice=pickStep({lessonPos:0,due,newWord,newGrammar});
    }
    setSerial(value=>value+1);
    setRestored(undefined);
    if (choice==='review'&&due) {setStep({type:'review',card:due});return;}
    if (choice==='word'&&newWord) {setStep({type:'word',value:newWord});return;}
    if (choice==='grammar'&&newGrammar) {setStep({type:'grammar',value:newGrammar});return;}
    const soon=(await learnAhead(now).toArray()).filter(card=>valid.some(candidate=>candidate.id===card.id));
    setStep(soon.length?{type:'waiting',cards:soon}:{type:'done',next:valid[0]?.due});
    setRemaining(0);
  }
  function run(operation:()=>Promise<void>) {
    if (locked.current) return;
    locked.current=true;setBusy(true);
    void operation().catch(error=>setFailure(error instanceof Error?error.message:String(error))).finally(()=>{
      locked.current=false;setBusy(false);
    });
  }
  useEffect(()=>{if (!initial.current) {initial.current=true;run(advance);}},[]);
  useEffect(()=>{
    if (step?.type!=='waiting'||early) return;
    const timer=setTimeout(()=>run(advance),Math.max(0,+step.cards[0].due-Date.now()+500));
    return ()=>clearTimeout(timer);
  },[step,early]);

  function choose(choice:Choice,onSelected:()=>void) {
    if (step?.type!=='word'&&step?.type!=='grammar') return;
    const previousStep=step;
    run(async()=>{
      onSelected();
      navigator.vibrate?.(15);
      await delay(reducedMotion()?120:380);
      const word=previousStep.type==='word'?previousStep.value.word:undefined;
      const point=previousStep.type==='grammar'?previousStep.value:undefined;
      const id=word?.id ?? 'g:'+point!.id;
      const previous=await db.items.get(id);
      if (previousStep.type==='word') await introduceWord(id,previousStep.value.level,choice,undefined,previousStep.value.word.e);
      else await introduceGrammar(previousStep.value.id,previousStep.value.level,previousStep.value.examples.length,choice);
      setUndo({step:previousStep,pos:pos.current,remaining,restore:()=>undoIntroduce(id,previous)});
      if (choice!=='known') pos.current++;
      setEvents(list=>[...list,{type:'intro',itemId:id,kind:previousStep.type,choice,title:word?displayForm(word.e):point!.pattern,reading:word?.r,meaning:word?.m??point!.meaning}]);
      setNotice('');
      await advance();
    });
  }
  function grade(grade:Grade,face:ReviewFace,animate:()=>void) {
    if (step?.type!=='review') return;
    const previousStep=step,card=step.card;
    run(async()=>{
      animate();
      if (face.result==='self') navigator.vibrate?.(grade===1?[40,30,40]:25);
      const now=new Date(),wasPulled=pulled.current.has(card.id),oldMisses=misses.current.get(card.id) ?? 0;
      const count=oldMisses+Number(grade===1);
      const deferred=grade===1&&count>=2;
      const log=await recordReview(card,grade,face.result,now,deferred?tomorrow(now):undefined);
      await delay(reducedMotion()?0:220);
      misses.current.set(card.id,count);
      pulled.current.delete(card.id);
      setUndo({step:previousStep,pos:pos.current,remaining,face,restore:async()=>{
        await undoReview(card,log);
        misses.current.set(card.id,oldMisses);
        if (wasPulled) pulled.current.add(card.id);
      }});
      const word=registry.words.get(card.itemId),point=GRAMMAR_BY_ID.get(card.itemId);
      setEvents(list=>[...list,{type:'review',itemId:card.itemId,cardId:card.id,kind:card.kind,grade,title:word?displayForm(word.e):point!.pattern,reading:word?.r,meaning:word?.m??point!.meaning}]);
      setNotice(deferred?'Missed twice, so this one will come back tomorrow instead of now.':'');
      await advance();
    });
  }
  function revert() {
    if (!undo) return;
    run(async()=>{
      await undo.restore();
      pos.current=undo.pos;
      setStep(undo.step);setRemaining(undo.remaining);setEvents(list=>list.slice(0,-1));setUndo(undefined);
      setRestored(undo.face);setSerial(value=>value+1);setNotice('');
    });
  }
  function addMore() {
    run(async()=>{
      const [words,grammar]=await Promise.all([introducedToday('word'),introducedToday('grammar')]);
      extra.current={
        words:Math.max(extra.current.words,words-settings.newWordsPerDay)+5,
        grammar:Math.max(extra.current.grammar,grammar-settings.newGrammarPerDay)+1,
      };
      pos.current=0;
      await advance();
    });
  }
  function end() {if (busy) return;if (events.length&&!early&&step?.type!=='done') setEarly(true);else home();}
  const doneCount=events.filter(event=>event.type==='review'||event.choice!=='known').length;
  const complete=step?.type==='done'||early;
  const caughtUp=step?.type==='done'&&events.length===0;
  const [noAutofocus,setNoAutofocus]=useState(false);
  useEffect(()=>{setNoAutofocus(false);},[serial]);
  return <main className="study">
    {!caughtUp&&<header className="study-bar"><button className="round icon-plain" aria-label="End session" onClick={end}><X size={22}/></button>
      <Progress label="Session progress" value={complete?1:doneCount+remaining?doneCount/(doneCount+remaining):0}/>
      {!complete&&step?.type==='review'&&<div className="segmented modes">
        <button aria-label="Type mode" title="Type mode: type the answer" aria-pressed={settings.answerMode==='type'} onClick={()=>{setNoAutofocus(true);setRestored(undefined);update({answerMode:'type'});}}><Keyboard size={18}/></button>
        <button aria-label="Speed mode" title="Speed mode: say it, swipe to grade" aria-pressed={settings.answerMode==='speed'} onClick={()=>{setNoAutofocus(true);setRestored(undefined);update({answerMode:'speed'});}}><Zap size={18}/></button>
      </div>}
      {!complete&&<button className={'round icon-plain'+(!undo?' invisible':'')} aria-label="Undo" disabled={!undo||busy} onClick={revert}><Undo2 size={21}/></button>}
    </header>}
    {notice&&!complete&&<div className="notice"><CalendarClock size={16}/>{notice}</div>}
    {failure&&<div className="notice" role="alert">{failure} <button onClick={()=>run(advance)}>Try again</button></div>}
    {complete?<Summary events={events} duration={Date.now()-started.current} early={early} next={step?.type==='done'?step.next:undefined}
      home={home} resume={()=>setEarly(false)} more={more?addMore:undefined} onKanji={onKanji}/>:
      !step?<div className="study-card state-card">読み込み中…</div>:
      step.type==='waiting'?<><div className="study-card state-card"><Clock/><h1>Almost done</h1>
        <p>{step.cards.length===1?'1 card you just studied comes':`${step.cards.length} cards you just studied come`} back for another look in <strong>{formatInterval(step.cards[0].due)}</strong>. Review {step.cards.length===1?'it':'them'} now, keep learning, or just wait here and the cards will appear automatically.</p>
        <small>This session: {summarize(events).learned.length} new · {summarize(events).answers} reviews</small></div>
        <div className="study-actions waiting-actions"><button className="primary big" onClick={()=>run(async()=>{
          const stillEligible=new Set((await learnAhead().toArray()).map(card=>card.id));
          pulled.current=new Set(step.cards.filter(card=>stillEligible.has(card.id)).map(card=>card.id));
          await advance();
        })}>Review them now</button>{more&&<button className="big" onClick={addMore}>Learn 5 more words</button>}<button className="link" onClick={end}>Finish for now</button></div></>:
      step.type==='review'?<Review key={serial+settings.answerMode} card={step.card} registry={registry} mode={settings.answerMode} restored={restored} autoFocus={!noAutofocus}
        busy={busy} onKanji={onKanji} grade={grade}/>:
      <Intro key={serial} step={step} busy={busy} choose={choose} onKanji={onKanji}/>}
  </main>;
}

function Intro({step,busy,choose,onKanji}:{
  step:Extract<Step,{type:'word'|'grammar'}>;busy:boolean;choose:(choice:Choice,onSelected:()=>void)=>void;onKanji:OpenKanji;
}) {
  const [selected,setSelected]=useState<Choice>();
  const tips=useTip('intro-'+step.type,6);
  const word=step.type==='word'?step.value.word:undefined;
  const point=step.type==='grammar'?step.value:undefined;
  const options=[
    {id:'new',label:'New to me',effect:word?'Learn to read & write it':'Quiz me on these sentences',icon:Sparkles},
    {id:'byEar',label:word?'Know by ear':'Use it speaking',effect:word?'Just practise the written form':'Practise reading it',icon:Ear},
    {id:'known',label:word?'Know it':'Already solid',effect:"Skip, don't quiz me",icon:CheckCheck},
  ] as const;
  function pick(choice:Choice) {if (!busy) choose(choice,()=>setSelected(choice));}
  useKeys(event=>{
    if (event.repeat||event.altKey||event.ctrlKey||event.metaKey||document.querySelector('[data-stroke-modal]')) return;
    const option=options[Number(event.key)-1];
    if (option) {event.preventDefault();pick(option.id);}
  });
  return <><div className={'study-card intro-card'+(selected?' intro-leave':'')}>
    <div className="chips"><Tag tone="purple">{word?'New word':'New grammar'}</Tag>{step.value.level>0&&<Tag>N{step.value.level}</Tag>}
      {step.type==='word'&&(step.value.deck||step.value.queued)&&<Tag tone="neutral">{step.value.deck??('Missed in placement'+(step.value.byEar?' · known by ear':''))}</Tag>}</div>
    {word&&<><div className="stage word-stage"><Japanese expression={word.e} reading={word.r} onKanji={onKanji}/></div><WordAnswer word={word} example={step.type==='word'?step.value.example:undefined}/></>}
    {point&&<><div className="stage grammar-stage"><h2 lang="ja">{point.pattern}</h2><div className="meaning">{point.meaning}</div></div><div className="divider"/><p className="muted">{point.notes}</p>{point.examples.map(example=><ExampleBox key={example.jp} example={{...example,jp:fillCloze(example.jp)}}/>)}</>}
    </div><div className="study-actions intro-actions">{options.map(({id,label,effect,icon:Icon})=><button className={selected===id?'primary':selected?'faded':''} disabled={busy} key={id} onClick={()=>pick(id)}>
      {selected===id?<Check size={19}/>:<Icon size={19}/>}<strong>{label}</strong>{tips&&<small>{effect}</small>}</button>)}</div></>;
}

function LearnWithChatGPT({subject,label,detail}:{subject:string;label:'meaning'|'definition';detail:string}) {
  const prompt=`help me learn how to use “${subject}” with ${label} “${detail}”. Provide me some example sentences and walk me through them.`;
  return <button type="button" className="pill" onClick={()=>window.open('https://chatgpt.com/?q='+encodeURIComponent(prompt),'_blank','noopener,noreferrer')}>
    Learn with ChatGPT <ExternalLink size={15}/>
  </button>;
}

function Review({card,registry,mode,restored,autoFocus,busy,grade,onKanji}:{
  card:StoredCard;registry:Registry;mode:Settings['answerMode'];restored?:ReviewFace;autoFocus:boolean;busy:boolean;
  grade:(grade:Grade,face:ReviewFace,animate:()=>void)=>void;onKanji:OpenKanji;
}) {
  const [face,setFace]=useState(restored),[hint,setHint]=useState(false),[movement,setMovement]=useState({x:0,y:0}),[leaving,setLeaving]=useState(false);
  const [overflow,setOverflow]=useState(false);
  const cardRef=useRef<HTMLDivElement>(null),gesture=useRef<Swipe|null>(null),lastDrag=useRef(0);
  const speed=mode==='speed',word=registry.words.get(card.itemId),point=GRAMMAR_BY_ID.get(card.itemId);
  const example=point?.examples[card.example??0],cloze=example&&parseCloze(example.jp);
  const questionTip=useTip(speed?'speed-question':'type-'+card.kind,speed?6:4);
  const intervals=face?previewIntervals(card):undefined;
  useEffect(()=>{
    const element=cardRef.current;
    if (!element) return;
    const measure=()=>setOverflow(element.scrollHeight>element.clientHeight+2);
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(element);
    return ()=>observer.disconnect();
  },[face,hint]);
  function reveal(input='') {
    if (busy) return;
    if (speed) {setFace(face?undefined:{result:'self',input:'',at:performance.now()});return;}
    if (face) return;
    let result:Result='skipped';
    if (card.kind==='read'&&word) result=checkReading(input,word.r);
    if (card.kind==='write'&&word) result=checkWriting(input,word.e,word.r);
    if (cloze) result=checkCloze(input,cloze.answers,cloze.before,cloze.after);
    if (['wrong','close','kana'].includes(result)) navigator.vibrate?.([60,40,60]);
    setFace({result,input,at:performance.now()});
  }
  function apply(value:Grade) {
    if (!face||busy) return;
    grade(value,face,()=>{
      setLeaving(true);
      setMovement(speed?flight(value):{x:-40,y:0});
    });
  }
  useKeys(event=>{
    if (event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.isComposing||document.querySelector('[data-stroke-modal]')||event.target instanceof HTMLInputElement) return;
    if ((event.key===' '||event.key==='Enter')&&isControl(event.target)) return;
    if (speed&&(event.key===' '||event.key==='Enter')&&!face) {event.preventDefault();reveal();return;}
    if (!face||performance.now()-face.at<250) return;
    const numeric=GRADES.find(value=>String(value)===event.key);
    const directional=speed?({'ArrowLeft':1,'ArrowDown':2,'ArrowRight':3,'ArrowUp':4} as Record<string,Grade>)[event.key]:undefined;
    const value=numeric??directional??(event.key==='Enter'?suggested[face.result]:undefined);
    if (value) {event.preventDefault();apply(value);}
  });
  function down(event:ReactPointerEvent<HTMLDivElement>) {
    if (!speed||!face||busy||isControl(event.target)||!event.isPrimary) return;
    gesture.current={x:event.clientX,y:event.clientY,id:event.pointerId,at:performance.now(),dragged:false};
  }
  function move(event:ReactPointerEvent<HTMLDivElement>) {
    const start=gesture.current;
    if (!start||start.id!==event.pointerId||busy) return;
    const x=event.clientX-start.x,y=event.clientY-start.y;
    if (!start.dragged&&Math.hypot(x,y)<8) return;
    if (!start.dragged) {start.dragged=true;event.currentTarget.setPointerCapture(event.pointerId);}
    setMovement({x,y});
  }
  function release(event:ReactPointerEvent<HTMLDivElement>,cancelled=false) {
    const start=gesture.current;
    if (!start||start.id!==event.pointerId) return;
    gesture.current=null;
    const x=event.clientX-start.x,y=event.clientY-start.y,dist=Math.max(Math.abs(x),Math.abs(y));
    if (start.dragged||dist>10) lastDrag.current=performance.now();
    if (!cancelled&&start.dragged&&(dist>90||(dist>30&&dist/Math.max(1,performance.now()-start.at)>.5))) apply(swipeGrade(x,y));
    else setMovement({x:0,y:0});
  }
  const {x,y}=movement,dist=Math.max(Math.abs(x),Math.abs(y)),dragging=!!gesture.current?.dragged;
  const stamp=dist>20&&speed&&!leaving?swipeGrade(x,y):undefined;
  const feedback=face&&face.result!=='self'?({
    correct:{label:'Correct',icon:Check,style:'good'},close:{label:'Almost',icon:Info,style:'hard'},kana:{label:'Write it in kanji',icon:Info,style:'hard'},
    wrong:{label:'Not quite',icon:X,style:'again'},skipped:{label:'Check yourself',icon:Eye,style:'muted'},
  })[face.result]:undefined;
  return <><div ref={cardRef} className={`study-card review-card ${speed?'speed':''} ${dragging?'dragging':''} ${leaving?'leaving':''} ${stamp?'lean '+gradeTone[stamp]:''}`}
    style={{transform:x||y?`translate(${x}px,${y}px) rotate(${speed?x/24:0}deg)`:undefined,touchAction:speed?(overflow?'pan-y':'none'):undefined,
      ...(stamp?{'--lean':Math.min(.8,dist/150)}:{})}}
    onPointerDown={down} onPointerMove={move} onPointerUp={releaseEvent=>release(releaseEvent)} onPointerCancel={event=>release(event,true)}
    onClick={event=>{if (speed&&!isControl(event.target)&&performance.now()-lastDrag.current>350) reveal();}}>
    {stamp&&<span className={'stamp '+gradeTone[stamp]}>{gradeNames[stamp]}</span>}
    <div className="chips"><Tag tone={card.kind==='read'?'blue':card.kind==='write'?'amber':'green'}>{card.kind==='read'?'Reading':card.kind==='write'?'Writing':'Grammar'}</Tag>{card.level>0&&<Tag>N{card.level}</Tag>}</div>
    {word&&<><div className={'stage '+(card.kind==='write'&&!face?'writing-stage':'word-stage')}>
      {card.kind==='write'&&!face?<><div className="writing-meaning">{word.m}</div><Audio text={displayForm(word.r)}/><button className="pill" onClick={()=>setHint(!hint)}><Eye size={15}/>{hint?displayForm(word.r):'Show reading'}</button></>:
        <Japanese expression={word.e} reading={word.r} onKanji={face?onKanji:undefined}/>}</div>
      {face&&<WordAnswer word={word} example={registry.examples.get(word.id)}/>}</>}
    {point&&example&&cloze&&<><div className="stage grammar-stage"><div className="sentence" lang="ja">{cloze.before}{face?<b>{cloze.answers[0]}</b>:<span>＿＿＿</span>}{cloze.after}</div>
      {face&&<Audio text={fillCloze(example.jp)}/>}<p>{example.en}</p>
      {!face&&<button className="pill" onClick={()=>setHint(!hint)}>💡 Hint</button>}</div>
      {face?<div className="grammar-answer"><div className="divider"/><strong>{point.pattern} — {point.meaning}</strong><p>{point.notes}</p>
        {cloze.answers.length>1&&<small>Also accepted: {cloze.answers.slice(1).join('、')}</small>}</div>:
        hint&&<div className="example">{point.pattern} — {point.meaning}</div>}</>}
    {face&&word&&<LearnWithChatGPT subject={displayForm(word.e)} label="meaning" detail={word.m}/>}
    {face&&point&&<LearnWithChatGPT subject={point.pattern+' - '+point.meaning} label="definition" detail={point.notes}/>}
    {!face&&!speed&&<p className="instruction">{card.kind==='read'?(questionTip?'Type the reading (romaji turns into かな)':'Type the reading'):card.kind==='write'?(questionTip?'Write it in kanji (Japanese keyboard), or on paper, then Show answer':'Write it in kanji'):(questionTip?'Type just the missing part (romaji turns into かな)':'Fill in the blank')}</p>}
    </div>
    <div className="study-actions">
      {!face?(speed?<>{questionTip&&<p className="tip">Say it out loud, then check</p>}<button className="primary big" onClick={()=>reveal()}>Show answer</button></>:
        <AnswerInput kana={card.kind!=='write'} autoFocus={autoFocus} placeholder={card.kind==='read'?'romaji → かな':card.kind==='write'?'漢字で':'missing part (かな)'} onSubmit={reveal}/>):
        <><GradeTip speed={speed}/>{feedback&&<div className={'feedback '+feedback.style} role="status" aria-live="polite"><feedback.icon size={17}/>{feedback.label}
          {face.input&&face.result!=='correct'&&face.result!=='skipped'&&<> · you typed <s>{face.input}</s></>}</div>}
          <div className="grades">{GRADES.map(value=><button key={value} disabled={busy} className={gradeTone[value]+(suggested[face.result]===value?' suggested':'')} onClick={()=>apply(value)}>
            <strong>{speed&&arrows[value]+' '}{gradeNames[value]}</strong><small>{formatInterval(intervals![value].card.due)}{!speed&&' · '+value}</small></button>)}</div></>}
    </div></>;
}
function GradeTip({speed}:{speed:boolean}) {
  const show=useTip(speed?'speed-grade':'type-grade',speed?6:4);
  return show?<p className="tip">{speed?'Swipe ← again · ↓ hard · → good · ↑ easy':'Typo or a valid alternative? Grade it yourself — the outline is only a suggestion.'}</p>:null;
}
function Summary({events,duration,early,next,home,resume,more,onKanji}:{
  events:SessionEvent[];duration:number;early:boolean;next?:Date;home:()=>void;resume:()=>void;more?:()=>void;onKanji:OpenKanji;
}) {
  const summary=summarize(events),accuracy=summary.accuracy===null?null:Math.round(100*summary.accuracy);
  const lists=[{title:'Learned this session',items:summary.learned},{title:'Worth another look',items:summary.missed}];
  return <><div className="study-card summary-card">
    {!early&&<PartyPopper className="summary-icon"/>}<h1>{events.length?'お疲れ様でした！':"You're all caught up"}</h1>
    {!!events.length&&<><div className="summary-stats">{accuracy!==null&&<div className="accuracy" style={{background:`conic-gradient(var(--good) ${accuracy}%,var(--border) 0)`}}><div><strong>{accuracy}%</strong><small>first try</small></div></div>}<div><div><b>{summary.learned.length}</b> new</div><div><b>{summary.answers}</b> answers</div><div><b>{formatDuration(duration)}</b> studied</div></div></div>
      {summary.answers>0&&<><div className="grade-split">{GRADES.filter(value=>summary.byGrade[value]).map(value=><i key={value} className={gradeTone[value]} style={{flexGrow:summary.byGrade[value]}}/>)}</div>
        <div className="grade-legend">{GRADES.map(value=><span className={gradeTone[value]} key={value}>● {gradeNames[value]} {summary.byGrade[value]}</span>)}</div></>}
      {lists.filter(list=>list.items.length).map(list=><div key={list.title}><h3>{list.title}</h3>{list.items.map(item=><div className="summary-row" key={item.itemId}>
        {item.reading?<Japanese expression={item.title} reading={item.reading} ruby onKanji={onKanji}/>:<span lang="ja">{item.title}</span>}
        {'byEar' in item&&item.byEar&&<Ear size={15}/>}<small>{item.meaning}</small></div>)}</div>)}
      {summary.known>0&&<p className="muted">Plus {summary.known} marked as already known.</p>}</>}
    {!early&&<p className="muted">{next&&(next<=new Date()?'A review is ready now. ':('Next review in '+formatInterval(next)+'. '))}New words unlock again tomorrow.</p>}
  </div><div className="study-actions summary-actions">
    {!early&&more&&<button className="big" onClick={more}>Learn 5 more words</button>}
    <button className="primary big" onClick={home}>Back to home</button>
    {early&&<button className="big" onClick={resume}>Keep studying</button>}
  </div></>;
}
