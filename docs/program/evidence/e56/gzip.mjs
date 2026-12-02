// E56 slice 3 (answer 6b): the first load of / as the budget test counts it (bytes from the site), beside the same
// load as Pages sends it: text files (html, js, css, json, txt, geojson) gzipped at level 6, archive ranges as they are.
//   node docs/program/evidence/e56/gzip.mjs     (over the local build, offline as the budget test)
import { gzipSync } from 'node:zlib';
import { serve, launch, ROOT } from '../../../../tests/site/harness.mjs';
import { frontOffline, frontReady } from '../../../../tests/site/front-harness.mjs';

const server = await serve(), browser = await launch();
try {
  for (const hash of ['', 'map=5.00/57.0000/3.0000']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await frontOffline(context);
    const page = await context.newPage(), rows = [], pending = new Set();
    page.on('requestfinished', r => { if (!r.url().startsWith(server.url)) return;
      const p = r.response().then(x => x && x.body()).then(b => { if (b) rows.push({ url: r.url().slice(server.url.length), raw: b.length,
        sent: /\.(html|js|css|json|txt|geojson)(\?|$)|\/(\?|#|$)/.test(r.url()) ? gzipSync(b, { level: 6 }).length : b.length }); }, () => {})
        .finally(() => pending.delete(p)); pending.add(p); });
    await page.goto(server.url + (hash ? '#' + hash : ''));
    await frontReady(page); await page.waitForTimeout(300); await Promise.all([...pending]);
    const sum = k => rows.reduce((s, r) => s + r[k], 0);
    console.log(`# /${hash ? '#' + hash : ''}: ${sum('raw')} bytes as the test counts; ${sum('sent')} as Pages sends them; ${rows.length} requests`);
    for (const r of rows.sort((a, b) => b.raw - a.raw).slice(0, 8)) console.log(`   ${String(r.raw).padStart(8)} ${String(r.sent).padStart(8)}  ${r.url}`);
    page.removeAllListeners('requestfinished'); await Promise.all([...pending]); await context.close();
  }
} finally { await browser.close(); server.close(); }
