import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {parse} from 'csv-parse/sync';
const source = process.argv[2] ?? '../work/kotoba-sources/open-anki-jlpt-decks-main/src';
const seen = new Set();
mkdirSync('public/data',{recursive:true});
for (const level of [5,4,3,2,1]) {
  const rows = parse(readFileSync(join(source,`n${level}.csv`)), {columns:true,bom:true,skip_empty_lines:true});
  const words = [];
  for (const row of rows) {
    const e = row.expression.trim(), r = row.reading.trim(), id = e+'|'+r;
    if (!e || !r || seen.has(id)) continue;
    seen.add(id);
    words.push({id,e,r,m:row.meaning.replace(/\s+/g,' ').trim()});
  }
  writeFileSync(`public/data/vocab-n${level}.json`,JSON.stringify(words));
  console.log(`N${level}: ${words.length}`);
}
