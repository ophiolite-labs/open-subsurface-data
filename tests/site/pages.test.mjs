// The side pages (E53: from site.test.mjs, whose subject, the old front page, is gone): the status
// page's Why column, how.html's reasons, starters.html with and without packs. Offline, over the build.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ROOT, serve, launch, offline, errorsOf } from './harness.mjs';

const OUT = join(ROOT, 'build', 'site-test');
let server, browser;
before(async () => { await mkdir(OUT, { recursive: true }); server = await serve(); browser = await launch(); });
after(async () => { await browser.close(); server.close(); });

const WHY_DIR = join(OUT, 'e27');
const whyBuilt = (async () => {
  await promisify(execFile)(process.env.UV || 'uv', ['run', '--quiet', 'python', '-c',
    'import sys; from pathlib import Path; from osd.build import build; build(Path(sys.argv[1]), Path(sys.argv[2]), mirror_dir=Path(sys.argv[3]))',
    WHY_DIR, join(ROOT, 'tests', 'fixtures', 'site', 'verification'), join(OUT, 'e27-no-mirror')], { cwd: ROOT });
  return JSON.parse(await readFile(join(WHY_DIR, 'records.json'), 'utf8'));
})();
const withWhy = async c => { const body = await whyBuilt; await c.route('**/data/records.json', route => route.fulfill({ json: body })); };
const CLASSES = {   // record id -> what the panel must say, by class
  'bgs/single-onshore-borehole-index': /^files-checksummed: no file address is published to us/,
  'nzpam/kerry-3d': /no file address is published to us \(no origin\.manifest_url; access registration\)$/,
  'gsq/qped': /^files-checksummed: the listing \(ckan\) names no files$/,
  'ak-dggs/tax-credit-well-data': /^files-checksummed: robots\.txt disallows the listing /,
  'nm-ocd/oil-and-gas-wells': /^origin-reachable: answers a browser, not the verifier \(HTTP 404 to osd-verifier, HTTP 200 to a browser agent\)/,
  'seg/open-data-wiki': /^origin-reachable: blocked from this runner \(challenge page/,
  'geus/deep-subsurface-data': /^origin-reachable: HTTP 502 from /,
  'sodir/factpages': /^sample, not the whole dataset: 3 of 3 selected files hashed/,
  'nopims/poseidon': /^1 features derived from 1 inputs/,
  'equinor/volve': /^never verified$/,
};

test('why: the status page shows a sortable Why column on desktop and hides it at phone width', async () => {
  const body = await whyBuilt;
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  await offline(context);
  await withWhy(context);
  const page = await context.newPage();
  const errors = errorsOf(page);
  await page.goto(server.url + 'status.html');
  await page.waitForFunction(() => document.querySelectorAll('#status tbody tr').length > 0);
  const rows = () => page.$$eval('#status tbody tr', trs => trs.map(tr => [tr.dataset.id, tr.querySelector('td.why').textContent]));
  const got = Object.fromEntries(await rows());
  for (const id of Object.keys(CLASSES)) assert.equal(got[id], body.reasons[id], id);
  assert.equal(await page.locator('th[data-key="reason"]').innerText(), 'Why');
  await page.click('th[data-key="reason"]');
  const up = (await rows()).map(r => r[1]);
  assert.deepEqual(up, [...up].sort());
  assert.equal(await page.getAttribute('th[data-key="reason"]', 'aria-sort'), 'ascending');
  await page.click('th[data-key="checked_at"]'); await page.click('th[data-key="checked_at"]');   // checked rows first
  assert.ok(await page.evaluate(() => document.querySelector('.wrap').scrollWidth <= document.querySelector('.wrap').clientWidth), 'the table fits a desktop screen');
  await page.screenshot({ path: join(OUT, 'status-desktop.png'), fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator('th[data-key="reason"]').isVisible(), false);
  assert.equal(await page.locator('#status tbody tr td.why').first().isVisible(), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'no horizontal overflow on the phone');
  await page.screenshot({ path: join(OUT, 'status-phone.png'), fullPage: false });
  assert.deepEqual(errors, []);
  await context.close();
});

test('why: how.html lists the reason sentences and what a publisher can do about each', async () => {
  const context = await browser.newContext();
  await offline(context);
  const page = await context.newPage();
  await page.goto(server.url + 'how.html');
  const text = await page.locator('#why').innerText();
  for (const s of ['never verified', 'no file address is published to us', 'names no files', 'robots.txt disallows',
    'answers a browser, not the verifier', 'blocked from this runner', 'HTTP 502', 'files were hashed'])
    assert.ok(text.includes(s), s);
  await context.close();
});

const E43_DIR = join(OUT, 'e43');
const F3_RECORD = 'terranubis/f3-demo-2020', F3_PACK = 'terranubis/f3-demo-2020/starter', F3_ANCHOR = 'terranubis__f3-demo-2020__starter';
const FX = join(ROOT, 'tests', 'fixtures', 'starters');
const starterBuilt = (async () => {
  await promisify(execFile)(process.env.UV || 'uv', ['run', '--quiet', 'python', '-c',
    'import sys, shutil; from pathlib import Path; from osd.build import build\n' +
    'out, fx, custody, mirror = map(Path, sys.argv[1:5])\n' +
    'shutil.rmtree(mirror, ignore_errors=True); shutil.copytree(custody, mirror / "custody")\n' +
    'build(out, fx / "verification", mirror_dir=mirror, records_dir=fx / "records", starters_dir=fx / "packs", source_commit="1" * 40, verification_commit="2" * 40)',
    E43_DIR, FX, join(ROOT, 'tests', 'fixtures', 'custody'), join(OUT, 'e43-mirror')], { cwd: ROOT });
  const fx = JSON.parse(await readFile(join(E43_DIR, 'records.json'), 'utf8'));
  return { records: Object.fromEntries(fx.records.map(r => [r.id, r])), starters: JSON.parse(await readFile(join(E43_DIR, 'starters.json'), 'utf8')) };
})();
const withStarters = async c => {
  const fx = await starterBuilt;
  await c.route('**/data/records.json', async route => {
    const body = JSON.parse(await (await route.fetch()).text());
    body.records = body.records.map(r => fx.records[r.id] || r);
    return route.fulfill({ json: body });
  });
  await c.route('**/data/starters.json', route => route.fulfill({ json: fx.starters }));
  await c.route('**/data/starters/**', route => route.fulfill({ contentType: 'application/json',
    path: join(E43_DIR, 'starters', decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\/data\/starters\//, ''))) }));
};
// The same build with no pack: what the site shows until E42 publishes one.
const withoutStarters = async c => {
  await c.route('**/data/records.json', async route => {
    const body = JSON.parse(await (await route.fetch()).text());
    for (const r of body.records) delete r.starters;
    return route.fulfill({ json: body });
  });
  await c.route('**/data/starters.json', route => route.fulfill({ json: { starters: [] } }));
};
const fixturePack = name => JSON.parse(readFileSync(join(FX, 'packs', name), 'utf8'));

test('starter: starters.html at 360 px and on desktop: no horizontal scroll', async () => {
  for (const [w, h, name] of [[360, 740, 'starters-phone'], [1400, 900, 'starters-desktop']]) {
    const context = await browser.newContext({ viewport: { width: w, height: h } });
    const unexpected = [];
    await offline(context, unexpected);
    await withStarters(context);
    const page = await context.newPage();
    const errors = errorsOf(page);
    await page.goto(server.url + 'starters.html');
    await page.locator(`section#${F3_ANCHOR}`).waitFor();
    assert.equal(await page.locator('section.pack').count(), 2);
    const sec = page.locator(`section#${F3_ANCHOR}`);
    assert.match(await sec.locator('h2.ds').innerText(), /^F3 Demo 2020 \(Dutch North Sea\) Files checked$/);
    assert.doesNotMatch(await page.locator('body').innerText(), /\bL[0-4]\b/, 'E55: no level code a visitor reads');
    assert.match(await sec.locator('dd.where').innerText(), /Dutch North Sea \(F3 block\), NL/);
    assert.match(await sec.locator('dd.inside').innerText(), /seismic-3d 1 \(F3\)/);
    assert.match(await sec.locator('dd.lic').innerText(), /^CC-BY-SA-3\.0 · attribution required · share-alike/);
    assert.deepEqual(await sec.locator('td.oracle').evaluateAll(ts => ts.map(t => t.firstChild.textContent)),
      fixturePack(`${F3_ANCHOR}.json`).targets.map(t => `${t.oracle.values} values compared, ${t.oracle.differences} differences`));
    assert.equal(await sec.locator('ol.steps li').count(), 3);
    assert.ok(await page.evaluate(w => document.documentElement.scrollWidth <= w, w), `no horizontal scroll at ${w} px`);
    await page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true });
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    await context.close();
  }
});

test('starter: with no pack in the build, how.html and status.html have no starter link and starters.html says so', async () => {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const unexpected = [];
  await offline(context, unexpected);
  await withoutStarters(context);
  const page = await context.newPage(), errors = errorsOf(page);
  for (const p of ['how.html', 'status.html']) {
    await page.goto(server.url + p);
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('#starterlink').isVisible(), false, p);
  }
  await page.goto(server.url + 'starters.html');
  await page.locator('#none').waitFor();
  assert.equal(await page.locator('#none').innerText(), 'No starter projects yet.');
  assert.equal(await page.locator('section.pack').count(), 0);
  assert.match(await page.locator('#ask a').getAttribute('href'), /issues\/new\?template=starter-request\.yml$/);
  await page.screenshot({ path: join(OUT, 'starters-empty.png'), fullPage: true });
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  await context.close();
});
