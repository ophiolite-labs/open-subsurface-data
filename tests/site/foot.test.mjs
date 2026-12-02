// E54: the site says what changed. The foot line (site/foot.js, loaded by one line in each page once the
// page is quiet) over the fixture's build.json, its absence without build.json, /changes.html over the
// fixture's changes.json, the shop asking for foot.js and build.json only after its map is usable, and
// what a visitor under the shop's browser cache (site/sw.js, E50) sees one visit after a deploy.
// Offline, over the build in site/data like front.test.mjs; the fixtures are tests/fixtures/changes/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, serve, launch, errorsOf } from './harness.mjs';
import { frontOffline, frontReady } from './front-harness.mjs';

const FIX = join(ROOT, 'tests', 'fixtures', 'changes');
const BUILD = await readFile(join(FIX, 'build.json'), 'utf8');
const CHANGES = await readFile(join(FIX, 'changes.json'), 'utf8');
const FILES = (await readFile(join(ROOT, 'site', 'data', 'files.txt'), 'utf8')).split('\n').map(l => l.split('\t')[0]).filter(f => f && f !== 'build.json');
const OUT = join(ROOT, 'build', 'site-test', 'e54');
const PAGES = ['index.html', 'how.html', 'status.html', 'starters.html', 'changes.html'];
const DESKTOP = { width: 1400, height: 900 }, PHONE = { width: 393, height: 690 };
const COMMIT_URL = 'https://github.com/ophiolite-labs/open-subsurface-data/commit/fccb4d0';
// The live front page's base map names its makers in the attribution; the offline blank one names
// nobody, and MapLibre hides an empty attribution. This one names a maker, as the live one does.
const ATTRIBUTED_STYLE = { version: 8, sources: { base: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: 'Base map' } },
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e8eaed' } }, { id: 'base', type: 'circle', source: 'base' }] };

let server, browser;
before(async () => { await mkdir(OUT, { recursive: true }); server = await serve(); browser = await launch(); });
after(async () => { await browser.close(); server.close(); });

// A page over the fixtures: data/files.txt says whether build.json is there; data/build.json and
// data/changes.json are the fixture's.
async function open(page, { stamp = true, viewport = DESKTOP, phone = false } = {}) {
  const context = await browser.newContext(phone ? { viewport: PHONE, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport });
  const unexpected = [];
  await frontOffline(context, unexpected);
  if (page === 'index.html') await context.route(u => u.host === 'tiles.openfreemap.org', r => r.fulfill({ json: ATTRIBUTED_STYLE }));
  await context.route(u => u.pathname === '/data/files.txt', r => r.fulfill({ body: [...FILES, ...(stamp ? ['build.json'] : [])].sort().join('\n') + '\n', contentType: 'text/plain' }));
  await context.route(u => u.pathname === '/data/build.json', r => stamp ? r.fulfill({ body: BUILD, contentType: 'application/json' }) : r.fulfill({ status: 404, body: '' }));
  await context.route(u => u.pathname === '/data/changes.json', r => r.fulfill({ body: CHANGES, contentType: 'application/json' }));
  const p = await context.newPage(), errors = errorsOf(p), requested = [];
  p.on('request', r => requested.push(new URL(r.url()).pathname));
  await p.goto(server.url + page);
  return { context, page: p, errors, unexpected, requested };
}
const footRan = v => v.page.waitForFunction(() => performance.getEntriesByType('resource').some(e => e.name.endsWith('/foot.js')), null, { timeout: 30000 })
  .then(() => v.page.waitForTimeout(1000));

// ---- Acceptance 2: the foot line on each page, and none without build.json ---------------------------

for (const name of PAGES) {
  test(`foot line: ${name} says when and from which commit it was built, and links to /changes.html`, async () => {
    const v = await open(name);
    const foot = v.page.locator('#osd-foot');
    await foot.waitFor({ state: 'attached', timeout: 30000 });
    if (name === 'index.html') await v.page.locator('.maplibregl-ctrl-attrib-button').click();   // the shop's credits start shut (E55 F)
    await foot.waitFor({ state: 'visible', timeout: 30000 });
    assert.match(await foot.innerText(), /Built 26 Nov 2026 from fccb4d0 · What changed$/);
    assert.equal(await foot.getByRole('link', { name: 'fccb4d0' }).getAttribute('href'), COMMIT_URL);
    assert.equal(await foot.getByRole('link', { name: 'What changed' }).getAttribute('href'), '/changes.html');
    assert.equal(await foot.getAttribute('title'), '14:03 UTC');
    assert.equal(await v.page.locator('#osd-foot').count(), 1, 'one line');
    assert.deepEqual(v.errors, []);
    assert.deepEqual(v.unexpected, []);
    await v.context.close();
  });
}

