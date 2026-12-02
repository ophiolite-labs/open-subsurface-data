// Shared by the site test and tools/shot.mjs: a static server over site/, Chromium with software
// GL, and routes that keep the run offline (MapLibre from node_modules, a blank basemap style).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SITE = join(ROOT, 'site');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.geojson': 'application/geo+json', '.txt': 'text/plain', '.pmtiles': 'application/octet-stream', '.map': 'application/json' };

// log: an array that receives every exchange ({ method, path, range, status, bytes }: bytes of body sent).
// E56 (OSD-D49): a dataset at L0 is not listed on the front page, and a build without verification
// results (CI's, `make check`'s) has every record at L0. Such a catalogue is served as if every
// publisher's page had answered (L1), byte for byte the same length, so sizes, ranges and validators
// hold; a catalogue with any check result is served as it is. `raw` serves the file untouched.
const UNCHECKED = /"checked_at":\s*"/, AT_L0 = /"level":(\s*)"L0"/g;
export const servedAsChecked = body => UNCHECKED.test(body) ? body : body.replace(AT_L0, '"level":$1"L1"');

export async function serve({ log, raw = false, root = SITE } = {}) {   // root: another copy of site/ (E56: the page of main, measured beside)
  const server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = normalize(join(root, p));
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    try {
      let body = await readFile(file);
      if (!raw && p.endsWith('/data/records.json')) body = Buffer.from(servedAsChecked(body.toString('utf8')));
      const type = TYPES[extname(file)] || 'application/octet-stream';
      // Validators as GitHub Pages gives them: a weak ETag of mtime and size, and Last-Modified (E50).
      const mtime = Math.floor((await stat(file)).mtimeMs / 1000);
      const v = { etag: `W/"${mtime.toString(16)}-${body.length.toString(16)}"`, 'last-modified': new Date(mtime * 1000).toUTCString() };
      const sent = (status, n) => log && log.push({ method: req.method, path: p, range: req.headers.range || null, status, bytes: req.method === 'HEAD' ? 0 : n });
      // Byte ranges, as GitHub Pages serves them: the PMTiles reader asks for nothing else (E15).
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (range) {
        const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : body.length - 1, body.length - 1);
        sent(206, end - start + 1);
        res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${body.length}`,
          'accept-ranges': 'bytes', 'content-length': end - start + 1, ...v }).end(body.subarray(start, end + 1));
      } else { sent(200, body.length); res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': body.length, ...v }).end(body); }
    } catch { if (log) log.push({ method: req.method, path: p, status: 404, bytes: 0 }); res.writeHead(404).end(); }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

export const launch = () => chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });

const BLANK_STYLE = { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e8eaed' } }] };
const MAPLIBRE = join(ROOT, 'node_modules', 'maplibre-gl', 'dist');
const PMTILES = join(ROOT, 'node_modules', 'pmtiles', 'dist');

// Offline unless OSD_SITE_ONLINE=1. Any other request off the local server fails the run.
export async function offline(context, unexpected = []) {
  if (process.env.OSD_SITE_ONLINE === '1') return;
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, async route => {
    const u = new URL(route.request().url());
    if (u.host === 'unpkg.com' && u.pathname.startsWith('/maplibre-gl@4.7.1/dist/')) {
      const f = u.pathname.split('/').pop();
      return route.fulfill({ body: await readFile(join(MAPLIBRE, f)), contentType: TYPES[extname(f)] });
    }
    if (u.host === 'unpkg.com' && u.pathname.startsWith('/pmtiles@4.5.0/dist/')) {
      const f = u.pathname.split('/').pop();
      return route.fulfill({ body: await readFile(join(PMTILES, f)), contentType: TYPES[extname(f)] });
    }
    if (u.host === 'tiles.openfreemap.org' && u.pathname.startsWith('/styles/')) return route.fulfill({ json: BLANK_STYLE });
    // The side pages' web fonts (E53): answered empty, the pages fall back to Georgia and the system font.
    if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com') return route.fulfill({ body: '', contentType: 'text/css' });
    unexpected.push(u.href);
    return route.abort();
  });
}

// Console errors and page errors, collected per page.
export function errorsOf(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

// Resolves when the map has loaded its style and the list is drawn.
export async function ready(page) {
  await page.waitForFunction(() => window.osdMap && window.osdMap.loaded() && document.getElementById('count').textContent, null, { timeout: 30000 });
  await page.evaluate(() => new Promise(ok => window.osdMap.areTilesLoaded() ? ok() : window.osdMap.once('idle', ok)));
}
