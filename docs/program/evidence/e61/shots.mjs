// E61 (acceptance 6) evidence: the live test case (PL 046, Hugin, 17 of 114) and wells_in_area PL 046 (114) at
// 1280 x 800, 850 x 929 and 393 x 690, over the local build's tables; base map from the network.
//   node docs/program/evidence/e61/shots.mjs [out-dir]
import { join } from 'node:path';
import { serve, launch, ROOT } from '../../../../tests/site/harness.mjs';

const OUT = process.argv[2] || join(ROOT, 'docs', 'program', 'evidence', 'e61');
const CASES = [['test-case', 'ask=wells_in_area_reached_unit&area_kind=licence&area=NO:21156&publisher=sodir&unit=69&count_only=false'],
  ['pl046', 'ask=wells_in_area&area_kind=licence&area=NO:21156&count_only=false']];
const server = await serve({ raw: true }), browser = await launch();
try {
  for (const [name, hash] of CASES)
    for (const [label, viewport] of [['laptop', { width: 1280, height: 800 }], ['mid', { width: 850, height: 929 }], ['phone', { width: 393, height: 690 }]]) {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' }), page = await context.newPage();
      await page.goto(`${server.url}#${hash}`);
      await page.waitForSelector('#ask .sentence', { timeout: 60000 });
      await page.evaluate(() => new Promise(r => { window.osdMap.once('idle', r); window.osdMap.triggerRepaint(); })); await page.waitForTimeout(800);
      const file = `e61-${name}-${label}-${viewport.width}x${viewport.height}.png`;
      await page.screenshot({ path: join(OUT, file) });
      console.log(file, '|', await page.locator('#ask .sentence').innerText(), '| rows:', await page.locator('#ask tbody tr').count(),
        '| marked:', await page.evaluate(() => new Set(window.osdMap.querySourceFeatures('ask').map(f => f.properties.well)).size));
      await context.close();
    }
} finally { await browser.close(); server.close(); }
