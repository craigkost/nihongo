import type {GrammarPoint} from '../lib/data';

type Entry=[key:string,pattern:string,meaning:string,notes:string,jp1:string,en1:string,jp2:string,en2:string];
export function level(n:number,entries:Entry[]):GrammarPoint[] {
  return entries.map(([key,pattern,meaning,notes,jp1,en1,jp2,en2])=>({
    id:`n${n}-${key}`,level:n,pattern,meaning,notes,examples:[{jp:jp1,en:en1},{jp:jp2,en:en2}],
  }));
}
