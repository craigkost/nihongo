import {ArrowRight,BookOpen,BookText,ChevronDown,ClipboardCheck,Flame,Layers3,PartyPopper,Play,RotateCcw,Sparkles} from 'lucide-react';
import type {Registry} from '../lib/data';
import type {Item,PlacementResult,ReviewLogRow,Settings,StoredCard} from '../lib/db';
import {deckProgress} from '../lib/queue';
import {formatInterval} from '../lib/srs';
import {startOfDay} from '../lib/util';
export interface DashboardData {items:Map<string,Item>;cards:StoredCard[];logs:ReviewLogRow[];placement?:PlacementResult}
export function Home({registry,data,settings,study,placement,dismiss,browse}:{
  registry:Registry;data:DashboardData;settings:Settings;study:()=>void;placement:()=>void;dismiss:()=>void;browse:()=>void;
}) {
  const now=new Date(), boundary=+startOfDay(now);
  const today=data.logs.filter(log=>log.at>=boundary);
  const evaluated=today.filter(log=>log.result!=='skipped');
  const days=new Set(data.logs.map(log=>+startOfDay(new Date(log.at))));
  const day=new Date(boundary);
  if (!days.has(+day)) day.setDate(day.getDate()-1);
  let streak=0;
  while (streak<400&&days.has(+day)) {streak++;day.setDate(day.getDate()-1);}
  const due=data.cards.filter(card=>card.due<=now).length;
  const introduced=[...data.items.values()].filter(item=>(item.introducedAt??0)>=boundary);
  const words=Math.max(0,settings.newWordsPerDay-introduced.filter(item=>item.type==='word').length);
  const grammar=Math.max(0,settings.newGrammarPerDay-introduced.filter(item=>item.type==='grammar').length);
  const dueText=data.cards.length?'Next review in '+formatInterval(data.cards[0].due)+'. ':'';
  const progress=deckProgress(registry,data.items,settings);
  const counters=[
    {label:'to review',value:due,icon:RotateCcw,tone:'blue'},
    {label:'new words',value:words,icon:Sparkles,tone:'purple'},
    {label:'new grammar',value:grammar,icon:BookText,tone:'green'},
  ];
  const sections=[
    {title:'My decks',rows:progress.custom,icon:Layers3,note:''},
    {title:'JLPT vocabulary',rows:progress.words,icon:BookOpen,note:settings.includeJlpt?`New words from N${settings.vocabLevel}`:'Paused'},
    {title:'Grammar',rows:progress.grammar,icon:BookText,note:settings.grammarLevel===5?'New points from N5':`New points from N5 to N${settings.grammarLevel}`},
  ];
  return <main className="page dashboard">
    <div className="page-heading"><div><h1>Dashboard</h1><p>Your Japanese reading and writing practice.</p></div><span className="page-date">{now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</span></div>
    {!settings.placementDone&&<section className="placement-banner">
      <div className="placement-icon"><ClipboardCheck size={23}/></div>
      <div className="placement-copy"><h2>Start with a placement check</h2><p>A few minutes of reading tests finds the right JLPT level, so you don't have to drill words you can already read.</p></div>
      <div className="placement-actions"><button className="link" onClick={dismiss}>Not now</button><button className="outline-accent" onClick={placement}>Take placement check <ArrowRight size={16}/></button></div>
    </section>}
    <div className="dashboard-grid">
      <section className="panel today">
        <div className="section-title"><span className="section-icon accent"><Sparkles size={18}/></span><h2>{due+words+grammar?'Today':'All done for today'}</h2></div>
        {due+words+grammar>0?<div className="today-counters">{counters.map(({label,value,icon:Icon,tone})=><div key={label}><span className={'counter-icon '+tone}><Icon size={19}/></span><strong>{value}</strong><span>{label}</span></div>)}</div>:<div className="caught-up"><PartyPopper/><p>{dueText}New words unlock again tomorrow.</p></div>}
        <button className={'big '+(due+words+grammar?'primary':'')} onClick={study}>{due+words+grammar?<><Play size={16} fill="currentColor" aria-hidden="true"/> Start studying</>:'Study anyway'}</button>
        <p className="today-meta">{streak>0&&<><Flame size={14}/> {streak}-day streak · </>}{today.length} reviews today{evaluated.length>0&&` · ${Math.round(100*evaluated.filter(log=>log.rating>1).length/evaluated.length)}% correct`}</p>
        <details><summary>How studying works <ChevronDown size={16}/></summary><ol><li><b>Reviews first.</b> Words you've learned come back just before you'd forget them.</li><li><b>Then a short lesson.</b> Up to 5 new words or grammar points, then you're quizzed on them right away.</li><li><b>Repeat daily.</b> {settings.newWordsPerDay} new words a day by default (change in Settings). A few minutes every day beats one long session.</li></ol><p>Grade yourself honestly: <b>Again</b> if you got it wrong, <b>Good</b> if you got it right. The app picks the default for you.</p></details>
      </section>
      <section className="panel progress-panel"><div className="section-title"><span className="section-icon green"><Layers3 size={18}/></span><h2>Your progress</h2><button className="link inline-action" onClick={browse}>Browse <ArrowRight size={15}/></button></div>
        {sections.filter(section=>section.rows.length).map(({title,rows,note,icon:Icon})=><div className="progress-group" key={title}>
          <div className="group-heading"><h3><Icon size={15}/>{title}</h3><small>{note}</small></div>
          {rows.map(row=><div className={'progress-row'+(row.active?'':' dim')} key={row.id}><span>{row.label}</span><div className="stacked" aria-label={`${row.known} known, ${row.learning} in reviews`}><i style={{width:(row.total?100*row.known/row.total:0)+'%'}}/><i style={{width:(row.total?100*row.learning/row.total:0)+'%'}}/></div><small>{row.known+row.learning}/{row.total}</small></div>)}
        </div>)}
        <div className="legend"><span><i/> known (skipped)</span><span><i/> in reviews</span></div>
      </section>
    </div>
    {data.placement&&<section className="panel placement-result"><h2>Placement check ({new Date(data.placement.at).toLocaleDateString()})</h2><p>{data.placement.levels.map(level=>`N${level.level}: ${Math.round(100*level.read/level.tested)}% read`).join(' · ')}</p><button onClick={placement}>Retake</button></section>}
  </main>;
}
