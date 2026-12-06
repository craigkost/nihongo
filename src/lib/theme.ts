import type {Settings} from './db';
export function applyTheme(theme:Settings['theme']) {
  const media=matchMedia('(prefers-color-scheme: dark)');
  function update() {
    const dark=theme==='dark'||(theme==='system'&&media.matches);
    document.documentElement.dataset.theme=dark?'dark':'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#17161a':'#faf7f2');
  }
  localStorage.setItem('kotoba-theme',theme);
  update();
  if (theme==='system') media.addEventListener('change',update);
  return ()=>media.removeEventListener('change',update);
}
