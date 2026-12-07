import {useRef,useState,type ReactNode} from 'react';
import {BookOpen,ClipboardCheck,Download,HardDrive,Info,Moon,Smartphone,Sun,Upload,Volume2} from 'lucide-react';
import {exportBackup,importBackup,resetEverything,type Settings as Preferences} from '../lib/db';
import type {Registry} from '../lib/data';
import {speak,ttsDiagnostics} from '../lib/tts';
import {resetTips} from '../lib/util';
import {LevelSelect} from './Common';

export function Settings({value,update,reload,placement,registry}:{
  registry:Registry;value:Preferences;update:(patch:Partial<Preferences>)=>void;reload:()=>Promise<void>;placement:()=>void;
}) {
  const [tips,setTips]=useState(false),[message,setMessage]=useState(''),[audio,setAudio]=useState(''),[working,setWorking]=useState(false);
  const file=useRef<HTMLInputElement>(null);
  const diagnostics=audio?ttsDiagnostics():undefined;
  const themes=[{id:'system',label:'Auto',icon:Smartphone},{id:'light',label:'Light',icon:Sun},{id:'dark',label:'Dark',icon:Moon}] as const;
  async function action(task:()=>Promise<void>,failure='') {
    setWorking(true);
    setMessage('');
    try {await task();} catch (error) {setMessage(failure+String(error instanceof Error?error.message:error));}
    finally {setWorking(false);}
  }
  async function download() {
    const backup=await exportBackup();
    const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
    const link=document.createElement('a');
    const date=new Date();
    const stamp=[date.getFullYear(),date.getMonth()+1,date.getDate()].map(part=>String(part).padStart(2,'0')).join('-');
    link.href=url;link.download='kizami-backup-'+stamp+'.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function count(key:'newWordsPerDay'|'newGrammarPerDay',max:number) {
    return <input type="number" min={0} max={max} value={value[key]} onChange={event=>update({[key]:Math.floor(Math.max(0,Math.min(max,+event.target.value)))})}/>;
  }
  return <main className="page narrow">
    <div className="panel settings">
      <Section icon={<Sun size={18}/>} title="Appearance"><div className="segmented theme-options">{themes.map(({id,label,icon:Icon})=><button key={id} aria-pressed={value.theme===id} onClick={()=>update({theme:id})}><Icon size={17}/>{label}</button>)}</div><p className="muted">Auto follows your phone's light/dark setting.</p></Section>
      <Section icon={<BookOpen size={18}/>} title="Study">
        <label className="setting-row">New words per day {count('newWordsPerDay',100)}</label>
        <label className="setting-row">New grammar points per day {count('newGrammarPerDay',20)}</label>
        <label className="checkbox"><input type="checkbox" checked={value.includeJlpt} onChange={event=>update({includeJlpt:event.target.checked})}/> Include JLPT words (turn off to study only your own decks)</label>
        <label className="setting-row">JLPT words start at <LevelSelect value={value.vocabLevel} onChange={vocabLevel=>update({vocabLevel})}/></label>
        <label className="setting-row">Grammar up to <LevelSelect value={value.grammarLevel} onChange={grammarLevel=>update({grammarLevel})}/></label>
        <label className="setting-row">Target retention <select value={value.retention} onChange={event=>update({retention:+event.target.value})}>{[.8,.85,.9,.95].map(rate=><option value={rate} key={rate}>{rate*100}%</option>)}</select></label>
        <p className="muted">Higher retention means you forget less but get more reviews. 90% is a good balance.</p>
        <label className="checkbox"><input type="checkbox" checked={value.silentModeReminder} onChange={event=>update({silentModeReminder:event.target.checked})}/> Remind me about the iPhone silent switch when audio plays</label>
        <label className="checkbox"><input type="checkbox" checked={!value.excludeKanaOnlyWords} onChange={event=>update({excludeKanaOnlyWords:!event.target.checked})}/> Include kana-only words</label>
        <label className="checkbox"><input type="checkbox" checked={value.includeWritingReviews} onChange={event=>update({includeWritingReviews:event.target.checked})}/> Include definition-first writing reviews</label>
        <button disabled={tips} onClick={()=>{resetTips();setTips(true);}}>{tips?'Tips will show again':'Show tips again'}</button>
        <p className="muted">Explanations shown during your first few lessons</p>
      </Section>
      <Section icon={<Volume2 size={18}/>} title="Audio"><button onClick={()=>speak('こんにちは。音声のテストです。聞こえますか？',setAudio)}><Volume2 size={17}/> Test audio</button>
        {diagnostics&&<div className="diagnostics"><div>Speech supported: {diagnostics.supported?'yes':'NO'}</div><div>Japanese voices: {diagnostics.voices.map(voice=>voice.name).join(', ')||'NONE FOUND'}</div><div>Voice in use: {diagnostics.voice?.name??'Browser default'}</div><strong role="status">{audio}</strong></div>}
        <p className="muted">No sound? On iPhone, flip the silent switch off: it mutes web speech even with the volume up. No Japanese voice listed? On iPhone go to Settings → Accessibility → Spoken Content → Voices → Japanese; on Android install Japanese under Settings → Text-to-speech.</p>
      </Section>
      <Section icon={<ClipboardCheck size={18}/>} title="Placement"><button onClick={placement}>Retake placement check</button></Section>
      <Section icon={<HardDrive size={18}/>} title="Backup">
        <p className="muted">Your progress is saved in this browser only. Export a backup to move it to another device.</p>
        <div className="button-row"><button disabled={working} onClick={()=>void action(download)}><Download size={17}/> Export backup</button><button disabled={working} onClick={()=>file.current?.click()}><Upload size={17}/> Import backup</button></div>
        <input hidden type="file" accept="application/json,.json" ref={file} onChange={event=>{
          const selected=event.target.files?.[0];event.target.value='';
          if (!selected||!confirm('Importing replaces all current progress. Continue?')) return;
          void action(async()=>{await importBackup(JSON.parse(await selected.text()));await reload();setMessage('Backup imported.');},'Import failed: ');
        }}/>
        <button className="danger" disabled={working} onClick={()=>{
          if (confirm('Delete ALL progress? This cannot be undone. Export a backup first if unsure.')) void action(async()=>{
            await resetEverything();await reload();setMessage('All progress deleted.');
          });
        }}>Reset everything</button>
        {message&&<p role="status">{message}</p>}
      </Section>
      <Section icon={<Info size={18}/>} title="About & credits">
        <p className="muted">Review scheduling uses <a href="https://github.com/open-spaced-repetition/ts-fsrs">FSRS (ts-fsrs)</a>. Vocabulary comes from <a href="https://github.com/jamsinclair/open-anki-jlpt-decks">open-anki-jlpt-decks (MIT)</a>, based on Jonathan Waller’s JLPT lists. JLPT level assignments are community estimates.</p>
        <p className="muted">Stroke paths adapted from <a href="https://kanjivg.tagaini.net/">KanjiVG</a> by Ulrich Apel and contributors. <a href={import.meta.env.BASE_URL+'kanji/LICENSE.txt'}>CC BY-SA 3.0</a></p>
        <p className="muted">Readings and meanings adapted from the Electronic Dictionary Research and Development Group’s <a href="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project">KANJIDIC2</a>. <a href={import.meta.env.BASE_URL+'data/kanjidic-LICENSE.txt'}>CC BY-SA 4.0 and source notices</a></p>
        <p className="muted">Example sentences from <a href="https://tatoeba.org/en/downloads">Tatoeba</a> are licensed under <a href="https://creativecommons.org/licenses/by/2.0/fr/">CC BY 2.0 FR</a>. Some examples are adapted.</p>
        <details>
          <summary>Tatoeba sentence credits</summary>
          <TatoebaCredits registry={registry}/>
        </details>
      </Section>
    </div>
  </main>;
}
function TatoebaCredits({registry}:{registry:Registry}) {
  const [query,setQuery]=useState(''),[limit,setLimit]=useState(20);
  const search=query.trim().toLowerCase();
  const matches=search?Array.from(registry.examples).filter(([id,{jp,en,source}])=>
    source&&Number.isSafeInteger(source.jpId)&&Number.isSafeInteger(source.enId)&&
    [registry.words.get(id)?.e??'',registry.words.get(id)?.r??'',jp,en].some(text=>text.toLowerCase().includes(search))):[];
  return <div className="sentence-credits">
    <label className="search">Search by word or sentence
      <input value={query} onChange={event=>{setQuery(event.target.value);setLimit(20);}}/>
    </label>
    {search&&!matches.length&&<p className="muted">No matching Tatoeba examples.</p>}
    {matches.length>0&&<ul>{matches.slice(0,limit).map(([id,{jp,en,source}])=>source&&<li key={id}>
      <div lang="ja">{jp}</div>
      <div className="muted">{en}</div>
      <small>{source.adapted?'Adapted · ':''}<a href={`https://tatoeba.org/en/sentences/show/${source.jpId}`}>JP{source.jpAuthor?' by '+source.jpAuthor:''}</a>
        {' · '}<a href={`https://tatoeba.org/en/sentences/show/${source.enId}`}>EN{source.enAuthor?' by '+source.enAuthor:''}</a></small>
    </li>)}</ul>}
    {matches.length>limit&&<button onClick={()=>setLimit(value=>value+20)}>Show more credits</button>}
  </div>;
}
function Section({title,icon,children}:{title:string;icon:ReactNode;children:ReactNode}) {
  return <section><div className="section-title"><span className="section-icon accent">{icon}</span><h2>{title}</h2></div>{children}</section>;
}
