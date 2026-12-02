// E61 slice 1 evidence: the module's canonical answers equal the engine's (src/osd/ask.py) on the real tables of a local
// build. node docs/program/evidence/e61/real.mjs <questions.json>, the file [[address, engine canonical], ...]
// that realq.py writes from `osd.ask` over site/data/tables (the eight questions of real.txt).
import { readFile } from 'node:fs/promises';
import { serve, launch } from '../../../../tests/site/harness.mjs';
import { frontOffline } from '../../../../tests/site/front-harness.mjs';
const qs = JSON.parse(await readFile(process.argv[2], 'utf8'));
const server = await serve({ raw: true }), browser = await launch(), context = await browser.newContext(); await frontOffline(context);
const page = await context.newPage(); page.on('pageerror', e => console.log('ERR', e));
await page.goto(server.url + 'how.html'); await page.addScriptTag({ url: server.url + 'ask.js' });
for (const [q, want] of qs) {
  const t0 = Date.now();
  const got = await page.evaluate(async q => window.osdAskEngine.canonical(await window.osdAskEngine.ask(q, 'data/tables/')), q);
  console.log(got === want ? 'SAME' : 'DIFF', Date.now() - t0, 'ms', q.slice(0, 90));
  if (got !== want) { let i = 0; while (got[i] === want[i]) i++; console.log(' at', i, JSON.stringify(got.slice(i - 60, i + 60)), '\n vs', JSON.stringify(want.slice(i - 60, i + 60))); }
}
await browser.close(); server.close();
