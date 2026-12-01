/* Open Subsurface Data, the browser cache for the front page's data files (E50, OSD-D40).

   Why: GitHub Pages gives one file different ETags from different servers, so after max-age the
   browser's own check of a cached file comes back as a full 200, and every return visit downloads
   records.json again (measured 25 Nov 2026, docs/program/evidence/e50/measurements.md).

   What it touches: only the files directly under data/ that end in .json, .txt or .pmtiles. Never
   HTML, JS or CSS, never anything else: every other request goes to the network as if it were not here.
   - "The same file" (E50, ruling 17d): its size and content fingerprint in data/files.txt (name,
     size, first 16 hex of its sha256, tab-separated; written by the build), read from the network
     once a visit, started as the page is asked for. Pages gives every file the publish's time, so
     the time cannot tell: a publish that leaves a file unchanged leaves the cached copy valid.
   - A tile archive (.pmtiles), asked by byte range: from the cache when the cache holds that
     fingerprint, else from the network, kept.
   - A data file (.json, .txt): the same; never a build behind.
   - The page's own request for data/files.txt is answered from the worker's reading of it.
   - A data/files.txt without fingerprints (an older build): as before, one HEAD per file a visit,
     the size and modification time the host gives (in the ETag, W/"mtime-size", or Content-Length
     and Last-Modified, the time within a minute), and data files stale-while-revalidate.

   Switching it off, for every visitor: publish site/sw-off.txt. Before it installs, and with each
   file check, the worker asks for it (HEAD); when it is there, the worker deletes its caches and
   unregisters itself, and a new one does not install. */
const PREFIX = 'osd-data|';
// build.json and changes.json (E54: the build date and what changed) always from the network, never a build behind.
const OURS = /\/data\/(?!(?:build|changes)\.json$)[^/]+\.(json|txt|pmtiles)$/;
const OFF = new URL('sw-off.txt', self.registration.scope).href;
const CHECK_MS = 60e3, SAME_S = 60;

const head = url => fetch(url, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
let offAsked = null;
const switchedOff = (fresh = false) => { // asked at most once a minute
  if (fresh || !offAsked || Date.now() - offAsked.at > CHECK_MS) offAsked = { at: Date.now(), p: head(OFF).then(r => !!(r && r.ok)) };
  return offAsked.p; };
async function off() {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX)) await caches.delete(k);
  await self.registration.unregister();
}

self.addEventListener('install', e => e.waitUntil(switchedOff(true).then(o => { if (o) throw new Error('switched off (sw-off.txt)'); return self.skipWaiting(); })));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// The file on the host: { size, time } from one HEAD, or null when it cannot be told.
function versionOf(r) {
  if (!r || !r.ok) return null;
  const m = /^(?:W\/)?"([0-9a-f]+)-([0-9a-f]+)"$/.exec(r.headers.get('etag') || '');
  if (m) return { size: parseInt(m[2], 16), time: parseInt(m[1], 16) };
  const lm = Date.parse(r.headers.get('last-modified') || ''), size = Number(r.headers.get('content-length'));
  return Number.isFinite(lm) && size > 0 ? { size, time: Math.floor(lm / 1000) } : null;
}
const nameOf = (path, v) => `${PREFIX}${path}|${v.size}|${v.sum ? '#' + v.sum : v.time}`;
const sameAs = (name, path, v) => { const [, p, size, time] = name.split('|');
  if (p !== path || Number(size) !== v.size) return false;
  return v.sum ? time === '#' + v.sum : !time.startsWith('#') && Math.abs(Number(time) - v.time) <= SAME_S; };

// data/files.txt, read once a visit (at most once a minute): the response, and by file name its
// { size, sum } where the line carries a fingerprint (null when none does).
const LIST = new URL('data/files.txt', self.registration.scope).href;
let listed = null;
function list() {
  if (!listed || Date.now() - listed.at > CHECK_MS) {
    const p = fetch(LIST, { cache: 'no-store' }).then(r => r.ok ? r : null).catch(() => null);
    listed = { at: Date.now(), p, sums: p.then(async r => {
      if (!r) return null;
      const m = new Map();
      for (const l of (await r.clone().text()).split('\n')) { const [n, size, sum] = l.split('\t'); if (sum) m.set(n, { size: Number(size), sum }); }
      return m.size ? m : null; }).catch(() => null) };
  }
  return listed;
}

