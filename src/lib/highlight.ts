import {displayForm,hasKanji} from './answer';
export function findHighlight(sentence:string,expression:string,reading:string):[number,number]|null {
  for (const form of [displayForm(expression),displayForm(reading)]) {
    for (let length=form.length;length>=Math.max(1,form.length-2);length--) {
      const stem=form.slice(0,length);
      if (!hasKanji(stem)&&length<2) continue;
      const at=sentence.indexOf(stem);
      if (at>=0) return [at,at+length];
    }
  }
  return null;
}
