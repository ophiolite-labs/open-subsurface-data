// E50 ruling 18 (1 Dec): how long the cache worker holds each answer, read from the measuring mode's
// timeline on a return visit (the worker in control), in WebKit or Chromium on the controller, with
// the host's data/files.txt and site/sw-off.txt made late by --late MS (0: not late). A disk profile
// in /tmp/osd-e50-hold-<browser>, removed afterwards. The site from this checkout; one browser at a time:
//
//   node docs/program/evidence/e50/worker-hold.mjs [--browser webkit|chromium] [--late 10000] [--out DIR]
import { chromium, webkit } from 'playwright';
import { rmSync } from 'node:fs';
import { serve } from '../../../../tests/site/harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const BROWSER = arg('browser', 'webkit'), LATE = Number(arg('late', 10000)), OUT = arg('out', '.');
const DIR = `/tmp/osd-e50-hold-${BROWSER}`, URL_ = p => `${server.url}?measure=1#map=5.00/57.0000/3.0000`;
rmSync(DIR, { recursive: true, force: true });
const server = await serve();
const context = await (BROWSER === 'webkit' ? webkit : chromium).launchPersistentContext(DIR, { viewport: { width: 850, height: 929 }, deviceScaleFactor: 2 });
try {
  const page = context.pages()[0] || await context.newPage();
  await page.goto(URL_());
  await page.evaluate(() => window.osdMeasure.done, null, { timeout: 240000 });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
  await page.waitForTimeout(3000); // the first load read once more through the worker
  if (LATE) await context.route(u => /\/(data\/files\.txt|sw-off\.txt)$/.test(u.pathname), async r => {
    await new Promise(ok => setTimeout(ok, LATE)); await r.continue().catch(() => {}); });
  await page.goto('about:blank'); await page.goto(URL_());
  const r = await page.evaluate(() => window.osdMeasure.done, null, { timeout: 240000 });
  await page.locator('#osd-measure').screenshot({ path: `${OUT}/worker-hold-${BROWSER}.png` });
  console.log(`${BROWSER}, return visit, files.txt and sw-off.txt ${LATE} ms late: usable ${r.idleMs}, list ${r.listMs}, controlled ${await page.evaluate(() => !!navigator.serviceWorker.controller)}`);
  for (const x of r.timeline.rows) console.log(`  ${x.label.padEnd(10)} ${x.start}-${x.end} ${x.how}${x.first ? ' first byte ' + x.first : ''}${x.held ? ' held ' + JSON.stringify(x.held) : ''}`);
} finally { await context.close(); server.close(); rmSync(DIR, { recursive: true, force: true }); }