// One check per file a minute, shared by the requests that come together; the switch asked beside it.
const checks = new Map();
function check(url) {
  const path = new URL(url).pathname, c = checks.get(path);
  if (c && Date.now() - c.at < CHECK_MS) return c.p;
  const p = Promise.all([list().sums, switchedOff()]).then(async ([sums, isOff]) => {
    if (isOff) { await off(); return { path, off: true }; }
    const f = sums && sums.get(path.split('/').pop());
    const v = f ? { size: f.size, sum: f.sum } : versionOf(await head(url));
    if (!v) return { path, v: null };
    const names = (await caches.keys()).filter(k => k.startsWith(PREFIX + path + '|'));
    const name = names.find(n => sameAs(n, path, v)) || nameOf(path, v);
    for (const n of names) if (n !== name) await caches.delete(n); // an older file: gone
    return { path, v, name };
  });
  checks.set(path, { at: Date.now(), p });
  return p;
}

// The Cache API keeps no 206: a range is kept as a 200 under its own key and given back as a 206.
const keyOf = (url, range) => range ? `${url}?range=${range.replace(/^bytes=/, '')}` : url;
// No If-Range and no If-None-Match from the HTTP cache (no stale-ETag 200), except for the page's own
// second reading of its first load (cache: 'force-cache'), which the HTTP cache answers.
async function fromNetwork(req, range) {
  return fetch(req.url, { headers: range ? { range } : {}, cache: req.cache === 'force-cache' ? 'force-cache' : 'no-store' });
}
async function keep(name, key, res) {
  if (!name || !(res.status === 200 || res.status === 206)) return;
  const h = new Headers(res.headers);
  if (res.status === 206) h.set('x-osd-status', '206');
  await (await caches.open(name)).put(key, new Response(await res.clone().arrayBuffer(), { status: 200, headers: h }));
}
// Given from the cache, with `Server-Timing: osd-cache`: the measuring mode's timeline reads it
// (Resource Timing's serverTiming) to tell an answer from this cache from one over the network.
function given(cached) {
  const h = new Headers(cached.headers);
  h.set('server-timing', 'osd-cache');
  return cached.headers.get('x-osd-status') === '206' ? new Response(cached.body, { status: 206, statusText: 'Partial Content', headers: h })
    : new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers: h });
}

async function archive(req, range) {
  const c = await check(req.url);
  if (c.off || !c.name) return fromNetwork(req, range);
  const key = keyOf(req.url, range), hit = await (await caches.open(c.name)).match(key);
  if (hit) return given(hit);
  const res = await fromNetwork(req, range);
  // A range answered with the whole file is passed on (the reader refuses it) and not kept.
  if (!range || res.status === 206) await keep(c.name, key, res.clone()).catch(() => {});
  return res;
}

async function data(req, e) {
  const c = await check(req.url);
  if (c.v && c.v.sum) { // fingerprinted: the cached copy when it is that file, else the network, kept
    const hit = await (await caches.open(c.name)).match(req.url);
    if (hit) return given(hit);
    const res = await fromNetwork(req);
    if (res.ok) await keep(c.name, req.url, res.clone()).catch(() => {});
    return res;
  }
  const names = (await caches.keys()).filter(k => k.startsWith(PREFIX + new URL(req.url).pathname + '|'));
  const hit = names.length ? await (await caches.open(names[names.length - 1])).match(req.url) : null;
  const refresh = check(req.url).then(async c => {
    if (c.off || !c.name) return null;
    if (hit && names.includes(c.name) && await (await caches.open(c.name)).match(req.url)) return null; // unchanged
    const res = await fromNetwork(req);
    if (res.ok) await keep(c.name, req.url, res.clone());
    return res;
  });
  if (hit) { e.waitUntil(refresh.catch(() => {})); return given(hit); }
  return refresh.then(r => r || fromNetwork(req)).catch(() => fromNetwork(req));
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.mode === 'navigate') { offAsked = null; listed = null; checks.clear(); list(); switchedOff(); } // a new visit: the list and the switch asked afresh, at once
  if (req.method !== 'GET' || url.origin !== self.location.origin || !OURS.test(url.pathname)) return; // not ours: the network
  if (url.href.split('?')[0] === LIST) { e.respondWith(list().p.then(r => r ? r.clone() : fetch(req))); return; }
  const range = req.headers.get('range');
  if (url.pathname.endsWith('.pmtiles')) e.respondWith(archive(req, range).catch(() => fromNetwork(req, range)));
  else if (!range) e.respondWith(data(req, e).catch(() => fromNetwork(req)));
});
