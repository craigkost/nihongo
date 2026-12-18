import {expect,test,type Page} from '@playwright/test';

async function setup(page:Page,words:number,grammar=0) {
  await page.route('**/data/decks.json',route=>route.fulfill({json:{decks:[]}}));
  await page.goto('/');
  await page.getByRole('button',{name:'Not now'}).click();
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByLabel('Include kana-only words').uncheck();
  await page.getByLabel('New words per day').fill(String(words));
  await page.getByLabel('New grammar points per day').fill(String(grammar));
  await page.getByRole('button',{name:'Home',exact:true}).click();
  await page.getByRole('button',{name:/Start studying|Study anyway/}).click();
}
function readStore(page:Page,store:string):Promise<Record<string,unknown>[]> {
  return page.evaluate(name=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('kotoba-srs');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const values=db.transaction(name).objectStore(name).getAll();
      values.onerror=()=>{db.close();reject(values.error);};
      values.onsuccess=()=>{db.close();resolve(values.result);};
    };
  }),store);
}
const chooseNew=(page:Page)=>page.getByRole('button',{name:/New to me/}).click();
const revealType=(page:Page)=>page.getByRole('button',{name:'Show',exact:true}).click();
const grade=(page:Page,label:string)=>page.getByRole('button',{name:new RegExp(label+' ')}).click();

test('intro undo, a five-item lesson, waiting, one-time Hard reviews, and extra items in a later session',async({page})=>{
  await setup(page,4,1);
  await chooseNew(page);
  await expect(page.locator('.word-stage')).toContainText('青');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.locator('.word-stage')).toContainText('会う');
  expect(await readStore(page,'items')).toHaveLength(0);
  for (let i=0;i<4;i++) await chooseNew(page);
  await expect(page.getByText('New grammar',{exact:true})).toBeVisible();
  await chooseNew(page);
  for (let i=0;i<5;i++) {await revealType(page);await grade(page,'Good');}
  await expect(page.getByRole('heading',{name:'Almost done'})).toBeVisible();
  await page.getByRole('button',{name:'Review them now'}).click();
  for (let i=0;i<5;i++) {await revealType(page);await grade(page,'Hard');}
  await expect(page.getByRole('heading',{name:'Almost done'})).toBeVisible();
  expect(await readStore(page,'logs')).toHaveLength(10);
  await page.getByRole('button',{name:'Finish for now'}).click();
  await expect(page.getByText('100%',{exact:true})).toBeVisible();
  await expect(page.getByText('Hard 5',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Back to home'}).click();
  await page.getByRole('button',{name:/Study anyway|Start studying/}).click();
  await page.getByRole('button',{name:'Learn 5 more words'}).click();
  await expect(page.getByRole('button',{name:/New to me/})).toBeVisible();
});

test('all four Speed gestures record ratings and undo restores the card',async({page,context})=>{
  await setup(page,4);
  for (let i=0;i<4;i++) await chooseNew(page);
  await page.getByRole('button',{name:'Speed mode',exact:true}).click();
  const cdp=await context.newCDPSession(page);
  const vectors=[[-125,0],[0,135],[125,0],[0,-135]];
  for (let i=0;i<vectors.length;i++) {
    await page.getByRole('button',{name:'Show answer'}).click();
    await expect(page.getByRole('button',{name:/Again/})).toBeVisible();
    const element=page.locator('.review-card');
    const box=(await element.boundingBox())!;
    const x=Math.round(box.x+box.width/2),y=Math.round(box.y+box.height*.72);
    const [dx,dy]=vectors[i];
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    for (const fraction of [.25,.5,.75,1]) {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*fraction,y:y+dy*fraction}]});
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect.poll(async()=> (await readStore(page,'logs')).length).toBe(i+1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  }
  expect((await readStore(page,'logs')).map(row=>row.rating)).toEqual([1,2,3,4]);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect.poll(async()=> (await readStore(page,'logs')).length).toBe(3);
  await expect(page.getByRole('button',{name:/Easy/})).toBeVisible();
});

