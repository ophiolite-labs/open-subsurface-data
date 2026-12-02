// E61 (design 8, acceptance 6) evidence: seconds from usable (the measuring mode's first idle, ?measure=1) to the
// answer shown (ask.js's mark osd:ask), the live test case over the local build's tables, on the controller:
// headless Chromium at 1280 x 800 and WebKit at 850 x 929. Per run a fresh profile, two visits: the first with
// nothing cached, the second from the browser's cache of the site's own files (the same profile, reloaded).
// Bytes: the transfer sizes of the tables as fetched in the first visit.   node docs/program/evidence/e61/speed.mjs [runs]
import { chromium, webkit } from 'playwright';
import { serve } from '../../../../tests/site/harness.mjs';

const RUNS = Number(process.argv[2] || 5);
const HASH = 'ask=wells_in_area_reached_unit&area_kind=licence&area=NO:21156&publisher=sodir&unit=69&count_only=false';
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const server = await serve({ raw: true });
console.log('| browser | visit | usable ms | answer ms | answer after usable, ms (median of ' + RUNS + ') |\n|---|---|---:|---:|---:|');
for (const [bn, type, viewport] of [['Chromium', chromium, { width: 1280, height: 800 }], ['WebKit', webkit, { width: 850, height: 929 }]]) {
  const browser = await type.launch(bn === 'Chromium' ? { args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] } : {});
  const got = { cold: [], warm: [] }; let bytes = null;
  for (let i = 0; i < RUNS; i++) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' }), page = await context.newPage();
    for (const visit of ['cold', 'warm']) {
      if (visit === 'cold') await page.goto(`${server.url}?measure=1#${HASH}`); else await page.reload();
      const usable = (await page.evaluate(() => window.osdMeasure.done, null, { timeout: 120000 })).idleMs;
      await page.waitForFunction(() => performance.getEntriesByName('osd:ask').length, null, { timeout: 120000 });
      const r = await page.evaluate(() => ({ answer: performance.getEntriesByName('osd:ask')[0].startTime,
        tables: performance.getEntriesByType('resource').filter(e => /\/data\/tables\//.test(e.name)).map(e => [e.name.split('/').pop(), e.transferSize || e.encodedBodySize]) }));
      got[visit].push([usable, r.answer]);
      if (visit === 'cold' && !bytes) bytes = r.tables;
    }
    await context.close();
  }
  for (const v of ['cold', 'warm']) {
    const u = median(got[v].map(x => x[0])), a = median(got[v].map(x => x[1])), d = median(got[v].map(x => x[1] - x[0]));
    console.log(`| ${bn} | ${v === 'cold' ? 'first, nothing cached' : 'again, from the cache'} | ${Math.round(u)} | ${Math.round(a)} | ${Math.round(d)} |`);
  }
  console.log(`<!-- ${bn} runs ${JSON.stringify(got)} tables fetched ${JSON.stringify(bytes)} -->`);
  await browser.close();
}
server.close();
