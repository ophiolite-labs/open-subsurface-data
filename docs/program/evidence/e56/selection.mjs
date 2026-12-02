// E56 slice 3 evidence: the Selection opened with a dataset of each word, at 1280 x 800, 850 x 929 and
// 393 x 690, into this directory. Over the local build (site/data); base map from the network with OSD_SITE_ONLINE=1.
//   node docs/program/evidence/e56/selection.mjs [out-dir]
import { join } from 'node:path';
import { serve, launch, errorsOf, ROOT } from '../../../../tests/site/harness.mjs';
import { frontOffline, frontReady } from '../../../../tests/site/front-harness.mjs';

const OUT = process.argv[2] || join(ROOT, 'docs', 'program', 'evidence', 'e56');
const PICK = 'nlog/nlog,equinor/volve,geus/deep-subsurface-data,beg/stratton-3d,terranubis/oga-mnsh';
const server = await serve(), browser = await launch();
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 850, height: 929 }, { width: 393, height: 690 }]) {
    const context = await browser.newContext({ viewport });
    await frontOffline(context);
    const page = await context.newPage(), errors = errorsOf(page);
    await page.goto(`${server.url}#pick=${PICK}&map=5.00/57.0000/3.0000`);
    await frontReady(page);
    await page.locator('#sel-btn').click();
    await page.waitForTimeout(400);
    const file = `e56-3-selection-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: join(OUT, file) });
    console.log(file, await page.locator('#selection .say').innerText(), errors.length ? errors : '');
    await context.close();
  }
} finally { await browser.close(); server.close(); }
