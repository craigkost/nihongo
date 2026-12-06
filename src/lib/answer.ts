import {isKana,toHiragana} from 'wanakana';
export type Result = 'correct'|'close'|'kana'|'wrong'|'skipped';
const separators = /[;；,，、]/;
const optional = /[（(]([^()（）]*)[）)]/;
export const hasKanji = (text:string) => /[一-鿿㐀-䶿々]/.test(text);
export const normalize = (text:string) => toHiragana(text.normalize('NFKC').replace(/[\s～〜~。、．，.,!?！？・「」『』（）()]/g,''),{passRomaji:true,convertLongVowelMark:false});
export const displayForm = (text:string) => (text.split(separators)[0] ?? '').replace(/[（(][^()（）]*[）)]/g,'').replace(/[\s～〜]/g,'');
export function acceptedForms(field:string):string[] {
  function expand(form:string):string[] {
    const match = optional.exec(form);
    if (!match) return [normalize(form)];
    const before = form.slice(0,match.index), after = form.slice(match.index+match[0].length);
    return [...expand(before+after),...expand(before+match[1]+after)];
  }
  return [...new Set(field.split(separators).flatMap(expand).filter(Boolean))];
}
export function editDistance(a:string,b:string) {
  let row = Array.from({length:b.length+1},(_,i)=>i);
  for (let i=1;i<=a.length;i++) {
    const next = [i];
    for (let j=1;j<=b.length;j++) next[j] = Math.min(next[j-1]+1,row[j]+1,row[j-1]+Number(a[i-1]!==b[j-1]));
    row = next;
  }
  return row[b.length];
}
function compare(value:string, forms:string[]):Result {
  if (!value) return 'skipped';
  if (forms.includes(value)) return 'correct';
  return forms.some(form=>form.length>=3 && editDistance(form,value)===1) ? 'close' : 'wrong';
}
export const checkReading = (input:string,reading:string) => compare(normalize(input),acceptedForms(reading));
export function checkWriting(input:string,expression:string,reading:string):Result {
  const value = normalize(input);
  if (!value) return 'skipped';
  if (acceptedForms(expression).includes(value)) return 'correct';
  return isKana(value) && acceptedForms(reading).includes(value) ? 'kana' : 'wrong';
}
export function checkCloze(input:string,answers:string[],before:string,after:string):Result {
  const value = normalize(input), forms = answers.flatMap(acceptedForms);
  if (forms.some(form=>{
    for (let index=value.indexOf(form);index!==-1;index=value.indexOf(form,index+1)) {
      if (normalize(before).endsWith(value.slice(0,index)) && normalize(after).startsWith(value.slice(index+form.length))) return true;
    }
    return false;
  })) return 'correct';
  return compare(value,forms);
}
