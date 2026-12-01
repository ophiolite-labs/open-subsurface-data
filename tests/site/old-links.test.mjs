// E53 acceptance 2: links shared before the switch keep their meaning. Each hash of
// tests/fixtures/site/old-links.txt opened on the front page gives the datasets, the opened dataset and
// the selection the old front page gave (old-links.expected.json, recorded from it before the switch).
// The old page listed every match at once; the front page lists the map's window, so the match is read
// with the window set to the whole world (the J4 way). Ids added to the catalogue since are left out.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, serve, launch, errorsOf } from './harness.mjs';
import { frontOffline, frontReady } from './front-harness.mjs';

const WORLD = 'map=0.50/20.0000/0.0000';
const want = JSON.parse(await readFile(join(ROOT, 'tests', 'fixtures', 'site', 'old-links.expected.json'), 'utf8'));
const then = new Set(want.catalogue);
const FRONT = '';
let server, browser;
before(async () => { server = await serve(); browser = await launch(); });
after(async () => { await browser.close(); server.close(); });

async function open(hash) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await frontOffline(context);
  const page = await context.newPage(), errors = errorsOf(page);
  await page.goto(server.url + FRONT + '#' + hash);
  await frontReady(page);
  return { context, page, errors };
}

test('ten old links give the ids the old front page gave', async () => {
  assert.equal(want.links.length, 10);
  for (const link of want.links) {
    // as shared: the opened dataset, the selection and the view the link names
    const a = await open(link.hash);
    const seen = await a.page.evaluate(() => ({ hash: location.hash.slice(1), sel: document.querySelector('#detail:not([hidden]) h2.title') ? new URLSearchParams(location.hash.slice(1)).get('sel') : null,
      pick: (new URLSearchParams(location.hash.slice(1)).get('pick') || '').split(',').filter(Boolean),
      zoom: window.osdMap.getZoom(), center: window.osdMap.getCenter() }));
    assert.equal(seen.sel, link.selected, `${link.hash}: the opened dataset`);
    assert.deepEqual(seen.pick, link.picked, `${link.hash}: the selection`);
    assert.equal(Number(await a.page.locator('#sel-btn .n').innerText()), link.picked.length, `${link.hash}: the selection's count`);
    const m = /(?:^|&)map=([\d.-]+)\/([\d.-]+)\/([\d.-]+)/.exec(link.hash);
    if (m) {
      assert.ok(Math.abs(seen.zoom - Number(m[1])) < 0.01, `${link.hash}: zoom ${seen.zoom}`);
      assert.ok(Math.abs(seen.center.lat - Number(m[2])) < 1e-3 && Math.abs(seen.center.lng - Number(m[3])) < 1e-3, `${link.hash}: centre`);
    }
    assert.deepEqual(a.errors, [], link.hash);
    await a.context.close();
    // the same filters over the whole world: the datasets the old page listed
    const b = await open(link.hash.replace(/(^|&)map=[^&]*/, '').replace(/^&/, '') + '&' + WORLD);
    const got = await b.page.evaluate(() => [...window.osdShop.listIds(), ...window.osdShop.noPlaceIds()]);
    assert.deepEqual(got.filter(id => then.has(id)).sort(), [...link.listed].sort(), link.hash);
    assert.deepEqual(b.errors, [], link.hash);
    await b.context.close();
  }
});

// E55 (point 6, acceptance 4): Countries is no outline choice any more. A link that drew them opens with
// no outline drawn, throws nothing, and keeps the rest of what it says (the filters, the view, the row).
test('an old link with #o=country draws no outline and keeps its other meaning', async () => {
  const id = 'equinor/volve';
  const a = await open(`o=country&k=seismic-3d&sel=${encodeURIComponent(id)}&map=5.00/58.0000/2.0000`);
  await a.page.locator('#detail h2.title').waitFor();
  assert.equal(await a.page.evaluate(() => window.osdMap.getStyle().layers.some(l => /^areas-(fill|line)$/.test(l.id))), false, 'no outline drawn');
  assert.deepEqual(await a.page.locator('.osd-ctrl .seg[aria-label="Areas drawn"] button[aria-pressed="true"]').count(), 0);
  assert.deepEqual(await a.page.locator('#bar .chip[aria-pressed="true"]').allInnerTexts(), ['seismic-3d'], 'the filter it names');
  assert.equal(await a.page.evaluate(() => new URLSearchParams(location.hash.slice(1)).get('sel')), id, 'the row it opens');
  assert.equal(await a.page.evaluate(() => window.osdMap.getZoom().toFixed(2)), '5.00', 'the view it names');
  await a.page.getByRole('button', { name: 'Licences', exact: true }).click();
  await a.page.waitForFunction(() => (window.osdMap.getLayer('areas-fill') || {}).source === 'areas-licence');
  assert.deepEqual(a.errors, []);
  await a.context.close();
});
