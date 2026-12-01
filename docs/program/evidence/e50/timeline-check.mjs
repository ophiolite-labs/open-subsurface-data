// E50 ruling 17b (1 Dec): the measuring mode's first-load timeline, checked in WebKit on the controller
// (Safari's engine: no long tasks, so the gaps are frames apart) at the owner's Safari window and at a
// phone's width, with a screenshot of the box. The site from this checkout; one browser at a time:
//
//   node docs/program/evidence/e50/timeline-check.mjs [--browser webkit|chromium] [--out DIR]
import { chromium, webkit } from 'playwright';
import { serve } from '../../../../tests/site/harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const BROWSER = arg('browser', 'webkit'), OUT = arg('out', '.');
const server = await serve();
const browser = await (BROWSER === 'webkit' ? webkit : chromium).launch();
try {
  for (const [name, o] of [['laptop', { viewport: { width: 850, height: 929 }, deviceScaleFactor: 2 }],
    ['phone', { viewport: { width: 393, height: 690 }, deviceScaleFactor: 3, isMobile: BROWSER !== 'webkit' ? true : undefined, hasTouch: true }]]) {
    const context = await browser.newContext(o), page = await context.newPage();
    await page.goto(server.url + '?measure=1#map=5.00/57.0000/3.0000');
    const r = await page.evaluate(() => window.osdMeasure.done, null, { timeout: 240000 });
    if (name === 'phone') await page.locator('#osd-measure [data-k=more]').click();
    const box = page.locator('#osd-measure'), bb = await box.boundingBox();
    await box.screenshot({ path: `${OUT}/timeline-${BROWSER}-${name}.png` });
    const T = r.timeline;
    console.log(`${BROWSER} ${name}: box ${Math.round(bb.width)}x${Math.round(bb.height)} in ${o.viewport.width}x${o.viewport.height}; usable ${r.idleMs}, list ${r.listMs}`);
    for (const x of T.rows) console.log(`  ${x.label.padEnd(10)} ${x.start}-${x.end} ${x.how} ${x.bytes ?? ''}${x.first ? ' first byte ' + x.first : ''}`);
    console.log('  marks', JSON.stringify(T.marks), '| gaps', T.gapsBy, JSON.stringify(T.gaps));
    await context.close();
  }
} finally { await browser.close(); server.close(); }
