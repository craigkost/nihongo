import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
const root = process.argv[2] ?? '../work/kotoba-sources/kanjivg-master';
mkdirSync('public/kanji',{recursive:true});
let total = 0;
for (const file of readdirSync(join(root,'kanji'))) {
  if (!/^[0-9a-f]{5}\.svg$/.test(file)) continue;
  const cp = Number.parseInt(file,16);
  if (!((cp>=0x3400&&cp<=0x4dbf)||(cp>=0x4e00&&cp<=0x9fff)||(cp>=0xf900&&cp<=0xfaff))) continue;
  const svg = readFileSync(join(root,'kanji',file),'utf8');
  const paths = [...svg.matchAll(/<path\b[^>]*\bid="kvg:[^"]+-s(\d+)"[^>]*\bd="([^"]+)"/g)].sort((a,b)=>Number(a[1])-Number(b[1]));
  if (!paths.length || paths.some((match,index)=>Number(match[1])!==index+1)) continue;
  const positions = [...svg.matchAll(/<text\b[^>]*transform="matrix\(1 0 0 1 ([\d.-]+) ([\d.-]+)\)"[^>]*>(\d+)<\/text>/g)].sort((a,b)=>Number(a[3])-Number(b[3]));
  const s = paths.map(match=>match[2]);
  const n = positions.length===s.length ? positions.map(match=>[Number(match[1]),Number(match[2])]) : [];
  writeFileSync(join('public/kanji',file.replace('.svg','.json')),JSON.stringify({s,n}));
  total++;
}
writeFileSync('public/kanji/LICENSE.txt','Kanji stroke paths adapted from KanjiVG by Ulrich Apel and contributors.\nhttps://kanjivg.tagaini.net/\nCC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/\n\n'+readFileSync(join(root,'COPYING'),'utf8').trimEnd()+'\n');
console.log(`${total} kanji`);
