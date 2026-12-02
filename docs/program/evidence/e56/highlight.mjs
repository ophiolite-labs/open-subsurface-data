// E56 slice 0 evidence: the NLOG row opened at one view (1280 x 800), to compare the highlight before and after.
// Usage: OSD_SITE_ONLINE=1 node docs/program/evidence/e56/highlight.mjs <file.png>
import { serve, launch, errorsOf } from '../../../../tests/site/harness.mjs';
import { frontOffline, frontReady } from '../../../../tests/site/front-harness.mjs';
const server = await serve(), browser = await launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await frontOffline(context);
  const page = await context.newPage(), errors = errorsOf(page);
  await page.goto(`${server.url}#sel=nlog/nlog&map=7.50/53.2000/4.6000`);
  await frontReady(page);
  await page.locator('#detail h2.title').waitFor();
  await page.waitForTimeout(800);
  await page.screenshot({ path: process.argv[2] });
  console.log(process.argv[2], errors);
} finally { await browser.close(); server.close(); }