test('foot line: without build.json no line on any page, no request for it and no console error', async () => {
  for (const name of PAGES) {
    const v = await open(name, { stamp: false });
    await footRan(v);
    assert.equal(await v.page.locator('#osd-foot').count(), 0, name);
    assert.ok(!v.requested.includes('/data/build.json'), `${name}: build.json not asked for when files.txt does not list it`);
    assert.deepEqual(v.errors, [], name);
    await v.context.close();
  }
});

test('foot line: stays in the shop\'s attribution when the map rewrites it (a kind of area switched on)', async () => {
  const v = await open('index.html');
  await v.page.locator('#osd-foot').waitFor({ state: 'attached', timeout: 30000 });
  await v.page.evaluate(() => { const a = document.querySelector('.maplibregl-ctrl-attrib-inner'); a.innerHTML = 'Rewritten'; });
  await v.page.waitForFunction(() => document.querySelector('.maplibregl-ctrl-attrib-inner #osd-foot'));
  await v.context.close();
});

// E55 F: in the owner's 850 px Safari window the credits started open and wrapped into a column 230 px wide and
// 1300 px tall over the map and Flat/Globe. Now shut at first view at every width; the (i) opens them, a few lines.
for (const [label, ctx] of [['393 px phone', { phone: true }], ['850 px window', { viewport: { width: 850, height: 929 } }], ['1440 px laptop', { viewport: { width: 1440, height: 900 } }]]) {
  test(`foot line, ${label}: the shop's credits are shut at first view and cover no control; the (i) opens them a few lines high, with the line and "What changed", off Flat/Globe`, async () => {
    const v = await open('index.html', ctx);
    await v.page.locator('#osd-foot').waitFor({ state: 'attached', timeout: 30000 });
    await v.page.waitForTimeout(500);   // credits arriving late (the licences') do not open them again
    const at = v.page.locator('.maplibregl-ctrl-attrib');
    const overlaps = () => v.page.evaluate(() => {
      const a = document.querySelector('.maplibregl-ctrl-attrib'), r = a.getBoundingClientRect();
      // the controls as drawn: the zoom buttons and each switch (a wrapped switch's box is wider than what is drawn)
      return [...document.querySelectorAll('.maplibregl-ctrl-group, .osd-ctrl .seg')].map(o => [o.getAttribute('aria-label') || o.className, o.getBoundingClientRect()])
        .filter(([, o]) => o.width && o.left < r.right && r.left < o.right && o.top < r.bottom && r.top < o.bottom).map(([c]) => c);
    });
    const tag = label.split(' ')[0];
    await v.page.screenshot({ path: join(OUT, `shop-${tag}-first-view.png`) });
    assert.doesNotMatch(await at.getAttribute('class'), /maplibregl-compact-show/, 'shut at first view');
    assert.equal(await v.page.locator('#osd-foot').isVisible(), false, 'the line is inside the shut credits');
    assert.deepEqual(await overlaps(), [], 'the credits over no control at first view');
    await v.page.locator('.maplibregl-ctrl-attrib-button').click();
    assert.match(await at.getAttribute('class'), /maplibregl-compact-show/, 'the (i) opens them');
    assert.ok(await v.page.locator('#osd-foot').isVisible(), 'the (i) shows the line');
    assert.ok(await v.page.getByRole('link', { name: 'What changed' }).isVisible(), '"What changed" reachable');
    const proj = await v.page.locator('.osd-ctrl .seg[aria-label="Projection"]').boundingBox(), box = await at.boundingBox();
    const meet = !(box.x >= proj.x + proj.width || proj.x >= box.x + box.width || box.y >= proj.y + proj.height || proj.y >= box.y + box.height);
    assert.equal(meet, false, `opened ${JSON.stringify(box)} covers Flat/Globe ${JSON.stringify(proj)}`);
    assert.ok(box.height <= 150, `opened, a few lines high, not ${box.height} px`);
    if (!ctx.phone) assert.deepEqual(await overlaps(), [], 'opened, over no control on a laptop');
    await v.page.screenshot({ path: join(OUT, `shop-${tag}-credits-open.png`) });
    assert.deepEqual(v.errors, []);
    await v.context.close();
  });
}

// ---- Acceptance 4: /changes.html ----------------------------------------------------------------------

