import {useEffect,useState} from 'react';

export type View='home'|'study'|'browse'|'settings'|'placement';
export type RoutePatch=Record<string,string|number|undefined>;

function readRoute() {
  const [path,query]=location.hash.slice(1).split('?');
  const view:View=path==='/study'?'study':path==='/browse'?'browse':path==='/settings'?'settings':path==='/placement'?'placement':'home';
  return {view,params:new URLSearchParams(query)};
}

export function useRoute() {
  const [route,setRoute]=useState(readRoute);
  useEffect(()=>{
    const sync=()=>setRoute(readRoute());
    window.addEventListener('popstate',sync);
    window.addEventListener('hashchange',sync);
    return ()=>{
      window.removeEventListener('popstate',sync);
      window.removeEventListener('hashchange',sync);
    };
  },[]);
  function go(view:View,patch:RoutePatch={},mode:'push'|'replace'|'close'='push') {
    const {view:active,params}=readRoute();
    const next=view===active?params:new URLSearchParams();
    for (const [key,value] of Object.entries(patch)) {
      if (value===undefined||value==='') next.delete(key);
      else next.set(key,String(value));
    }
    next.sort();
    const hash='#/'+(view==='home'?'':view)+(next.size?'?'+next:'');
    if (hash===location.hash) return;
    if (mode==='close'&&history.state?.kizamiParent===hash) {
      history.back();
      return;
    }
    if (mode==='push') history.pushState({kizamiParent:location.hash||'#/'},'',hash);
    else history.replaceState(history.state,'',hash);
    setRoute(readRoute());
  }
  return {...route,go};
}
