// OSD-D44 (E53): no bag, basket, cart or shop words anywhere a visitor reads. Every page as served and
// as drawn (title, meta description, the text, aria labels, titles, placeholders), with the front
// page's row, detail and selection open, and the Python file the page writes (golden and its maker).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, serve, launch, offline, errorsOf } from './harness.mjs';
import { shopOffline, shopReady } from './shop-harness.mjs';

const WORDS = /\b(bags?|baskets?|carts?|shop(s|ping|ped)?)\b/i;
const NORTH_SEA = 'map=5.00/57.0000/3.0000';
let server, browser;
before(async () => { server = await serve(); browser = await launch(); });
after(async () => { await browser.close(); server.close(); });

const read = page => page.evaluate(() => {
  const out = [['title', document.title], ['description', (document.querySelector('meta[name=description]') || {}).content || ''],
    ['text', document.body.innerText]];
  for (const el of document.querySelectorAll('[aria-label], [title], [placeholder], [alt]'))
    for (const a of ['aria-label', 'title', 'placeholder', 'alt']) if (el.hasAttribute(a)) out.push([`${el.tagName.toLowerCase()} ${a}`, el.getAttribute(a)]);
  return out;
});
const hits = (where, pairs) => pairs.filter(([, v]) => WORDS.test(v)).map(([k, v]) => `${where} ${k}: …${v.match(new RegExp(`.{0,30}${WORDS.source}.{0,30}`, 'i'))[0]}…`);

// The front page until the renames is /shop.html (E53 step 2 moves it to /).
const FRONT = (await readdir(join(ROOT, 'site'))).includes('shop.js') ? 'shop.html' : '';

test('the front page with a row, its detail and the selection open says no bag, basket, cart or shop', async () => {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await shopOffline(context);
  const page = await context.newPage(), errors = errorsOf(page);
  await page.goto(server.url + FRONT + '#' + NORTH_SEA);
  await shopReady(page);
  const found = hits('empty selection', await read(page));
  await page.locator('#bag-btn').click();
  found.push(...hits('empty selection open', await read(page)));
  const row = page.locator('#list > ul > li').first();
  await row.locator('.plus').click();
  await row.locator('.title').click();
  await page.locator('#detail h2.title').waitFor();
  found.push(...hits('row selected, detail and selection open', await read(page)));
  assert.deepEqual(found, []);
  assert.equal(await page.locator('#bag h2').innerText().then(t => t.replace(/\s*\d+$/, '')), 'Your selection');
  assert.equal(await page.locator('#bag .get h3').innerText(), 'Get the data');
  assert.equal(await page.locator('#detail .plus.wide').innerText(), 'Selected');
  assert.match(await row.locator('.plus').getAttribute('aria-label'), /^Remove .+ from the selection$/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('the side pages say no bag, basket, cart or shop', async () => {
  const pages = (await readdir(join(ROOT, 'site'))).filter(f => f.endsWith('.html') && !['index.html', 'shop.html'].includes(f));
  const found = [];
  for (const p of pages) {
    const context = await browser.newContext();
    await offline(context);
    const page = await context.newPage();
    await page.goto(server.url + p);
    await page.waitForLoadState('networkidle');
    found.push(...hits(p, await read(page)));
    await context.close();
  }
  assert.ok(pages.length >= 3, pages.join(' '));
  assert.deepEqual(found, []);
});

test('every page as served, the golden Python file and its maker say no bag, basket, cart or shop', async () => {
  const files = [...(await readdir(join(ROOT, 'site'))).filter(f => f.endsWith('.html')).map(f => join('site', f)),
    'tests/fixtures/api/golden.py', 'src/osd/script.py'];
  const found = [];
  for (const f of files) {
    let text = await readFile(join(ROOT, f), 'utf8');
    if (f.endsWith('.html')) text = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '')
      .replace(/\b(id|class|for|aria-controls|href|src)="[^"]*"/g, '');   // names a visitor does not read
    text.split('\n').forEach((l, i) => { if (WORDS.test(l)) found.push(`${f}:${i + 1}: ${l.trim()}`); });
  }
  assert.deepEqual(found, []);
});