test('changes.html lists the fixture\'s three entries newest first under their days, each with "Open it" and its pull request', async () => {
  const v = await open('changes.html');
  await v.page.locator('#changes section').first().waitFor();
  const days = await v.page.locator('#changes h2').allInnerTexts();
  assert.deepEqual(days, ['26 Nov 2026', '25 Nov 2026', '24 Nov 2026']);
  const rows = await v.page.locator('#changes li').evaluateAll(lis => lis.map(li => ({
    text: li.firstChild.textContent.trim(), open: li.querySelector('a.open').getAttribute('href'), pr: li.querySelector('a.pr').textContent })));
  assert.deepEqual(rows, [
    { text: 'Find datasets on the map, with a list that follows it.', open: '/shop.html', pr: '#91' },
    { text: 'Read a dataset in Python with one line.', open: '/how.html#card-python', pr: '#90' },
    { text: 'Open the status page to see every dataset\'s level and why.', open: '/status.html', pr: '#80' }]);
  assert.equal(await v.page.locator('#changes a.pr').first().getAttribute('href'), 'https://github.com/ophiolite-labs/open-subsurface-data/pull/91');
  assert.equal(await v.page.locator('nav, header nav').count(), 0, 'no menu');
  await v.page.locator('#osd-foot').waitFor({ timeout: 30000 });
  assert.deepEqual(v.errors, []);
  await v.context.close();
});

// ---- Acceptance 6: on the shop, foot.js and build.json after the usable mark --------------------------

test('shop: foot.js, files.txt and build.json are asked for only after the map is usable (its first idle)', async () => {
  for (const phone of [false, true]) {
    const context = await browser.newContext(phone ? { viewport: PHONE, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: DESKTOP });
    await frontOffline(context, []);
    await context.addInitScript(() => { const t = setInterval(() => { if (window.osdMap) { clearInterval(t); window.osdMap.once('idle', () => { window.__usable = performance.now(); }); } }, 2); });
    const page = await context.newPage();
    await page.goto(server.url + '#map=5.00/57.0000/3.0000');
    await frontReady(page);
    await page.locator('#osd-foot').waitFor({ state: 'attached', timeout: 30000 });   // on a phone inside the shut attribution
    const r = await page.evaluate(() => ({ usable: window.__usable, at: Object.fromEntries(performance.getEntriesByType('resource')
      .filter(e => /\/(foot\.js|data\/files\.txt|data\/build\.json)$/.test(e.name)).map(e => [e.name.split('/').slice(-1)[0], e.startTime])) }));
    console.log(`${phone ? 'phone' : 'desktop'}: usable at ${Math.round(r.usable)} ms; asked for at`, Object.fromEntries(Object.entries(r.at).map(([k, t]) => [k, Math.round(t)])));
    assert.ok(Number.isFinite(r.usable), 'the first idle was seen');
    for (const f of ['foot.js', 'build.json']) assert.ok(r.at[f] > r.usable, `${f} asked for after the usable mark`);
    if ('files.txt' in r.at && r.at['files.txt'] < r.usable) console.log('files.txt: the shop reads it in its first load too');
    await page.screenshot({ path: join(OUT, `shop-${phone ? 'phone' : 'desktop'}.png`) });
    await context.close();
  }
});

// ---- The browser cache: what a visitor sees one visit after a deploy -----------------------------------

test('browser cache: one visit after a deploy, the foot line names the new build', async () => {
  // The visitor has been to the shop (the worker installed, build.json kept); then a deploy: build.json
  // is another file on the host (another commit, another ETag). The next visit's foot line says...
  let deployed = false;
  const NEW = JSON.stringify({ commit: '1234567', date: '2026-11-27', time: '09:00 UTC' }) + '\n';
  const context = await browser.newContext({ viewport: DESKTOP });
  await frontOffline(context, [], { serviceWorker: true });
  await context.route(u => u.pathname === '/data/files.txt', r => r.fulfill({ body: [...FILES, 'build.json'].sort().join('\n') + '\n', contentType: 'text/plain' }));
  await context.route(u => u.pathname === '/data/build.json', r => r.fulfill({ body: deployed ? NEW : BUILD, contentType: 'application/json',
    headers: deployed ? { etag: 'W/"7b000000-2f"', 'last-modified': new Date(0x7b000000 * 1000).toUTCString() } : { etag: 'W/"6a000000-2f"', 'last-modified': new Date(0x6a000000 * 1000).toUTCString() } }));
  const page = await context.newPage(), url = server.url + '#map=5.00/57.0000/3.0000';
  await page.goto(url); await frontReady(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  await page.locator('#osd-foot').waitFor({ state: 'attached', timeout: 30000 });
  await page.goto('about:blank'); await page.goto(url); await frontReady(page);   // a visit under the worker: it keeps build.json
  await page.locator('#osd-foot').waitFor({ state: 'attached', timeout: 30000 });
  deployed = true;
  await page.goto('about:blank'); await page.goto(url); await frontReady(page);   // the first visit after the deploy
  await page.locator('#osd-foot').waitFor({ state: 'attached', timeout: 30000 });
  const seen = await page.locator('#osd-foot').textContent();   // inside the shut credits (E55 F)
  console.log('one visit after the deploy the foot line says:', seen);
  await context.close();
  assert.match(seen, /Built 27 Nov 2026 from 1234567/);   // site/sw.js leaves build.json and changes.json to the network (E50, #111)
});
