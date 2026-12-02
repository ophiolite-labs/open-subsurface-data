// E64 slice 1 evidence: the strip at 1280 x 800, 850 x 929 and 393 x 690, with no kind pressed and with
// "Well logs", North Sea; and what counting the view costs on a phone profile (Chromium, CPU slowed 4 times):
// the strip's own loop (circles and placed dots whose centre is in the view) timed in the page on what the
// map holds, after each of six moves. Over the local build; base map from the network.
//   node docs/program/evidence/e64/shots.mjs [out-dir]
import { join } from 'node:path';
import { serve, launch, ROOT } from '../../../../tests/site/harness.mjs';

const OUT = process.argv[2] || join(ROOT, 'docs', 'program', 'evidence', 'e64');
const VIEW = 'map=5.00/57.0000/3.0000';
const server = await serve({ raw: true }), browser = await launch();
const idle = page => page.evaluate(() => new Promise(r => { window.osdMap.once('idle', r); window.osdMap.triggerRepaint(); }));
try {
  for (const [name, hash] of [['no-kind', VIEW], ['well-logs', `k=wellbore-logs&${VIEW}`]])
    for (const [label, viewport] of [['laptop', { width: 1280, height: 800 }], ['mid', { width: 850, height: 929 }], ['phone', { width: 393, height: 690 }]]) {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' }), page = await context.newPage();
      await page.goto(`${server.url}#${hash}`);
      await page.waitForSelector('#strip .counts li', { timeout: 60000 }); await idle(page); await page.waitForTimeout(800);
      const file = `e64-strip-${name}-${label}-${viewport.width}x${viewport.height}.png`;
      await page.screenshot({ path: join(OUT, file) });
      console.log(file, '|', (await page.locator('#strip').innerText()).replace(/\s+/g, ' '));
      await context.close();
    }
  const context = await browser.newContext({ viewport: { width: 393, height: 690 }, serviceWorkers: 'block' }), page = await context.newPage();
  const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(`${server.url}#${VIEW}`); await page.waitForSelector('#strip .counts li', { timeout: 60000 });
  const ms = [];
  for (const [z, lat, lon] of [[5, 57, 3], [4, 27, -91], [6, 60, 4], [3, 50, 0], [5, 55, 5], [8, 53, 6]]) {
    await page.evaluate(([z, lat, lon]) => window.osdMap.jumpTo({ zoom: z, center: [lon, lat] }), [z, lat, lon]); await idle(page);
    ms.push(await page.evaluate(() => { const m = window.osdMap, t = performance.now(), b = m.getBounds();
      const w = m.getSource('wells')._data?.features || m.getSource('wells').serialize().data.features || [];
      const bx = m.getSource('boxes')._data?.features || m.getSource('boxes').serialize().data.features || [];
      let n = 0; for (let i = 0; i < 20; i++) { for (const f of w) if (b.contains(f.geometry.coordinates)) n += f.properties.point_count || 1; for (const f of bx) if (b.contains(f.geometry.coordinates)) n++; }
      return { ms: (performance.now() - t) / 20, wells: w.length, boxes: bx.length, z: m.getZoom() }; }));
  }
  console.log('counting the view, phone profile (CPU x4), ms per count:', JSON.stringify(ms));
  await context.close();
} finally { await browser.close(); server.close(); }
