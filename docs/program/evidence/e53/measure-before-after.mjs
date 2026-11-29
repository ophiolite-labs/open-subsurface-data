// E53 acceptance 4: the controller number of / against the page it replaces. Run from the repo root after
// copying main's shop.html, shop.js and shop.css (before the switch) into site/ as zz-before.html, shop.js, shop.css;
// remove them afterwards. Alternates the two pages four times in one headless Chromium.
import { serve, launch } from '../../../../tests/site/harness.mjs';
import { frontOffline } from '../../../../tests/site/front-harness.mjs';
const server = await serve(), browser = await launch(), out = { before: [], after: [] };
for (let i = 0; i < 4; i++) for (const [k, path] of [['before', 'zz-before.html'], ['after', '']]) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await frontOffline(context);
  const page = await context.newPage();
  await page.goto(server.url + path + '?measure=1#map=5.00/57.0000/3.0000');
  await page.waitForFunction(() => window.osdMeasure && window.osdMeasure.done, null, { timeout: 120000 });
  const r = await page.evaluate(() => window.osdMeasure.done);
  out[k].push({ usable: r.idleMs, list: r.listMs, fps: r.script.fps });
  await context.close();
}
const med = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const k of ['before', 'after']) console.log(k, JSON.stringify(out[k]), 'median usable', med(out[k].map(r => r.usable)), 'list', med(out[k].map(r => r.list)), 'fps', med(out[k].map(r => r.fps)));
await browser.close(); server.close();
