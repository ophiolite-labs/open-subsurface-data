// E61: Ask on the site. The module's answerer against the 18 goldens of ask/1 over the fixture tables (served
// by a route, as the site serves data/tables/), the file checks, and (slice 2) the panel and the marks.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, serve, launch, errorsOf } from './harness.mjs';
import { frontOffline, frontReady } from './front-harness.mjs';

const FIX = join(ROOT, 'tests', 'fixtures', 'ask');
const CALLS = JSON.parse(await readFile(join(FIX, 'golden', 'calls.json'), 'utf8'));
let server, browser;
before(async () => { server = await serve(); browser = await launch(); });
after(async () => { await browser.close(); server.close(); });

// The fixture tables at data/tables/ (the page's own address for them); `tamper` changes one file's bytes.
export async function fixtureTables(context, { tamper, log } = {}) {
  await context.route(/\/data\/tables\/[^/]+$/, async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    let body;
    try { body = await readFile(join(FIX, 'tables', name)); } catch { return route.fulfill({ status: 404, body: '' }); }
    if (tamper === name) body = Buffer.concat([body.subarray(0, body.length - 2), Buffer.from('9\n')]);
    if (log) log.push(name);
    return route.fulfill({ body, contentType: name.endsWith('.json') ? 'application/json' : 'text/csv' });
  });
}

async function engine(opts) {
  const context = await browser.newContext();
  await frontOffline(context);
  await fixtureTables(context, opts);
  const page = await context.newPage(), errors = errorsOf(page);
  await page.goto(server.url + 'how.html');
  await page.addScriptTag({ url: server.url + 'ask.js' });
  return { context, page, errors };
}

