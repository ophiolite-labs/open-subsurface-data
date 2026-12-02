// E56 design 8: "usable" (the measuring mode's first idle, ?measure=1) with a kind pressed, beside the same
// view with none and beside the page of main, on the controller only: headless Chromium at 1280 x 800 and
// WebKit at 850 x 929, a fresh profile per run, 5 runs each, the median. Over the local build (site/data);
// the base map and MapLibre from the network as a visitor gets them.
//   node docs/program/evidence/e56/speed.mjs <copy of main's site/ with data/ linked> [runs]
import { chromium, webkit } from 'playwright';
import { serve } from '../../../../tests/site/harness.mjs';

const MAIN = process.argv[2], RUNS = Number(process.argv[3] || 5);
const VIEW = 'map=5.00/57.0000/3.0000';
const CASES = [['no kind', VIEW], ['Well logs', `k=wellbore-logs&${VIEW}`], ['3D seismic', `k=seismic-3d&${VIEW}`]];
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const servers = { branch: await serve({ raw: true }), main: MAIN ? await serve({ raw: true, root: MAIN }) : null };
const rows = [];
for (const [bn, type, viewport] of [['Chromium', chromium, { width: 1280, height: 800 }], ['WebKit', webkit, { width: 850, height: 929 }]]) {
  const browser = await type.launch(bn === 'Chromium' ? { args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] } : {});
  for (const [page_, server] of Object.entries(servers)) if (server) for (const [name, hash] of CASES) {
    const usable = [], list = [];
    for (let i = 0; i < RUNS; i++) {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
      const page = await context.newPage();
      await page.goto(`${server.url}?measure=1#${hash}`);
      const r = await page.evaluate(() => window.osdMeasure.done, null, { timeout: 120000 });
      usable.push(r.idleMs); list.push(r.listMs);
      await context.close();
    }
    const row = { browser: bn, page: page_, view: name, usable: median(usable), list: median(list), runs: usable };
    rows.push(row); console.log(JSON.stringify(row));
  }
  await browser.close();
}
for (const s of Object.values(servers)) if (s) s.close();
console.log('\n| browser | page | view | usable ms (median of 5) | list ms |\n|---|---|---|---:|---:|');
for (const r of rows) console.log(`| ${r.browser} | ${r.page} | ${r.view} | ${r.usable} | ${r.list} |`);
