// E50 ruling 16 (29 Nov): the owner's Safari return visit three days after the last one took 3977 ms to
// the list although records.json came with no body. Reproduce a return visit after days in WebKit:
// the worker stopped (the browser closed and opened again on the same on-disk profile), its caches
// present, the HTTP cache expired (every response served max-age=0, so each must be asked again), and
// say where the time before the list goes. One browser at a time, on the controller:
//
//   node docs/program/evidence/e50/return-days.mjs [--rounds 3] [--rtt 40] [--out FILE]
//
// Variants of the return visit (each after its own first visit, in its own /tmp/osd-e50-days-* profile,
// removed after):
//   same       the host's files unchanged since the first visit
//   deploy     a deploy in between: GitHub Pages gives every file the deploy's time (Last-Modified and
//              the ETag's first half; seen 29 Nov: all of data/ at 13:56, #111's publish), so the
//              worker sees every file as changed
//   same+pre, deploy+pre   the same with shop.html's three fetch preloads, as the page was before #111
//              (the owner's visit)
// The server answers after --rtt ms (a round trip to Pages from a laptop), from this checkout's site/.
import { webkit } from 'playwright';
import { createServer } from 'node:http';
import { readFile, stat, rm } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const ROUNDS = Number(arg('rounds', '3')), RTT = Number(arg('rtt', '40'));
const OUT = arg('out', `${process.env.HOME}/.local/share/osd-program/e50-keep/e50-return-days.json`);
const SITE = fileURLToPath(new URL('../../../../site/', import.meta.url));
const HASH = 'map=5.00/57.0000/3.0000';
const PRELOADS = ['files.txt', 'records.json', 'areas.json'].map(f => `<link rel="preload" href="data/${f}" as="fetch" crossorigin>`).join('\n');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain' };

const st = { shift: 0, preload: false, log: [] };
const server = createServer(async (req, res) => {
  const t = Date.now();
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = normalize(join(SITE, p));
  await new Promise(ok => setTimeout(ok, RTT));
  try {
    if (!file.startsWith(SITE)) throw new Error('outside');
    let body = await readFile(file);
    if (p === '/shop.html' && st.preload) body = Buffer.from(String(body).replace(/(<link rel="preload"[^\n]*pmtiles\.js[^\n]*>)/, `$1\n${PRELOADS}`));
    const mtime = Math.floor((await stat(file)).mtimeMs / 1000) + st.shift;
    const v = { etag: `"${mtime.toString(16)}-${body.length.toString(16)}"`, 'last-modified': new Date(mtime * 1000).toUTCString(), 'cache-control': 'max-age=0' };
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    const inm = req.headers['if-none-match'];
    const entry = { t, method: req.method, path: p, range: req.headers.range || null, inm: !!inm, ir: !!req.headers['if-range'] };
    st.log.push(entry);
    if (inm && inm.replace(/^W\//, '') === v.etag && !range) { entry.status = 304; res.writeHead(304, v).end(); return; }
    if (range && (!req.headers['if-range'] || req.headers['if-range'] === v.etag)) {
      const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : body.length - 1, body.length - 1);
      Object.assign(entry, { status: 206, bytes: req.method === 'HEAD' ? 0 : end - start + 1 });
      res.writeHead(206, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'content-range': `bytes ${start}-${end}/${body.length}`,
        'accept-ranges': 'bytes', 'content-length': end - start + 1, ...v }).end(req.method === 'HEAD' ? undefined : body.subarray(start, end + 1));
    } else {
      Object.assign(entry, { status: 200, bytes: req.method === 'HEAD' ? 0 : body.length });
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'content-length': body.length, ...v })
        .end(req.method === 'HEAD' ? undefined : body);
    }
  } catch { st.log.push({ t, method: req.method, path: p, status: 404, bytes: 0 }); res.writeHead(404).end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const URL_ = `http://127.0.0.1:${server.address().port}/shop.html?measure=1#${HASH}`;

async function visit(profile, label) {
  const context = await webkit.launchPersistentContext(profile, { viewport: { width: 850, height: 929 }, deviceScaleFactor: 2 });
  try {
    const page = context.pages()[0] || await context.newPage();
    const from = st.log.length, t0 = Date.now();
    await page.goto(URL_);
    const r = await page.evaluate(() => window.osdMeasure.done, null, { timeout: 240000 });
    const nav = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0];
      return { workerStart: Math.round(n.workerStart), fetchStart: Math.round(n.fetchStart), responseStart: Math.round(n.responseStart), responseEnd: Math.round(n.responseEnd) }; });
    const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
    const res = await page.evaluate(() => performance.getEntriesByType('resource').map(e => ({ name: e.name.replace(/^https?:\/\/[^/]+\//, '').slice(0, 70),
      start: Math.round(e.startTime), end: Math.round(e.responseEnd), size: e.transferSize, body: e.decodedBodySize })));
    await page.waitForTimeout(4000); // the worker's warm step and background refreshes
    const log = st.log.slice(from).map(e => ({ ...e, t: e.t - t0 }));
    const data = res.filter(e => /data\//.test(e.name));
    const outHead = data.find(e => /outlines\.pmtiles/.test(e.name)), rec = data.find(e => /records\.json/.test(e.name));
    const style = res.find(e => /styles\//.test(e.name));
    const ours = log.filter(e => e.path.startsWith('/data/'));
    const out = { label, idleMs: r.idleMs, listMs: r.listMs, view: r.view.zoom, controlled, nav,
      recordsEnd: rec && rec.end, outlinesHeaderEnd: outHead && outHead.end, styleEnd: style && style.end,
      serverData: { gets: ours.filter(e => e.method === 'GET').length, bodies: ours.filter(e => e.method === 'GET' && e.status !== 304).length,
        bytes: ours.reduce((s, e) => s + (e.bytes || 0), 0), heads: ours.filter(e => e.method === 'HEAD').length, revalidations: ours.filter(e => e.inm).length,
        firstHeadAt: (ours.find(e => e.method === 'HEAD') || {}).t, lastBeforeList: ours.filter(e => e.t < r.listMs + 400).length },
      log, res };
    console.log(`${label}: usable ${out.idleMs} ms, list ${out.listMs} ms, controlled ${controlled}; nav worker ${nav.workerStart} response ${nav.responseStart}-${nav.responseEnd}; ` +
      `records.json ends ${out.recordsEnd}, outlines header ends ${out.outlinesHeaderEnd}, style ends ${out.styleEnd}; server: ${JSON.stringify(out.serverData)}`);
    return out;
  } finally { await context.close(); }
}

const VARIANTS = ['same', 'deploy', 'same+pre', 'deploy+pre'], results = [];
try {
  for (let i = 0; i < ROUNDS; i++) {
    for (let k = 0; k < VARIANTS.length; k++) {
      const v = VARIANTS[(k + i) % VARIANTS.length], profile = `/tmp/osd-e50-days-${i}-${k}`;
      st.shift = 0; st.preload = v.endsWith('+pre');
      await rm(profile, { recursive: true, force: true });
      try {
        const first = await visit(profile, `${v} #${i + 1} first`);
        if (v.startsWith('deploy')) st.shift = 3 * 86400;
        const back = await visit(profile, `${v} #${i + 1} return`);
        results.push({ variant: v, round: i + 1, first, back });
        writeFileSync(OUT, JSON.stringify(results, null, 1));
      } finally { await rm(profile, { recursive: true, force: true }); }
    }
  }
} finally { server.close(); }
