// E55 charter design 5: the default view's speed with licences drawn and without, measured BEFORE the
// default changes, on the controller only (never the owner's Mac). Each visit is a first visit in a
// clean profile, measured by the page's own measuring mode (?measure=1, site/measure.js, E50):
//
//   node docs/program/evidence/e55/licences-speed.mjs [--runs 5] [--browsers chromium,webkit] [--url URL] [--after]
//        [--out build/e55-licences-speed.json]
//
// Served by the site test's server from this tree's site/ (the build in site/data), unless --url names
// another origin; the libraries and the base map come from their CDNs as on the published page.
// Variants: "countries" (#o=country, the outline drawn by default today) and "licences" (#o=licence).
// Sizes: laptop 1280 x 800 at 2x; phone 393 x 690 at 3x, touch (in Chromium the network held to
// 30 Mbit/s down, 15 up, 40 ms, as E50's phone; WebKit has no throttling).
import { chromium, webkit } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { serve } from '../../../../tests/site/harness.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const RUNS = Number(arg('runs', '5')), BROWSERS = arg('browsers', 'chromium,webkit').split(',');
const OUT = arg('out', 'build/e55-licences-speed.json');
const VIEW = 'map=5.00/57.0000/3.0000';
// After the change (--after): "default" (no o=, licences drawn as the default) and "none" (#o=none).
const VARIANTS = process.argv.includes('--after') ? { none: `${VIEW}&o=none`, default: VIEW } : { countries: `${VIEW}&o=country`, licences: `${VIEW}&o=licence` };
const SIZES = { laptop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
  phone: { viewport: { width: 393, height: 690 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } };

const server = arg('url', null) ? null : await serve();
const base = arg('url', null) || server.url;
const out = { at: new Date().toISOString(), base, runs: [] };
mkdirSync(dirname(OUT), { recursive: true });
try {
  for (const b of BROWSERS) {
    const browser = await (b === 'webkit' ? webkit : chromium).launch(b === 'webkit' ? {} : { args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
    try {
      for (const [size, opts] of Object.entries(SIZES)) for (let run = 1; run <= RUNS; run++) {
        const order = run % 2 ? Object.keys(VARIANTS) : Object.keys(VARIANTS).reverse();   // neither always meets the host's caches first
        for (const v of order) {
          const context = await browser.newContext(b === 'webkit' ? { ...opts, isMobile: undefined } : opts);
          const page = await context.newPage();
          if (b === 'chromium' && size === 'phone') { const cdp = await context.newCDPSession(page); await cdp.send('Network.enable');
            await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 30e6 / 8, uploadThroughput: 15e6 / 8 }); }
          let m;
          try {
            await page.goto(`${base}?measure=1#${VARIANTS[v]}`);
            const r = await page.evaluate(() => window.osdMeasure.done, null, { timeout: 240000 });
            m = { usable: r.idleMs, list: r.listMs, late: r.late, atIdle: r.atIdle && { requests: r.atIdle.requests, bytes: r.atIdle.bytes } };
          } catch (e) { m = { error: String(e).slice(0, 200) }; }
          await context.close();
          out.runs.push({ browser: b, version: browser.version(), size, variant: v, run, ...m });
          console.log(`${b} ${size} ${v} ${run}: ${m.error || `usable ${m.usable} ms, list ${m.list} ms, at idle ${m.atIdle && m.atIdle.requests} req ${m.atIdle && Math.round(m.atIdle.bytes / 1e3)} kB`}`);
          writeFileSync(OUT, JSON.stringify(out, null, 1));
        }
      }
    } finally { await browser.close(); }
  }
} finally { if (server) server.close(); }
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[(s.length - 1) >> 1] : null; };
const [V0, V1] = Object.keys(VARIANTS);
console.log(`\n| browser | size | ${V0} usable (median ms) | ${V1} usable (median ms) | difference |`);
console.log('|---|---|---|---|---|');
for (const b of BROWSERS) for (const size of Object.keys(SIZES)) {
  const g = v => med(out.runs.filter(r => r.browser === b && r.size === size && r.variant === v && r.usable).map(r => r.usable));
  const [c, l] = [g(V0), g(V1)];
  console.log(`| ${b} | ${size} | ${c} | ${l} | ${c && l ? l - c : '?'} |`);
}
