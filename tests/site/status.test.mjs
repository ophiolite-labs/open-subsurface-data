// Playwright test for E08: status.html lists every record with its level and last check date.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, serve, launch, offline, errorsOf } from './harness.mjs';

const OUT = join(ROOT, 'build', 'site-test');
let server, browser, catalogue;
before(async () => {
  await mkdir(OUT, { recursive: true });
  catalogue = JSON.parse(await readFile(join(ROOT, 'site', 'data', 'records.json'), 'utf8'));
  server = await serve({ raw: true }); browser = await launch();   // E56: the levels as built
});
after(async () => { await browser.close(); server.close(); });

// The built catalogue as a verify run would leave it: every record checked, levels from a ladder.
function checked() {
  const records = catalogue.records.map((r, i) => ({ ...r, level: ['L1', 'L2', 'L0'][i % 3],
    checked_at: `2026-10-${String(1 + (i % 22)).padStart(2, '0')}T08:00:00+00:00`, stale: i % 7 === 0,
    blocked_since: i === 2 ? '2026-10-20T08:00:00+00:00' : null }));
  return { ...catalogue, records };
}

async function open(data) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const unexpected = [];
  await offline(context, unexpected);
  if (data) await context.route(/\/data\/records\.json$/, route => route.fulfill({ json: data }));
  const page = await context.newPage();
  const errors = errorsOf(page);
  await page.goto(server.url + 'status.html');
  await page.waitForFunction(() => document.querySelectorAll('#status tbody tr').length > 0);
  return { context, page, errors, unexpected };
}

const WORDS = ['Listed', 'Page checked', 'Files checked', 'Outline from the data', 'Ready for your tools'];
const rowsOf = page => page.$$eval('#status tbody tr', trs => trs.map(tr => ({
  id: tr.dataset.id, level: tr.querySelector('.lvl').textContent, date: tr.querySelector('td.checked time').textContent,
  badges: [...tr.querySelectorAll('td.checked span')].map(s => s.textContent) })));

test('status.html lists every record with its level and the date it was checked', async () => {
  const data = checked();
  const { context, page, errors, unexpected } = await open(data);
  const rows = await rowsOf(page);
  assert.deepEqual(rows.map(r => r.id).sort(), data.records.map(r => r.id).sort());
  for (const r of data.records) {
    const row = rows.find(x => x.id === r.id);
    assert.equal(row.level, WORDS[Number(r.level.slice(1))], r.id);   // E55: in words, never the code
    assert.equal(row.date, r.checked_at.slice(0, 10), r.id);
  }
  assert.deepEqual(rows.find(r => r.id === data.records[2].id).badges.filter(b => b.startsWith('blocked')), ['blocked since 2026-10-20']);
  await page.screenshot({ path: join(OUT, 'status.png'), fullPage: true });
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  await context.close();
});

test('the built catalogue renders: a record never checked says so', async () => {
  const { context, page, errors } = await open();
  const rows = await rowsOf(page);
  assert.equal(rows.length, catalogue.count);
  for (const r of catalogue.records) {
    const row = rows.find(x => x.id === r.id);
    assert.equal(row.level, WORDS[Number(r.level.slice(1))]);
    assert.equal(row.date, r.checked_at ? r.checked_at.slice(0, 10) : 'never');
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('a column header sorts, a second click reverses', async () => {
  const { context, page } = await open(checked());
  await page.click('th[data-key="checked_at"]');
  const up = (await rowsOf(page)).map(r => r.date);
  assert.deepEqual(up, [...up].sort());
  assert.equal(await page.getAttribute('th[data-key="checked_at"]', 'aria-sort'), 'ascending');
  await page.click('th[data-key="checked_at"]');
  const down = (await rowsOf(page)).map(r => r.date);
  assert.deepEqual(down, [...up].sort().reverse());
  await context.close();
});

// E56 (OSD-D49): the map lists only datasets whose page answered; this page says how many it leaves out and why.
test('status.html says how many datasets are not listed on the map and why, their names one click deeper', async () => {
  const data = checked(), out = data.records.filter(r => r.level === 'L0');
  data.reasons = Object.fromEntries(out.map(r => [r.id, `the page of ${r.id} did not answer`]));
  const { context, page, errors } = await open(data);
  const line = page.locator('#unlisted');
  assert.equal(await line.locator('summary').innerText(), `${out.length} datasets are not listed on the map: we could not check their publisher's page.`);
  assert.equal(await line.locator('li').first().isVisible(), false, 'the names are one click deeper');
  await line.locator('summary').click();
  const items = await line.locator('li').evaluateAll(ls => ls.map(l => [l.dataset.id, l.textContent]));
  assert.deepEqual(items.map(i => i[0]), out.map(r => r.id).sort());
  for (const [id, t] of items) assert.ok(t.includes(`the page of ${id} did not answer`), id);
  assert.deepEqual(errors, []);
  await context.close();
  const none = await open({ ...data, records: data.records.filter(r => r.level !== 'L0') });
  assert.equal(await none.page.locator('#unlisted').isHidden(), true, 'none left out: no line');
  await none.context.close();
});

// E53 (OSD-D43): the laptop "usable within 2 s" line is a recorded known miss, said on this page.
test('status.html says the known miss: the laptop 2 s line, the latest readings and their dates', async () => {
  const { context, page, errors, unexpected } = await open();
  const text = await page.locator('#known-miss').innerText();
  for (const s of ['2000 ms', '3487 ms in Safari', '1 Dec 2026', 'median 1465 ms', 'Being worked on',
    // E55 slice E: the owner's Chrome reading of 1 Dec, a return visit
    'Chrome on the same MacBook (1 Dec 2026, a return visit) it took 10792 ms', '60 of 60 frames a second', 'not yet verified',
    // E55 slice F: the owner's Safari reading of 2 Dec, after the fixes of 1 Dec; the earlier ones kept as history
    'Safari on the maintainer\'s MacBook on 2 Dec 2026 (build e9ac80a, after the fixes of 1 Dec)', '850 px wide', 'usable after 890 ms',
    'the list after 211 ms', '59.9 frames a second while dragging and zooming', 'Earlier readings'])
    assert.ok(text.replace(/\s+/g, ' ').includes(s.replace(/\s+/g, ' ')), `${s} in "${text}"`);
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  await context.close();
});

// E53: the side pages in the house look: the night-blue bar names the site and leads to the map and
// to each other; nothing scrolls sideways on a phone.
test('the side pages carry the house bar back to the map and fit a phone', async () => {
  for (const [p, width] of [['how.html', 1200], ['status.html', 1200], ['starters.html', 1200], ['how.html', 390], ['status.html', 390], ['starters.html', 390]]) {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    const unexpected = [];
    await offline(context, unexpected);
    const page = await context.newPage(), errors = errorsOf(page);
    await page.goto(server.url + p);
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('#top a.home').getAttribute('href'), './', p);
    assert.equal(await page.locator('#top nav a[href="./"]').innerText(), 'Map', p);
    assert.equal(await page.locator(`#top nav a[aria-current="page"]`).getAttribute('href'), p, p);
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('top')).backgroundColor), 'rgb(16, 24, 36)', p);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${p} at ${width}: no sideways scroll`);
    await page.screenshot({ path: join(OUT, `side-${p.replace('.html', '')}-${width}.png`) });
    assert.deepEqual(errors, [], p);
    assert.deepEqual(unexpected, [], p);
    await context.close();
  }
});
