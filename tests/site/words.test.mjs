// OSD-D44 (E53): no bag, basket, cart or shop words anywhere a visitor reads. Every page as served and
// as drawn (title, meta description, the text, aria labels, titles, placeholders), with the front
// page's row, detail and selection open, and the Python file the page writes (golden and its maker).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, serve, launch, offline, errorsOf } from './harness.mjs';
import { frontOffline, frontReady } from './front-harness.mjs';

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

const FRONT = '';

test('the front page with a row, its detail and the selection open says no bag, basket, cart or shop', async () => {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await frontOffline(context);
  const page = await context.newPage(), errors = errorsOf(page);
  await page.goto(server.url + FRONT + '#' + NORTH_SEA);
  await frontReady(page);
  const found = hits('empty selection', await read(page));
  await page.locator('#sel-btn').click();
  found.push(...hits('empty selection open', await read(page)));
  const row = page.locator('#list > ul > li').first();
  await row.locator('.plus').click();
  await row.locator('.title').click();
  await page.locator('#detail h2.title').waitFor();
  found.push(...hits('row selected, detail and selection open', await read(page)));
  assert.deepEqual(found, []);
  assert.equal(await page.locator('#selection h2').innerText().then(t => t.replace(/\s*\d+$/, '')), 'Your selection');
  assert.equal(await page.locator('#selection .get h3').innerText(), 'Get the data');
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

// E55 (points 1 to 3, acceptance 1): no level code L0..L4 in any text or attribute a visitor reads, on the
// front page (rows of every level, a row opened, Filters and the selection open) and the side pages; the
// record's field `level` keeps its values, only what is shown is words.
const CODE = /\bL[0-4]\b/;
const codes = (where, pairs) => pairs.filter(([, v]) => CODE.test(v)).map(([k, v]) => `${where} ${k}: …${v.match(new RegExp(`.{0,30}${CODE.source}.{0,30}`))[0]}…`);

test('no page shows a level code (L0 to L4) where a visitor reads', async () => {
  const records = JSON.parse(await readFile(join(ROOT, 'site', 'data', 'records.json'), 'utf8'));
  const body = { ...records, records: records.records.map((r, i) => ({ ...r, level: `L${i % 5}` })) };
  const found = [];
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await frontOffline(context);
  await context.route('**/data/records.json', r => r.fulfill({ json: body }));
  const page = await context.newPage(), errors = errorsOf(page);
  await page.goto(server.url + '#' + NORTH_SEA);
  await frontReady(page);
  assert.ok(new Set(await page.locator('#list .getlink').allInnerTexts()).size >= 3, 'rows of several words are drawn');
  found.push(...codes('front', await read(page)));
  const row = page.locator('#list > ul > li').first();
  await row.locator('.plus').click();
  await row.locator('.title').click();
  await page.locator('#detail h2.title').waitFor();
  await page.locator('#sel-btn').click();
  found.push(...codes('row opened, selection open', await read(page)));
  await page.locator('#detail .back').click();
  await page.locator('#filters-btn').click();
  found.push(...codes('filters open', await read(page)));
  for (const p of ['status.html', 'how.html', 'starters.html']) {
    await page.goto(server.url + p);
    await page.waitForLoadState('networkidle');
    found.push(...codes(p, await read(page)));
  }
  assert.deepEqual(found, []);
  assert.deepEqual(errors, []);
  await context.close();
});

// E56 (OSD-D49): the front page shows no checking level at all, neither code nor the words the levels had (OSD-D46);
// status.html and how.html keep them.
const LEVEL_WORDS = /\b(Page checked|Files checked|Outline from the data|Ready for your tools)\b|^Listed$/;
test('the front page (rows of every level, a row opened, Filters and the selection open) names no checking level', async () => {
  const records = JSON.parse(await readFile(join(ROOT, 'site', 'data', 'records.json'), 'utf8'));
  const body = { ...records, records: records.records.map((r, i) => ({ ...r, level: `L${i % 5}` })) };
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await frontOffline(context);
  await context.route('**/data/records.json', r => r.fulfill({ json: body }));
  const page = await context.newPage(), errors = errorsOf(page);
  await page.goto(server.url + '#' + NORTH_SEA);
  await frontReady(page);
  const seen = [];
  const look = async where => { for (const [k, v] of await read(page)) if (CODE.test(v) || LEVEL_WORDS.test(v.trim())) seen.push(`${where} ${k}: ${v.slice(0, 80)}`); };
  await look('front');
  const row = page.locator('#list > ul > li').first();
  await row.locator('.plus').click();
  await row.locator('.title').click();
  await page.locator('#detail h2.title').waitFor();
  await page.locator('#sel-btn').click();
  await look('row opened, selection open');
  await page.locator('#detail .back').click();
  await page.locator('#filters-btn').click();
  await look('filters open');
  assert.deepEqual(seen, []);
  assert.deepEqual(errors, []);
  await context.close();
});
