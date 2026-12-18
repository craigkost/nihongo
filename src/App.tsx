import {liveQuery} from "dexie";
import {useEffect,useMemo,useRef,useState} from 'react';
import {BookOpen,House,Library,Settings as Gear} from 'lucide-react';
import {loadRegistry,withDailyEntries,type DailyEntry,type Registry} from './lib/data';
import {db,getSettings,saveSettings,type Settings as Preferences} from './lib/db';
import {itemsById} from './lib/queue';
import {configureScheduler} from './lib/srs';
import {applyTheme} from './lib/theme';
import {isIOS,onSpeak,unlockSpeech} from './lib/tts';
import {Browse} from './components/Browse';
import {Home,type DashboardData} from './components/Home';
import {Placement} from './components/Placement';
import {Settings} from './components/Settings';
import {Study} from './components/Study';
import {Stroke} from './components/Stroke';
import {useRoute,type View,type RoutePatch} from './lib/routes';
import {displayForm,hasKanji} from './lib/answer';
import {DrawKanji} from './components/DrawKanji';
import type {KanjiTarget} from './components/Common';

const nav=[{id:'home',label:'Home',icon:House},{id:'study',label:'Study',icon:BookOpen},{id:'browse',label:'Browse',icon:Library},{id:'settings',label:'Settings',icon:Gear}] as const;
export function App() {
  const [settings,setSettings]=useState<Preferences>(),[baseRegistry,setRegistry]=useState<Registry>();
  const {view,params,go}=useRoute();
  const [daily,setDaily]=useState<DailyEntry[]>([]),[studyWord,setStudyWord]=useState<string>();
  const registry=useMemo(()=>baseRegistry&&withDailyEntries(baseRegistry,daily),[baseRegistry,daily]);
  const [data,setData]=useState<DashboardData>({items:new Map(),cards:[],logs:[]});
  const [error,setError]=useState(''),[retry,setRetry]=useState(0),[silent,setSilent]=useState(false);
  const current=useRef<Preferences|undefined>(undefined),reminded=useRef(false);
  function apply(value:Preferences) {current.current=value;configureScheduler(value.retention);setSettings(value);}
  async function reload() {apply(await getSettings());}
  function update(patch:Partial<Preferences>) {
    if (!current.current) return;
    const value={...current.current,...patch};
    apply(value);
    void saveSettings(value).catch(error=>setError(String(error)));
  }
  function navigate(next:View) {
    if (next!=='study') setStudyWord(undefined);
    if (next==='study'&&view!=='study') reminded.current=false;
    const clear=next===view?Object.fromEntries([...params.keys()].map(key=>[key,undefined])):{};
    go(next,next==='browse'?{...clear,deck:settings?.customDecks[0]??'jlpt-n'+(settings?.vocabLevel??5)}:clear);
    window.scrollTo(0,0);
  }
  useEffect(()=>{
    let active=true;
    void Promise.all([getSettings(),loadRegistry()]).then(([preferences,words])=>{
      if (active) {apply(preferences);setRegistry(words);setError('');}
    }).catch(error=>{if(active) setError(String(error));});
    return ()=>{active=false;};
  },[retry]);
  useEffect(()=>{
    let live=true;
    const subscription=liveQuery(()=>Promise.all([db.items.toArray(),db.cards.orderBy('due').toArray(),db.logs.toArray(),db.meta.get('placement')]))
      .subscribe({next:([items,cards,logs,placement])=>{if (live) setData({items:itemsById(items),cards,logs,placement:placement?.id==='placement'?placement.value:undefined});},
        error:error=>{if (live) setError(String(error));}});
    return ()=>{live=false;subscription.unsubscribe();};
  },[]);
  useEffect(()=>{
    const subscription=liveQuery(()=>db.meta.get('daily')).subscribe({
      next:row=>setDaily(row?.id==='daily'?row.value:[]),
      error:error=>setError(String(error)),
    });
    return ()=>subscription.unsubscribe();
  },[]);
  useEffect(()=>settings?applyTheme(settings.theme):undefined,[settings?.theme]);
  useEffect(unlockSpeech,[]);
  useEffect(()=>onSpeak(()=>{
    if (!current.current?.silentModeReminder||reminded.current||!isIOS()) return;
    reminded.current=true;setSilent(true);
  }),[]);
  useEffect(()=>{
    if (!silent) return;
    const timer=setTimeout(()=>setSilent(false),8000);
    return ()=>clearTimeout(timer);
  },[silent]);
  if (!settings||!registry) return <div className="loading">{error?<><p role="alert">{error}</p><button onClick={()=>{setError('');setRetry(value=>value+1);}}>Try again</button></>:'読み込み中…'}</div>;
  const practice=params.get('practice');
  const expression=params.get('text')??'';
  const index=Number(params.get('at')??0);
  const chars=[...expression];
  const selected=hasKanji(chars[index]??'')?index:chars.findIndex(hasKanji);
  const target=selected>=0?{expression,reading:params.get('reading')??'',index:selected}:undefined;
  function patchRoute(patch:RoutePatch,mode?:'push'|'replace'|'close') {go(view,patch,mode);}
  function openPractice(target:KanjiTarget,kind:'stroke'|'draw'='stroke') {
    patchRoute({practice:kind,text:target.expression,reading:target.reading,at:target.index||undefined});
  }
  function closePractice() {patchRoute({practice:undefined,text:undefined,reading:undefined,at:undefined,panel:undefined,drawAt:undefined,drawText:undefined,detail:undefined},'close');}
  return <div className={'app'+(view==='study'?' immersive':'')}>
    {view!=='study'&&<header className="app-header"><div className="header-inner">
      <button className="brand" onClick={()=>navigate('home')} aria-label="Kizami home"><span className="brand-icon"><BookOpen size={22}/></span></button>
      <nav aria-label="Main navigation">{nav.map(({id,label,icon:Icon})=><button key={id} aria-current={view===id?'page':undefined} onClick={()=>navigate(id)}><Icon size={18}/><span>{label}</span></button>)}</nav>
    </div></header>}
    {error&&<div className="app-error" role="alert">{error}<button className="link" onClick={()=>setError('')}>Dismiss</button></div>}
    {view==='home'&&<Home registry={registry} data={data} settings={settings} study={()=>navigate('study')} placement={()=>navigate('placement')} dismiss={()=>update({placementDone:true})} browse={()=>navigate('browse')}/>}
    {view==='study'&&<Study registry={registry} settings={settings} update={update} home={()=>navigate('home')} onKanji={openPractice} firstWord={studyWord}/>}
    {view==='browse'&&<Browse params={params} patchRoute={patchRoute} openKanjiDraw={target=>openPractice(target,'draw')} openDraw={word=>openPractice({expression:displayForm(word.e),reading:displayForm(word.r),index:0},'draw')} registry={registry} settings={settings} data={data} update={update} onKanji={openPractice} studyWord={id=>{setStudyWord(id);navigate('study');}}/>}
    {view==='settings'&&<Settings registry={registry} value={settings} update={update} reload={reload} placement={()=>navigate('placement')}/>}
    {view==='placement'&&<Placement registry={registry} study={()=>navigate('study')} reload={reload}/>}
    {practice==='stroke'&&target&&<Stroke key={expression} target={target} registry={registry} close={closePractice}
      onSelect={index=>patchRoute({at:index||undefined},'replace')} params={params} patchRoute={patchRoute}/>}
    {practice==='draw'&&target&&<DrawKanji key={expression} target={target} returnLabel={(params.has('kanji')||params.has('wordKanji'))?'Back to kanji details':undefined} close={closePractice} onSelect={index=>patchRoute({at:index||undefined},'replace')}/>}
    {silent&&<div className="toast" role="status"><p><strong>No sound?</strong> Check your iPhone isn't in <strong>Silent Mode</strong>. The silent switch mutes the app's audio even when the volume is up.</p>
      <button onClick={()=>setSilent(false)}>Got it</button><button onClick={()=>{setSilent(false);update({silentModeReminder:false});}}>Don't show again</button></div>}
  </div>;
}
