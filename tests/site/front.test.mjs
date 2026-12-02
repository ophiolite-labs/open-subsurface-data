// The journey of the family "The map as a shop" (docs/program/charters/MAP-AS-A-SHOP-family.md):
// fifteen steps by name, over / (the front page since E53). A step no merged slice lights yet is a test.todo naming its
// epic. Offline, over the build in site/data (`make build`); run by `make site-test`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ROOT, serve, launch, errorsOf } from './harness.mjs';
import { frontOffline, frontReady, asChecked } from './front-harness.mjs';

const OUT = join(ROOT, 'build', 'site-test', 'front');
const run = promisify(execFile);
let server, browser;
before(async () => { await mkdir(OUT, { recursive: true }); server = await serve(); browser = await launch(); });
after(async () => { await browser.close(); server.close(); });

const DESKTOP = { width: 1400, height: 900 }, PHONE = { width: 390, height: 844 };
const NORTH_SEA = 'map=5.00/57.0000/3.0000', WORLD = 'map=0.50/20.0000/0.0000';
const committed = asChecked(JSON.parse(await readFile(join(ROOT, 'site', 'data', 'records.json'), 'utf8')));   // as the harness serves it (E56)
const committedAreas = JSON.parse(await readFile(join(ROOT, 'site', 'data', 'areas.json'), 'utf8').catch(() => '{"kinds":{}}'));
const files = (await readFile(join(ROOT, 'site', 'data', 'files.txt'), 'utf8').catch(() => '')).split('\n').map(l => l.split('\t')[0]); // name, size, fingerprint (E50)
const noTiles = !files.includes('outlines.pmtiles') && (process.env.CI ? false : 'no data/outlines.pmtiles (tippecanoe not installed)');

async function open(hash = '', { viewport = DESKTOP, routes, page: path = '' } = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const unexpected = [];
  await frontOffline(context, unexpected);
  if (routes) await routes(context);
  const page = await context.newPage();
  const errors = errorsOf(page);
  await page.goto(server.url + path + (hash ? '#' + hash : ''));
  await frontReady(page);
  return { context, page, errors, unexpected };
}

// ---- The rule of design 3, written again here: the test does not ask the page how it decides ----
// A record meets the window by its bbox, else the box of the countries the build placed it in
// (records[].areas.country, the boxes from areas.json), else it has no place and is listed only below
// the world zoom; wholly inside first, then by title. On the globe with the whole earth in view, every
// dataset is listed (E48 design 5).
const collator = new Intl.Collator('en');
async function windowOf(page) {
  return page.evaluate(() => { const b = window.osdMap.getBounds();
    const c = window.osdMap.getCanvas(), globe = (window.osdMap.getProjection() || {}).type === 'globe';
    return { w: b.getWest(), e: b.getEast(), s: b.getSouth(), n: b.getNorth(), zoom: window.osdMap.getZoom(),
      earth: globe && 512 * 2 ** window.osdMap.getZoom() / Math.PI <= Math.min(c.clientWidth, c.clientHeight), worldZoom: window.osdShop.worldZoom }; });
}
function boxOf(r, areas) {
  if (r.region && r.region.bbox) return r.region.bbox;
  const bs = ((r.areas || {}).country || []).map(id => ((areas.kinds.country || {}).areas || []).find(a => a.area_id === id)).filter(Boolean).map(a => a.bbox);
  if (bs.length < 2) return bs[0];
  if (bs.some(b => b[0] > b[2])) return [-180, Math.min(...bs.map(b => b[1])), 180, Math.max(...bs.map(b => b[3]))];
  return [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))];
}
function expected(recs, win, areas = committedAreas) {
  if (win.earth) Object.assign(win, { w: -180, e: 180, s: -90, n: 90, zoom: -1 });
  // the window's longitudes on [-180, 180]: one interval, two across the antimeridian, all when it wraps
  const w0 = ((win.w + 180) % 360 + 360) % 360 - 180, e0 = w0 + (win.e - win.w);
  const wr = win.e - win.w >= 360 ? [[-180, 180]] : e0 > 180 ? [[w0, 180], [-180, e0 - 360]] : [[w0, e0]];
  const inside = [], meets = [], noplace = [];
  for (const r of recs) {
    const b = boxOf(r, areas);
    if (!b) { if (win.zoom < win.worldZoom) noplace.push(r); continue; }
    const [w, s, e, n] = b, br = w <= e ? [[w, e]] : [[w, 180], [-180, e]];
    if (s > win.n || n < win.s || !br.some(([a, c]) => wr.some(([x, y]) => a <= y && c >= x))) continue;
    (s >= win.s && n <= win.n && br.every(([a, c]) => wr.some(([x, y]) => a >= x && c <= y)) ? inside : meets).push(r);
  }
  const t = (a, b) => collator.compare(a.title, b.title) || (a.id < b.id ? -1 : 1);
  return { ids: [...inside.sort(t), ...meets.sort(t)].map(r => r.id), noplace: noplace.sort(t).map(r => r.id) };
}
const listed = page => page.evaluate(() => ({ ids: window.osdShop.listIds(), noplace: window.osdShop.noPlaceIds(),
  dom: [...document.querySelectorAll('#list > ul > li')].map(l => l.dataset.id),
  domNoplace: [...document.querySelectorAll('#noplace li')].map(l => l.dataset.id),
  count: document.getElementById('count').textContent }));
const moveTo = (page, center, zoom) => page.evaluate(([center, zoom]) => new Promise(ok => {
  window.osdMap.once('moveend', () => setTimeout(ok, 0)); window.osdMap.jumpTo({ center, zoom }); }), [center, zoom]);

async function assertListFollows(page, recs, where, areas) {
  const win = await windowOf(page), want = expected(recs, win, areas), got = await listed(page);
  assert.deepEqual(got.ids, want.ids, `${where}: the list is the window's set, wholly inside first, then by title`);
  assert.deepEqual(got.noplace, want.noplace, `${where}: no place stated`);
  assert.deepEqual(got.dom, got.ids, `${where}: the rows drawn are the list`);
  assert.deepEqual(got.domNoplace, got.noplace);
  const n = got.ids.length + got.noplace.length;
  assert.equal(new Set([...got.ids, ...got.noplace]).size, n, `${where}: no dataset twice`);
  assert.equal(got.count, `${n} dataset${n === 1 ? '' : 's'}`);   // E55 (point 4): no "in this view"
  return got;
}

// ---- Fixtures in the shape the old front page tests used: files on a local origin, the verifier's assets ----
const FIXTURE = { 'opm--norne': { 'norne/NORNE_ATW2013.DATA': 'RUNSPEC\nTITLE\nNORNE fixture\n' },
  'sodir--factpages': { 'wellbore_exploration_all.csv': 'wlbName,wlbWell\n1/9-1,1/9-1\n' } };
const MIRRORED = { record_id: 'opm/norne', path: 'norne/NORNE_ATW2013.EGRID', body: 'EGRID fixture\n' };
let fixture;
before(async () => {
  const bodies = Object.fromEntries(Object.values(FIXTURE).flatMap(o => Object.entries(o)).map(([k, b]) => ['/' + k, b]));
  bodies['/mirror/' + MIRRORED.path] = MIRRORED.body;
  const srv = createServer((req, res) => bodies[req.url] ? res.writeHead(200).end(bodies[req.url]) : res.writeHead(404).end());
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const at = `http://127.0.0.1:${srv.address().port}`;
  const digest = b => createHash('sha256').update(b).digest('hex');
  const assets = Object.fromEntries(Object.entries(FIXTURE).map(([cid, fs]) => [cid, Object.fromEntries(Object.entries(fs)
    .map(([k, b]) => [k, { href: `${at}/${k}`, title: k, roles: ['data'], 'file:size': Buffer.byteLength(b), 'file:checksum': '1220' + digest(b) }]))]));
  const copies = [{ record_id: MIRRORED.record_id, path: MIRRORED.path, sha256: digest(MIRRORED.body), bytes: Buffer.byteLength(MIRRORED.body),
    href: `${at}/mirror/${MIRRORED.path}` }];
  fixture = { assets, copies, close: () => srv.close() };
});
after(() => fixture.close());
const withAssets = async c => {
  await c.route('**/data/collections.json', async route => {
    const body = JSON.parse(await (await route.fetch()).text());
    for (const col of body.collections) if (fixture.assets[col.id]) col.assets = fixture.assets[col.id];
    return route.fulfill({ json: body });
  });
  await c.route('**/data/mirror.json', route => route.fulfill({ json: { copies: fixture.copies } }));
};
const byId = Object.fromEntries(committed.records.map(r => [r.id, r]));
const withRecords = recs => c => c.route('**/data/records.json', route => route.fulfill({ json: { ...committed, count: recs.length, records: recs } }));

