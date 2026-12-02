// E56 evidence: the front page with "Well logs" and "3D seismic" pressed over the North Sea, at 1280 x 800,
// 850 x 929 and 393 x 690, into this directory. Over the local build (site/data); the base map from the
// network with OSD_SITE_ONLINE=1, else blank. Usage: node docs/program/evidence/e56/shots.mjs [out-dir]
import { join } from 'node:path';
import { serve, launch, errorsOf, ROOT } from '../../../../tests/site/harness.mjs';
import { frontOffline, frontReady } from '../../../../tests/site/front-harness.mjs';

const OUT = process.argv[2] || join(ROOT, 'docs', 'program', 'evidence', 'e56');
const VIEWS = { laptop: { width: 1280, height: 800 }, mid: { width: 850, height: 929 }, phone: { width: 393, height: 690 } };
const KINDS = { 'well-logs': 'wellbore-logs', 'seismic-3d': 'seismic-3d' };
const server = await serve(), browser = await launch();
try {
  for (const [vn, viewport] of Object.entries(VIEWS)) for (const [kn, k] of Object.entries(KINDS)) {
    const context = await browser.newContext({ viewport });
    await frontOffline(context);
    const page = await context.newPage(), errors = errorsOf(page);
    await page.goto(`${server.url}#k=${k}&map=5.00/57.0000/3.0000`);
    await frontReady(page);
    await page.waitForFunction(() => !document.getElementById('strip').hidden && document.querySelector('#strip li'), null, { timeout: 15000 });
    await page.waitForTimeout(500);
    const file = `e56-${kn}-${vn}-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: join(OUT, file) });
    console.log(file, JSON.stringify(await page.locator('#strip li').allInnerTexts()), errors.length ? errors : '');
    await context.close();
  }
} finally { await browser.close(); server.close(); }
