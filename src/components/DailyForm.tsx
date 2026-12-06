import {useState} from 'react';
import {isKana} from 'wanakana';
import {displayForm,normalize} from '../lib/answer';
import type {DailyEntry,Registry} from '../lib/data';

export function DailyForm({registry,onAdd,close}:{registry:Registry;onAdd:(entry:DailyEntry)=>Promise<void>;close:()=>void}) {
  const [query,setQuery]=useState(''),[reading,setReading]=useState(''),[meaning,setMeaning]=useState('');
  const [manual,setManual]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const expression=query.trim(),search=normalize(expression);
  const matches=search?[...registry.words.values()].filter(word=>normalize(displayForm(word.e))===search||normalize(displayForm(word.r))===search).slice(0,8):[];

  async function add(entry:DailyEntry) {
    setBusy(true);setError('');
    try {await onAdd(entry);}
    catch(failure) {setError(String(failure));}
    finally {setBusy(false);}
  }
  function create() {
    const r=reading.trim()||(isKana(expression)?expression:'');
    if (!expression||expression.includes('|')||!isKana(r)||!meaning.trim()) {
      setError('Enter a written form, a kana reading, and a meaning.');
      return;
    }
    const existing=[...registry.words.values()].find(word=>normalize(displayForm(word.e))===search&&normalize(displayForm(word.r))===normalize(r));
    const id=expression+'|'+r;
    void add(existing?{id:existing.id}:{id,word:{id,e:expression,r,m:meaning.trim()}});
  }

  return <form className="daily-form" onSubmit={event=>{event.preventDefault();if(manual&&!busy) create();}}>
    <label>Word<input autoFocus value={query} onChange={event=>{setQuery(event.target.value);setManual(false);setError('');}} placeholder="e.g. 立ち食い" disabled={busy}/></label>
    {!manual&&matches.map(word=><button className="daily-match" type="button" key={word.id} disabled={busy} onClick={()=>void add({id:word.id})}>
      <span lang="ja">{displayForm(word.e)} · {displayForm(word.r)}</span><small>{word.m}</small>
    </button>)}
    {manual&&<>
      <label>Reading<input lang="ja" value={reading} onChange={event=>setReading(event.target.value)} placeholder="たちぐい" disabled={busy}/></label>
      <label>Meaning<input value={meaning} onChange={event=>setMeaning(event.target.value)} placeholder="eating while standing" disabled={busy}/></label>
    </>}
    {error&&<p role="alert">{error}</p>}
    <div className="button-row">
      {manual?<button type="submit" className="primary" disabled={busy}>Save to Daily</button>:expression&&<button type="button" onClick={()=>{setReading(isKana(expression)?expression:'');setManual(true);}} disabled={busy}>Create an entry</button>}
      <button type="button" onClick={close} disabled={busy}>Cancel</button>
    </div>
  </form>;
}
