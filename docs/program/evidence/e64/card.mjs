// E64 slice 2 evidence: the circles' words and a circle's card, at 1280 x 800, 850 x 929 and 393 x 690, North
// Sea; the largest circle well inside the map is clicked. Over the local build; base map from the network.
//   node docs/program/evidence/e64/card.mjs [out-dir]
import { join } from 'node:path';
import { serve, launch, ROOT } from '../../../../tests/site/harness.mjs';

const OUT = process.argv[2] || join(ROOT, 'docs', 'program', 'evidence', 'e64');
const server = await serve({ raw: true }), browser = await launch();
const idle = page => page.evaluate(() => new Promise(r => { window.osdMap.once('idle', r); window.osdMap.triggerRepaint(); }));
try {
  for (const [label, viewport] of [['laptop', { width: 1280, height: 800 }], ['mid', { width: 850, height: 929 }], ['phone', { width: 393, height: 690 }]]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' }), page = await context.newPage();
    await page.goto(`${server.url}#map=5.00/57.0000/3.0000`);
    await page.waitForSelector('#strip .counts li', { timeout: 60000 }); await idle(page); await page.waitForTimeout(800);
    await page.screenshot({ path: join(OUT, `e64-2-circles-${label}-${viewport.width}x${viewport.height}.png`) });
    const c = await page.evaluate(() => { const m = window.osdMap, b = m.getCanvas().getBoundingClientRect();
      return m.queryRenderedFeatures({ layers: ['wells-cluster'] }).map(f => ({ n: f.properties.point_count, p: m.project(f.geometry.coordinates) }))
        .filter(({ p }) => p.x > b.width / 6 && p.y > b.height / 4 && p.x < b.width * .7 && p.y < b.height * .7).sort((a, b) => b.n - a.n).map(({ n, p }) => ({ n, x: b.x + p.x, y: b.y + p.y }))[0]; });
    await page.mouse.click(c.x, c.y); await page.locator('.osd-card').waitFor(); await page.waitForTimeout(300);
    const file = `e64-2-card-${label}-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: join(OUT, file) });
    console.log(file, '|', (await page.locator('.osd-card').innerText()).replace(/\s+/g, ' '));
    await context.close();
  }
} finally { await browser.close(); server.close(); }
