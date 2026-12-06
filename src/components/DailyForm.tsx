import {useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {isKana} from 'wanakana';
import {displayForm,normalize} from '../lib/answer';
import type {DailyEntry,Example,Registry,Word} from '../lib/data';
import {useScrollLock} from './Common';

export function DailyForm({registry,onAdd,close,editing,onDelete}:{registry:Registry;onAdd:(entry:DailyEntry)=>Promise<void>;close:()=>void;editing?:{word:Word;example?:Example};onDelete?:{label:string;run:()=>Promise<void>}}) {
  const [query,setQuery]=useState(editing?.word.e??''),[reading,setReading]=useState(editing?.word.r??''),[meaning,setMeaning]=useState(editing?.word.m??'');
  const [sentence,setSentence]=useState(editing?.example?.jp??''),[translation,setTranslation]=useState(editing?.example?.en??'');
  const [manual,setManual]=useState(!!editing),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const expression=query.trim(),search=normalize(expression);
  const matches=search?[...registry.words.values()].filter(word=>normalize(displayForm(word.e))===search||normalize(displayForm(word.r))===search).slice(0,8):[];

  async function perform(action:()=>Promise<void>) {
    setBusy(true);setError('');
    try {await action();}
    catch(failure) {setError(String(failure));}
    finally {setBusy(false);}
  }
  const add=(entry:DailyEntry)=>perform(()=>onAdd(entry));
  function create() {
    const r=reading.trim()||(isKana(expression)?expression:'');
    if (!expression||expression.includes('|')||(!isKana(r)&&r!==editing?.word.r)||!meaning.trim()) {
      setError('Enter a written form, a kana reading, and a meaning.');
      return;
    }
    if (!!sentence.trim()!==!!translation.trim()) {
      setError('Enter both the example sentence and its translation, or leave both blank.');
      return;
    }
    const existing=[...registry.words.values()].find(word=>word.id!==editing?.word.id&&normalize(displayForm(word.e))===search&&normalize(displayForm(word.r))===normalize(r));
    if (editing&&existing) {
      setError('A different entry already uses this written form and reading.');
      return;
    }
    const id=editing?.word.id??expression+'|'+r;
    const prior=editing?.example;
    const jp=sentence.trim(),en=translation.trim();
    const example:Example|null=jp?{jp,en}:null;
    if (example&&prior?.source) {
      const sameJapanese=jp===prior.jp;
      if (sameJapanese) example.match=prior.match;
      example.source={...prior.source,adapted:prior.source.adapted||!sameJapanese||en!==prior.en};
    }
    void add(existing?{id:existing.id}:{id,word:{id,e:expression,r,m:meaning.trim()},example});
  }

  const form=<form aria-label={editing?'Edit Daily word':'Add Daily word'} className="daily-form" onSubmit={event=>{event.preventDefault();if(manual&&!busy) create();}}>
    <label>Word<input autoFocus={!editing} value={query} onChange={event=>{setQuery(event.target.value);if(!editing) setManual(false);setError('');}} placeholder="e.g. 立ち食い" disabled={busy}/></label>
    {!manual&&matches.map(word=><button className="daily-match" type="button" key={word.id} disabled={busy} onClick={()=>void add({id:word.id})}>
      <span lang="ja">{displayForm(word.e)} · {displayForm(word.r)}</span><small>{word.m}</small>
    </button>)}
    {manual&&<>
      <label>Reading<input lang="ja" value={reading} onChange={event=>setReading(event.target.value)} placeholder="たちぐい" disabled={busy}/></label>
      <label>Meaning<input value={meaning} onChange={event=>setMeaning(event.target.value)} placeholder="eating while standing" disabled={busy}/></label>
      <label>Example sentence (optional)<input lang="ja" value={sentence} onChange={event=>setSentence(event.target.value)} disabled={busy}/></label>
      <label>English translation (optional)<input value={translation} onChange={event=>setTranslation(event.target.value)} disabled={busy}/></label>
    </>}
    {error&&<p role="alert">{error}</p>}
    <div className="button-row">
      {manual?<button type="submit" className="primary" disabled={busy}>{editing?'Save changes':'Save to Daily'}</button>:expression&&<button type="button" onClick={()=>{setReading(isKana(expression)?expression:'');setManual(true);}} disabled={busy}>Create an entry</button>}
      <button type="button" onClick={close} disabled={busy}>Cancel</button>
      {onDelete&&<button className="danger" type="button" onClick={()=>void perform(onDelete.run)} disabled={busy}>{onDelete.label}</button>}
    </div>
  </form>;
  return editing?<DailyEditDialog word={displayForm(editing.word.e)} close={close} busy={busy}>{form}</DailyEditDialog>:form;
}

function DailyEditDialog({word,close,busy,children}:{word:string;close:()=>void;busy:boolean;children:ReactNode}) {
  const dialog=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null);
  const titleId=useId();
  useScrollLock();
  useLayoutEffect(()=>{
    const modal=dialog.current;
    if (!modal) return;
    heading.current?.setAttribute('autofocus','');
    modal.showModal();
    return ()=>{modal.close();};
  },[]);
  return <dialog ref={dialog} className="daily-edit-dialog" aria-labelledby={titleId} onCancel={event=>{
    event.preventDefault();
    if (!busy) close();
  }}>
    <h2 id={titleId} ref={heading} tabIndex={-1}>Edit <span lang="ja">{word}</span></h2>
    {children}
  </dialog>;
}
