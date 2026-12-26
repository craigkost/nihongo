import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Check,Share2,Volume2} from 'lucide-react';
import {bind,unbind} from 'wanakana';
import {displayForm,hasKanji} from '../lib/answer';
import {furigana} from '../lib/furigana';
import {findHighlight} from '../lib/highlight';
import {speak} from '../lib/tts';
import type {Example,GrammarPoint,Word} from '../lib/data';
import {LEVELS} from '../lib/util';

export const isControl=(target:EventTarget|null)=>target instanceof Element&&!!target.closest('button,a,input,select,textarea,label');
export function useKeys(handler:(event:KeyboardEvent)=>void) {
  useEffect(()=>{
    document.addEventListener('keydown',handler);
    return ()=>document.removeEventListener('keydown',handler);
  },[handler]);
}
let scrollLocks=0;
let originalOverflow='';
export function useScrollLock() {
  useEffect(()=>{
    if (scrollLocks++===0) {originalOverflow=document.body.style.overflow;document.body.style.overflow='hidden';}
    return ()=>{if (--scrollLocks===0) document.body.style.overflow=originalOverflow;};
  },[]);
}
export function Audio({text,small=false}:{text:string;small?:boolean}) {
  const [playing,setPlaying]=useState(false);
  return <button className={'round audio'+(small?' small':'')+(playing?' playing':'')} type="button" aria-label={'Play audio for '+text}
    onClick={event=>{event.stopPropagation();speak(text,status=>setPlaying(status==='Speaking now…'));}}><Volume2 size={small?16:19}/></button>;
}
export function Progress({value,label='Progress'}:{value:number;label?:string}) {
  return <div className="progress" role="progressbar" aria-label={label} aria-valuenow={Math.round(value*100)}><span style={{width:100*value+'%'}}/></div>;
}
export function Tag({children,tone='accent'}:{children:ReactNode;tone?:string}) {
  return <span className={'tag '+tone}>{children}</span>;
}
export function LevelSelect({value,onChange,recommended}:{value:number;onChange:(level:number)=>void;recommended?:number}) {
  return <select value={value} onChange={event=>onChange(+event.target.value)}>{LEVELS.map(level=><option key={level} value={level}>N{level}{level===recommended?' (recommended)':''}</option>)}</select>;
}
export function AnswerInput({kana,autoFocus,placeholder,onSubmit,action='Check',emptyAction='Show'}:{
  kana:boolean;autoFocus:boolean;placeholder:string;onSubmit:(value:string)=>void;action?:string;emptyAction?:string;
}) {
  const input=useRef<HTMLInputElement>(null), composing=useRef(false);
  const [empty,setEmpty]=useState(true);
  useEffect(()=>{
    const element=input.current;
    if (!element) return;
    if (kana) bind(element,{IMEMode:true});
    if (autoFocus) element.focus({preventScroll:true});
    return ()=>{if (kana) unbind(element);};
  },[kana,autoFocus]);
  return <form className="input-row" onSubmit={event=>{
    event.preventDefault();
    if (!composing.current) onSubmit(input.current?.value ?? '');
  }}>
    <input ref={input} aria-label={placeholder} placeholder={placeholder} autoCapitalize="off" autoComplete="off" spellCheck={false}
      onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;setEmpty(!input.current?.value.trim());}}
      onInput={()=>setEmpty(!input.current?.value.trim())}
      onKeyDown={event=>{if (event.key==='Enter'&&(event.nativeEvent.isComposing||event.keyCode===229)) event.preventDefault();}}/>
    <button className="primary">{empty?emptyAction:action}</button>
  </form>;
}
export interface KanjiTarget {expression:string;reading:string;index:number}
export function KanjiPicker({target,index,onSelect}:{target:KanjiTarget;index:number;onSelect:(index:number)=>void}) {
  const characters=[...target.expression];
  const canSelect=characters.filter(hasKanji).length>1;
  return <div className="kanji-picker">
    <div className="kanji-picker-word" lang="ja">{characters.map((char,at)=>
      canSelect&&hasKanji(char)
        ? <button key={at} className="inline-kanji" aria-pressed={at===index} onClick={()=>onSelect(at)}>{char}</button>
        : <span key={at} className={at===index?'selected':undefined}>{char}</span>
    )}</div>
    {target.reading&&<small lang="ja">{target.reading}</small>}
  </div>;
}
export type OpenKanji=(target:KanjiTarget)=>void;
export function Japanese({expression,reading='',onKanji,ruby=false,kanjiLabel='Stroke order for'}:{expression:string;reading?:string;onKanji?:OpenKanji;ruby?:boolean;kanjiLabel?:string}) {
  const display=displayForm(expression);
  let index=0;
  const runs=ruby?furigana(expression,reading):[{text:display,rt:undefined}];
  return <span lang="ja">{runs.map(({text,rt},run)=>{
    const content=[...text].map(ch=>{
      const at=index++;
      return onKanji&&hasKanji(ch)?<button className="inline-kanji" type="button" key={at} aria-label={kanjiLabel+' '+ch}
        onClick={event=>{event.stopPropagation();onKanji({expression:display,reading:displayForm(reading),index:at});}}>{ch}</button>:ch;
    });
    return rt?<ruby key={run}>{content}<rt>{rt}</rt></ruby>:<span key={run}>{content}</span>;
  })}</span>;
}
export function ExampleBox({example,word}:{example:Example;word?:Word}) {
  const index=example.match?example.jp.indexOf(example.match):-1;
  const highlight=index>=0&&example.match?[index,index+example.match.length] as const:word?findHighlight(example.jp,word.e,word.r):null;
  return <div className="example">
    <div className="example-line"><span lang="ja">{highlight?<>{example.jp.slice(0,highlight[0])}<strong>{example.jp.slice(...highlight)}</strong>{example.jp.slice(highlight[1])}</>:example.jp}</span><Audio text={example.jp} small/></div>
    <small>{example.en}</small>
  </div>;
}
type LearningItem=Word|GrammarPoint|{character:string;meanings?:string[]};

