import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Check,ClipboardCheck} from 'lucide-react';
import {checkReading,displayForm} from '../lib/answer';
import type {Registry,Word} from '../lib/data';
import {applyPlacement,continues,levelSample,recommendLevel,summarizePlacement,type PlacementAnswer} from '../lib/placement';
import {AnswerInput,Audio,Japanese,LevelSelect,Progress,Tag,useKeys} from './Common';

export function Placement({registry,study,reload}:{registry:Registry;study:()=>void;reload:()=>Promise<void>}) {
  const [phase,setPhase]=useState<'intro'|'test'|'results'|'saved'>('intro'),[level,setLevel]=useState(5);
  const [index,setIndex]=useState(0),[words,setWords]=useState<Word[]>([]),[answers,setAnswers]=useState<PlacementAnswer[]>([]);
  const [feedback,setFeedback]=useState<{correct:boolean;typed:string}>(),[selection,setSelection]=useState(5),[queued,setQueued]=useState(0);
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  const word=words[index],levels=summarizePlacement(answers),recommended=recommendLevel(levels);
  function test(next:number) {setLevel(next);setIndex(0);setWords(levelSample(registry,next));setFeedback(undefined);setPhase('test');}
  function start() {setAnswers([]);test(5);}
  function results(all:PlacementAnswer[]) {
    clearTimeout(timer.current);
    setSelection(recommendLevel(summarizePlacement(all)));
    setPhase('results');
  }
  function next(read:boolean,byEar:boolean) {
    if (!word) return;
    const all=[...answers,{word,level,read,byEar}];
    setAnswers(all);
    setFeedback(undefined);
    if (index+1<words.length) {setIndex(index+1);return;}
    const current=summarizePlacement(all).at(-1);
    if (level>1&&current&&continues(current)) test(level-1);
    else results(all);
  }
  function check(typed:string) {
    if (feedback) return;
    const correct=checkReading(typed,word.r)==='correct';
    setFeedback({typed,correct});
    if (correct) timer.current=setTimeout(()=>next(true,false),650);
  }
  useKeys(event=>{
    if (phase!=='test'||feedback?.correct!==false||event.repeat||event.ctrlKey||event.metaKey) return;
    if (['y','Y','1','n','N','2'].includes(event.key)) {event.preventDefault();next(false,['y','Y','1'].includes(event.key));}
  });
  async function save() {
    setSaving(true);setError('');
    try {
      setQueued(await applyPlacement(answers,selection));
      await reload();
      setPhase('saved');
    } catch (failure) {setError(String(failure));}
    finally {setSaving(false);}
  }
  const missed=levels.reduce((sum,row)=>sum+row.tested-row.read,0),ear=levels.reduce((sum,row)=>sum+row.byEar,0);
  return <main className="page narrow"><div className="page-heading"><div><h1>Placement check</h1><p>Find the right level for your reading practice.</p></div></div>
    {phase==='intro'&&<section className="panel placement-intro"><div className="placement-icon"><ClipboardCheck/></div>
      <p>Read 12 random words per level, starting at N5. If you can't read a word, you'll hear it and say whether you know it by ear. The check stops when a level drops below 60%.</p>
      <ul><li>Words you read correctly are marked <b>known</b> and skipped.</li><li>Missed words move to the <b>front of your queue</b>.</li><li>You'll start at the easiest level where you read less than 85%.</li></ul>
      <p className="muted">Takes about 5–10 minutes. Romaji is converted to kana as you type.</p><button className="primary" onClick={start}>Start <ArrowRight size={18}/></button>
    </section>}
    {phase==='test'&&word&&<section className="panel placement-test"><div className="test-head"><Tag>N{level}</Tag><span>Word {index+1} / {words.length}</span><button className="link" onClick={()=>results(feedback?.correct?[...answers,{word,level,read:true,byEar:false}]:answers)}>Stop here</button></div>
      <Progress value={index/words.length} label="Placement progress"/>
      <div className="stage word-stage"><Japanese expression={word.e} reading={word.r} ruby={feedback?.correct===false}/></div>
      {!feedback?<><p className="instruction">Type the reading</p><AnswerInput key={word.id} kana autoFocus placeholder="romaji → かな" onSubmit={check} emptyAction="Check"/><button className="link" onClick={()=>check('')}>Can't read it</button></>:
        feedback.correct?<p className="placement-feedback green"><Check size={18}/> Correct! <span lang="ja">{displayForm(word.r)}</span></p>:
        <><div className="placement-feedback accent">{feedback.typed?<span>Incorrect · You typed {feedback.typed}</span>:<span>The reading is</span>} <span lang="ja">{displayForm(word.r)}</span><Audio text={displayForm(word.r)}/></div>
        <p>{word.m}</p><p><b>Do you know this word when you hear it?</b></p><div className="button-row"><button className="primary" onClick={()=>next(false,true)}>Yes, by ear (Y)</button><button onClick={()=>next(false,false)}>No (N)</button></div></>}
    </section>}
    {phase==='results'&&<section className="panel"><h2>Results</h2>
      <table><thead><tr><th>Level</th><th>Read correctly</th><th>Missed but known by ear</th></tr></thead><tbody>{levels.map(row=><tr key={row.level}><td><Tag>N{row.level}</Tag></td><td><Progress value={row.read/row.tested} label={'N'+row.level+' read correctly'}/>{row.read}/{row.tested} ({Math.round(100*row.read/row.tested)}%)</td><td>{row.byEar}/{row.tested-row.read}</td></tr>)}</tbody></table>
      <p>You knew <b>{ear} of {missed}</b> missed words by ear.{missed>0&&ear/missed>=.5?' Most of your gap is reading, not vocabulary, so use “I know it by ear” for words like these.':''}</p>
      <p>Recommended starting level for new words: <b>N{recommended}</b></p>
      <label className="setting-row">Start new words at <LevelSelect value={selection} onChange={setSelection} recommended={recommended}/></label>
      {error&&<p role="alert">{error}</p>}
      <div className="button-row"><button className="primary" disabled={saving} onClick={()=>void save()}>Save and continue</button><button disabled={saving} onClick={start}>Retake</button></div>
    </section>}
    {phase==='saved'&&<section className="panel"><h2>Done. New words now start at N{selection}.</h2><p>{queued} missed words are first in your queue.</p><button className="primary" onClick={study}>Start learning <ArrowRight size={18}/></button></section>}
  </main>;
}