// The E27 and E43 fixture builds (osd.build over the committed fixtures), in this file's own folder.
const py = (code, ...args) => run(process.env.UV || 'uv', ['run', '--quiet', 'python', '-c', code, ...args], { cwd: ROOT });
const whyBuilt = (async () => {
  const dir = join(OUT, 'e27');
  await py('import sys; from pathlib import Path; from osd.build import build; build(Path(sys.argv[1]), Path(sys.argv[2]), mirror_dir=Path(sys.argv[3]))',
    dir, join(ROOT, 'tests', 'fixtures', 'site', 'verification'), join(OUT, 'e27-no-mirror'));
  return JSON.parse(await readFile(join(dir, 'records.json'), 'utf8'));
})();
const withWhy = async c => { const body = await whyBuilt; await c.route('**/data/records.json', route => route.fulfill({ json: body })); };
const F3 = 'terranubis/f3-demo-2020', FX = join(ROOT, 'tests', 'fixtures', 'starters'), E43 = join(OUT, 'e43');
const starterBuilt = (async () => {
  await py('import sys, shutil; from pathlib import Path; from osd.build import build\n' +
    'out, fx, custody, mirror = map(Path, sys.argv[1:5])\n' +
    'shutil.rmtree(mirror, ignore_errors=True); shutil.copytree(custody, mirror / "custody")\n' +
    'build(out, fx / "verification", mirror_dir=mirror, records_dir=fx / "records", starters_dir=fx / "packs", source_commit="1" * 40, verification_commit="2" * 40)',
    E43, FX, join(ROOT, 'tests', 'fixtures', 'custody'), join(OUT, 'e43-mirror'));
  const fx = JSON.parse(await readFile(join(E43, 'records.json'), 'utf8'));
  return { records: Object.fromEntries(fx.records.map(r => [r.id, r])), starters: JSON.parse(await readFile(join(E43, 'starters.json'), 'utf8')) };
})();
const withStarters = (edit = r => r) => async c => {
  const fx = await starterBuilt;
  await c.route('**/data/records.json', async route => {
    const body = JSON.parse(await (await route.fetch()).text());
    body.records = body.records.map(r => fx.records[r.id] ? edit(fx.records[r.id], body) : r);
    return route.fulfill({ json: body });
  });
  await c.route('**/data/starters.json', route => route.fulfill({ json: fx.starters }));
  await c.route('**/data/starters/**', route => route.fulfill({ contentType: 'application/json',
    path: join(E43, 'starters', decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\/data\/starters\//, ''))) }));
};

// The page's one checks of the owner's rules (R-S2, R-S6), on any view.
async function assertOwnerRules(page) {
  assert.equal(await page.locator('legend, .legend, [class*="legend"], [id*="legend"]').count(), 0, 'no legend');
  if (!/[#&]k=/.test(await page.evaluate(() => location.hash))) assert.equal(await page.locator('#strip .looks').isHidden(), true, 'E56: no looks with no kind pressed');
  const top = await page.locator('#top a').evaluateAll(as => as.map(a => a.getAttribute('href')));
  assert.deepEqual(top.filter(h => /how|status|starters/.test(h)), [], 'no link to how, status or starters in the top bar');
  assert.equal(await page.getByText(/Open in Ophiolite/i).count(), 0, 'no "Open in Ophiolite" (R-S6)');
  // E48 design 2 and acceptance 6: the area layers have one colour each, no data-driven colour, no legend.
  const paints = await page.evaluate(() => window.osdMap.getStyle().layers.filter(l => /^areas-/.test(l.id)).map(l => [l.id, l.paint || {}]));
  for (const [id, paint] of paints) for (const k of ['fill-color', 'line-color', 'text-color', 'text-halo-color'])
    if (k in paint) assert.equal(typeof paint[k], 'string', `${id} ${k} is one colour, not an expression`);
}
const noHorizontalScroll = page => page.evaluate(() => [document.documentElement, document.body, ...document.querySelectorAll('#side, #list, #detail, #selection')]
  .filter(e => e.getClientRects().length).every(e => e.scrollWidth <= e.clientWidth));

// ---- J1 ----------------------------------------------------------------------------------------
async function j1(viewport, shot) {
  const { context, page, errors, unexpected } = await open('', { viewport });
  assert.equal(await page.locator('#q').isVisible(), true, 'the search bar');
  assert.match(await page.locator('#count').innerText(), /^\d+ datasets?$/);
  assert.ok(await page.locator('#list > ul > li').count() > 0, 'a list');
  assert.equal(await page.locator('#map canvas').isVisible(), true, 'the map');
  assert.equal(await page.locator('#sel-btn').isVisible(), true);
  await assertOwnerRules(page);
  if (shot) await page.screenshot({ path: join(OUT, shot) });
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  await context.close();
}
test('J1 opens the page and sees the search bar, a list and the map; no legend, no side pages needed', () => j1(DESKTOP, 'j1-desktop.png'));

// ---- J2 ----------------------------------------------------------------------------------------
async function j2(viewport, tag, more = '') {
  const { context, page, errors } = await open(NORTH_SEA + more, { viewport });
  const sea = await assertListFollows(page, committed.records, 'North Sea');
  assert.ok(sea.ids.includes('equinor/volve') && sea.ids.includes('sodir/factpages'), 'the North Sea holds Volve and the Sodir FactPages');
  await moveTo(page, [134, -25], 4);
  const au = await assertListFollows(page, committed.records, 'Australia');
  assert.ok(au.ids.length > 0 && !au.ids.includes('equinor/volve'), 'the list changed with the window');
  await moveTo(page, [0, 20], 0.5);
  const world = await assertListFollows(page, committed.records, 'world');
  if (viewport === DESKTOP) assert.equal(world.ids.length + world.noplace.length, committed.records.length, 'the world view lists every dataset once');
  assert.ok(world.noplace.length > 0, 'datasets with no place stated are listed at the world view only');
  if (tag) await page.screenshot({ path: join(OUT, `j2-world-${tag}.png`) });
  assert.deepEqual(errors, []);
  await context.close();
}
test('J1 (E55, points 4 and 5) the front page says neither "in this view" nor "checked this week"; the status table is one click away', async () => {
  for (const viewport of [DESKTOP, PHONE]) {
    const { context, page, errors } = await open(NORTH_SEA, { viewport });
    const text = await page.locator('body').innerText();
    assert.doesNotMatch(text, /in this view/i);
    assert.doesNotMatch(text, /checked this week/i);
    assert.equal(await page.locator('#checked').count(), 0, 'no count line');
    const link = page.locator('#pages a', { hasText: 'Status' });
    assert.equal(await link.isVisible(), true, 'the status link is in sight without opening anything');
    await link.click();
    await page.waitForURL(/status\.html$/);
    await page.waitForFunction(() => document.querySelectorAll('#status tbody tr').length > 0);
    assert.equal(await page.locator('#status tbody tr').count(), committed.records.length);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('J2 pans or zooms and the list is exactly the datasets of the map window, each once, with its count', () => j2(DESKTOP, 'desktop'));

test('J2 the list does not come from the tiles: with every map source removed it still follows the window', async () => {
  // records.json and the build's index of areas (records without a bbox are placed by their countries' boxes)
  const only = c => c.route('**/data/files.txt', route => route.fulfill({ body: 'records.json\nareas-country.json\ncollections.json\nmirror.json\n' }));
  const { context, page, errors } = await open(NORTH_SEA, { routes: only });
  await page.evaluate(() => new Promise(ok => { window.osdMap.once('idle', ok);
    window.osdMap.setStyle({ version: 8, sources: {}, layers: [] }, { diff: false }); }));
  assert.deepEqual(await page.evaluate(() => Object.keys(window.osdMap.getStyle().sources)), [], 'no source on the map');
  await assertListFollows(page, committed.records, 'North Sea, no sources');
  await moveTo(page, [134, -25], 4);
  const au = await assertListFollows(page, committed.records, 'Australia, no sources');
  assert.ok(au.ids.length > 0);
  assert.deepEqual(errors, []);
  await context.close();
});

// ---- J3 ----------------------------------------------------------------------------------------
test('J3 types in the search bar and the list and the map narrow', async () => {
  const { context, page, errors } = await open(NORTH_SEA);
  const before = await page.locator('#count').innerText();
  await page.fill('#q', 'volve');
  assert.deepEqual(await page.locator('#list li').evaluateAll(ls => ls.map(l => l.dataset.id)), ['equinor/volve']);
  assert.equal(await page.locator('#count').innerText(), '1 dataset');
  const filter = await page.evaluate(() => JSON.stringify(window.osdMap.getFilter('fields-fill')));
  assert.match(filter, /\["literal",\["equinor\/volve"\]\]/, 'the map narrows to the same ids');
  assert.match(await page.evaluate(() => location.hash), /q=volve/);
  await page.screenshot({ path: join(OUT, 'j3-volve.png') });
  await page.fill('#q', '');
  assert.equal(await page.locator('#count').innerText(), before, 'clearing restores the window\'s count');
  assert.deepEqual(errors, []);
  await context.close();
});

// ---- J4 ----------------------------------------------------------------------------------------
// ---- E56 (OSD-D49): the rule of the four words, written again here; the test does not ask the page ----
const WORD = r => { const l = Number(r.level.slice(1)), a = r.origin.access;
  return l < 1 ? null : a === 'purchase' ? 'buy' : a !== 'anonymous' && a !== 'api' ? 'step' : l >= 2 ? 'download' : 'publisher'; };
const WORD_TEXT = { download: 'Download', publisher: 'At the publisher', step: 'After a step', buy: 'To buy' };

test('J4 (E55, E56) clicks a word chip and a kind in the bar at the top: list and map narrow at once, the address carries both, a reload restores them; Filters keeps the rest', async () => {
  const body = await whyBuilt;
  const { context, page, errors } = await open(WORLD, { routes: withWhy });
  const all = (await listed(page)).ids.length + (await listed(page)).noplace.length;
  assert.equal(await page.locator('#filters').isHidden(), true, 'Filters are closed on arrival');
  const kind = 'wellbore-headers';
  const word = Object.keys(WORD_TEXT).find(w => body.records.some(r => r.kinds.includes(kind) && WORD(r) === w));
  await page.locator('#bar #kinds .chip', { hasText: /^Well headers$/ }).click();   // E55 (D): readable names, the slug in the address
  await page.locator('#bar #checks .chip', { hasText: new RegExp(`^${WORD_TEXT[word]}$`) }).click();
  assert.equal(await page.locator('#filters').isHidden(), true, 'no panel opened');
  const want = body.records.filter(r => r.kinds.includes(kind) && WORD(r) === word).map(r => r.id).sort();
  assert.ok(want.length > 0 && want.length < all, 'the fixture has some, not all');
  const got = await listed(page);
  assert.deepEqual([...got.ids, ...got.noplace].sort(), want, 'the list narrows: that kind, that word');
  const filter = await page.evaluate(() => JSON.stringify(window.osdMap.getFilter('fields-fill')));
  for (const id of want) assert.ok(filter.includes(JSON.stringify(id)), `the map keeps ${id}`);
  const hash = await page.evaluate(() => location.hash);
  assert.match(hash, /k=wellbore-headers/); assert.match(hash, new RegExp(`g=${word}`));
  assert.equal(await page.locator('#filters-btn .n').isHidden(), true, 'the bar\'s chips are not counted on the Filters button');
  await page.reload(); await frontReady(page);
  assert.deepEqual(await page.locator('#bar .chip[aria-pressed="true"]').allInnerTexts(), [WORD_TEXT[word], 'Well headers'], 'a reload restores them');
  const again = await listed(page);
  assert.deepEqual([...again.ids, ...again.noplace].sort(), want);
  await page.locator('#bar #checks .chip', { hasText: new RegExp(`^${WORD_TEXT[word]}$`) }).click();
  assert.doesNotMatch(await page.evaluate(() => location.hash), /g=/, 'a second click lets go');
  await page.locator('#filters-btn').click();
  assert.equal(await page.locator('#filters').isVisible(), true);
  assert.equal(await page.locator('#filters #kinds, #filters select, #minlevel').count(), 0, 'kind and level left the panel');
  for (const k of ['years', 'access', 'dated', 'starter']) assert.equal(await page.locator('#filters').getByText(new RegExp(k === 'years' ? 'Years' : k === 'access' ? 'How it is obtained' : k === 'dated' ? 'dated only' : 'with a starter project')).count(), 1, k);
  await page.locator('#access .chip', { hasText: /^Download$/ }).click();
  await page.locator('#filters-btn').click();
  assert.equal(await page.locator('#filters').isHidden(), true, 'the same button closes them');
  assert.equal(await page.locator('#filters-btn .n').innerText(), '1');
  assert.deepEqual(errors, []);
  await context.close();
});

// A set over the North Sea with every level and every access: twelve datasets, three at L0.
const ACCESSES = ['anonymous', 'registration', 'api', 'request', 'purchase'];
const mixed = () => committed.records.slice(0, 15).map((r, i) => ({ ...r, level: `L${i % 5}`, origin: { ...r.origin, access: ACCESSES[Math.floor(i / 3) % 5] },
  region: { country: 'NO', bbox: [2.8, 56.8, 3.2, 57.2] } }));
test('J4 (E56, OSD-D49) the bar\'s word chips are in the first viewport at 1280 × 800 and 393 × 690; "Download" keeps only those rows; an old #l=L2 presses Download, #l=L1 and #l=L0 are read past', async () => {
  const set = mixed();
  for (const viewport of [{ width: 1280, height: 800 }, { width: 393, height: 690 }]) {
    const { context, page, errors } = await open(NORTH_SEA, { viewport, routes: withRecords(set) });
    const chips = await page.locator('#bar #checks .chip').allInnerTexts();
    assert.deepEqual(chips, Object.keys(WORD_TEXT).filter(w => set.some(r => WORD(r) === w)).map(w => WORD_TEXT[w]));
    assert.equal(chips.length, 4);
    const first = await page.locator('#bar #checks .chip').first().boundingBox(), bar = await page.locator('#bar').boundingBox();
    assert.ok(first.y >= 0 && first.y + first.height <= viewport.height && first.x >= 0 && first.x + first.width <= viewport.width, 'the first chip is in the first viewport');
    assert.ok(bar.height <= 60, `one line (${bar.height} px)`);
    const map = await page.locator('#map').boundingBox();
    assert.ok(map.y >= bar.y + bar.height - 1, 'the bar never covers the map or its controls');
    await page.locator('#bar #checks .chip', { hasText: /^Download$/ }).click();
    const got = await listed(page), want = set.filter(r => WORD(r) === 'download').map(r => r.id).sort();
    assert.ok(want.length > 0);
    assert.deepEqual([...got.ids, ...got.noplace].sort(), want);
    assert.match(await page.evaluate(() => location.hash), /g=download/);
    if (viewport.width === 393) assert.ok(await noHorizontalScroll(page), 'the page does not scroll sideways; only the bar does');
    await context.close();
    const old = await open(`l=L2&${NORTH_SEA}`, { viewport, routes: withRecords(set) });
    const o = await listed(old.page);
    assert.deepEqual([...o.ids, ...o.noplace].sort(), want, '#l=L2 presses Download');
    assert.deepEqual(await old.page.locator('#bar .chip[aria-pressed="true"]').allInnerTexts(), ['Download']);
    await old.context.close();
    for (const l of ['l=L1', 'l=0']) {
      const low = await open(`${l}&${NORTH_SEA}`, { viewport, routes: withRecords(set) });
      const w = await listed(low.page);
      assert.deepEqual([...w.ids, ...w.noplace].sort(), set.filter(r => WORD(r)).map(r => r.id).sort(), `#${l} is read past`);
      assert.deepEqual(await low.page.locator('#bar .chip[aria-pressed="true"]').allInnerTexts(), []);
      assert.deepEqual(low.errors, []);
      await low.context.close();
    }
    assert.deepEqual([...errors, ...old.errors], []);
  }
});

test('E56 (OSD-D49, point 1) the rule: the word of each of the 25 pairs of access and level', async () => {
  const { context, page, errors } = await open(NORTH_SEA);
  const pairs = ACCESSES.flatMap(a => [0, 1, 2, 3, 4].map(l => [a, `L${l}`]));
  const got = await page.evaluate(ps => ps.map(([a, l]) => window.osdShop.getOf(a, l)), pairs);
  const want = { anonymous: [null, 'publisher', 'download', 'download', 'download'], api: [null, 'publisher', 'download', 'download', 'download'],
    registration: [null, 'step', 'step', 'step', 'step'], request: [null, 'step', 'step', 'step', 'step'], purchase: [null, 'buy', 'buy', 'buy', 'buy'] };
  assert.deepEqual(got, pairs.map(([a, l]) => want[a][Number(l[1])]));
  assert.equal(got.length, 25);
  assert.deepEqual(errors, []);
  await context.close();
});

test('E56 (OSD-D49, points 3, 4) a dataset at L0 is not listed: not in the list, the map, search or counts; its old address says so in one line; every listed row gives exactly one link, by its word', async () => {
  const set = mixed(), gone = set.find(r => r.level === 'L0'), shown = set.filter(r => WORD(r));
  const { context, page, errors } = await open(`${NORTH_SEA}`, { routes: withRecords(set) });
  const got = await listed(page);
  assert.deepEqual([...got.ids, ...got.noplace].sort(), shown.map(r => r.id).sort(), 'the list: only the checked');
  assert.equal(await page.locator('#count').innerText(), `${shown.length} datasets`, 'the count');
  const mapIds = await page.evaluate(() => JSON.stringify([window.osdMap.getFilter('boxes'), window.osdMap.getFilter('fields-fill'),
    window.osdMap.getSource('boxes')._data]));
  for (const r of set.filter(r => !WORD(r))) assert.ok(!mapIds.includes(JSON.stringify(r.id)), `${r.id} is not on the map`);
  // every listed row: one link; Download a button that gets the data, the others the publisher's page in a new tab
  const links = await page.locator('#list li').evaluateAll(ls => ls.map(li => { const g = li.querySelectorAll('.getlink');
    return { id: li.dataset.id, n: g.length, word: g[0] && g[0].dataset.word, text: g[0] && g[0].textContent, tag: g[0] && g[0].tagName,
      href: g[0] && g[0].getAttribute('href'), target: g[0] && g[0].getAttribute('target') }; }));
  const byIdSet = Object.fromEntries(set.map(r => [r.id, r]));
  const neither = links.filter(l => l.n !== 1 || (l.word === 'download' ? l.tag !== 'BUTTON' : !(l.tag === 'A' && l.href && l.target === '_blank')));
  assert.deepEqual(neither, [], 'every listed dataset has exactly one of the two kinds of link');
  for (const l of links) {
    assert.equal(l.word, WORD(byIdSet[l.id]), l.id); assert.equal(l.text, WORD_TEXT[l.word], l.id);
    if (l.word !== 'download') assert.equal(l.href, byIdSet[l.id].origin.url, l.id);
  }
  // Download selects the dataset and opens the Selection, where "Get the data" is
  const dl = links.find(l => l.word === 'download');
  await page.locator(`#list li[data-id="${dl.id}"] .getlink`).click();
  assert.equal(await page.locator('#selection').isVisible(), true, 'the Selection opens');
  assert.equal(await page.locator('#sel-btn .n').innerText(), '1');
  assert.equal(await page.locator('#selection .get h3').innerText(), 'Get the data');
  // search: its title finds nothing
  await page.locator('#q').fill(gone.title);
  assert.ok(!(await page.evaluate(() => [...window.osdShop.listIds(), ...window.osdShop.noPlaceIds()])).includes(gone.id), 'search does not find it');
  assert.deepEqual(errors, []);
  await context.close();
  // its old address: one line, the publisher's page, nothing opened or selected
  const old = await open(`sel=${encodeURIComponent(gone.id)}&pick=${encodeURIComponent(gone.id)}&${NORTH_SEA}`, { routes: withRecords(set) });
  const line = old.page.locator('#gone');
  assert.equal(await line.isVisible(), true);
  assert.match(await line.innerText(), /^We could not check this dataset, so it is not listed\. The publisher's page: /);
  assert.equal(await line.locator('a').getAttribute('href'), gone.origin.url);
  assert.equal(await old.page.locator('#detail').isHidden(), true, 'nothing opened');
  assert.equal(await old.page.locator('#sel-btn .n').innerText(), '0', 'nothing selected');
  assert.deepEqual(old.errors, []);
  await old.context.close();
});

// ---- J5 ----------------------------------------------------------------------------------------
const styleOf = page => page.evaluate(() => JSON.stringify(window.osdMap.getStyle().layers));
async function j5(viewport, more = '') {
  const { context, page, errors } = await open(NORTH_SEA + more, { viewport });
  const row = page.locator('#list > ul > li').first(), id = await row.getAttribute('data-id');
  const plus = row.locator('.plus');
  const box = await plus.boundingBox();
  if (viewport === PHONE) assert.ok(box.width >= 44 && box.height >= 44, `the plus is at least 44 px (${box.width}×${box.height})`);
  assert.equal(await plus.getAttribute('aria-pressed'), 'false');
  const before = await styleOf(page);
  await plus.click();
  assert.equal(await plus.getAttribute('aria-pressed'), 'true', 'the plus became a tick');
  assert.equal(await page.locator('#sel-btn .n').innerText(), '1');
  await page.waitForTimeout(300);
  assert.equal(await styleOf(page), before, 'the map\'s layers and paint are the same (no selection colour)');
  assert.match(await page.evaluate(() => location.hash), new RegExp(`pick=${id.replace('/', '\\/')}`));
  assert.equal(await page.locator('#detail').isHidden(), true, 'the plus does not open the row');
  await plus.focus(); await page.keyboard.press('Enter');
  assert.equal(await plus.getAttribute('aria-pressed'), 'false', 'keyboard reachable; a second press takes it out');
  assert.equal(await page.locator('#sel-btn .n').innerText(), '0');
  assert.deepEqual(errors, []);
  await context.close();
}
test('J5 presses the green plus on a row: it becomes a tick, the Selection count goes up; nothing on the map changes colour', () => j5(DESKTOP));

// ---- J6 ----------------------------------------------------------------------------------------
test('J6 (E56, answer 5) a row\'s small icon says what the click-through costs (sign-in, on request, purchase); beside Download and At the publisher there is none', async () => {
  const base = byId['opm/norne'];
  const set = ['anonymous', 'registration', 'api', 'request', 'purchase'].map((a, i) => ({ ...base, id: `j6/${a}`, title: `J6 ${i} ${a}`,
    origin: { ...base.origin, access: a }, region: { country: 'NO', bbox: [3, 60, 4, 61] } }));
  const { context, page, errors } = await open(NORTH_SEA, { routes: withRecords(set) });
  const icons = await page.locator('#list li .acc').evaluateAll(as => as.map(a => ({ access: a.dataset.access, role: a.getAttribute('role'),
    alt: a.getAttribute('aria-label'), svg: a.innerHTML })));
  assert.deepEqual(icons.map(i => i.access), ['registration', 'request', 'purchase']);
  assert.equal(new Set(icons.map(i => i.svg)).size, 3, 'three different icons');
  assert.ok(icons.every(i => i.role === 'img' && i.alt), 'each with a text alternative');
  assert.deepEqual(icons.map(i => i.alt.split(':')[0]), ['sign-in', 'on request', 'purchase']);
  for (const a of ['anonymous', 'api']) {
    assert.equal(await page.locator(`#list li[data-id="j6/${a}"] .acc`).count(), 0, `${a}: no icon beside its word`);
    await page.locator(`#list li[data-id="j6/${a}"] .title`).click();
    assert.equal(await page.locator('#detail .pub .acc').count(), 0, `${a}: none in the opened row either`);
    await page.locator('#detail .back').click();
  }
  await page.locator('#list').screenshot({ path: join(OUT, 'j6-access-icons.png') });
  assert.deepEqual(errors, []);
  await context.close();
});

test('J6 (E55, points 10, 11) each how-obtained icon says its words: a tooltip on hover and on keyboard focus, in a row and in the opened row; the word beside it on a phone', async () => {
  const base = byId['opm/norne'];
  const set = ['anonymous', 'registration', 'api', 'request', 'purchase'].map((a, i) => ({ ...base, id: `j6/${a}`, title: `J6 ${i} ${a}`,
    origin: { ...base.origin, access: a }, region: { country: 'NO', bbox: [2.8, 56.8, 3.2, 57.2] } }));
  const words = { registration: /^Sign-in: an account at the publisher is needed$/,   // E56 (answer 5): the icons of a cost only
    request: /^On request: /, purchase: /^Purchase: the publisher sells the files$/ };
  const { context, page, errors } = await open(NORTH_SEA, { routes: withRecords(set) });
  const tip = page.locator('#acc-tip');
  for (const a of Object.keys(words)) {
    const icon = page.locator(`#list li[data-id="j6/${a}"] .acc`);
    await icon.hover();
    assert.equal(await tip.isVisible(), true, `${a}: a tooltip on hover`);
    assert.match(await tip.innerText(), words[a]);
    const [t, b] = [await tip.boundingBox(), await icon.boundingBox()];
    assert.ok(Math.abs((t.x + t.width / 2) - (b.x + b.width / 2)) < t.width / 2 + 1 && (t.y + t.height <= b.y || t.y >= b.y + b.height), `${a}: by the icon`);
    await page.mouse.move(700, 450);
    assert.equal(await tip.isHidden(), true, `${a}: gone when the pointer leaves`);
    assert.equal(await icon.locator('.word').isVisible(), false, `${a}: no word beside the icon on a laptop`);
  }
  await page.locator('#list li[data-id="j6/purchase"] .plus').focus();
  await page.keyboard.press('Tab');   // the row, its plus, its word link (E56), then its icon
  assert.equal(await page.evaluate(() => document.activeElement.className), 'getlink');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.access), 'purchase', 'the icon takes keyboard focus');
  assert.equal(await tip.isVisible(), true, 'a tooltip on focus');
  assert.match(await tip.innerText(), words.purchase);
  await page.screenshot({ path: join(OUT, 'j6-access-tooltip.png') });
  await page.keyboard.press('Tab');
  assert.equal(await tip.isHidden(), true, 'gone when focus moves on');
  await page.locator('#list li[data-id="j6/registration"] .title').click();
  const inRow = page.locator('#detail .pub .acc');
  await inRow.hover();
  assert.match(await tip.innerText(), words.registration, 'in the opened row too');
  await inRow.focus();
  assert.equal(await tip.isVisible(), true);
  assert.deepEqual(errors, []);
  await context.close();
  // E56: on a phone, in a row, the row's word link stands beside the icon instead of the icon's own word; in the opened row the word stays
  const ph = await open(NORTH_SEA, { routes: withRecords(set), viewport: { width: 393, height: 690 } });
  for (const [a, w] of [['registration', 'Sign-in'], ['request', 'On request'], ['purchase', 'Purchase']]) {
    const icon = ph.page.locator(`#list li[data-id="j6/${a}"] .acc`);
    await icon.scrollIntoViewIfNeeded();
    assert.equal(await icon.locator('.word').isVisible(), false, `${a}: in a row, no icon word at 393 px`);
    assert.equal(await ph.page.locator(`#list li[data-id="j6/${a}"] .getlink`).isVisible(), true, `${a}: the row's word beside it`);
    assert.match(await icon.getAttribute('aria-label'), new RegExp(`^${w.toLowerCase() === 'api' ? 'API' : w.toLowerCase()}`), `${a}: its text alternative`);
  }
  await ph.page.locator('#list li[data-id="j6/registration"] .title').click();
  const ow = ph.page.locator('#detail .pub .acc .word');
  assert.equal(await ow.isVisible(), true, 'in the opened row the icon keeps its word');
  assert.equal(await ow.innerText(), 'Sign-in');
  await ph.page.screenshot({ path: join(OUT, 'j6-access-words-phone.png') });
  assert.deepEqual(ph.errors, []);
  await ph.context.close();
});

test('J5 (E55, point 13) the plus of a row that is blocked has the same place as the plus of a plain row', async () => {
  const base = byId['opm/norne'];
  const set = [{ ...base, id: 'j5/plain', title: 'J5 a plain row', blocked_since: null, region: { country: 'NO', bbox: [2.8, 56.8, 3.2, 57.2] } },
    { ...base, id: 'j5/blocked', title: 'J5 b blocked row', blocked_since: '2026-10-21T08:00:00Z', origin: { ...base.origin, access: 'request' }, region: { country: 'NO', bbox: [2.8, 56.8, 3.2, 57.2] } }];
  for (const viewport of [DESKTOP, { width: 393, height: 690 }]) {
    const { context, page, errors } = await open(NORTH_SEA, { routes: withRecords(set), viewport });
    const [p, b] = [await page.locator('#list li[data-id="j5/plain"] .plus').boundingBox(), await page.locator('#list li[data-id="j5/blocked"] .plus').boundingBox()];
    assert.equal(await page.locator('#list li[data-id="j5/blocked"] .blocked').innerText(), 'blocked since 2026-10-21');
    assert.equal(b.x, p.x, `${viewport.width}: the same left edge (${b.x} and ${p.x})`);
    assert.equal(b.width, p.width);
    if (viewport === DESKTOP) await page.locator('#list').screenshot({ path: join(OUT, 'j5-plus-in-line.png') });
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// ---- J7 ----------------------------------------------------------------------------------------
test('J7 (E55, point 12) opens a row and reads the summary, then a short table: When, Get it (one link), Licence, Holds by name; no why or known issues; the snippets folded; the starter project', async () => {
  const reason = 'origin-reachable: answers a browser, not the verifier (HTTP 404 to osd-verifier, HTTP 200 to a browser agent)';
  const edit = (r, body) => { body.reasons = { ...(body.reasons || {}), [r.id]: reason };
    return { ...r, period: { start: '1987', end: '1990', stated: 'Acquired 1987, interpreted to 1990.' },
      blocked_since: '2026-10-21T08:00:00Z', checked_at: '2026-10-23T09:00:00Z', level: 'L1' }; };   // E56: a dataset at L0 is not listed
  const { context, page, errors } = await open(NORTH_SEA, { routes: withStarters(edit) });
  await page.locator(`#list li[data-id="${F3}"] .title`).click();
  const d = page.locator('#detail');
  await d.locator('section.starter .app').first().waitFor();
  assert.equal(await page.locator('#list').isHidden(), true, 'the detail takes the list\'s place');
  assert.deepEqual(await d.locator('table.facts th').allInnerTexts(), ['WHEN', 'GET IT', 'LICENCE', 'HOLDS'].map(t => t), 'the four rows, in that order');
  assert.match(await d.locator('tr.when td').innerText(), /^1987 to 1990\s+Acquired 1987, interpreted to 1990\.$/);
  assert.equal(await d.locator('tr.get a').count(), 1, 'one link to get it');
  assert.equal(await d.locator('tr.get a').getAttribute('href'), (await whyBuilt).records.find(r => r.id === F3).origin.url);
  const kinds = (await whyBuilt).records.find(r => r.id === F3).kinds;
  assert.deepEqual(await d.locator('tr.holds li').evaluateAll(ls => ls.map(l => l.dataset.kind)), kinds, 'every kind it holds');
  assert.ok((await d.locator('tr.holds li').allInnerTexts()).includes('3D seismic'), 'by its readable name');
  for (const gone of ['Why this level', 'Known issues', 'How to get it']) assert.equal(await d.locator('h3, th', { hasText: new RegExp(gone, 'i') }).count(), 0, `no "${gone}" section`);
  assert.equal(await d.locator('section.why, section.issues').count(), 0);
  assert.equal(await d.locator('.reason').count(), 0, 'the reason is on Status, not in the row');
  assert.equal(await d.locator('details.use').evaluate(el => el.open), false, 'the snippets are folded');
  assert.equal(await d.locator('details.use code').first().isVisible(), false);
  assert.deepEqual(await d.locator('.pub .blocked, .pub .lvl').allInnerTexts(), ['blocked since 2026-10-21']);
  assert.deepEqual(await d.locator('section.starter .app').allInnerTexts(), ['OpendTect 7.0.10', 'ResInsight 2025.04', 'Python 3.12']);
  assert.match(await d.locator('section.starter .steps').innerText(), /osd get terranubis__f3-demo-2020__starter\.manifest\.json/);
  await d.locator('details.use > summary').click();
  for (const h of ['Open in QGIS', 'Read in Python']) assert.equal(await d.locator('h3', { hasText: new RegExp(`^${h}$`, 'i') }).count(), 1, h);
  assert.equal(await d.locator('details.use code').first().isVisible(), true, 'one click unfolds them');
  assert.equal(await page.locator('.card, .cards').count(), 0, 'plain sections, no cards');
  assert.match(await page.evaluate(() => location.hash), /sel=terranubis\/f3-demo-2020/);
  await page.screenshot({ path: join(OUT, 'j7-row-opened.png') });
  await d.locator('.back').click();
  assert.equal(await page.locator('#list').isVisible(), true, 'the back arrow returns to the list');
  assert.doesNotMatch(await page.evaluate(() => location.hash), /sel=/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('J7 (E55) a row opened from an address and placed by a box across the date line is shown there, not the whole globe', async () => {
  const body = await whyBuilt;
  const rec = body.records.find(r => r.id === F3);
  const edited = { ...body, records: body.records.map(r => r === rec ? { ...r, level: 'L2', region: { ...r.region, bbox: [172.4, 51, -130, 71] } } : r) };
  const { context, page, errors } = await open(`sel=${encodeURIComponent(F3)}`, { routes: c => c.route('**/data/records.json', route => route.fulfill({ json: edited })) });
  await page.locator('#detail h2.title').waitFor();
  const { lng, lat, zoom } = await page.evaluate(() => ({ ...window.osdMap.getCenter().wrap(), zoom: window.osdMap.getZoom() }));
  assert.ok(Math.abs(lng) > 150, `centred across the date line (${lng})`);
  assert.ok(lat > 51 && lat < 71, `between its latitudes (${lat})`);
  assert.ok(zoom > 1.5, `zoomed to the box, not the globe (${zoom})`);
  assert.deepEqual(errors, []);
  await context.close();
});

test('J7 (E56, OSD-D49) an opened row names no level; "How it works" and Status are one click away; Get it carries the row\'s word', async () => {
  const { context, page, errors } = await open(NORTH_SEA);
  const first = page.locator('#list > ul > li').first(), id = await first.getAttribute('data-id');
  await first.locator('.title').click();
  const d = page.locator('#detail');
  assert.equal(await d.locator('.lvl, a.badges, a[href="how.html#levels"]').count(), 0, 'no level badge, no link to the levels');
  assert.equal(await d.locator('tr.get .getlink').innerText().then(t => t.replace(/\s*↗$/, '')),
    WORD(byId[id]) === 'download' ? 'Download' : { publisher: 'At the publisher', step: 'Sign up or ask at the publisher', buy: 'Buy at the publisher' }[WORD(byId[id])]);
  assert.equal(await d.locator('.how a[href="how.html"]').count(), 1);
  assert.equal(await d.locator('.how a[href="status.html"]').count(), 1);
  assert.deepEqual(errors, []);
  await context.close();
});
// E53: three behaviours of the old front page that its tests held, held here on the front page.
test('J7 (kept from the old front page, E43) "Download the pack manifest" writes the manifest/4 osd manifest --starter writes', async () => {
  const PACK = 'terranubis/f3-demo-2020/starter', NAME = 'terranubis__f3-demo-2020__starter';
  const { context, page, errors } = await open(`sel=${F3}&${NORTH_SEA}`, { routes: withStarters() });
  const button = page.locator('#detail section.starter .starter-download');
  await button.waitFor();
  const [dl] = await Promise.all([page.waitForEvent('download'), button.click()]);
  assert.equal(dl.suggestedFilename(), `${NAME}.manifest.json`);
  const file = join(OUT, `${NAME}.manifest.json`);
  await dl.saveAs(file);
  const { stdout } = await run(process.env.UV || 'uv', ['run', '--quiet', 'python', '-c',
    'import json, sys; from pathlib import Path; from osd import manifest as mf\n' +
    'page = json.loads(Path(sys.argv[1]).read_text()); mf.read(sys.argv[1])\n' +
    'want = mf.from_starter(sys.argv[3], catalog_dir=Path(sys.argv[2]), catalog_url=page["catalog_url"])\n' +
    'assert page["format"] == want["format"] == "osd.manifest/4" and page["entries"] == want["entries"], (page["entries"], want["entries"])\n' +
    'print("same")', file, E43, PACK], { cwd: ROOT });
  assert.equal(stdout.trim().split('\n').pop(), 'same');
  assert.deepEqual(errors, []);
  await context.close();
});

test('J7 (kept from the old front page) a check older than 30 days shows "stale" beside the level, in the row', async () => {
  const old = new Date(Date.now() - 40 * 864e5).toISOString(), fresh = new Date().toISOString();
  const { context, page, errors } = await open(`q=volve&${WORLD}`, { routes: c => c.route('**/data/records.json', async route => {
    const body = JSON.parse(await (await route.fetch()).text());
    for (const r of body.records) { r.level = 'L1'; r.checked_at = r.id === 'equinor/volve' ? old : fresh; }
    return route.fulfill({ json: body });
  }) });
  assert.equal(await page.locator('#list li[data-id="equinor/volve"] .stale').count(), 1);
  await page.fill('#q', '');
  await page.waitForFunction(() => document.querySelectorAll('#list li').length > 1);
  assert.equal(await page.locator('#list li .stale').count(), 1, 'only the old one');
  assert.deepEqual(errors, []);
  await context.close();
});

test('J2 (kept from the old front page, E15) a server without byte ranges: the map falls back to outlines.geojson and the list still follows it', { skip: noTiles }, async () => {
  // E55 slice E: the same server answers the page and the retry past the worker (outlines.pmtiles?net=1)
  const { context, page, errors } = await open('map=5/59/5', { routes: c => c.route(u => /\/data\/outlines\.pmtiles$/.test(u.pathname),
    route => route.fulfill({ status: 200, body: Buffer.alloc(20000) })) });
  await page.waitForFunction(() => window.osdMap.getSource('outlines'), null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.osdMap.getSource('outlines').type), 'geojson');
  assert.ok((await listed(page)).ids.length > 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test('J7 a click on a feature opens its row', async () => {
  const { context, page, errors } = await open(NORTH_SEA);
  // a dot alone under the pointer, well inside the map; the pointer is in page coordinates
  const at = await page.evaluate(() => { const m = window.osdMap, c = m.getCanvas().getBoundingClientRect();
    for (const f of m.queryRenderedFeatures({ layers: ['boxes'] })) {
      const p = m.project(f.geometry.coordinates);
      if (p.x < 40 || p.y < 40 || p.x > c.width - 60 || p.y > c.height - 40) continue;
      if (m.queryRenderedFeatures([[p.x - 8, p.y - 8], [p.x + 8, p.y + 8]]).filter(g => g.source !== 'openmaptiles' && !/^(area|regions)/.test(g.source) && g.layer.id !== 'boxes-name').length === 1)
        return { id: f.properties.record_id, x: c.left + p.x, y: c.top + p.y };
    } });
  assert.ok(at, 'a box-only dataset is a ring (E64: or a dashed box)');
  await page.mouse.click(at.x, at.y);
  await page.locator('#detail h2.title').waitFor();
  assert.equal(await page.locator('#detail h2.title').innerText(), byId[at.id].title);
  assert.deepEqual(errors, []);
  await context.close();
});

// ---- J8–J10: outlines, names and the globe (E48), over the E46 fixture areas ---------------------
// The fixture build: osd.build over tests/fixtures/areas (three countries, three provinces and two
// basins hold a dataset; basin usgs-1003 holds none), served in place of site/data.
const AREAS_FX = join(ROOT, 'tests', 'fixtures', 'areas'), E48 = join(OUT, 'e48');
const areasBuilt = (async () => {
  await py('import sys; from pathlib import Path; from osd.build import build\n' +
    'out, fx, none = map(Path, sys.argv[1:4])\n' +
    'build(out, none, mirror_dir=none, records_dir=fx / "records", areas_dir=fx / "areas", outlines_dir=fx / "outlines", starters_dir=none, source_commit="1" * 40, verification_commit="2" * 40)',
    E48, AREAS_FX, join(OUT, 'e48-none'));
  const names = (await readdir(E48)).filter(f => f !== 'files.txt');
  await writeFile(join(E48, 'files.txt'), names.join('\n') + '\n');
  const read = async f => JSON.parse(await readFile(join(E48, f), 'utf8'));
  const index = await read('areas.json');
  const drawn = Object.fromEntries(await Promise.all(Object.keys(index.kinds).map(async k => [k, await read(`areas-${k}.geojson`)])));
  return { records: (await read('records.json')).records, index, drawn };
})();
const withAreas = c => c.route('**/data/**', async route => {
  await areasBuilt;
  const f = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\/data\//, ''));
  if (f === 'records.json') return route.fulfill({ json: asChecked(JSON.parse(await readFile(join(E48, f), 'utf8'))) });   // E56: as if checked
  return route.fulfill({ path: join(E48, f) }).catch(() => route.fulfill({ status: 404, body: '' }));
});
const FX_VIEW = 'map=4.50/5.0000/10.0000';
const KINDS = { province: 'Provinces', basin: 'Basins' };   // E55: Countries is no choice; the fixture has no licences, so Basins is its default
const idle = page => page.evaluate(() => new Promise(ok => window.osdMap.areTilesLoaded() && !window.osdMap.isMoving()
  ? requestAnimationFrame(() => window.osdMap.loaded() ? ok() : window.osdMap.once('idle', ok)) : window.osdMap.once('idle', ok)));
const rendered = (page, layer) => page.evaluate(l => window.osdMap.getLayer(l)
  ? window.osdMap.queryRenderedFeatures({ layers: [l] }).map(f => f.properties.area_id ?? f.properties.record_id) : [], layer);
const areaLayers = page => page.evaluate(() => window.osdMap.getStyle().layers.filter(l => /^areas-(fill|line)$/.test(l.id)).map(l => [l.id, l.source, l['source-layer'] || null]));
const pressed = page => page.locator('.osd-ctrl .seg button[aria-pressed="true"]').allInnerTexts();
// A kind's index is read when it is first chosen (E51 J13): wait until its areas are the ones drawn.
const KIND_OF = { Countries: 'country', Provinces: 'province', Basins: 'basin', Licences: 'licence' };
const choose = async (page, name) => {
  await page.getByRole('button', { name, exact: true }).click();
  await page.waitForFunction(k => (window.osdMap.getLayer('areas-fill') || {}).source === `areas-${k}`, KIND_OF[name]);
  await idle(page);
};
async function openFx(hash = FX_VIEW, viewport = DESKTOP) {
  const requested = [];
  const o = await open(hash, { viewport, routes: c => { c.on('request', r => requested.push(new URL(r.url()).pathname)); return withAreas(c); } });
  await idle(o.page);
  return { ...o, requested };
}
// A point inside the area that no dataset feature covers, in page coordinates.
const pointIn = (page, id) => page.evaluate(id => {
  const m = window.osdMap, c = m.getCanvas().getBoundingClientRect(), mine = m.queryRenderedFeatures({ layers: ['areas-fill'] }).filter(f => f.properties.area_id === id);
  const datasets = ['surveys-fill', 'fields-fill', 'wells', 'wells-cluster', 'boxes', 'wells-tiles'].filter(l => m.getLayer(l));
  for (let x = 20; x < c.width - 20; x += 6) for (let y = 20; y < c.height - 20; y += 6) {
    const here = m.queryRenderedFeatures([[x - 10, y - 10], [x + 10, y + 10]], { layers: ['areas-fill', ...datasets] });
    if (mine.length && here.length && here.every(f => f.layer.id === 'areas-fill') && m.queryRenderedFeatures([x, y], { layers: ['areas-fill'] })
      .some(f => f.properties.area_id === id)) return { x: c.left + x, y: c.top + y };
  }
}, id);
const byTitleIds = (recs, ids) => recs.filter(r => ids.includes(r.id)).sort((a, b) => collator.compare(a.title, b.title) || (a.id < b.id ? -1 : 1)).map(r => r.id);

test('J8 the files: every area in areas.json holds a dataset, the drawn files hold those and no other (nothing with n = 0 exists)', async () => {
  const { index, drawn } = await areasBuilt;
  const all = JSON.parse(await readFile(join(AREAS_FX, 'areas', 'basin.geojson'), 'utf8')).features.map(f => f.properties.area_id);
  assert.ok(all.includes('usgs-1003'), 'the fixture has a basin that holds nothing');
  for (const [k, { areas }] of Object.entries(index.kinds)) {
    for (const a of areas) assert.ok(a.n > 0 && a.n === a.ids.length, `${k} ${a.area_id}: n = ${a.n}`);
    assert.deepEqual(drawn[k].features.map(f => f.properties.area_id).sort(), areas.map(a => a.area_id).sort(), `${k}: the drawn file holds the index's areas`);
  }
  assert.ok(!index.kinds.basin.areas.some(a => a.area_id === 'usgs-1003'), 'the empty basin is not in the index');
});

test('J8 (E55) switches Basins / Provinces: one on, only its areas drawn, only its file requested, its credit shown; no Countries', async () => {
  const { index } = await areasBuilt;
  for (const k of Object.keys(KINDS)) {
    const { context, page, errors, requested } = await openFx(`${FX_VIEW}&o=${k}`);
    assert.deepEqual(await pressed(page), [KINDS[k], 'Flat'], 'exactly one kind on (and Flat)');
    assert.deepEqual([...new Set(await rendered(page, 'areas-fill'))].sort(), index.kinds[k].areas.map(a => a.area_id).sort(), `${k}: the drawn ids are areas.json's`);
    assert.deepEqual(await areaLayers(page), [['areas-fill', `areas-${k}`, null], ['areas-line', `areas-${k}`, null]], `${k}: no other kind's layer in the style`);
    assert.deepEqual(requested.filter(p => /areas/.test(p)).sort(), [...new Set(['/data/areas-country.json', `/data/areas-${k}.json`, `/data/areas-${k}.geojson`])].sort(),
      `${k}: only the chosen kind's files (and the countries' index, which places the records) were requested`);
    assert.match(await page.locator('.maplibregl-ctrl-attrib-inner').innerText(), new RegExp(index.kinds[k].sources[0].credit), 'the kind\'s credit in the attribution line');
    await assertOwnerRules(page);
    assert.deepEqual(errors, []);
    await context.close();
  }
  // switching fetches the other kind on demand and keeps what was fetched
  const { context, page, errors, requested } = await openFx();
  assert.deepEqual(await page.locator('.osd-ctrl .seg[aria-label="Areas drawn"] button').allInnerTexts(), ['Basins', 'Provinces'], 'no Licences part without that kind in areas.json; no Countries');
  assert.deepEqual(await pressed(page), ['Basins', 'Flat'], 'without licences, the first choice is drawn');
  assert.deepEqual(await areaLayers(page), [['areas-fill', 'areas-basin', null], ['areas-line', 'areas-basin', null]]);
  assert.doesNotMatch(await page.evaluate(() => location.hash), /o=/, 'the default is not written');
  await choose(page, 'Provinces');
  assert.match(await page.evaluate(() => location.hash), /o=province/);
  await choose(page, 'Basins');
  assert.deepEqual([...new Set(await rendered(page, 'areas-fill'))].sort(), index.kinds.basin.areas.map(a => a.area_id).sort());
  assert.deepEqual(requested.filter(p => /areas/.test(p)).sort(), ['/data/areas-basin.geojson', '/data/areas-basin.json', '/data/areas-country.json', '/data/areas-province.geojson', '/data/areas-province.json'],
    'Provinces fetched once on demand; Basins not again; countries\' index only (it places the records), never their outlines');
  await page.getByRole('button', { name: 'Basins', exact: true }).click();
  await page.waitForFunction(() => !window.osdMap.getLayer('areas-fill'));
  assert.deepEqual(await pressed(page), ['Flat'], 'a second click on the one drawn draws none');
  assert.match(await page.evaluate(() => location.hash), /o=none/);
  assert.deepEqual(errors, []);
  await context.close();
});

async function j8click(more = '') {
  const { records, index } = await areasBuilt;
  const basin = index.kinds.basin.areas.find(a => a.area_id === 'usgs-1002');
  const { context, page, errors } = await openFx(`${FX_VIEW}&o=basin${more}`);
  const before = await listed(page);
  const at = await pointIn(page, basin.area_id);
  assert.ok(at, 'a point of the basin with no dataset feature on it');
  await page.mouse.click(at.x, at.y);
  await page.locator('#area-chip:not([hidden])').waitFor();
  await idle(page);
  const got = await listed(page);
  assert.deepEqual(got.ids, byTitleIds(records, basin.ids), 'the list is exactly the basin\'s ids');
  assert.equal(got.count, `${basin.ids.length} datasets in ${basin.name}`);
  assert.equal(await page.locator('#area-chip span').innerText(), basin.name, 'the chip names the area');
  assert.match(await page.evaluate(() => location.hash), /area=usgs-1002/);
  assert.equal(await page.evaluate(() => window.osdMap.getFeatureState({ source: 'areas-basin', id: 'usgs-1002' }).sel), true, 'outlined stronger by feature state');
  // out of the window and still listed: the area's ids are not met with the map window
  await moveTo(page, [100, -30], 5);
  assert.deepEqual((await listed(page)).ids, byTitleIds(records, basin.ids), 'the area\'s datasets are listed when out of view');
  await page.locator('#area-chip button').click();
  await idle(page);
  assert.equal(await page.locator('#area-chip').isHidden(), true);
  assert.doesNotMatch(await page.evaluate(() => location.hash), /area=/);
  await assertListFollows(page, records, 'after the cross', index);
  assert.equal(await page.evaluate(() => window.osdMap.getFeatureState({ source: 'areas-basin', id: 'usgs-1002' }).sel), undefined);
  assert.deepEqual(errors, []);
  await context.close();
  return before;
}
test('J8 a click on a basin lists exactly its datasets, names it in a chip and the hash; the cross restores the window\'s list', () => j8click());

test('J8 a second click on the area clears it; a click on a dataset inside an area opens the dataset', async () => {
  const { records, index } = await areasBuilt;
  const { context, page, errors } = await openFx(`${FX_VIEW}&o=basin`);
  const before = await listed(page);
  const at = await pointIn(page, 'usgs-1001');
  await page.mouse.click(at.x, at.y);
  await page.locator('#area-chip:not([hidden])').waitFor();
  await page.waitForTimeout(400); await idle(page);
  const again = await pointIn(page, 'usgs-1001');
  await page.mouse.click(again.x, again.y);
  await page.locator('#area-chip').waitFor({ state: 'hidden' });
  assert.doesNotMatch(await page.evaluate(() => location.hash), /area=/);
  // the boxed record's dot sits in basin usgs-1001
  await page.evaluate(() => window.osdMap.jumpTo({ center: [10, 5], zoom: 4.5 })); await idle(page);
  const dot = await page.evaluate(() => { const m = window.osdMap, c = m.getCanvas().getBoundingClientRect();
    const f = m.queryRenderedFeatures({ layers: ['boxes'] }).find(f => f.properties.record_id === 'fixture/boxed');
    const p = m.project(f.geometry.coordinates); return { x: c.left + p.x, y: c.top + p.y,
      under: m.queryRenderedFeatures([p.x, p.y], { layers: ['areas-fill'] }).map(g => g.properties.area_id) }; });
  assert.deepEqual(dot.under, ['usgs-1001'], 'the dot is inside the basin');
  await page.mouse.click(dot.x, dot.y);
  await page.locator('#detail h2.title').waitFor();
  assert.equal(await page.locator('#detail h2.title').innerText(), records.find(r => r.id === 'fixture/boxed').title, 'the dataset wins');
  assert.equal(await page.locator('#area-chip').isHidden(), true, 'the area is not set by that click');
  assert.ok(before.ids.length > 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test('J9 (E56 slice 0, owner c-wan843) names are on where they fit and have no switch on the map; an old address with n=0, nd=0, nw=1 opens without error and names the same', async () => {
  const { index } = await areasBuilt;
  for (const k of Object.keys(KINDS)) {
    const { context, page, errors } = await openFx(`${FX_VIEW}&o=${k}`);
    const ids = index.kinds[k].areas.map(a => a.area_id).sort();
    const names = await rendered(page, 'areas-name');
    assert.deepEqual(names.sort(), ids, `${k}: one name per drawn area at the start (${names.length} for ${ids.length})`);
    assert.ok((await rendered(page, 'boxes-name')).length > 0, 'the dataset dots show their names at the start');
    const symbols = await page.evaluate(() => window.osdMap.getStyle().layers.filter(l => l.type === 'symbol' && l.source !== 'openmaptiles').map(l => l.id));
    assert.equal(symbols.at(-1), 'areas-name', 'area names are the top symbol layer: placed first, they win collisions over dataset names');
    assert.equal(await page.evaluate(() => window.osdMap._fadeDuration), 0, 'fadeDuration 0');
    assert.equal(await page.locator('.osd-ctrl .names, .osd-ctrl [data-n]').count(), 0, 'no Names switch on the map');
    assert.equal(await page.getByRole('group', { name: 'Names' }).count(), 0);
    for (const l of ['wells-name', 'wells-tiles-name', 'boxes-name', 'outlines-name', 'areas-name'])
      assert.equal(await page.evaluate(l => window.osdMap.getLayer(l) ? window.osdMap.getLayoutProperty(l, 'visibility') : 'visible', l), 'visible', `${l} shown where it fits`);
    // an address shared before: the old switches are read past; the names are as above and the address drops them
    await page.goto('about:blank');
    await page.goto(`${server.url}#${FX_VIEW}&o=${k}&n=0&nd=0&nw=1`);
    await frontReady(page); await idle(page);
    assert.deepEqual((await rendered(page, 'areas-name')).sort(), ids, `${k}: n=0 of an old address hides no area name`);
    assert.ok((await rendered(page, 'boxes-name')).length > 0, 'nd=0 of an old address hides no dataset name');
    assert.doesNotMatch(await page.evaluate(() => location.hash), /(^|&)(n|nd|nw)=/, 'the address drops the old switches');
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// E53 (charter amendment): with Names on, a country was named twice, ours and the base map's. The base
// style's place labels as OpenFreeMap's liberty style has them (26 Nov 2026), over an empty source.
const placeLayer = (id, filter) => ({ id, type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', filter,
  layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'] } });
const BASE_LABELS = { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { openmaptiles: { type: 'vector', tiles: ['https://tiles.openfreemap.org/none/{z}/{x}/{y}.pbf'], bounds: [179.9, -89.9, 179.95, -89.8], maxzoom: 0 } },
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e8eaed' } },
    placeLayer('label_other', ['match', ['get', 'class'], ['city', 'continent', 'country', 'state', 'town', 'village'], false, true]),
    placeLayer('label_state', ['==', ['get', 'class'], 'state']), placeLayer('label_city', ['==', ['get', 'class'], 'city']),
    placeLayer('label_country_1', ['all', ['==', ['get', 'class'], 'country'], ['==', ['get', 'rank'], 1]]),
    placeLayer('label_country_3', ['all', ['==', ['get', 'class'], 'country'], ['>=', ['get', 'rank'], 3]])] };
test('J9 with names on, a province is named once: the base map\'s names of that kind give way to ours', async () => {
  const { context, page, errors } = await open(`${FX_VIEW}&o=province`, { routes: async c => { await withAreas(c);
    await c.route(u => u.host === 'tiles.openfreemap.org' && u.pathname.startsWith('/styles/'), r => r.fulfill({ json: BASE_LABELS })); } });
  const hidden = () => page.evaluate(() => window.osdMap.getStyle().layers.filter(l => l['source-layer'] === 'place' && (l.layout || {}).visibility === 'none').map(l => l.id).sort());
  assert.deepEqual(await hidden(), ['label_state'], 'provinces: ours instead of the base map\'s states; countries are the base map\'s (E55: never drawn by us)');
  await page.getByRole('button', { name: KINDS.basin, exact: true }).click();
  await page.waitForFunction(() => /o=basin/.test(location.hash) || !/o=/.test(location.hash));
  await page.waitForFunction(() => window.osdMap.getStyle().layers.every(l => l['source-layer'] !== 'place' || (l.layout || {}).visibility !== 'none'));
  await page.getByRole('button', { name: KINDS.province, exact: true }).click();
  await page.waitForFunction(() => window.osdMap.getStyle().layers.some(l => l.id === 'label_state' && (l.layout || {}).visibility === 'none'));
  assert.deepEqual(errors, []);
  await context.close();
});

test('J7 (E56 slice 0, owner c-9y3bqe) an opened dataset\'s shapes are lit thinly: survey outlines 1.5, every other lit or chosen line at most 2.5', async () => {
  const { context, page, errors } = await open(`sel=${encodeURIComponent('nlog/nlog')}&${NORTH_SEA}`);
  await page.locator('#detail h2.title').waitFor();
  // (E64: a line drawn at opacity 0.01 is a hit area, not a line one sees: the dashed boxes' 'regions-hit')
  const lit = await page.evaluate(() => window.osdMap.getStyle().layers.filter(l => l.type === 'line' && l.source !== 'openmaptiles' && !(window.osdMap.getPaintProperty(l.id, 'line-opacity') < 0.05)).map(l => {
    const w = window.osdMap.getPaintProperty(l.id, 'line-width');   // ['case', <lit or chosen>, width lit, width otherwise]
    return [l.id, Array.isArray(w) && w[0] === 'case' ? w[2] : w]; }));
  const by = Object.fromEntries(lit);
  assert.equal(by['surveys-line'], 1.5); assert.equal(by['surveys-dash'], 1.5);
  for (const [id, w] of lit) assert.ok(w <= 2.5, `${id}: ${w}`);
  assert.ok(lit.length >= 5, lit.map(l => l[0]).join(' '));
  assert.deepEqual(errors, []);
  await context.close();
});

test('J8 (E53) on a laptop the opened credits, licence credits and foot line included, never cover the switch of the kind of area', async () => {
  for (const [viewport, kind] of [[{ width: 1280, height: 800 }, 'licence'], [{ width: 1024, height: 700 }, 'basin'], [DESKTOP, 'licence']]) {
    const { context, page, errors } = await open(`o=${kind}&${NORTH_SEA}`, { viewport });
    await page.locator('#osd-foot').waitFor({ state: 'attached', timeout: 30000 }).catch(() => {});   // the foot line, when the build has build.json
    await page.evaluate(() => document.querySelector('.maplibregl-ctrl-attrib').classList.add('maplibregl-compact-show'));
    await page.waitForTimeout(200);
    const box = sel => page.locator(sel).boundingBox();
    const sw = await box('.maplibregl-ctrl-bottom-left .osd-ctrl'), at = await box('.maplibregl-ctrl-attrib');
    const meet = !(at.x >= sw.x + sw.width || sw.x >= at.x + at.width || at.y >= sw.y + sw.height || sw.y >= at.y + at.height);
    assert.equal(meet, false, `${viewport.width}: credits ${JSON.stringify(at)} meet the switch ${JSON.stringify(sw)}`);
    await page.screenshot({ path: join(ROOT, 'docs', 'program', 'evidence', 'e53', `credits-open-${viewport.width}.png`) });
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('J10 switches Flat / Globe: the projection is globe, the hash says so, and J2, J5 and the area click of J8 pass again', async () => {
  const { context, page, errors } = await open(NORTH_SEA);
  await page.getByRole('button', { name: 'Globe', exact: true }).click();
  await page.waitForFunction(() => /p=globe/.test(location.hash));
  assert.equal(await page.evaluate(() => window.osdMap.getProjection().type), 'globe');
  assert.deepEqual(await pressed(page), ['Licences', 'Globe']);
  await assertListFollows(page, committed.records, 'North Sea on the globe');
  await page.getByRole('button', { name: 'Flat', exact: true }).click();
  assert.equal(await page.evaluate(() => window.osdMap.getProjection().type), 'mercator');
  assert.doesNotMatch(await page.evaluate(() => location.hash), /p=globe/);
  assert.deepEqual(errors, []);
  await context.close();
  await j2(DESKTOP, 'globe', '&p=globe');
  await j5(DESKTOP, '&p=globe');
  await j8click('&p=globe');
});

// ---- J11 ---------------------------------------------------------------------------------------
async function saveDownload(page, name) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  assert.equal(dl.suggestedFilename(), 'osd.manifest.json');
  const file = join(OUT, name);
  await dl.saveAs(file);
  const doc = JSON.parse(await readFile(file, 'utf8'));
  return { file, doc, same: { ...doc, created: '' } };
}
async function roundTrip(file, tag) {
  const assets = join(OUT, `assets-${tag}.json`), dest = join(OUT, `retrieved-${tag}`);
  await writeFile(assets, JSON.stringify(fixture.assets));
  await rm(dest, { recursive: true, force: true });
  const { stdout } = await run(process.env.UV || 'uv', ['run', '--quiet', 'python', join(ROOT, 'tests', 'site', 'manifest_roundtrip.py'), file, assets, dest], { cwd: ROOT });
  return JSON.parse(stdout.trim().split('\n').pop());
}

async function j11(viewport, tag) {
  const pick = ['opm/norne', F3];
  const { context, page, errors, unexpected } = await open(`${NORTH_SEA}&pick=${pick.join(',')}`, { viewport, routes: withAssets });
  assert.equal(await page.locator('#sel-btn .n').innerText(), '2');
  await page.locator('#sel-btn').click();
  const sel = page.locator('#selection');
  assert.deepEqual(await sel.locator('.items > li').evaluateAll(ls => ls.map(l => l.dataset.id)), pick);
  assert.match(await sel.locator(`li[data-id="opm/norne"] .lic`).innerText(), /share-alike: derived work must carry ODbL-1\.0/);
  assert.match(await sel.locator(`li[data-id="${F3}"] .acc-line`).innerText(), /Sign in at the publisher's page/);
  assert.equal(await sel.getByText(/Open in Ophiolite/i).count(), 0);
  assert.equal(await sel.locator('.get h3').innerText(), 'Get the data', 'the action, its choices below it (OSD-D44)');
  assert.deepEqual(await sel.locator('.get button').allInnerTexts(), ['Python file', 'File list']);
  const amber = await sel.locator('button').evaluateAll(bs => bs.filter(b => getComputedStyle(b).backgroundColor === 'rgb(224, 145, 47)').map(b => b.id));
  assert.deepEqual(amber, ['python'], 'the one amber button: the Python file (E49)');
  if (viewport === PHONE) for (const id of ['#python', '#download']) {
    const b = await sel.locator(id).boundingBox();
    assert.ok(b.y + b.height <= PHONE.height && b.x >= 0 && b.x + b.width <= PHONE.width, `${id} is on the phone screen`);
  }
  const { file, doc } = await saveDownload(page, `front-${tag}.json`);
  assert.deepEqual(doc.entries.map(e => e.record_id), pick);
  const entries = await roundTrip(file, `front-${tag}`);   // equal to `osd manifest` for the same ids, and `osd get` reads it
  assert.deepEqual(entries.map(e => [e.record_id, e.unresolved && e.unresolved.split(':')[0]]), [['opm/norne', null], [F3, 'access registration']]);
  const files = sel.locator('#files');
  await files.waitFor();
  assert.equal(await files.locator('pre code').first().innerText(), 'osd get osd.manifest.json --dest data');
  const links = await files.locator('li[data-id="opm/norne"] .file').evaluateAll(ls => ls.map(l => ({ href: l.querySelector('a').href,
    text: l.innerText })));
  const copy = fixture.copies[0], asset = fixture.assets['opm--norne']['norne/NORNE_ATW2013.DATA'];
  assert.deepEqual(links.map(l => l.href), [copy.href, asset.href], 'the mirror copy and the publisher\'s file');
  assert.match(links[0].text, new RegExp(`${copy.bytes} B · from our mirror\\s+sha256 ${copy.sha256}`));
  assert.match(links[1].text, new RegExp(`${asset['file:size']} B · from the publisher\\s+sha256 ${asset['file:checksum'].slice(4)}`));
  assert.match(await files.locator(`li[data-id="${F3}"] .none`).innerText(), /^Sign in at the publisher's page to get the files/);
  assert.ok(await noHorizontalScroll(page), 'no horizontal scroll');
  await page.screenshot({ path: join(OUT, `j11-selection-${tag}.png`) });
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  await context.close();
}
test('J11 opens the selection and gets the data: a manifest for osd get, and direct links for files the catalogue holds', () => j11(DESKTOP, 'desktop'));

test('J11 a sold dataset with terms: the selection writes manifest/4, equal to osd manifest', async () => {
  const PASA = 'pasa/national-petroleum-exploration-database', pick = [PASA, 'opm/norne'];
  const { context, page, errors } = await open(`pick=${pick.join(',')}`, { routes: withAssets });
  await page.locator('#sel-btn').click();
  const { file, doc } = await saveDownload(page, 'front-v4.json');
  assert.equal(doc.format, 'osd.manifest/4');
  const entries = await roundTrip(file, 'front-v4');
  assert.deepEqual(entries.map(e => e.record_id), pick);
  assert.match(await page.locator(`#files li[data-id="${PASA}"] .none`).innerText(), /^Buy the files at the publisher's page/);
  assert.deepEqual(errors, []);
  await context.close();
});

// ---- J12 ---------------------------------------------------------------------------------------
// The fixture catalogue of tests/fixtures/api/ joins the build: its records (on a committed record's
// shape, so the page lists them) and its STAC Collections; the date is fixed, so the file equals the
// golden file `osd script` writes and tests/test_api.py runs as written.
const API = join(ROOT, 'tests', 'fixtures', 'api'), FXIDS = ['fx/mirrored', 'fx/publisher', 'fx/signin'];
const withApiCatalogue = async c => {
  const fx = JSON.parse(await readFile(join(API, 'catalog', 'records.json'), 'utf8')).records;
  const cols = await Promise.all(FXIDS.map(async id => JSON.parse(await readFile(join(API, 'catalog', 'stac', id.replace('/', '--'), 'collection.json'), 'utf8'))));
  await c.route('**/data/records.json', async route => {
    const body = JSON.parse(await (await route.fetch()).text());
    body.records.push(...fx.map(r => ({ ...byId['opm/norne'], ...r })));
    return route.fulfill({ json: { ...body, count: body.records.length } });
  });
  await c.route('**/data/collections.json', async route => {
    const body = JSON.parse(await (await route.fetch()).text());
    body.collections.push(...cols);
    return route.fulfill({ json: body });
  });
  await c.clock.setFixedTime(new Date(2026, 10, 25, 12));
};
async function pythonDownload(page, name) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#python').click()]);
  assert.equal(dl.suggestedFilename(), 'osd_get.py');
  await dl.saveAs(join(OUT, name));
  return readFile(join(OUT, name), 'utf8');
}
test('J12 takes "Get the data", "Python file": the file osd script writes, a sign-in dataset as its comment line', async () => {
  const { context, page, errors, unexpected } = await open(`pick=${FXIDS.join(',')}`, { routes: withApiCatalogue });
  await page.locator('#sel-btn').click();
  const text = await pythonDownload(page, 'j12-fixture.py');
  assert.equal(text, await readFile(join(API, 'golden.py'), 'utf8'), 'the golden file');
  assert.match(text, /^signin = osd\.get\("fx\/signin"\) +# sign-in needed: left out, sign in at https:\/\/origin\.fixture\.invalid\/signin\/$/m);
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  await context.close();
});
test('J12 on the built catalogue: the page writes what osd script writes from site/data', async () => {
  const pick = ['opm/norne', F3, 'sodir/factpages'];
  const { context, page, errors } = await open(`pick=${pick.join(',')}`, { routes: async c => c.clock.setFixedTime(new Date(2026, 10, 25, 12)) });
  await page.locator('#sel-btn').click();
  const text = await pythonDownload(page, 'j12-built.py');
  const { stdout } = await run(process.env.UV || 'uv', ['run', '--quiet', 'python', '-m', 'osd.script', ...pick, '--catalog',
    join(ROOT, 'site', 'data'), '--today', '2026-11-25'], { cwd: ROOT });
  assert.equal(text, stdout);
  assert.deepEqual(errors, []);
  await context.close();
});
// ---- J13: Licences (E51), over the E48 fixture areas and one licence file (tests/fixtures/areas/licence/xa.geojson:
// P1 holds fixture/register, blocks 7/9 and 7/12; P2 holds nothing) -----------------------------------------
const E51 = join(OUT, 'e51');
const licencesBuilt = (async () => {
  await py('import shutil, sys; from pathlib import Path; from osd.build import build\n' +
    'out, fx, none = map(Path, sys.argv[1:4])\n' +
    'shutil.rmtree(out.parent / "e51-areas", ignore_errors=True); shutil.copytree(fx / "areas", out.parent / "e51-areas")\n' +
    '(out.parent / "e51-areas" / "licence").mkdir(); shutil.copy(fx / "licence" / "xa.geojson", out.parent / "e51-areas" / "licence")\n' +
    'build(out, none, mirror_dir=none, records_dir=fx / "records", areas_dir=out.parent / "e51-areas", outlines_dir=fx / "outlines", starters_dir=none, source_commit="1" * 40, verification_commit="2" * 40)',
    E51, AREAS_FX, join(OUT, 'e51-none'));
  const names = (await readdir(E51)).filter(f => f !== 'files.txt');
  await writeFile(join(E51, 'files.txt'), names.join('\n') + '\n');
  const read = async f => JSON.parse(await readFile(join(E51, f), 'utf8'));
  return { records: (await read('records.json')).records, licence: await read('areas-licence.json') };
})();
const withLicences = c => c.route('**/data/**', async route => {
  await licencesBuilt;
  const f = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\/data\//, ''));
  if (f === 'records.json') return route.fulfill({ json: asChecked(JSON.parse(await readFile(join(E51, f), 'utf8'))) });   // E56: as if checked
  return route.fulfill({ path: join(E51, f) }).catch(() => route.fulfill({ status: 404, body: '' }));
});

test('J13 (E55: Licences first and drawn at the start) P1 drawn, a click on it lists its datasets, the row names its blocks, the attribution the regulator and the date "as of"', async () => {
  const { records, licence } = await licencesBuilt;
  assert.deepEqual(licence.areas.map(a => a.area_id), ['XA:P1'], 'P2 holds nothing: not in the index');
  const requested = [];
  const { context, page, errors } = await open('map=7.00/7.0000/5.0000', { routes: c => { c.on('request', r => requested.push(new URL(r.url()).pathname)); return withLicences(c); } });   // over P1 (1° a side)
  await idle(page);
  assert.deepEqual(await page.locator('.osd-ctrl .seg[aria-label="Areas drawn"] button').allInnerTexts(), ['Licences', 'Basins', 'Provinces']);
  assert.deepEqual(await pressed(page), ['Licences', 'Flat'], 'licences drawn with no o= in the address');
  assert.deepEqual(requested.filter(p => /areas/.test(p)).sort(), ['/data/areas-country.json', '/data/areas-licence.geojson', '/data/areas-licence.json'], 'the licences\' files at the first load; no country outlines');
  assert.deepEqual([...new Set(await rendered(page, 'areas-fill'))], ['XA:P1']);
  const credit = await page.locator('.maplibregl-ctrl-attrib-inner').innerText();
  assert.match(credit, /Licences: FXR, as of 2026-11-25\. Fixture regulator/, 'the regulator, the date as of, the credit');
  assert.doesNotMatch(credit, /\bread\b/i, 'the date is not called "read"');

  const at = await pointIn(page, 'XA:P1');
  assert.ok(at, 'a point of P1 with no dataset feature on it');
  await page.mouse.click(at.x, at.y);
  await page.locator('#area-chip:not([hidden])').waitFor(); await idle(page);
  const p1 = licence.areas[0];
  assert.deepEqual((await listed(page)).ids, byTitleIds(records, p1.ids), 'the list is exactly P1\'s datasets');
  assert.equal(await page.locator('#area-chip span').innerText(), 'P1');
  assert.match(await page.evaluate(() => location.hash), /area=XA(%3A|:)P1/);
  assert.doesNotMatch(await page.evaluate(() => location.hash), /o=/, 'licences are the default: not written');
  assert.equal(await page.locator('#list li[data-id="fixture/register"] .blk:not([hidden])').innerText(), ' · blocks 7/9, 7/12', 'the row names its blocks');

  await choose(page, 'Basins');
  assert.equal(await page.locator('#list li[data-id="fixture/register"] .blk:not([hidden])').count(), 0, 'blocks named only while Licences are drawn');
  assert.deepEqual(errors, []);
  await context.close();
});

test('J8 (E55, points 6, 7, 9) a fresh address draws licences; the switch lists Licences, Basins, Provinces, each with its picture; the pictures cost no request', async () => {
  const requested = [];
  const { context, page, errors } = await open(NORTH_SEA, { routes: c => c.on('request', r => requested.push(new URL(r.url()).pathname)) });
  await idle(page);
  const opts = page.locator('.osd-ctrl .seg[aria-label="Areas drawn"] button');
  assert.deepEqual(await opts.allInnerTexts(), ['Licences', 'Basins', 'Provinces'], 'in that order; no Countries');
  assert.deepEqual(await pressed(page), ['Licences', 'Flat']);
  assert.deepEqual((await areaLayers(page)).map(l => l.slice(0, 2)), [['areas-fill', 'areas-licence'], ['areas-line', 'areas-licence']]);
  assert.ok((await rendered(page, 'areas-fill')).length > 0, 'licences drawn in the North Sea');
  assert.doesNotMatch(await page.evaluate(() => location.hash), /o=/, 'the default is not written');
  const thumbs = await opts.evaluateAll(bs => bs.map(b => { const s = b.querySelector('svg.thumb'); return s && s.getBoundingClientRect().width > 20 ? s.innerHTML.length : 0; }));
  assert.ok(thumbs.every(n => n > 0 && n < 600), `each option has its picture, a few hundred bytes (${thumbs})`);
  assert.equal(new Set(thumbs).size, 3, 'three different pictures');
  assert.deepEqual(requested.filter(p => /thumb|\.svg$|\.png$|\.jpe?g$|\.webp$/.test(p)), [], 'no request for a picture');
  await page.locator('.maplibregl-ctrl-bottom-left').screenshot({ path: join(OUT, 'e55-outline-switch.png') });
  assert.deepEqual(errors, []);
  await context.close();
});

test('J15 (E55) on a phone the licences\' long credits stay folded under their (i) and never cover the outline switch; the (i) opens them', async () => {
  const { context, page, errors } = await open(NORTH_SEA, { viewport: { width: 393, height: 690 } });
  await idle(page); await page.waitForTimeout(500);
  const at = page.locator('.maplibregl-ctrl-attrib');
  assert.equal(await at.evaluate(el => el.classList.contains('maplibregl-compact-show')), false, 'folded');
  for (const name of ['Licences', 'Basins', 'Provinces']) {
    const b = page.getByRole('button', { name, exact: true });
    assert.equal(await b.evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), true, `${name} not covered`);
  }
  await page.locator('.maplibregl-ctrl-attrib-button').click();
  assert.equal(await at.evaluate(el => el.classList.contains('maplibregl-compact-show')), true, 'the (i) opens them');
  assert.deepEqual(errors, []);
  await context.close();
});

// ---- E55 slice E (design 10, acceptance 11): the map and the list wait on no tile archive -------
// The owner's Chrome visit of 1 Dec: the cache worker gave the outlines' header at 10116 ms and the map
// and the list stayed blank until then. Here a header is held back by the test, never by a worker.
const LAPTOP_TARGET_MS = 2000;   // E50: the map usable within 2 seconds on a laptop
// Held 4 s, not the 10 s of the owner's visit: longer than the 2 s retry and than target + 1 s slack, so
// "usable before the header" and "the outlines come with it" are told apart as well, at 12 s less per run.
const HELD_MS = 4000;
const isHeader = (route, name) => { const u = new URL(route.request().url());
  return new RegExp(`/data/${name}\\.pmtiles$`).test(u.pathname) && /^bytes=0-/.test(route.request().headers().range || ''); };
async function hold(context, name, { ms = null, network = 'same' } = {}) {
  const asked = [];
  await context.route(u => new RegExp(`/data/${name}\\.pmtiles$`).test(u.pathname), async route => {
    const pastWorker = new URL(route.request().url()).searchParams.get('net') === '1';
    asked.push({ at: Date.now(), pastWorker, header: isHeader(route, name), range: route.request().headers().range || '' });
    if (!isHeader(route, name) || (pastWorker && network === 'answers')) return route.fallback();
    if (ms === null) return;   // never answers
    await new Promise(ok => setTimeout(ok, ms));
    return route.fallback().catch(() => {});
  });
  return asked;
}
const usableAt = page => page.evaluate(() => new Promise(ok => {
  const done = () => ok({ usable: Math.round(performance.now()), list: document.getElementById('count').textContent });
  window.osdMap.loaded() && window.osdMap.areTilesLoaded() ? done() : window.osdMap.once('idle', done); }));
async function openHeld(name, opts) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await frontOffline(context, []);
  const asked = await hold(context, name, opts);
  const page = await context.newPage(), errors = errorsOf(page);
  const t0 = Date.now();
  await page.goto(server.url + '#' + NORTH_SEA);
  await page.waitForFunction(() => window.osdMap && document.getElementById('count').textContent, null, { timeout: 10000 });
  const listAt = Date.now() - t0;
  const at = await usableAt(page);
  return { context, page, errors, asked, t0, listAt, at };
}

test('E55 slice E: the outlines\' header held 4 s: the list and the map are usable within the target; the outlines come with the header', async () => {
  const { context, page, errors, asked, t0, listAt, at } = await openHeld('outlines', { ms: HELD_MS });
  assert.ok(listAt < LAPTOP_TARGET_MS + 1000, `the list drawn at ${listAt} ms, not after the header`);
  assert.match(at.list, /^\d+ datasets?$/);
  assert.ok(at.usable < LAPTOP_TARGET_MS + 1000, `usable at ${at.usable} ms`);
  assert.equal(await page.evaluate(() => !!window.osdMap.getLayer('fields-fill')), false, 'no outlines before their header');
  assert.ok((await page.locator('#list > ul > li').count()) > 0, 'rows listed');
  for (let i = 0; i < 50 && !asked.some(a => a.pastWorker && a.header); i++) await page.waitForTimeout(100);
  assert.ok(asked.some(a => a.pastWorker && a.header && a.at - t0 >= 1900), 'asked again past the worker after 2 s');
  await page.waitForFunction(() => !!window.osdMap.getLayer('fields-fill') && window.osdMap.querySourceFeatures('outlines', { sourceLayer: 'outlines' }).length > 0, null, { timeout: 20000 });
  assert.ok(Date.now() - t0 >= HELD_MS - 300, 'the outlines came with the header');
  const order = await page.evaluate(() => window.osdMap.getStyle().layers.map(l => l.id).filter(id => /^(areas-fill|fields-fill|surveys-fill|wells-cluster|boxes|outlines-name|wells-name|areas-name)$/.test(id)));
  assert.deepEqual(order, ['areas-fill', 'fields-fill', 'surveys-fill', 'wells-cluster', 'boxes', 'outlines-name', 'wells-name', 'areas-name'], 'placed as they would have been');
  assert.deepEqual(errors, []);
  await context.close();
});

test('E55 slice E: the areas\' header held 4 s: the list and the map are usable within the target; the licences come with the header', async () => {
  const { context, page, errors, t0, listAt, at } = await openHeld('areas', { ms: HELD_MS });
  assert.ok(listAt < LAPTOP_TARGET_MS + 1000 && at.usable < LAPTOP_TARGET_MS + 1000, `list ${listAt} ms, usable ${at.usable} ms`);
  assert.equal(await page.evaluate(() => !!window.osdMap.getLayer('areas-fill')), false);
  await page.waitForFunction(() => (window.osdMap.getLayer('areas-fill') || {}).source === 'areas-licence', null, { timeout: 20000 });
  assert.ok(Date.now() - t0 >= HELD_MS - 300);
  assert.deepEqual(errors, []);
  await context.close();
});

test('E55 slice E: a header that never answers: the network past the worker is asked after 2 s and its answer is used; with that one silent too, map and list work without outlines', async () => {
  let o = await openHeld('outlines', { ms: null, network: 'answers' });
  assert.ok(o.at.usable < LAPTOP_TARGET_MS + 1000, `usable at ${o.at.usable} ms`);
  await o.page.waitForFunction(() => !!window.osdMap.getLayer('fields-fill'), null, { timeout: 10000 });
  const retry = o.asked.find(a => a.pastWorker && a.header);
  assert.ok(retry && retry.at - o.t0 >= 1900 && retry.at - o.t0 < 6000, `the retry went out at ${retry && retry.at - o.t0} ms`);
  assert.match(await o.page.evaluate(() => window.osdMap.getStyle().sources.outlines.url), /outlines\.pmtiles\?net=1$/, 'the first answer, the network\'s, is used');
  // PMTiles keeps the query on its byte ranges: the tiles too come past the worker.
  await o.page.waitForFunction(() => window.osdMap.querySourceFeatures('outlines', { sourceLayer: 'outlines' }).length > 0, null, { timeout: 10000 });
  assert.ok(o.asked.some(a => a.pastWorker && !a.header && /^bytes=\d+-\d+$/.test(a.range)), 'a tile range asked with net=1');
  assert.deepEqual(o.errors, []);
  await o.context.close();

  o = await openHeld('outlines', { ms: null });
  assert.ok(o.at.usable < LAPTOP_TARGET_MS + 1000, `usable at ${o.at.usable} ms`);
  await o.page.waitForTimeout(3000);
  assert.ok(o.asked.some(a => a.pastWorker && a.header), 'asked again');
  assert.equal(await o.page.evaluate(() => !!window.osdMap.getSource('outlines')), false, 'no outlines');
  await o.page.locator('#bar #kinds .chip').first().click();
  assert.match(await o.page.locator('#count').innerText(), /^\d+ datasets?$/, 'the list still filters');
  await o.page.locator('#list > ul > li .title').first().click();
  await o.page.locator('#detail h2.title').waitFor();
  await o.page.mouse.move(800, 400); await o.page.mouse.down(); await o.page.mouse.move(700, 350, { steps: 5 }); await o.page.mouse.up();
  assert.deepEqual(o.errors, [], 'nothing thrown');
  await o.context.close();
});

// ---- J14 ---------------------------------------------------------------------------------------
test('J14 shares the address: a second browser shows the same window, filters, opened row and selection', async () => {
  const a = await open();
  await a.page.locator('#bar #kinds .chip', { hasText: /^3D seismic$/ }).click();   // E55: in the bar at the top
  await a.page.locator('#filters-btn').click();
  await a.page.locator('#access .chip', { hasText: /^Download$/ }).click();
  await a.page.locator('#filters-btn').click();
  await moveTo(a.page, [3, 59], 5.5);
  await a.page.locator('#list > ul > li .plus').first().click();
  await a.page.locator('#list > ul > li .plus').nth(1).click();
  await a.page.locator('#list > ul > li .title').nth(2).click();
  await a.page.locator('#detail h2.title').waitFor();
  const seen = async p => ({ count: await p.locator('#count').innerText(), ids: await p.evaluate(() => window.osdShop.listIds()),
    title: await p.locator('#detail h2.title').innerText(), selection: await p.locator('#sel-btn .n').innerText(),
    filters: await p.locator('#filters-btn .n').innerText(),
    pressed: await p.locator('#kinds .chip[aria-pressed="true"], #access .chip[aria-pressed="true"]').allInnerTexts(),
    view: await p.evaluate(() => [window.osdMap.getZoom().toFixed(2), window.osdMap.getCenter().lat.toFixed(3), window.osdMap.getCenter().lng.toFixed(3)]) });
  const want = await seen(a.page), hash = await a.page.evaluate(() => location.hash);
  assert.match(hash, /k=seismic-3d/); assert.match(hash, /a=anonymous/); assert.match(hash, /sel=/); assert.match(hash, /pick=/); assert.match(hash, /map=/);
  const b = await open(hash.slice(1));
  await b.page.locator('#detail h2.title').waitFor();
  assert.deepEqual(await seen(b.page), want);
  console.log('# shared address', hash);
  assert.deepEqual([...a.errors, ...b.errors], []);
  await a.context.close(); await b.context.close();
});

test('J14 (E48 half) shares the address: a second browser shows the same kind of area, area, names, globe, filter and selection', async () => {
  const a = await openFx(`${FX_VIEW}`);
  await choose(a.page, 'Provinces');
  const at = await pointIn(a.page, 'XB-W');
  await a.page.mouse.click(at.x, at.y);
  await a.page.locator('#area-chip:not([hidden])').waitFor();
  await a.page.getByRole('button', { name: 'Globe', exact: true }).click();   // E55: names are on from the start
  await a.page.locator('#filters-btn').click();
  await a.page.locator('#access .chip', { hasText: /^Download$/ }).click();
  await a.page.locator('#filters-btn').click();
  await a.page.locator('#list > ul > li .plus').first().click();
  await idle(a.page);
  const seen = async p => ({ count: await p.locator('#count').innerText(), ids: await p.evaluate(() => window.osdShop.listIds()),
    chip: await p.locator('#area-chip span').innerText(), pressed: await pressed(p), selection: await p.locator('#sel-btn .n').innerText(),
    filters: await p.locator('#filters-btn .n').innerText(), layers: await areaLayers(p),
    projection: await p.evaluate(() => window.osdMap.getProjection().type),
    names: (await rendered(p, 'areas-name')).sort(),
    sel: await p.evaluate(() => window.osdMap.getFeatureState({ source: 'areas-province', id: 'XB-W' }).sel),
    view: await p.evaluate(() => [window.osdMap.getZoom().toFixed(2), window.osdMap.getCenter().lat.toFixed(3), window.osdMap.getCenter().lng.toFixed(3)]) });
  const want = await seen(a.page), hash = await a.page.evaluate(() => location.hash);
  for (const k of [/o=province/, /area=XB-W/, /p=globe/, /a=anonymous/, /pick=/, /map=/]) assert.match(hash, k);
  assert.equal(want.chip, 'Borduria West');
  assert.equal(want.projection, 'globe');
  assert.ok(want.names.length > 0 && want.sel === true);
  const b = await openFx(hash.slice(1));
  await b.page.locator('#area-chip:not([hidden])').waitFor();
  assert.deepEqual(await seen(b.page), want);
  console.log('# shared address (E48)', hash);
  assert.deepEqual([...a.errors, ...b.errors], []);
  await a.context.close(); await b.context.close();
});

// ---- J15 ---------------------------------------------------------------------------------------
test('J15 does J1, J2, J5 and J11 on a phone-width screen (390 × 844): no horizontal scroll, the plus at least 44 px, the E48 switches reachable', async () => {
  await j1(PHONE, 'j15-phone-list.png');
  await j2(PHONE, 'phone');
  await j5(PHONE);
  await j11(PHONE, 'phone');
  const { context, page } = await open(NORTH_SEA, { viewport: PHONE });
  assert.ok(await noHorizontalScroll(page), 'no horizontal scroll on the list');
  const sheet = await page.locator('#side').boundingBox(), map = await page.locator('#map').boundingBox();
  assert.ok(map.y < sheet.y, 'the map on top, the list a sheet below');
  assert.equal(await page.locator('#filters-btn-sheet').isVisible(), true, 'Filters in the sheet\'s head');
  assert.equal(await page.locator('#filters-btn').isVisible(), false);
  await page.locator('#grip').click();
  await page.waitForTimeout(300);
  assert.ok((await page.locator('#side').boundingBox()).y < sheet.y - 200, 'the sheet pulls up');
  await context.close();
  // E48: the switches are on the map, inside the screen and not covered, and a tap works
  const fx = await openFx('', PHONE);
  for (const name of ['Basins', 'Provinces', 'Flat', 'Globe']) {
    const b = fx.page.getByRole('button', { name, exact: true }), box = await b.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= PHONE.width && box.height >= 30, `${name} on screen`);
    assert.equal(await b.evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), true, `${name} not covered`);
  }
  await fx.page.getByRole('button', { name: 'Provinces', exact: true }).click();
  await fx.page.waitForFunction(() => /o=province/.test(location.hash));
  assert.deepEqual(await pressed(fx.page), ['Provinces', 'Flat']);
  assert.ok(await noHorizontalScroll(fx.page));
  assert.deepEqual(fx.errors, []);
  await fx.context.close();
});

// ---- Budget (E36's method) and the live page --------------------------------------------------
// Answer 10 to E56/E64 (2 Dec): the budget counts the first load as Pages sends it: the bodies of the types Pages
// compresses gzipped (level 6), archive ranges and other compressed bodies at their own size; the raw count is
// printed beside it. Limit 440,000 bytes (raw was 1,030,000; no raise without a ruling).
const COMPRESSED_BY_PAGES = /^(text\/|application\/(json|javascript|geo\+json|xml|manifest\+json)|image\/svg)/;
test('budget: the first load of / on the real catalogue, as Pages sends it, stays under 440,000 bytes from the site (answer 10; raw printed beside it); fonts and libraries reported apart', { skip: noTiles }, async () => {
  for (const hash of ['', NORTH_SEA]) {
    const context = await browser.newContext({ viewport: DESKTOP });
    const unexpected = [];
    await frontOffline(context, unexpected);
    const page = await context.newPage();
    const errors = errorsOf(page);
    const log = [], pending = new Set();
    // Every size read is held until it is in, and a read that the closing context cuts off counts as unknown
    // (-1, not summed): no read outlives the test (it turned CI red once after #153's run).
    page.on('requestfinished', r => { const p = r.response().then(x => x.body().then(b => ({ bytes: b.length,
        sent: COMPRESSED_BY_PAGES.test(x.headers()['content-type'] || '') ? gzipSync(b, { level: 6 }).length : b.length })), () => ({ bytes: -1, sent: -1 }))
      .then(n => { log.push({ url: r.url(), ...n }); pending.delete(p); }); pending.add(p); });
    const settled = () => Promise.all([...pending]);
    await page.goto(server.url + (hash ? '#' + hash : ''));
    await frontReady(page);
    await page.waitForTimeout(300);
    await settled();
    const sum = (rs, k = 'bytes') => rs.reduce((s, r) => s + Math.max(0, r[k]), 0);
    const site = log.filter(r => r.url.startsWith(server.url));
    const fonts = log.filter(r => /fonts\.(googleapis|gstatic)\.com/.test(r.url)), libs = log.filter(r => /unpkg\.com/.test(r.url));
    console.log(`# front page first load #${hash}: site ${sum(site, 'sent')} bytes as Pages sends them (${sum(site)} raw) in ${site.length} requests; libraries ${sum(libs)} bytes (unpkg, uncompressed here);`,
      `fonts ${sum(fonts)} bytes (answered empty offline; Google Fonts online)`);
    assert.deepEqual(site.filter(r => /outlines\.geojson|collections\.json|mirror\.json/.test(r.url)), [], 'nothing the first view does not need');
    assert.ok(site.some(r => /areas-country\.json/.test(r.url)) && site.some(r => /areas\.pmtiles/.test(r.url)), 'the countries\' index (it places records) and the area tiles');
    assert.ok(site.some(r => /areas-licence\.json/.test(r.url)), 'E55: licences drawn at the start, their index read');
    assert.deepEqual(site.filter(r => /areas\.json/.test(r.url)), [], 'never the whole index');
    // E48 acceptance 8: what switching to Provinces and then to Basins requests, stated in the PR
    for (const kind of ['Provinces', 'Basins']) {
      const from = log.length;
      await page.getByRole('button', { name: kind, exact: true }).click();
      await frontReady(page); await page.waitForTimeout(300); await settled();
      const more = log.slice(from).filter(r => r.url.startsWith(server.url));
      console.log(`# switching to ${kind} at #${hash}: site ${sum(more, 'sent')} bytes as sent (${sum(more)} raw) in ${more.length} requests`);
    }
    assert.ok(sum(site, 'sent') < 440_000, `site bytes as sent ${sum(site, 'sent')} (raw ${sum(site)})`);   // answer 10 (2 Dec): as Pages sends it; before, raw < 1,030,000 (E55 E, E63 b, E56 note 4)
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    page.removeAllListeners('requestfinished'); await settled();
    await context.close();
  }
});


// ---- E56 slice 2: with a kind pressed, the marks say how the data is got -------------------------
// Four datasets with no shapes of their own (each a dot at its box), one of each word, over the North Sea.
const FOUR = [['anonymous', 'L2', 'download'], ['anonymous', 'L1', 'publisher'], ['registration', 'L1', 'step'], ['purchase', 'L2', 'buy']]
  .map(([access, level, w], i) => ({ ...byId['opm/norne'], id: `e56/${w}`, title: `E56 ${w}`, kinds: ['wellbore-logs'], level, origin: { ...byId['opm/norne'].origin, access },
    region: { country: 'NO', bbox: [1 + i * 1.5, 56.4, 1.2 + i * 1.5, 56.6] } }));
const dotsOf = page => page.evaluate(() => Object.fromEntries(window.osdMap.queryRenderedFeatures({ layers: ['boxes'] })
  .map(f => [f.properties.record_id, f.layer.paint])));
const SHAPE = p => JSON.stringify(['circle-radius', 'circle-stroke-width', 'circle-opacity'].map(k => p[k]));
const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');

test('E56 (acceptance 1, 7) with "Well logs" pressed each word draws its own look, which differs by more than hue; with no kind pressed all four look as before; k= and l= from an old address open the same', async () => {
  const { context, page, errors } = await open(NORTH_SEA, { routes: withRecords(FOUR) });
  const before = await dotsOf(page);
  assert.equal(Object.keys(before).length, 4);
  assert.equal(new Set(Object.values(before).map(p => JSON.stringify(p))).size, 1, 'no kind pressed: one look, as today');
  await page.locator('#bar #kinds .chip', { hasText: /^Well logs$/ }).click();
  await page.waitForFunction(() => !document.querySelector('#strip .looks').hidden);
  const on = await dotsOf(page);
  const ink = { download: '#2f9e63', publisher: '#c2861b', step: '#ffffff', buy: '#8a3ffc' };
  for (const [, , w] of [[0, 0, 'download'], [0, 0, 'publisher'], [0, 0, 'step'], [0, 0, 'buy']]) assert.equal(hex(on[`e56/${w}`]['circle-color']), ink[w], w);
  assert.equal(new Set(Object.values(on).map(SHAPE)).size, 4, 'the four differ in size, rim or opacity, not only in colour');
  await page.locator('#list').screenshot({ path: join(OUT, 'e56-looks-rows.png') });
  assert.deepEqual(errors, []);
  await context.close();
  const old = await open(`k=wellbore-logs&l=L2&${NORTH_SEA}`, { routes: withRecords(FOUR) });
  const o = await listed(old.page);
  assert.deepEqual([...o.ids, ...o.noplace].sort(), ['e56/download'], 'k= as before, l=L2 presses Download');
  assert.deepEqual(Object.keys(await dotsOf(old.page)), ['e56/download']);
  assert.deepEqual(old.errors, []);
  await old.context.close();
});

test('E56 (acceptance 3) the strip names exactly the looks in the view and says "by dataset, not by well"; no looks with no kind pressed; it covers no control at 393, 850 and 1440 px', async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 850, height: 929 }, { width: 393, height: 690 }]) {
    const { context, page, errors } = await open(`k=wellbore-logs&map=6.00/56.5000/3.2000`, { viewport, routes: withRecords(FOUR) });
    await page.waitForFunction(() => !document.querySelector('#strip .looks').hidden && document.querySelector('#strip .looks li'));
    const inView = Object.keys(await dotsOf(page)).map(id => id.split('/')[1]);
    assert.ok(inView.length >= 1, 'some in view');
    assert.deepEqual(await page.locator('#strip .looks li').evaluateAll(ls => ls.map(l => l.dataset.look)), ['download', 'publisher', 'step', 'buy'].filter(w => inView.includes(w)), `${viewport.width}: the looks in view, in order`);
    assert.equal(await page.locator('#strip .limit').innerText(), 'by dataset, not by well');
    const strip = await page.locator('#strip').boundingBox();
    const controls = await page.locator('.maplibregl-ctrl:not(#strip), #bar, #sheet-handle, #list').evaluateAll(es => es.filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return { c: e.className || e.id, x: r.x, y: r.y, w: r.width, h: r.height }; }));
    const hit = controls.filter(c => c.w && c.h && strip.x < c.x + c.w && c.x < strip.x + strip.width && strip.y < c.y + c.h && c.y < strip.y + strip.height);
    assert.deepEqual(hit, [], `${viewport.width}: the strip covers nothing`);
    await page.locator('#bar #kinds .chip', { hasText: /^Well logs$/ }).click();
    await page.waitForFunction(() => document.querySelector('#strip .looks').hidden);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('E56 (acceptance 2) with "Well logs" pressed a register\'s wells that no matching dataset offers stay drawn, faint, named in the strip; a click on one opens and selects nothing', async () => {
  const { context, page, errors } = await openFx('k=wellbore-logs&map=8.00/7.0000/5.0000');
  await page.waitForFunction(() => !document.querySelector('#strip .looks').hidden);
  const known = await page.evaluate(() => window.osdMap.queryRenderedFeatures({ layers: ['known-wells', 'known-wells-tiles'].filter(l => window.osdMap.getLayer(l)) })
    .map(f => ({ id: f.properties.record_id, opacity: f.layer.paint['circle-opacity'], r: f.layer.paint['circle-radius'], at: f.geometry.coordinates })));
  assert.ok(known.length > 0 && known.every(k => k.id === 'fixture/register'), 'the register\'s wells are drawn');
  assert.ok(known.every(k => k.opacity <= 0.5 && k.r <= 3), 'faint and small');
  assert.deepEqual(await page.locator('#strip .looks li').evaluateAll(ls => ls.map(l => l.dataset.look)), ['known']);
  assert.equal(await page.locator('#strip .looks li').innerText(), 'Known, no matching dataset');
  const xy = await page.evaluate(at => { const p = window.osdMap.project(at), r = window.osdMap.getCanvas().getBoundingClientRect(); return { x: r.x + p.x, y: r.y + p.y }; }, known[0].at);
  await page.mouse.click(xy.x, xy.y);
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#detail').isHidden(), true, 'nothing opened');
  assert.equal(await page.locator('#sel-btn .n').innerText(), '0', 'nothing selected');
  assert.doesNotMatch(await page.evaluate(() => location.hash), /sel=|pick=/);
  assert.deepEqual(errors, []);
  await context.close();
});

// ---- E56 slice 3: the Selection says how its datasets are got --------------------------------------
test('E56 (acceptance 5) the Selection counts its datasets by word in one sentence; each that is not Download carries its link to the publisher', async () => {
  const set = [...FOUR, { ...FOUR[0], id: 'e56/download-2', title: 'E56 download 2' }];
  const pick = ['e56/buy', 'e56/download', 'e56/step', 'e56/download-2', 'e56/publisher'];
  const { context, page, errors } = await open(`pick=${pick.join(',')}&${NORTH_SEA}`, { routes: withRecords(set) });
  await page.locator('#sel-btn').click();
  const say = page.locator('#selection .say');
  assert.equal(await say.innerText(), '2 to download, 1 at the publisher, 1 after a step and 1 to buy.');
  const links = await page.locator('#selection .items li').evaluateAll(ls => ls.map(l => [l.dataset.id, l.dataset.word, (l.querySelector('.getlink') || {}).href || null]));
  for (const [id, w, href] of links) assert.equal(href, w === 'download' ? null : set.find(r => r.id === id).origin.url, id);
  assert.equal(await page.locator('#selection li[data-id="e56/publisher"] .acc-line').innerText(), 'Open to anyone at the publisher\'s page, no account.\nAt the publisher', 'answer 7: what is true there');
  await page.screenshot({ path: join(OUT, 'e56-selection-sentence.png') });
  for (const id of ['e56/download', 'e56/download-2', 'e56/publisher', 'e56/step']) await page.locator(`#selection li[data-id="${id}"] .x`).click();
  assert.equal(await say.innerText(), '1 to buy.', 'it follows a removal');
  assert.deepEqual(errors, []);
  await context.close();
});

// ---- E64 slice 1: the strip says what is in the view ---------------------------------------------------
// What the map draws, counted by the test from the map itself (circle centres in the view, each circle once).
const drawnCounts = page => page.evaluate(() => {
  const m = window.osdMap, b = m.getBounds(), seen = new Set(), n = { wells: 0, ring: 0, box: 0 };
  for (const f of m.queryRenderedFeatures({ layers: ['wells-cluster', 'wells', 'boxes'].filter(l => m.getLayer(l)) })) {
    const k = `${f.layer.id === 'boxes' ? 'b' : 'w'}${f.id}`;
    if (seen.has(k) || !b.contains(f.geometry.coordinates)) continue;
    seen.add(k);
    if (f.layer.id === 'boxes') n.ring++; else n.wells += f.properties.point_count || 1;
  }
  // E64 slice 3: a national register's dashed box counts where it meets the view (it may enclose it), from the records
  const listed = new Set(window.osdShop.listIds());
  n.box = window.osdShop.records().filter(r => listed.has(r.id) && window.osdShop.markOf(r) === 'box').length;
  return n;
});
const stripCounts = page => page.locator('#strip .counts li').evaluateAll(ls => Object.fromEntries(ls.map(l => [l.dataset.thing, { n: l.dataset.n, text: l.innerText, mark: l.querySelector('.sw').dataset.m }])));
const settled = async (page, hash) => {
  if (hash) await page.evaluate(h => { const [z, lat, lon] = h.split('=')[1].split('/').map(Number); window.osdMap.jumpTo({ zoom: z, center: [lon, lat] }); }, hash);
  await page.evaluate(() => new Promise(r => { window.osdMap.once('idle', r); window.osdMap.triggerRepaint(); }));
  await page.waitForTimeout(150);
};

test('E64 (acceptance 1) the strip counts the wells and placed datasets the map draws in the view, each beside its mark, and follows a move; surveys and fields are named, not counted', async () => {
  const { context, page, errors } = await open(NORTH_SEA);
  await page.waitForSelector('#strip .counts li[data-thing="wells"]');
  const views = [];
  for (const hash of ['', 'map=4.00/27.0000/-91.0000']) {
    if (hash) await settled(page, hash); else await settled(page);
    const got = await stripCounts(page), want = await drawnCounts(page);
    assert.ok(want.wells > 0, `${hash || NORTH_SEA}: wells drawn`);
    assert.equal(Number(got.wells.n), want.wells, `${hash || NORTH_SEA}: wells`);
    assert.equal(Number(got.ring?.n || 0), want.ring, `${hash || NORTH_SEA}: rings`);
    assert.equal(Number(got.box?.n || 0), want.box, `${hash || NORTH_SEA}: national boxes`);
    assert.match(got.wells.text, /^[\d,]+ wells?$/, 'the unit word on the count');
    for (const [thing, v] of Object.entries(got)) assert.equal(v.mark, thing, `${thing} shows its own mark`);
    for (const t of ['s3', 's2', 'field']) if (got[t]) assert.equal(got[t].n, '', `${t} named, not counted`);
    views.push(got.wells.n);
    console.log(`# strip at ${hash || NORTH_SEA}: ${Object.values(got).map(v => v.text).join(' · ')} (drawn: ${want.wells} wells, ${want.ring} rings, ${want.box} boxes)`);
  }
  assert.notEqual(views[0], views[1], 'the count changed with the move');
  await settled(page, 'map=8.00/53.0000/6.0000');
  assert.match((await stripCounts(page)).wells.text, /^about [\d,]+ wells?$/, 'where the tiles draw each well, counted by cell and said so');
  assert.deepEqual(errors, []);
  await context.close();
});

test('E64 (acceptance 1) the strip is there with no kind pressed, covers no control at 393, 850 and 1440 px, and stays folded for the visit', async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 850, height: 929 }, { width: 393, height: 690 }]) {
    const { context, page, errors } = await open(NORTH_SEA, { viewport });
    await page.waitForSelector('#strip .counts li');
    assert.equal(await page.locator('#strip .looks').isHidden(), true, 'no looks with no kind pressed');
    const strip = await page.locator('#strip').boundingBox();
    const controls = await page.locator('.maplibregl-ctrl:not(#strip), #bar, #sheet-handle, #list').evaluateAll(es => es.filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return { c: e.className || e.id, x: r.x, y: r.y, w: r.width, h: r.height }; }));
    assert.deepEqual(controls.filter(c => c.w && c.h && strip.x < c.x + c.w && c.x < strip.x + strip.width && strip.y < c.y + c.h && c.y < strip.y + strip.height), [], `${viewport.width}: the strip covers nothing`);
    await page.screenshot({ path: join(OUT, `e64-strip-${viewport.width}.png`) });
    await page.locator('#strip .fold').click();
    assert.equal(await page.locator('#strip .counts').isHidden(), true, 'folded');
    assert.equal(await page.locator('#strip .fold').getAttribute('aria-expanded'), 'false');
    await page.reload(); await page.waitForSelector('#strip .fold');
    assert.equal(await page.locator('#strip .counts').isHidden(), true, 'still folded after a reload in the same visit');
    await page.locator('#strip .fold').click();
    await page.locator('#strip .counts li').first().waitFor();   // unfolds
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// ---- E64 slice 2: the circle says its word; a click opens its card ----------------------------------
test('E64 (acceptance 2) a circle of 500 wells or more says "wells" under its number, a smaller one the number alone; a click opens a card whose datasets sum to the circle and whose link opens the row', async () => {
  const { context, page, errors } = await open(NORTH_SEA);
  await settled(page);
  const circles = await page.evaluate(() => { const m = window.osdMap, b = m.getCanvas().getBoundingClientRect(), seen = new Set();
    return m.queryRenderedFeatures({ layers: ['wells-count'] }).filter(f => !seen.has(f.id) && seen.add(f.id)).map(f => { const p = m.project(f.geometry.coordinates);
      const t = f.layer.layout['text-field']; return { n: f.properties.point_count, text: typeof t === 'string' ? t : t.toString(), x: b.x + p.x, y: b.y + p.y, inside: p.x > 40 && p.y > 140 && p.x < b.width - 60 && p.y < b.height - 90 }; }); });
  assert.ok(circles.some(c => c.n >= 500) && circles.some(c => c.n < 500), 'both sizes in view');
  for (const c of circles) assert.equal(/wells/.test(c.text), c.n >= 500, `${c.n}: ${JSON.stringify(c.text)}`);
  const c = circles.filter(c => c.inside).sort((a, b) => b.n - a.n)[0];
  await page.mouse.click(c.x, c.y);
  const card = page.locator('.osd-card');
  await card.waitFor();
  assert.equal(await card.locator('h3').innerText(), `${c.n.toLocaleString('en')} wells`);
  const by = await card.locator('ul.by li').evaluateAll(ls => ls.map(l => [l.dataset.id, Number(l.dataset.n)]));
  assert.ok(by.length >= 1);
  assert.equal(by.reduce((s, [, n]) => s + n, 0), c.n, 'the datasets sum to the circle');
  assert.equal(await page.locator('#detail').isHidden(), true, 'a click on a circle opens its card, not the outline under it');
  await page.screenshot({ path: join(OUT, 'e64-card.png') });
  await card.locator('ul.by .to-row').first().click();
  await page.waitForFunction(id => new URLSearchParams(location.hash.slice(1)).get('sel') === id, by[0][0]);
  assert.equal(await page.locator('#detail').isVisible(), true, 'the row is open');
  assert.equal(await card.count(), 0, 'the card closed');
  assert.deepEqual(errors, []);
  await context.close();
});

// ---- E64 slice 3: the marks of datasets with no shapes ---------------------------------------------------
// The rule, under the charter's stop rule (inbox note 8): the catalogue cannot tell a single place from a region,
// so two marks: a national register is its box, dashed; every other dataset placed by a box is a ring, with the
// number of things inside where the catalogue counts them. Shapes and no place are not these marks.
const NORNE = { ...byId['opm/norne'], kinds: ['wellbore-logs'] };
const THREE = [
  { ...NORNE, id: 'e64/national', title: 'E64 national register', region: { country: 'NO', national: true, bbox: [2, 56, 5, 58] } },
  { ...NORNE, id: 'e64/counted', title: 'E64 counted', region: { country: 'NO', bbox: [1, 56.4, 1.2, 56.6] }, inside: { thing: 'fields', total: 40, by: 'TYPE', counts: { GAS: 33, OIL: 7 }, files: 39 } },
  { ...NORNE, id: 'e64/ring', title: 'E64 ring', region: { country: 'NO', bbox: [3, 55.2, 3.4, 55.4] } }];

test('E64 (acceptance 3) the rule of the marks, as a table (a rule that gives the dot to everything fails it)', async () => {
  const { context, page, errors } = await open(NORTH_SEA, { routes: withRecords([...THREE, { ...THREE[2], id: 'e64/nowhere', title: 'E64 nowhere', region: { country: 'NO' } }]) });
  const got = await page.evaluate(() => Object.fromEntries(window.osdShop.records().map(r => [r.id, window.osdShop.markOf(r)])));
  assert.deepEqual(got, { 'e64/national': 'box', 'e64/counted': 'ring', 'e64/ring': 'ring', 'e64/nowhere': null });
  assert.deepEqual(errors, []);
  await context.close();
});

test('E64 (acceptance 3) each fixture dataset draws its mark: a dashed box, a ring with its number, a ring; the strip names them; a click on the dashed box opens its row', async () => {
  const { context, page, errors } = await open(NORTH_SEA, { routes: withRecords(THREE) });
  await settled(page);
  const drawn = await page.evaluate(() => { const m = window.osdMap, at = {};
    for (const f of m.queryRenderedFeatures({ layers: ['regions', 'boxes', 'boxes-n'] })) (at[f.properties.record_id] ||= new Set()).add(f.layer.id + (f.layer.id === 'boxes-n' ? '=' + f.properties.n : ''));
    return { at: Object.fromEntries(Object.entries(at).map(([k, v]) => [k, [...v].sort()])), dash: m.getPaintProperty('regions', 'line-dasharray'), ring: m.getPaintProperty('boxes', 'circle-color') }; });
  assert.deepEqual(drawn.at, { 'e64/national': ['regions'], 'e64/counted': ['boxes', 'boxes-n=40'], 'e64/ring': ['boxes'] });
  assert.ok(drawn.dash && drawn.dash.length === 2, 'the box is dashed');
  assert.equal(drawn.ring, '#ffffff', 'a ring: white inside, dark rim');
  const strip = await stripCounts(page);
  assert.deepEqual(Object.keys(strip).sort(), ['box', 'ring']);
  assert.equal(strip.ring.text, '2 datasets with no shapes');
  assert.equal(strip.box.text, '1 national register by its box');
  await page.locator('#map').screenshot({ path: join(OUT, 'e64-three-marks.png') });
  const edge = await page.evaluate(() => { const m = window.osdMap, c = m.getCanvas().getBoundingClientRect(), p = m.project([2, 57.2]); return { x: c.left + p.x, y: c.top + p.y }; });
  await page.mouse.click(edge.x, edge.y);
  await page.locator('#detail h2.title').waitFor();
  assert.equal(await page.locator('#detail h2.title').innerText(), 'E64 national register');
  assert.deepEqual(errors, []);
  await context.close();
});

// ---- E64 slice 4: numbers on the kind chips -------------------------------------------------------------
test('E64 (acceptance 4) each kind chip says how many datasets of the view hold that kind, whatever kind is pressed; a bare number in a badge, unlike the strip\'s counts with their unit words', async () => {
  const { context, page, errors } = await open(NORTH_SEA);
  await settled(page);
  const chips = () => page.locator('#bar #kinds .chip').evaluateAll(cs => cs.map(c => ({ k: c.dataset.value, n: c.dataset.n, text: c.innerText,
    badge: getComputedStyle(c, '::after').content, pressed: c.getAttribute('aria-pressed') === 'true' })));
  const expected = () => page.evaluate(() => { const ids = [...window.osdShop.listIds(), ...window.osdShop.noPlaceIds()], n = {};
    for (const r of window.osdShop.records()) if (ids.includes(r.id)) for (const k of new Set(r.kinds)) n[k] = (n[k] || 0) + 1; return n; });
  const before = await chips(), want = await expected();
  assert.ok(before.length > 3);
  for (const c of before) {
    assert.equal(Number(c.n), want[c.k] || 0, c.k);
    assert.equal(c.badge, `"${c.n}"`, `${c.k}: the number is a badge`);
    assert.equal(c.text, c.text.replace(/\s*\d+$/, ''), `${c.k}: the chip's own text keeps no count`);
  }
  const strip = await page.locator('#strip .counts li[data-n]:not([data-n=""])').allInnerTexts();
  assert.ok(strip.length && strip.every(t => /^(about )?[\d,]+ \D+$/.test(t)), 'the strip: number and unit word');
  await page.locator('#bar').screenshot({ path: join(OUT, 'e64-chip-numbers.png') });
  await page.locator('#bar #kinds .chip', { hasText: /^Well logs$/ }).click();
  await settled(page);
  const after = await chips(), logs = after.find(c => c.k === 'wellbore-logs');
  assert.equal(Number(logs.n), (await page.evaluate(() => window.osdShop.listIds().length + window.osdShop.noPlaceIds().length)), 'pressed: its number is the list');
  assert.deepEqual(after.map(c => c.n), before.map(c => c.n), 'pressing a kind does not change the chips\' numbers in the same view');
  await page.evaluate(() => window.osdMap.jumpTo({ center: [-91, 27], zoom: 4 })); await settled(page);
  assert.notDeepEqual((await chips()).map(c => c.n), before.map(c => c.n), 'they follow the view');
  assert.deepEqual(errors, []);
  await context.close();
});

// ---- E64 slice 5: "Inside" and the shape's name ----------------------------------------------------------
test('E64 (acceptance 5) a fixture entry with "Inside" shows the row, one without shows none', async () => {
  const { context, page, errors } = await open(NORTH_SEA, { routes: withRecords(THREE) });
  await page.evaluate(() => window.osdShop.open('e64/counted'));
  await page.locator('#detail h2.title').waitFor();
  assert.equal(await page.locator('#detail tr.inside th').textContent(), 'Inside');
  assert.equal(await page.locator('#detail tr.inside td').innerText(), '40 fields, 33 gas, 7 oil');
  assert.deepEqual(await page.locator('#detail .facts th').allTextContents(), ['When', 'Get it', 'Licence', 'Inside', 'Holds'], 'one row of the short table');
  await page.evaluate(() => window.osdShop.open('e64/ring'));
  await page.locator('#detail h2.title', { hasText: 'E64 ring' }).waitFor();
  assert.equal(await page.locator('#detail tr.inside').count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test('E64 (acceptance 5) a click on one of a counted dataset\'s shapes names it in the publisher\'s words and links its file; its row opens as before', async () => {
  const ID = 'nsta/production-data-by-field';
  const { context, page, errors } = await open(NORTH_SEA);
  assert.ok(await page.evaluate(id => window.osdShop.records().some(r => r.id === id && r.inside), ID), 'the catalogue counts this dataset\'s fields (E63)');
  await page.evaluate(id => { const [w, s, e, n] = window.osdShop.records().find(r => r.id === id).region.bbox; window.osdMap.fitBounds([[w, s], [e, n]], { duration: 0, padding: 40 }); }, ID);
  await settled(page);
  const hit = await page.evaluate(id => { const m = window.osdMap, c = m.getCanvas(), r = c.getBoundingClientRect(), W = c.clientWidth, H = c.clientHeight;
    const clickable = ['surveys-fill', 'fields-fill', 'wells', 'wells-tiles', 'wells-cluster', 'boxes', 'regions-hit'].filter(l => m.getLayer(l));
    for (let y = 20; y < H - 20; y += 6) for (let x = 20; x < W - 20; x += 6) {
      const fs = m.queryRenderedFeatures([x, y], { layers: clickable });
      if (fs.length && fs.every(f => f.properties.record_id === id && f.layer.id === 'fields-fill') && fs[0].properties.file)
        return { x: r.left + x, y: r.top + y, name: fs[0].properties.name, group: fs[0].properties.group, file: fs[0].properties.file };
    } return null; }, ID);
  assert.ok(hit, 'a shape of the dataset alone under the pointer');
  await page.mouse.click(hit.x, hit.y);
  const card = page.locator('.osd-card.shape');
  await card.waitFor();
  assert.equal(await card.locator('h3').innerText(), hit.name, 'named in the publisher\'s words');
  assert.equal(await card.locator('.group').innerText(), `FIELDTYPE: ${hit.group}`);
  assert.equal(await card.locator('.file a').getAttribute('href'), hit.file, 'its own file');
  await page.locator('#detail h2.title').waitFor();
  assert.match(await page.locator('#detail tr.inside td').innerText(), /^40 fields, 33 gas, 7 oil$/);
  await page.screenshot({ path: join(OUT, 'e64-shape-card.png') });
  assert.deepEqual(errors, []);
  await context.close();
});
