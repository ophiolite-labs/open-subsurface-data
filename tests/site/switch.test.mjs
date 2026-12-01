// E53: the switch of the address. /shop.html keeps its meaning (acceptance 3), and a browser that knew
// the old front page gets the new one on its first visit after the switch (charter amendment, E54 line).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { ROOT, serve, launch, errorsOf } from './harness.mjs';
import { frontOffline, frontReady } from './front-harness.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const V = readFileSync(join(ROOT, 'site', 'index.html'), 'utf8').match(/app\.js\?v=([\w-]+)/)[1];

let site, browser;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser.close(); site.close(); });

test('/shop.html#x lands on /#x, and /shop.html?measure=1#x on /?measure=1#x; Back does not return to it', async () => {
  for (const [from, to] of [['shop.html#q=volve&map=6.00/58.4000/2.0000', '#q=volve&map=6.00/58.4000/2.0000'],
    ['shop.html?measure=1#map=5.00/57.0000/3.0000', '?measure=1#map=5.00/57.0000/3.0000']]) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });   // a map 1000 px wide: the measuring mode needs no ground fit
    await frontOffline(context);
    const page = await context.newPage(), errors = errorsOf(page);
    await page.goto(site.url + from);
    await page.waitForURL(u => u.pathname === '/');
    await frontReady(page);
    const at = await page.evaluate(() => ({ search: location.search, hash: location.hash }));
    assert.equal(at.search + at.hash, to, from);
    if (/measure/.test(from)) await page.waitForFunction(() => document.getElementById('osd-measure'), null, { timeout: 30000 });   // the measuring mode runs at /
    assert.deepEqual(errors, [], from);
    await page.goBack();
    assert.equal(page.url(), 'about:blank', `${from}: replaced, so Back leaves the site rather than returning to /shop.html`);
    await context.close();
  }
});

// One origin whose tree changes: first the old front page as a browser kept it (its index.html, app.js
// and style.css, the last two cached for ten minutes as GitHub Pages sends them, and the browser cache's
// worker installed with the data in its caches); then this tree, published. The old app.js and
// style.css here are stand-ins that would break the new page if it ever ran them.
// Playwright's routes (the offline libraries) switch the browser's HTTP cache off, so the cached old
// app.js cannot be reproduced here: what is held is that the new page asks for app.js?v=<V> and
// style.css?v=<V> (V as site/index.html names it), addresses no browser cache holds, and that the old worker and its caches serve it.
const OLD_INDEX = `<!doctype html><title>old</title><link rel="stylesheet" href="style.css"><div id="map"></div>
<script src="app.js"></script><script>navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
  .then(() => navigator.serviceWorker.controller || new Promise(ok => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true })))
  .then(() => fetch('data/records.json')).then(r => r.text()).then(() => new Promise(ok => setTimeout(ok, 500))).then(() => document.title = 'old, ready')</script>`;
const OLD = { '/': OLD_INDEX, '/index.html': OLD_INDEX, '/app.js': "window.OLD_APP = true; document.documentElement.dataset.old = 'app';",
  '/style.css': 'body { display: none !important; }' };

test('a browser that knew the old front page (its app.js and style.css cached, the worker in place) gets the new page on its first visit', async () => {
  let phase = 'old';
  const relay = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (phase === 'old' && OLD[path] !== undefined) {
      const type = path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html';
      res.writeHead(200, { 'content-type': type, 'cache-control': type === 'text/html' ? 'no-cache' : 'max-age=600' }).end(OLD[path]);
      return;
    }
    const up = await fetch(site.url.replace(/\/$/, '') + req.url, { method: req.method, headers: req.headers.range ? { range: req.headers.range } : {} });
    const h = Object.fromEntries(up.headers);
    delete h['content-encoding']; delete h['transfer-encoding'];
    h['cache-control'] = /\.html$|\/$/.test(path) ? 'no-cache' : 'max-age=600';
    res.writeHead(up.status, h).end(Buffer.from(await up.arrayBuffer()));
  });
  await new Promise(ok => relay.listen(0, '127.0.0.1', ok));
  try {
  const url = `http://127.0.0.1:${relay.address().port}/`;
  const context = await browser.newContext();
  await frontOffline(context, [], { serviceWorker: true });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => document.title === 'old, ready', null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.OLD_APP), true, 'the old page ran its app.js');
  assert.ok(await page.evaluate(async () => (await caches.keys()).some(k => k.startsWith('osd-data|'))), 'the worker kept data');

  phase = 'new';   // the switch is published
  const errors = errorsOf(page), asked = [];
  page.on('request', r => asked.push(new URL(r.url()).pathname + new URL(r.url()).search));
  await page.goto('about:blank');
  await page.goto(url + '#map=5.00/57.0000/3.0000');
  await frontReady(page);
  assert.equal(await page.evaluate(() => window.OLD_APP), undefined, 'the old app.js did not run');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).display), 'block', 'the old style.css is not applied');
  assert.match(await page.locator('#count').innerText(), /^\d+ datasets?$/);
  assert.ok(asked.includes(`/app.js?v=${V}`) && asked.includes(`/style.css?v=${V}`), asked.filter(a => /app|style/.test(a)).join(' '));
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'the worker still serves the data');
  assert.deepEqual(errors, []);
  await context.close();
  } finally { relay.closeAllConnections(); relay.close(); }
});
