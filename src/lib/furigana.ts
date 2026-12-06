import {displayForm,normalize} from './answer';
export function furigana(expression:string,reading:string):{text:string;rt?:string}[] {
  const text=displayForm(expression), rt=displayForm(reading);
  const kanji=/[一-鿿㐀-䶿々ヶ〆]/;
  if (!kanji.test(text)) return [{text}];
  const runs=text.match(/[一-鿿㐀-䶿々ヶ〆]+|[^一-鿿㐀-䶿々ヶ〆]+/g) ?? [];
  const mask=runs.map(run=>kanji.test(run)?'(.+?)':normalize(run).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('');
  const match=new RegExp('^'+mask+'$').exec(normalize(rt));
  if (!match) return [{text,rt}];
  let index=1;
  return runs.map(run=>kanji.test(run)?{text:run,rt:match[index++]}:{text:run});
}