test('Browse quiz persists and the stroke viewer fits and recovers from a failed fetch',async({page})=>{
  await page.setViewportSize({width:375,height:667});
  await page.goto('/');
  await page.getByRole('button',{name:'Browse',exact:true}).first().click();
  await page.getByRole('button',{name:'N1',exact:true}).click();
  const search=page.getByRole('textbox',{name:'Search kanji, reading, or English'});
  await search.fill('議');
  const opener=page.locator('.text-open').first();
  await opener.click();
  const viewer=page.getByRole('dialog',{name:'Word viewer'});
  await expect(viewer.locator('.viewer-card:not([inert]) .word-answer')).toBeVisible();
  await viewer.getByRole('button',{name:'Quiz',exact:true}).click();
  await expect(viewer.getByRole('button',{name:/Tap to reveal/})).toBeVisible();
  await page.reload();
  await expect(viewer).toBeVisible();
  await expect(viewer.getByRole('button',{name:'Quiz',exact:true})).toHaveAttribute('aria-pressed','true');
  await viewer.getByRole('button',{name:/Tap to reveal/}).click();
  const path='**/kanji/08b70.json';
  await page.route(path,route=>route.abort());
  await viewer.getByRole('button',{name:'Kanji details for 議'}).first().click();
  await expect(page.getByRole('heading',{name:'議',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Stroke order',exact:true}).click();
  const stroke=page.getByRole('dialog',{name:'Kanji stroke order'});
  await expect(stroke.getByText(/Couldn't load the stroke order/)).toBeVisible();
  await page.unroute(path);
  await stroke.getByRole('button',{name:'Try again'}).click();
  await expect(stroke.getByText('20/20',{exact:true})).toBeVisible();
  await expect(stroke.locator('.stroke-frames button')).toHaveCount(20);
  await expect(stroke.locator('.stroke-frames svg').last()).toBeInViewport();
  await expect(stroke.getByRole('heading',{name:'Stroke order'})).toBeVisible();
  await expect(stroke.getByRole('img',{name:'Stroke order for 議'})).toHaveCSS('outline-width','1px');
  await expect(stroke.locator('.kanji-picker-word')).toHaveCSS('font-weight','400');
  const frames=(await stroke.locator('.stroke-frames').boundingBox())!;
  const draw=(await stroke.getByRole('button',{name:'Draw',exact:true}).boundingBox())!;
  expect(draw.y).toBeGreaterThanOrEqual(frames.y+frames.height);
  expect(await stroke.evaluate(element=>element.scrollHeight)).toBeLessThanOrEqual(667);
});

test('placement marks correct words known and puts by-ear misses first',async({page})=>{
  await page.addInitScript(()=>{Math.random=()=>.999999;});
  await page.goto('/');
  await page.getByRole('button',{name:'Take placement check'}).click();
  await page.getByRole('button',{name:'Start',exact:true}).click();
  const first=(await page.locator('.word-stage').textContent())!;
  const [reading]=await page.evaluate(async expression=>{
    const list=await fetch('/data/vocab-n5.json').then(response=>response.json()) as {e:string;r:string}[];
    const display=(field:string)=>field.split(/[;；,，、]/)[0].replace(/[（(][^()（）]*[）)]/g,'').replace(/[\s～〜]/g,'');
    return list.filter(row=>display(row.e)===expression).map(row=>display(row.r));
  },first);
  await page.getByRole('textbox',{name:'romaji → かな'}).fill(reading);
  await page.getByRole('button',{name:'Check',exact:true}).click();
  await expect(page.getByText('Correct!',{exact:false})).toBeVisible();
  await page.getByText('Word 2 / 12').waitFor();
  const missed=(await page.locator('.word-stage').textContent())!;
  await page.getByRole('button',{name:"Can't read it"}).click();
  await page.keyboard.press('y');
  await page.getByText('Word 3 / 12').waitFor();
  await page.getByRole('button',{name:'Stop here'}).click();
  await expect(page.getByText('1/2 (50%)')).toBeVisible();
  await page.getByRole('button',{name:'Save and continue'}).click();
  await page.getByRole('button',{name:'Start learning'}).click();
  await expect(page.locator('.word-stage')).toContainText(missed);
  await expect(page.getByText('Missed in placement · known by ear')).toBeVisible();
  const items=await readStore(page,'items');
  expect(items).toEqual(expect.arrayContaining([expect.objectContaining({status:'known'}),expect.objectContaining({status:'queued',byEar:true})]));
});

test('the caught-up screen exits from its bottom action without a top progress bar',async({page})=>{
  await setup(page,0);
  await expect(page.getByRole('heading',{name:"You're all caught up"})).toBeVisible();
  await expect(page.getByRole('progressbar',{name:'Session progress'})).toHaveCount(0);
  const actions=page.locator('.summary-actions').getByRole('button');
  await expect(actions).toHaveText(['Learn 5 more words','Back to home']);
  await page.getByRole('button',{name:'Back to home'}).click();
  await expect(page.getByRole('heading',{name:'All done for today'})).toBeVisible();
});

test('mobile Browse keeps the standard deck choices on one row',async({page})=>{
  await page.setViewportSize({width:320,height:700});
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Kizami home'})).toBeHidden();
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Browse'}).click();
  const decks=page.locator('.filter-line').first().getByRole('button');
  await expect(decks).toHaveCount(7);
  const rows=await decks.evaluateAll(buttons=>buttons.map(button=>button.getBoundingClientRect().top));
  expect(new Set(rows).size).toBe(1);
  await decks.filter({hasText:/^N1$/}).click();
  await expect(decks.filter({hasText:'N1'})).toHaveAttribute('aria-pressed','true');
});


test('Daily links existing words, saves new kana words, and studies a chosen word immediately',async({page})=>{
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  const deck=page.locator('.deck-filters');
  const search=page.getByRole('textbox',{name:'Search kanji, reading, or English'});
  await search.fill('会う');
  const card=page.locator('.browse-card').filter({has:page.getByRole('button',{name:'会う',exact:true})});
  await card.getByRole('button',{name:'Add to Daily'}).click();
  await expect(card.getByText('Daily',{exact:true})).toBeVisible();
  await expect(card.getByText('N5',{exact:true})).toBeVisible();
  await deck.getByRole('button',{name:'Daily',exact:true}).click();
  await search.clear();
  await expect(page.getByRole('button',{name:'立ち食い',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Add word'}).click();
  await page.getByLabel('Word',{exact:true}).fill('ぽちぽち');
  await page.getByRole('button',{name:'Create an entry'}).click();
  await expect(page.getByLabel('Reading',{exact:true})).toHaveValue('ぽちぽち');
  await page.getByLabel('Meaning',{exact:true}).fill('clicking or tapping repeatedly');
  await page.getByRole('button',{name:'Save to Daily'}).click();
  await page.reload();
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  await deck.getByRole('button',{name:'Daily',exact:true}).click();
  const added=page.locator('.browse-card').filter({has:page.getByRole('button',{name:'ぽちぽち',exact:true})});
  await added.getByRole('button',{name:'Study now'}).click();
  await expect(page.getByText('clicking or tapping repeatedly',{exact:true})).toBeVisible();
  await revealType(page);
  await expect(page.locator('.word-stage')).toContainText('ぽちぽち');
});


test('Daily edits a bundled word and keeps it deleted after reload',async({page})=>{
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  const daily=page.locator('.deck-filters').getByRole('button',{name:'Daily',exact:true});
  await daily.click();
  const card=page.locator('.browse-card').filter({has:page.getByRole('button',{name:'立ち食い',exact:true})});
  await card.getByRole('button',{name:'Edit',exact:true}).click();
  const editor=page.getByRole('dialog',{name:'Edit 立ち食い'});
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('heading',{name:'Edit 立ち食い'})).toBeFocused();
  const meaning=editor.getByLabel('Meaning',{exact:true});
  expect(await meaning.evaluate(input=>parseFloat(getComputedStyle(input).fontSize))).toBeGreaterThanOrEqual(16);
  await expect(meaning).toHaveCSS('user-select','text');
  await expect(card).toHaveCSS('user-select','none');
  await meaning.fill('standing up to eat');
  await editor.getByRole('button',{name:'Save changes'}).click();
  await expect(editor).toHaveCount(0);
  await expect(card.getByText('standing up to eat')).toBeVisible();
  await page.reload();
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  await daily.click();
  await expect(card.getByText('standing up to eat')).toBeVisible();
  await card.getByRole('button',{name:'Edit',exact:true}).click();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Delete word'}).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  await daily.click();
  await expect(card).toHaveCount(0);
});


test('Browse swipes the full incoming card into place before release',async({page,context})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.route('**/data/decks.json',async route=>{
    const response=await route.fetch();
    const data=await response.json();
    data.decks[0].entries.unshift({id:'会う|あう'});
    await route.fulfill({json:data});
  });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  await page.locator('.deck-filters').getByRole('button',{name:'Daily',exact:true}).click();
  await page.getByRole('button',{name:'会う',exact:true}).click();
  const viewer=page.getByRole('dialog',{name:'Word viewer'});
  const incoming=viewer.locator('.viewer-card[inert]');
  const card=await incoming.elementHandle();
  await expect(incoming.locator('.reading')).toContainText('たちぐい');
  await expect(incoming.locator('.meaning')).toHaveText('eating while standing');
  await expect(incoming.locator('.example')).toContainText('stand-up soba shop');
  const stack=viewer.locator('.viewer-stack');
  const box=(await stack.boundingBox())!;
  const cdp=await context.newCDPSession(page);
  const x=Math.round(box.x+box.width*.8),y=Math.round(box.y+box.height*.55);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-45,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-220,y}]});
  await expect.poll(async()=> (await incoming.boundingBox())!.x).toBeLessThan(box.x+box.width);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(viewer.locator('.viewer-card:not([inert]) .meaning')).toHaveText('eating while standing');
  expect(await card?.evaluate(element=>element.isConnected&&!element.hasAttribute('inert'))).toBe(true);
  await viewer.getByRole('button',{name:'Quiz',exact:true}).click();
  await expect(viewer.locator('.word-answer')).toHaveCount(0);
});


test('Browse highlights the indexed inflection and Settings credits Tatoeba',async({page})=>{
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  await page.locator('.deck-filters').getByRole('button',{name:'N4',exact:true}).click();
  await page.getByRole('textbox',{name:'Search kanji, reading, or English'}).fill('間に合う');
  await page.getByRole('button',{name:'間に合う',exact:true}).click();
  const answer=page.getByRole('dialog',{name:'Word viewer'}).locator('.viewer-card:not([inert]) .example');
  await expect(answer.locator('strong')).toHaveText('間に合った');
  await expect(answer).toContainText('I just made it under the wire.');
  await expect(answer.getByRole('link',{name:/^JP/})).toHaveCount(0);
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Settings'}).click();
  await expect(page.getByRole('heading',{name:'About & credits'})).toBeVisible();
  await page.getByText('Tatoeba sentence credits',{exact:true}).click();
  await page.getByRole('textbox',{name:'Search by word or sentence'}).fill('間に合う');
  await expect(page.locator('.sentence-credits a[href="https://tatoeba.org/en/sentences/show/225775"]')).toBeVisible();
});

test('Browse marks known words and advances through the selected level',async({page})=>{
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  await page.locator('.deck-filters').first().getByRole('button',{name:'N5',exact:true}).click();
  await page.getByRole('button',{name:'Not known',exact:true}).click();
  const words=page.locator('.browse-card .text-open');
  const first=await words.nth(0).textContent();
  const second=await words.nth(1).textContent();
  const third=await words.nth(2).textContent();
  expect(first).toBeTruthy();
  expect(second).toBeTruthy();
  expect(third).toBeTruthy();
  await words.first().click();
  const viewer=page.getByRole('dialog',{name:'Word viewer'});
  const stage=viewer.locator('.viewer-card:not([inert]) .word-stage');
  await expect(stage).toHaveText(first!);
  const card=viewer.locator('.viewer-card:not([inert])');
  const actions=card.locator('.word-foot');
  await expect(actions.getByRole('button')).toHaveText(['Known','Daily','Learn']);
  await expect(viewer.locator('footer').getByRole('button')).toHaveCount(2);
  const daily=actions.getByRole('button',{name:'Add to Daily'});
  await daily.click();
  await expect(daily).toHaveCount(0);
  await expect(actions.getByText('Daily',{exact:true})).toBeVisible();
  await actions.getByRole('button',{name:'Known',exact:true}).click();
  await expect(stage).toHaveText(second!);
  await actions.getByRole('button',{name:'Known',exact:true}).click();
  await expect(stage).toHaveText(third!);
  await viewer.getByRole('button',{name:'Close word viewer'}).click();
  await expect(words.first()).toHaveText(third!);
  await expect(page.locator('.result-count')).toContainText('2 of 718 known in N5');
  const items=await readStore(page,'items');
  expect(items).toHaveLength(2);
  expect(items.every(item=>item.status==='known'&&item.level===5)).toBe(true);
  expect(await readStore(page,'cards')).toHaveLength(0);
});

test('Browse opens kanji drawing and grades a traced stroke on a phone viewport',async({page,context})=>{
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  await page.getByRole('textbox',{name:'Search kanji, reading, or English'}).fill('一');
  await page.getByRole('button',{name:'Draw kanji for 一',exact:true}).click();
  const practice=page.getByRole('dialog',{name:'Draw kanji'});
  const board=practice.getByRole('img',{name:'Drawing grid for 一'});
  await expect(board).toBeVisible();
  const guide=board.locator('.drawing-reference path');
  const points=await guide.evaluate(node=>{
    const path=node as SVGPathElement;
    const svg=path.ownerSVGElement!;
    const box=svg.getBoundingClientRect(),length=path.getTotalLength();
    return Array.from({length:17},(_,i)=>{
      const point=path.getPointAtLength(i*length/16);
      return {x:box.x+point.x*box.width/109,y:box.y+point.y*box.height/109};
    });
  });
  const cdp=await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[points[0]]});
  for (const point of points.slice(1)) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(practice.getByText('1 / 1 strokes')).toBeVisible();
  await practice.getByRole('button',{name:'Check',exact:true}).click();
  await expect(practice.getByRole('heading',{name:'Correct',exact:true})).toBeVisible();
  await expect(practice.locator('.drawing-scores strong')).toHaveText(['100%','100%','100%']);
  await expect(practice.getByRole('button',{name:'Hide reference'})).toHaveAttribute('aria-pressed','true');
  await practice.getByRole('button',{name:'Undo'}).click();
  await expect(practice.getByText('0 / 1 strokes')).toBeVisible();
  await practice.getByRole('button',{name:'Back to Browse'}).click();
  await expect(practice).toHaveCount(0);
  await expect(page.getByRole('textbox',{name:'Search kanji, reading, or English'})).toHaveValue('一');
});


