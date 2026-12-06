let current:SpeechSynthesisUtterance | undefined;
const listeners=new Set<()=>void>();
export const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Mac/.test(navigator.platform)&&navigator.maxTouchPoints>1);
export function ttsDiagnostics() {
  const supported='speechSynthesis' in window;
  const voices=supported?speechSynthesis.getVoices().filter(voice=>/^ja\b/i.test(voice.lang)):[];
  return {supported,voices,voice:voices.find(voice=>/Kyoko|Otoya|O-ren|Hattori|Google/.test(voice.name)) ?? voices[0]};
}
export function onSpeak(listener:()=>void) {
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}
export function speak(text:string,onStatus?:(status:string)=>void) {
  const {supported,voice}=ttsDiagnostics();
  if (!supported) {onStatus?.('Error: speech synthesis unavailable');return;}
  if (speechSynthesis.speaking||speechSynthesis.pending) speechSynthesis.cancel();
  speechSynthesis.resume();
  current=new SpeechSynthesisUtterance(text.replace(/[～〜]/g,''));
  current.lang='ja-JP';
  current.rate=.9;
  if (voice) current.voice=voice;
  onStatus?.('Starting…');
  const timer=setTimeout(()=>onStatus?.('The browser never started speaking. Tap the button again.'),3000);
  current.onstart=()=>{clearTimeout(timer);onStatus?.('Speaking now…');};
  current.onend=()=>{clearTimeout(timer);onStatus?.('Finished speaking');};
  current.onerror=event=>{clearTimeout(timer);onStatus?.('Error: '+event.error);};
  speechSynthesis.speak(current);
  listeners.forEach(listener=>listener());
}
export function unlockSpeech() {
  if (!isIOS()||!('speechSynthesis' in window)) return;
  const events=['pointerdown','touchend','keydown'] as const;
  const unlock=()=>{
    cleanup();
    current=new SpeechSynthesisUtterance(' ');
    current.volume=0;
    speechSynthesis.speak(current);
  };
  const cleanup=()=>events.forEach(event=>window.removeEventListener(event,unlock,true));
  events.forEach(event=>window.addEventListener(event,unlock,{capture:true,passive:true}));
  return cleanup;
}
