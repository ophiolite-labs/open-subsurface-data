// Screenshots of the local front page. Its six (E47, E53): node tools/shot.mjs <out-dir> [front]
// The outlines, names and globe (E48): node tools/shot.mjs docs/program/evidence/e48 e48
// The switch (E53 acceptance 5): node tools/shot.mjs docs/program/evidence/e53 e53
// Serves site/ itself (run `make build` first). Uses the live basemap; OSD_SITE_OFFLINE=1 swaps
// in a blank one. Prints list count, detail title and console errors for each shot.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
if (process.env.OSD_SITE_OFFLINE !== '1') process.env.OSD_SITE_ONLINE = '1';
const { serve, launch, errorsOf } = await import('../tests/site/harness.mjs');

const out = process.argv[2] || 'build/shots';
const E48_SHOTS = (() => {   // Countries, Provinces, Basins over Europe and North America with Names on; the North Sea
  const D = { width: 1400, height: 900 }, P = { width: 390, height: 844 }, shots = [];   // basin clicked; the globe; the phone
  for (const [where, map] of [['europe', '3.60/54.0000/6.0000'], ['north-america', '3.00/45.0000/-100.0000']])
    for (const kind of ['country', 'province', 'basin']) shots.push([`${kind}-${where}-names`, D, `o=${kind}&n=1&map=${map}`, null]);
  shots.push(['north-sea-basin-clicked', D, 'o=basin&area=usgs-4025&n=1', null]);
  shots.push(['globe-first-view', D, 'p=globe', null]);
  shots.push(['phone-switch', P, '', null]);
  return shots;
})();
const E53_SHOTS = (() => {   // the front page; a row opened, its "How it works" link followed (E56: the levels left the front page); the status link followed to the status table
  const shots = [];
  const levels = async p => { await p.locator('#detail .how a[href="how.html"]').click(); await p.waitForURL(/how\.html$/); await p.goto(p.url() + '#levels'); await p.waitForTimeout(300); };
  const status = async p => { await p.locator('#pages a[href="status.html"]').click(); await p.waitForURL(/status\.html$/); await p.waitForFunction(() => document.querySelectorAll('#status tbody tr').length > 0); };
  for (const [dev, v] of [['desktop', { width: 1400, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    shots.push([`front-${dev}`, v, '', null]);
    shots.push([`row-opened-${dev}`, v, 'sel=equinor/volve&map=6.00/58.4000/2.0000', null]);
    shots.push([`levels-from-row-${dev}`, v, 'sel=equinor/volve&map=6.00/58.4000/2.0000', levels]);
    shots.push([`status-from-count-${dev}`, v, 'map=3.60/55.0000/6.0000', status]);
  }
  return shots;
})();
{
  // Desktop first view (Europe), Filters open, a row opened, your selection with three datasets, phone list, phone selection.
  const { frontOffline, frontReady } = await import('../tests/site/front-harness.mjs');
  await mkdir(out, { recursive: true });
  const server = await serve(), browser = await launch();
  const PICKED = 'pick=nlog/nlog,opm/norne,equinor/volve';
  const shots = process.argv[3] === 'e48' ? E48_SHOTS : process.argv[3] === 'e53' ? E53_SHOTS : [
    ['desktop-first-view', { width: 1400, height: 900 }, '', null],
    ['desktop-filters-open', { width: 1400, height: 900 }, 'k=seismic-3d&l=0', p => p.locator('#filters-btn').click()],
    ['desktop-row-opened', { width: 1400, height: 900 }, 'sel=nlog/nlog&map=5.80/53.2000/5.0000', null],
    ['desktop-selection-three', { width: 1400, height: 900 }, `${PICKED}&map=4.60/56.5000/4.0000`, p => p.locator('#sel-btn').click()],
    ['phone-list', { width: 390, height: 844 }, 'map=3.60/55.0000/6.0000', null],
    ['phone-selection', { width: 390, height: 844 }, `${PICKED}&map=3.60/55.0000/6.0000`, async p => { await p.locator('#sel-btn').click(); await p.locator('#download').click(); }],
  ];
  for (const [name, viewport, h, act] of shots) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, acceptDownloads: true });
    await frontOffline(context);
    const page = await context.newPage();
    const errors = errorsOf(page);
    await page.goto(server.url + (h ? '#' + h : ''));
    await frontReady(page);
    if (act) await act(page);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, name + '.png') });
    console.log(name, page.url().replace(server.url, '/'), JSON.stringify(await page.locator('#count').innerText().catch(() => '')), 'errors', JSON.stringify(errors).slice(0, 400));
    await context.close();
  }
  await browser.close(); server.close();
}