function learningPrompt(item:LearningItem) {
  if ('character' in item) {
    const meaning=item.meanings?.length?' with meaning “'+item.meanings.join(', ')+'”':'';
    return `Help me learn the kanji “${item.character}”${meaning}. Explain its common readings and show me how they work in words and example sentences. Walk me through each example.`;
  }
  const grammar='pattern' in item;
  const subject=grammar?item.pattern+' - '+item.meaning:displayForm(item.e);
  const label=grammar?'definition':'meaning';
  const detail=grammar?item.notes:item.m;
  return `help me learn how to use “${subject}” with ${label} “${detail}”. Provide me some example sentences and walk me through them.`;
}

export function LearnWithChatGPT({item}:{item:LearningItem}) {
  const prompt=learningPrompt(item);
  return <button type="button" className="pill learn-chat" aria-label="Learn with ChatGPT" title="Learn with ChatGPT (opens in a new tab)" onClick={()=>window.open('https://chatgpt.com/?q='+encodeURIComponent(prompt),'_blank','noopener,noreferrer')}>
    Learn with <span aria-hidden="true"/>
  </button>;
}

export function WordAnswer({word,example,compact=false}:{word:Word;example?:Example;compact?:boolean}) {
  const e=displayForm(word.e),r=displayForm(word.r);
  return <div className={'word-answer'+(compact?' compact':'')}>
    <div className="reading"><span lang="ja">{e===r?'':r}</span><Audio text={r||e} small={compact}/></div>
    {!compact&&<div className="divider"/>}
    <div className="meaning">{word.m.split(/(\([^()]+\))/).map((part,index)=>part.startsWith('(')?<small key={index}>{part}</small>:part)}</div>
    {example&&<ExampleBox example={example} word={word}/>}
    <LearnWithChatGPT item={word}/>
  </div>;
}

export function ShareLink() {
  const [copied,setCopied]=useState(false);
  async function share() {
    const url=location.href;
    try {
      if (navigator.share) await navigator.share({url});
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch (error) {
      if (!(error instanceof DOMException&&error.name==='AbortError')) window.prompt('Copy this link',url);
    }
  }
  return <button className="round" aria-label={copied?'Link copied':'Share link'} title={copied?'Link copied':'Share link'}
    onBlur={()=>setCopied(false)} onClick={()=>void share()}>{copied?<Check size={16}/>:<Share2 size={16}/>}</button>;
}
