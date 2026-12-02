// E64 slice 4 evidence: the kind chips with their numbers beside the strip's counts, at 1280 x 800, 850 x 929
// and 393 x 690, North Sea (5/57/3), with no kind and with Well logs pressed. Over the local build; base map from
// the network.   node docs/program/evidence/e64/chips.mjs [out-dir]
import { join } from 'node:path';
import { serve, launch, ROOT } from '../../../../tests/site/harness.mjs';

const OUT = process.argv[2] || join(ROOT, 'docs', 'program', 'evidence', 'e64');
const server = await serve({ raw: true }), browser = await launch();
const idle = page => page.evaluate(() => new Promise(r => { window.osdMap.once('idle', r); window.osdMap.triggerRepaint(); }));
try {
  for (const [name, hash] of [['no-kind', 'map=5.00/57.0000/3.0000'], ['well-logs', 'k=wellbore-logs&map=5.00/57.0000/3.0000']])
    for (const [label, viewport] of [['laptop', { width: 1280, height: 800 }], ['mid', { width: 850, height: 929 }], ['phone', { width: 393, height: 690 }]]) {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' }), page = await context.newPage();
      await page.goto(`${server.url}#${hash}`);
      await page.waitForSelector('#strip .counts li', { timeout: 60000 }); await idle(page); await page.waitForTimeout(800);
      const file = `e64-4-chips-${name}-${label}-${viewport.width}x${viewport.height}.png`;
      await page.screenshot({ path: join(OUT, file) });
      const chips = await page.locator('#bar #kinds .chip').evaluateAll(cs => cs.map(c => `${c.textContent} [${c.dataset.n}]`).join(', '));
      console.log(file, '| chips:', chips, '| strip:', (await page.locator('#strip .counts').innerText()).replace(/\s+/g, ' '));
      await context.close();
    }
} finally { await browser.close(); server.close(); }
