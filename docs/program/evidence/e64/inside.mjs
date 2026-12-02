// E64 slice 5 evidence: HERON, a field of NSTA's production data by field, clicked, its card (the publisher's name, its
// type, its file) and the opened row's "Inside", at 1280 x 800, 850 x 929 and 393 x 690. Over the local build;
// base map from the network.   node docs/program/evidence/e64/inside.mjs [out-dir]
import { join } from 'node:path';
import { serve, launch, ROOT } from '../../../../tests/site/harness.mjs';

const OUT = process.argv[2] || join(ROOT, 'docs', 'program', 'evidence', 'e64'), ID = 'nsta/production-data-by-field';
const server = await serve({ raw: true }), browser = await launch();
const idle = page => page.evaluate(() => new Promise(r => { window.osdMap.once('idle', r); window.osdMap.triggerRepaint(); }));
try {
  for (const [label, viewport] of [['laptop', { width: 1280, height: 800 }], ['mid', { width: 850, height: 929 }], ['phone', { width: 393, height: 690 }]]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' }), page = await context.newPage();
    await page.goto(`${server.url}#map=9.00/57.1432/1.7978`);
    await page.waitForSelector('#strip .counts li', { timeout: 60000 }); await idle(page); await page.waitForTimeout(800);
    const hit = await page.evaluate(id => { const m = window.osdMap, c = m.getCanvas(), r = c.getBoundingClientRect(), W = c.clientWidth, H = c.clientHeight;
      const clickable = ['surveys-fill', 'fields-fill', 'wells', 'wells-tiles', 'wells-cluster', 'boxes', 'regions-hit'].filter(l => m.getLayer(l));
      for (let y = 60; y < H - 60; y += 5) for (let x = 40; x < W - 40; x += 5) {
        const fs = m.queryRenderedFeatures([x, y], { layers: clickable });
        if (fs.length && fs.every(f => f.properties.record_id === id && f.layer.id === 'fields-fill') && fs[0].properties.file) return { x: r.left + x, y: r.top + y };
      } return null; }, ID);
    if (!hit) { console.log(label, 'no field alone in view'); await context.close(); continue; }
    await page.mouse.click(hit.x, hit.y);
    await page.locator('.osd-card.shape').waitFor(); await page.locator('#detail tr.inside').waitFor(); await page.waitForTimeout(500);
    const file = `e64-5-inside-${label}-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: join(OUT, file) });
    console.log(file, '| card:', (await page.locator('.osd-card.shape').innerText()).replace(/\s+/g, ' '), '| row:', (await page.locator('#detail tr.inside').innerText()).replace(/\s+/g, ' '));
    await context.close();
  }
} finally { await browser.close(); server.close(); }