test('stroke order opens drawing on the selected kanji and returns to it',async({page})=>{
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  await page.locator('.deck-filters').getByRole('button',{name:'Daily',exact:true}).click();
  await page.getByRole('button',{name:'立ち食い',exact:true}).click();
  await page.getByRole('button',{name:'Kanji details for 立',exact:true}).click();
  await expect(page.getByRole('heading',{name:'立',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Close kanji details'}).click();
  await expect(page.getByRole('dialog',{name:'Word viewer'})).toContainText('立ち食い');
  await page.getByRole('button',{name:'Kanji details for 立',exact:true}).click();
  await page.getByRole('button',{name:'Stroke order',exact:true}).click();
  const stroke=page.getByRole('dialog',{name:'Kanji stroke order'});
  await expect(stroke.getByRole('heading',{name:'Stroke order'})).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(stroke.getByRole('button',{name:'Share link'})).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(stroke.getByRole('button',{name:'Close stroke order'})).toBeFocused();
  await stroke.getByRole('button',{name:'食',exact:true}).click();
  await expect(stroke.getByRole('img',{name:'Stroke order for 食'})).toBeVisible();
  await stroke.getByRole('button',{name:'Show through stroke 3',exact:true}).click();
  await stroke.getByRole('button',{name:'Kanji details'}).click();
  const profile=page.getByRole('dialog',{name:'Kanji details'});
  await expect(profile.getByRole('heading',{name:'Kanji details'})).toBeFocused();
  await expect(profile.getByRole('heading',{name:'食',exact:true})).toHaveCSS('font-weight','400');
  await expect(profile.locator('.kanji-readings')).toContainText('ショク');
  await expect(profile.getByRole('heading',{name:/Related words/})).toBeVisible();
  const details=profile.locator('.kanji-profile');
  for (const [start,end,expected] of [[80,240,'立'],[240,80,'食']] as const) {
    await details.dispatchEvent('pointerdown',{pointerId:1,pointerType:'touch',isPrimary:true,clientX:start,clientY:80});
    await details.dispatchEvent('pointerup',{pointerId:1,pointerType:'touch',isPrimary:true,clientX:end,clientY:86});
    await expect(profile.getByRole('heading',{name:expected,exact:true})).toBeVisible();
  }
  await profile.getByRole('button',{name:'Close kanji details'}).click();
  await expect(stroke.getByText('3/9',{exact:true})).toBeVisible();
  const viewerBoard=await stroke.getByRole('img',{name:'Stroke order for 食'}).boundingBox();
  await stroke.getByRole('button',{name:'Draw',exact:true}).click();
  const drawing=page.getByRole('dialog',{name:'Draw kanji'});
  await expect(drawing.getByRole('heading',{name:'Draw kanji'})).toBeFocused();
  const drawBoard=drawing.getByRole('img',{name:'Drawing grid for 食'});
  await expect(drawBoard).toBeVisible();
  await expect(drawing.getByRole('button',{name:'食',exact:true})).toHaveAttribute('aria-pressed','true');
  await drawing.getByRole('button',{name:'立',exact:true}).click();
  await expect(drawing.getByRole('img',{name:'Drawing grid for 立'})).toBeVisible();
  await drawing.getByRole('button',{name:'食',exact:true}).click();
  await expect(drawBoard).toBeVisible();
  expect((await drawBoard.boundingBox())?.width).toBe(viewerBoard?.width);
  await drawing.getByRole('button',{name:'Back to stroke order'}).click();
  await expect(drawing).toHaveCount(0);
  await expect(stroke.getByRole('img',{name:'Stroke order for 食'})).toBeVisible();
});


test('Kanji groups characters by first appearance and saves drawing progress across reloads',async({page})=>{
  await page.goto('/');
  const browse=page.getByRole('navigation').getByRole('button',{name:'Browse'});
  const kanjiTab=page.getByRole('button',{name:'Kanji',exact:true});
  const search=page.getByRole('textbox',{name:'Search kanji, readings, or meaning'});
  const tile=page.locator('.kanji-tile').filter({has:page.locator('strong').getByText('一',{exact:true})});
  await browse.click();
  await kanjiTab.click();
  await search.fill('一');
  await page.locator('.deck-filters').getByRole('button',{name:'N5',exact:true}).click();
  await tile.click();
  await expect(page.getByText('First appears in N5')).toBeVisible();
  await expect(page.locator('.kanji-readings')).toContainText('イチ');
  await expect(page.locator('.kanji-readings')).toContainText('ひとつ');
  await expect(page.getByRole('heading',{name:'Related words',exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Draw',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Draw kanji'});
  const board=dialog.getByRole('img',{name:'Drawing grid for 一'});
  await expect(board).toBeVisible();
  const box=(await board.boundingBox())!;
  await page.mouse.move(box.x+box.width*.12,box.y+box.height*.5);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.89,box.y+box.height*.46,{steps:14});
  await page.mouse.up();
  await dialog.getByRole('button',{name:'Check',exact:true}).click();
  await expect(dialog.getByRole('heading',{name:'Correct',exact:true})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Check',exact:true})).toBeDisabled();
  await dialog.getByRole('button',{name:'Back to kanji details'}).click();
  await expect(page.getByText('1 attempt · Last result: Correct')).toBeVisible();
  await page.reload();
  await browse.click();await kanjiTab.click();await search.fill('一');
  await expect(tile).toContainText('Correct');
  await tile.click();
  await expect(page.getByText('1 attempt · Last result: Correct')).toBeVisible();
  expect(await readStore(page,'cards')).toHaveLength(0);
});

test('shared lists and items reopen in a fresh browser session',async({page,browser})=>{
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  await page.getByRole('button',{name:'N4',exact:true}).click();
  await page.getByRole('textbox',{name:'Search kanji, reading, or English'}).fill('間に合う');
  const list=page.url();
  await page.getByRole('button',{name:'間に合う',exact:true}).click();
  const word=page.url();
  const other=await browser.newPage();
  await other.goto(word);
  await expect(other.getByRole('dialog',{name:'Word viewer'}).locator('.viewer-card:not([inert])')).toContainText('間に合う');
  await other.getByRole('button',{name:'Close word viewer'}).click();
  await expect(other).toHaveURL(list);
  await page.goBack();
  await expect(page).toHaveURL(list);
  await expect(page.getByRole('button',{name:'N4',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Kanji',exact:true}).click();
  await page.getByRole('textbox',{name:'Search kanji, readings, or meaning'}).fill('食');
  await page.locator('.kanji-tile').first().click();
  await other.goto(page.url());
  await expect(other.getByRole('heading',{name:'食',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Stroke order',exact:true}).click();
  await page.getByRole('dialog',{name:'Kanji stroke order'}).getByRole('button',{name:'Draw',exact:true}).click();
  await other.goto(page.url());
  await expect(other.getByRole('img',{name:'Drawing grid for 食'})).toBeVisible();
  await other.getByRole('button',{name:'Back to stroke order'}).click();
  await expect(other.getByRole('img',{name:'Stroke order for 食'})).toBeVisible();
  await other.close();
});

test('kanji details opens at the top from a word in a scrolled list',async({page})=>{
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Browse'}).click();
  await page.locator('.deck-filters').getByRole('button',{name:'N5',exact:true}).click();
  await page.locator('.browse-card').filter({has:page.getByRole('button',{name:/^Draw kanji for/})}).nth(20).locator('.text-open').click();
  expect(await page.evaluate(()=>window.scrollY)).toBeGreaterThan(0);
  await page.getByRole('button',{name:/^Kanji details for/}).first().click();
  await expect(page.getByRole('heading',{name:'Kanji details',exact:true})).toBeInViewport();
  expect(await page.evaluate(()=>window.scrollY)).toBe(0);
});
