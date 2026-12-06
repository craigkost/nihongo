import {useEffect,useRef,useState} from 'react';
export const LEVELS = [5,4,3,2,1];
export function startOfDay(now=new Date()) {
  const date=new Date(now);
  date.setHours(4,0,0,0);
  if (date>now) date.setDate(date.getDate()-1);
  return date;
}
export function tomorrow(now=new Date()) {
  const date=startOfDay(now);
  date.setDate(date.getDate()+1);
  return date;
}
export function shuffle<T>(items:T[]):T[] {
  const result=[...items];
  for (let i=result.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}
export const shuffledFrom=<T,>(items:T[],first:T)=>[first,...shuffle(items.filter(item=>item!==first))];
export function memo<T>(fn:()=>Promise<T>) {
  let value:Promise<T>|undefined;
  return ()=>value ??= fn().catch(error=>{ value=undefined; throw error; });
}
export function useTip(key:string,limit:number) {
  const read=():Record<string,number>=>{
    try { return JSON.parse(localStorage.getItem('kotoba-tips') ?? '{}'); } catch { return {}; }
  };
  const [show]=useState(()=> (read()[key] ?? 0)<limit);
  const counted=useRef(false);
  useEffect(()=>{
    if (!show || counted.current) return;
    counted.current=true;
    const values=read();
    values[key]=(values[key] ?? 0)+1;
    localStorage.setItem('kotoba-tips',JSON.stringify(values));
  },[key,show]);
  return show;
}
export const resetTips=()=>localStorage.removeItem('kotoba-tips');
export const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