test('E61 (acceptance 1) all 18 goldens: the module\'s canonical answer equals the golden\'s, byte for byte', async () => {
  const { context, page, errors } = await engine();
  assert.equal(CALLS.length, 18);
  for (const c of CALLS) {
    const want = (await readFile(join(FIX, 'golden', c.golden), 'utf8')).replace(/\n$/, '');
    const got = await page.evaluate(async ({ q, w }) => { const E = window.osdAskEngine; return E.canonical(await E.ask(q, 'data/tables/', { withhold: w })); },
      { q: c.question, w: c.withhold });
    assert.equal(got, want, c.golden);
    if (!c.withhold.length) {   // the same answer from the address form
      const addr = JSON.parse(want).address;
      assert.equal(await page.evaluate(async a => { const E = window.osdAskEngine; return E.canonical(await E.ask(a, 'data/tables/')); }, addr), want, `${c.golden} by its address`);
    }
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('E61 (acceptance 3, the answerer) addresses refused in the engine\'s words: unknown, out of order, missing, bad values', async () => {
  const { context, page, errors } = await engine();
  const refusal = a => page.evaluate(async a => { try { await window.osdAskEngine.ask(a, 'data/tables/'); return null; } catch (e) { return e.message; } }, a);
  // The sentences are src/osd/ask.py's (parse_address, check_question with jsonschema 4's words).
  assert.equal(await refusal('ask=wells_in_area&area_kind=licence&area=ZZ:9046&colour=red&count_only=false'),
    'Not an ask/1 address: wells_in_area takes area_kind, area, count_only, each once, in that order; got area_kind, area, colour, count_only.');
  assert.equal(await refusal('ask=wells_in_area&area=ZZ:9046&area_kind=licence&count_only=false'),
    'Not an ask/1 address: wells_in_area takes area_kind, area, count_only, each once, in that order; got area, area_kind, count_only.');
  assert.equal(await refusal('ask=wells_in_area&area_kind=licence&area=ZZ:9046'),
    'Not an ask/1 address: wells_in_area takes area_kind, area, count_only, each once, in that order; got area_kind, area.');
  assert.equal(await refusal('ask=wells_everywhere&count_only=false'),
    "Not an ask/1 address: 'ask=wells_everywhere&count_only=false' (it starts 'ask=' and one of wells_in_area, wells_reached_unit, wells_in_area_reached_unit, units_met_by_well).");
  assert.equal(await refusal('ask=wells_in_area&area_kind=licence&area=ZZ:9046&count_only=yes'), "Not an ask/1 address: count_only is true or false, not 'yes'.");
  assert.equal(await refusal('ask=wells_in_area&area_kind=block&area=ZZ:9046&count_only=false'),
    "Not an ask/1 question: area_kind: 'block' is not one of ['country', 'province', 'basin', 'licence'].");
  assert.equal(await refusal('ask=wells_reached_unit&publisher=Fix%20A&unit=F1&count_only=false'),
    "Not an ask/1 question: publisher: 'Fix A' does not match '^[a-z0-9]+(-[a-z0-9]+)*$'.");
  assert.deepEqual(errors, []);
  await context.close();
});

test('E61 (acceptance 3, the files) a table whose bytes are not the ones its header names is refused, with both digests', async () => {
  const { context, page, errors } = await engine({ tamper: 'wells.csv' });
  const msg = await page.evaluate(async () => { try { await window.osdAskEngine.ask('ask=wells_in_area&area_kind=licence&area=ZZ:9046&count_only=false', 'data/tables/'); return null; } catch (e) { return [e.constructor.name, e.message]; } });
  assert.equal(msg[0], 'TablesError');
  assert.match(msg[1], /^wells\.csv: its bytes are not the ones wells\.json names: sha256 [0-9a-f]{64} \(1300 bytes\), the header says d1f2305a3ab3ff63fa40acfbe03cf14c1e7cec30c75d9d050e3d563958f93b8f \(1300 bytes\)$/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('E61 only the tables the question needs are fetched (wells_in_area: the wells pair), each once per visit', async () => {
  const log = [];
  const { context, page } = await engine({ log });
  await page.evaluate(() => window.osdAskEngine.ask('ask=wells_in_area&area_kind=licence&area=ZZ:9046&count_only=false', 'data/tables/'));
  assert.deepEqual(log, ['wells.json', 'wells.csv']);
  await page.evaluate(() => window.osdAskEngine.ask('ask=wells_in_area_reached_unit&area_kind=licence&area=ZZ:9046&publisher=fixa&unit=F1&count_only=false', 'data/tables/'));
  assert.deepEqual(log, ['wells.json', 'wells.csv', 'wells.json', 'tops.json', 'tops.csv', 'units.json', 'units.csv'], 'the wells file not fetched again; the headers are read at each question');
  await context.close();
});

// ---- slice 2: the panel, the marks, the address beside the page's own keys -------------------------------
const TEST_CASE = 'ask=wells_in_area_reached_unit&area_kind=licence&area=ZZ:9046&publisher=fixa&unit=F1&count_only=false';
const GOLDEN = async g => JSON.parse(await readFile(join(FIX, 'golden', g), 'utf8'));
async function front(hash, { viewport = { width: 1400, height: 900 }, tamper, log } = {}) {
  const context = await browser.newContext({ viewport });
  await frontOffline(context);
  await fixtureTables(context, { tamper });
  if (log) context.on('request', r => log.push(new URL(r.url()).pathname));
  const page = await context.newPage(), errors = errorsOf(page);
  await page.goto(server.url + (hash ? '#' + hash : ''));
  await frontReady(page);
  return { context, page, errors };
}
const answered = page => page.waitForFunction(() => { const a = document.getElementById('ask'); return a && (a.querySelector('.sentence') || a.querySelector('.state.bad')); }, null, { timeout: 30000 });

test('E61 (acceptance 2) the test case\'s address shows the golden sentence, its rows with source, licence and day read, marks exactly those wells; Close returns the list', async () => {
  const g = await GOLDEN('06-test-case.json');
  const { context, page, errors } = await front(TEST_CASE);
  await answered(page);
  assert.equal(await page.locator('#ask .sentence').innerText(), g.sentence);
  assert.equal(await page.locator('#ask .depth').innerText(), g.depth);
  assert.equal(await page.locator('#list').isHidden(), true, 'the panel is in the list\'s place');
  const rows = await page.locator('#ask tbody tr').evaluateAll(trs => trs.map(tr => [tr.dataset.well, ...[...tr.cells].map(td => td.innerText)]));
  assert.deepEqual(rows.map(r => r[0]), g.rows.map(r => r.well));
  const head = await page.locator('#ask thead th').allInnerTexts();
  for (const [i, r] of g.rows.entries()) {
    const cell = h => rows[i][1 + head.findIndex(x => x.toLowerCase() === h)];
    assert.equal(cell('well'), r.name); assert.equal(cell('id'), r.publisher_id);
    assert.equal(cell('source'), r.source); assert.equal(cell('licence'), r.licence); assert.equal(cell('read'), r.read);
  }
  assert.match(await page.locator('#ask .q').innerText(), /^Which wells in licence PL 9046 \(ZZ:9046\) have a published top of HUGIN FM \(Fixture A, unit F1\)\?$/);
  assert.match(await page.locator('#ask .from').innerText(), /wells\/1, built 2026-12-02; sources read: fixa\/register \(2026-12-01\), fixb\/register \(2026-12-01\)/);
  assert.equal(await page.locator('#ask .link input').inputValue(), server.url + '#' + g.address);
  assert.equal(await page.locator('#ask .self code').innerText(), 'osd ask wells_in_area_reached_unit --area-kind licence --area ZZ:9046 --publisher fixa --unit F1');
  const said = await page.locator('#ask').innerText();   // OSD-D44 and OSD-D49: no bag words, no checking levels
  assert.doesNotMatch(said, /\b(bags?|baskets?|carts?|shop(s|ping|ped)?)\b/i);
  assert.doesNotMatch(said, /\bL[0-4]\b/);
  await page.evaluate(() => new Promise(r => { window.osdMap.once('idle', r); window.osdMap.triggerRepaint(); }));
  const marked = await page.evaluate(() => window.osdMap.queryRenderedFeatures({ layers: ['ask-wells'] }).map(f => f.properties.well));
  assert.deepEqual([...new Set(marked)].sort(), g.rows.map(r => r.well).sort(), 'exactly the answer\'s wells');
  const top = await page.evaluate(() => window.osdMap.getStyle().layers.at(-1).id);
  assert.equal(top, 'ask-wells', 'marked above everything else');
  assert.ok(await page.evaluate(() => { const b = window.osdMap.getBounds(); return b.contains([2.1, 58.4]); }), 'the view went to them (no map= in the address)');
  await page.locator('#ask .close').click();
  await page.locator('#list').waitFor();
  assert.equal(await page.locator('#ask').count(), 0);
  assert.equal(await page.evaluate(() => !!window.osdMap.getLayer('ask-wells')), false, 'the marks go with it');
  assert.doesNotMatch(await page.evaluate(() => location.hash), /ask=/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('E61 (acceptance 2) the address without ask= requests neither ask.js nor any table; with ask= beside map= the map keeps its view and the page\'s keys stay in the address', async () => {
  const log = [];
  const { context, page } = await front('map=5.00/57.0000/3.0000', { log });
  await page.waitForTimeout(1500);
  assert.deepEqual(log.filter(p => /ask\.js|\/data\/tables\//.test(p)), [], 'nothing of ask in the plain address');
  await context.close();
  const { context: c2, page: p2, errors } = await front(`${TEST_CASE}&map=5.00/57.0000/3.0000&k=wellbore-logs`);
  await answered(p2);
  assert.equal(await p2.evaluate(() => window.osdMap.getZoom().toFixed(2)), '5.00', 'map= kept');
  await p2.evaluate(() => window.osdMap.jumpTo({ center: [3.2, 57.1], zoom: 5.5 }));
  await p2.waitForFunction(() => /map=5\.50/.test(location.hash));
  const h = await p2.evaluate(() => location.hash);
  assert.ok(h.startsWith('#' + TEST_CASE), h);
  assert.match(h, /k=wellbore-logs/);
  await p2.locator('#ask .close').click();
  await p2.locator('#list').waitFor();
  assert.equal(await p2.locator('#bar #kinds .chip[aria-pressed="true"]').allInnerTexts().then(t => t.map(x => x.replace(/\s*\d+$/, ''))).then(t => t.join()), 'Well logs', 'the page\'s keys take effect');
  assert.deepEqual(errors, []);
  await c2.close();
});

test('E61 (acceptance 3) refusals in the panel: an unknown argument, one out of order, an area not in the tables; a table whose bytes do not match shows the mismatch and no rows', async () => {
  for (const [hash, want] of [
    ['ask=wells_in_area&area_kind=licence&area=ZZ:9046&colour=red&count_only=false', 'Not an ask/1 address: wells_in_area takes area_kind, area, count_only, each once, in that order; got area_kind, area, colour, count_only.'],
    ['ask=wells_in_area&area=ZZ:9046&area_kind=licence&count_only=false', 'Not an ask/1 address: wells_in_area takes area_kind, area, count_only, each once, in that order; got area, area_kind, count_only.']]) {
    const { context, page, errors } = await front(hash);
    await answered(page);
    assert.equal(await page.locator('#ask .state.bad').innerText(), want);
    assert.equal(await page.locator('#ask tbody tr').count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
  }
  const g = await GOLDEN('17-refused-unknown-area.json');
  let { context, page, errors } = await front(g.address);
  await answered(page);
  assert.equal(await page.locator('#ask .sentence').innerText(), g.sentence);
  assert.equal(await page.locator('#ask tbody tr').count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
  ({ context, page, errors } = await front(TEST_CASE, { tamper: 'wells.csv' }));
  await answered(page);
  assert.match(await page.locator('#ask .state.bad').innerText(), /^The tables could not be used: wells\.csv: its bytes are not the ones wells\.json names: sha256 [0-9a-f]{64} \(1300 bytes\), the header says d1f2305a/);
  assert.equal(await page.locator('#ask .sentence').count(), 0);
  assert.equal(await page.locator('#ask tbody tr').count(), 0, 'no rows');
  assert.deepEqual(errors, []);
  await context.close();
});

test('E61 (acceptance 5) the panel covers no map control at 1280, 850 and 393 px; every row is reachable by scrolling', async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 850, height: 929 }, { width: 393, height: 690 }]) {
    const { context, page, errors } = await front(TEST_CASE, { viewport });
    await answered(page);
    const ask = await page.locator('#ask').boundingBox();
    const controls = await page.locator('.maplibregl-ctrl, #bar').evaluateAll(es => es.filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return { c: e.className, x: r.x, y: r.y, w: r.width, h: r.height }; }));
    assert.deepEqual(controls.filter(c => c.w && c.h && ask.x < c.x + c.w && c.x < ask.x + ask.width && ask.y < c.y + c.h && c.y < ask.y + ask.height), [], `${viewport.width}: the panel covers nothing`);
    await page.locator('#ask tbody tr').last().scrollIntoViewIfNeeded();
    assert.ok(await page.locator('#ask tbody tr').last().isVisible(), `${viewport.width}: the last row is reachable`);
    await page.screenshot({ path: join(ROOT, 'build', 'site-test', 'front', `e61-ask-${viewport.width}.png`) });
    assert.deepEqual(errors, []);
    await context.close();
  }
});
