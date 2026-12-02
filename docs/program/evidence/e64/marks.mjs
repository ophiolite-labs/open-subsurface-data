// E64 slice 3 evidence: the rings and dashed boxes at 1280 x 800, 850 x 929 and 393 x 690, in the North Sea
// (5/57/3) and over Europe (3.5/52/10, where the national registers' boxes show). Over the local build; base
// map from the network.   node docs/program/evidence/e64/marks.mjs [out-dir]
import { join } from 'node:path';
import { serve, launch, ROOT } from '../../../../tests/site/harness.mjs';

const OUT = process.argv[2] || join(ROOT, 'docs', 'program', 'evidence', 'e64');
const server = await serve({ raw: true }), browser = await launch();
const idle = page => page.evaluate(() => new Promise(r => { window.osdMap.once('idle', r); window.osdMap.triggerRepaint(); }));
try {
  for (const [name, view] of [['north-sea', '5.00/57.0000/3.0000'], ['europe', '3.50/52.0000/10.0000']])
    for (const [label, viewport] of [['laptop', { width: 1280, height: 800 }], ['mid', { width: 850, height: 929 }], ['phone', { width: 393, height: 690 }]]) {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' }), page = await context.newPage();
      await page.goto(`${server.url}#map=${view}`);
      await page.waitForSelector('#strip .counts li', { timeout: 60000 }); await idle(page); await page.waitForTimeout(800);
      const file = `e64-3-marks-${name}-${label}-${viewport.width}x${viewport.height}.png`;
      await page.screenshot({ path: join(OUT, file) });
      console.log(file, '|', (await page.locator('#strip .counts').innerText()).replace(/\s+/g, ' '));
      await context.close();
    }
} finally { await browser.close(); server.close(); }
