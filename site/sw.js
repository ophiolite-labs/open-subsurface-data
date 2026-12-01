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
   - The page's own request for data/files.txt is answered from the worker's reading of it (after
     HOLD_MS, from the last reading kept).
   - A data/files.txt without fingerprints (an older build): as before, one HEAD per file a visit,
     the size and modification time the host gives (in the ETag, W/"mtime-size", or Content-Length
     and Last-Modified, the time within a minute), and data files stale-while-revalidate.

   - Nothing the check waits on holds an answer the cache already has (ruling 18): a tile archive's
     range kept in the cache is given at once and the check runs after it; a data file waits for the
     check at most HOLD_MS, then the kept copy is given. Every network wait in the check has a time
     limit (LIMIT_MS); a check that runs out keeps and deletes nothing.
   - Each answer says how long the worker held it and where, in Server-Timing (osd-hold, osd-check,
     osd-list, osd-off, osd-head, osd-keys, osd-match, osd-net): the measuring mode's timeline reads it.

   - A request whose address carries the query net=1 (data/outlines.pmtiles?net=1) is not answered
     by the worker at all: the page's way to ask the host itself when the worker is slow (ruling 19).

   Switching it off, for every visitor: publish site/sw-off.txt. Before it installs, and with each
   file check, the worker asks for it (HEAD); when it is there, the worker deletes its caches and
   unregisters itself, and a new one does not install. */
const PREFIX = 'osd-data|';
// build.json and changes.json (E54: the build date and what changed) always from the network, never a build behind.
const OURS = /\/data\/(?!(?:build|changes)\.json$)[^/]+\.(json|txt|pmtiles)$/;
const OFF = new URL('sw-off.txt', self.registration.scope).href;
const CHECK_MS = 60e3, SAME_S = 60, LIMIT_MS = 3000, HOLD_MS = 500;
// p, or after ms the fallback: no wait of the check is longer.
const within = (p, ms, fallback) => new Promise(ok => { const t = setTimeout(() => ok(fallback), ms); p.then(v => { clearTimeout(t); ok(v); }, () => { clearTimeout(t); ok(fallback); }); });
const LATE = Symbol('late');
// How long each part of one answer took, for its Server-Timing header.
function clock() {
  const t0 = performance.now(), parts = [];
  return { parts,
    async time(name, p) { const s = performance.now(); try { return await p; } finally { parts.push([name, performance.now() - s]); } },
    header(cached) { return [...(cached ? ['osd-cache'] : []), `osd-hold;dur=${Math.round(performance.now() - t0)}`,
      ...parts.map(([n, d]) => `osd-${n};dur=${Math.round(d)}`)].join(', '); } };
}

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
const LIST_KEPT = `${PREFIX}${new URL(LIST).pathname}|last`;
let listed = null;
// The page's own files.txt (the page waits for it before the tile headers): this visit's reading, or
// after HOLD_MS the last one kept, so a slow host after a publish does not hold the page.
async function listAnswer(req, k) {
  const r = await k.time('list', within(list().p, HOLD_MS, LATE));
  if (r === LATE) {
    const kept = await k.time('match', caches.open(LIST_KEPT).then(c => c.match(LIST)));
    if (kept) return given(kept, k);
    const late = await list().p;
    return late ? stamped(late.clone(), k) : fetch(req);
  }
  return r ? stamped(r.clone(), k) : fetch(req);
}
function list() {
  if (!listed || Date.now() - listed.at > CHECK_MS) {
    const p = fetch(LIST, { cache: 'no-store' }).then(r => r.ok ? r : null).catch(() => null);
    p.then(r => r && caches.open(LIST_KEPT).then(c => c.put(LIST, r.clone()))).catch(() => {}); // the last reading, for a late one
    listed = { at: Date.now(), p, sums: p.then(async r => {
      if (!r) return null;
      const m = new Map();
      for (const l of (await r.clone().text()).split('\n')) { const [n, size, sum] = l.split('\t'); if (sum) m.set(n, { size: Number(size), sum }); }
      return m.size ? m : null; }).catch(() => null) };
  }
  return listed;
}

// One check per file a minute, shared by the requests that come together; the switch asked beside it.
// Each network wait is limited to LIMIT_MS: a late files.txt or HEAD gives { v: null, late }, which
// keeps and deletes nothing; a late sw-off.txt counts as not switched off (asked again next visit).
// An older file's cache is deleted after the answer, not before it. `ms`: how long each part took.
const checks = new Map();
function check(url) {
  const path = new URL(url).pathname, c = checks.get(path);
  if (c && Date.now() - c.at < CHECK_MS) return c.p;
  const k = clock(), entry = { at: Date.now(), done: null };
  entry.p = Promise.all([k.time('list', within(list().sums, LIMIT_MS, LATE)), k.time('off', within(switchedOff(), LIMIT_MS, false))]).then(async ([sums, isOff]) => {
    if (isOff) { await off(); return { path, off: true }; }
    if (sums === LATE) return { path, v: null, late: true };
    const f = sums && sums.get(path.split('/').pop());
    const r = f ? null : await k.time('head', within(head(url), LIMIT_MS, LATE));
    if (r === LATE) return { path, v: null, late: true };
    const v = f ? { size: f.size, sum: f.sum } : versionOf(r);
    if (!v) return { path, v: null };
    const names = (await k.time('keys', caches.keys())).filter(n => n.startsWith(PREFIX + path + '|'));
    const name = names.find(n => sameAs(n, path, v)) || nameOf(path, v);
    for (const n of names) if (n !== name) caches.delete(n).catch(() => {}); // an older file: gone
    return { path, v, name };
  }).then(c => (entry.done = { ...c, ms: k.parts }));
  checks.set(path, entry);
  return entry.p;
}
// The cache this visit's check named for the file once it is done; before that, the newest kept.
async function cacheFor(path) {
  const c = checks.get(path);
  if (c && c.done) return c.done.name || null;
  const names = (await caches.keys()).filter(n => n.startsWith(PREFIX + path + '|'));
  return names[names.length - 1] || null; // caches.keys() is in the order they were made
}
// A kept answer and the name of the cache that held it.
const lookup = async (path, key) => { const name = await cacheFor(path), hit = name && await (await caches.open(name)).match(key); return hit ? { hit, name } : null; };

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
// Every answer also carries how long the worker held it (osd-hold) and in which parts. A tile archive's
// answer of a known fingerprint carries it as a strong ETag: the reader ignores the host's weak one,
// but sees a strong one change and then reads the header again, so a header given from the cache
// before the check found a new file is never read beside the new file's ranges.
const tagged = (h, sum) => { if (sum) h.set('etag', `"osd-${sum}"`); return h; };
const sumOf = name => { const t = (name || '').split('|')[3] || ''; return t.startsWith('#') ? t.slice(1) : null; };
function given(cached, k, sum) {
  const h = tagged(new Headers(cached.headers), sum);
  h.set('server-timing', k.header(true));
  return cached.headers.get('x-osd-status') === '206' ? new Response(cached.body, { status: 206, statusText: 'Partial Content', headers: h })
    : new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers: h });
}
function stamped(res, k, sum) {
  if (res.type === 'opaque' || res.status < 200) return res;
  const h = tagged(new Headers(res.headers), sum);
  h.set('server-timing', k.header(false));
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
// A check the answer waited for: its parts beside the wait (osd-check), so the timeline names the slow one.
async function waited(k, p, ms) {
  const c = await k.time('check', ms ? within(p, ms, LATE) : p);
  if (c !== LATE && c.ms) for (const [n, d] of c.ms) k.parts.push([n, d]);
  return c;
}

// A tile archive: a kept range at once, the check after it (ruling 18). Should the check then find
// another file, its later ranges come from the network with another ETag, and the reader (PMTiles)
// reads the header again.
async function archive(req, range, e, k) {
  const path = new URL(req.url).pathname, key = keyOf(req.url, range);
  const kept = await k.time('match', lookup(path, key));
  if (kept) { e.waitUntil(check(req.url).catch(() => {})); return given(kept.hit, k, sumOf(kept.name)); }
  const c = await waited(k, check(req.url));
  if (c.off || !c.name) return stamped(await k.time('net', fromNetwork(req, range)), k);
  const res = await k.time('net', fromNetwork(req, range));
  // A range answered with the whole file is passed on (the reader refuses it) and not kept.
  if (!range || res.status === 206) e.waitUntil(keep(c.name, key, res.clone()).catch(() => {}));
  return stamped(res, k, res.status === 206 || res.status === 200 ? c.v.sum : null);
}

async function data(req, e, k) {
  const path = new URL(req.url).pathname;
  const c = await waited(k, check(req.url), HOLD_MS);
  if (c === LATE) { // the check is slow: the kept copy, else the network; the check goes on
    const kept = await k.time('match', lookup(path, req.url));
    e.waitUntil(check(req.url).catch(() => {}));
    return kept ? given(kept.hit, k) : stamped(await k.time('net', fromNetwork(req)), k);
  }
  if (c.v && c.v.sum) { // fingerprinted: the cached copy when it is that file, else the network, kept
    const hit = await k.time('match', caches.open(c.name).then(x => x.match(req.url)));
    if (hit) return given(hit, k);
    const res = await k.time('net', fromNetwork(req));
    if (res.ok) e.waitUntil(keep(c.name, req.url, res.clone()).catch(() => {}));
    return stamped(res, k);
  }
  const names = (await caches.keys()).filter(n => n.startsWith(PREFIX + path + '|'));
  const hit = names.length ? await (await caches.open(names[names.length - 1])).match(req.url) : null;
  const refresh = check(req.url).then(async c => {
    if (c.off || !c.name) return null;
    if (hit && names.includes(c.name) && await (await caches.open(c.name)).match(req.url)) return null; // unchanged
    const res = await fromNetwork(req);
    if (res.ok) await keep(c.name, req.url, res.clone());
    return res;
  });
  if (hit) { e.waitUntil(refresh.catch(() => {})); return given(hit, k); }
  return refresh.then(r => r || fromNetwork(req)).catch(() => fromNetwork(req)).then(r => stamped(r, k));
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.mode === 'navigate') { offAsked = null; listed = null; checks.clear(); list(); switchedOff(); } // a new visit: the list and the switch asked afresh, at once
  if (url.searchParams.get('net') === '1') return; // asked past the worker (ruling 19): the network, untouched, nothing kept
  if (req.method !== 'GET' || url.origin !== self.location.origin || !OURS.test(url.pathname)) return; // not ours: the network
  const range = req.headers.get('range'), k = clock();
  if (url.href.split('?')[0] === LIST) { e.respondWith(listAnswer(req, k).catch(() => fetch(req))); return; }
  if (url.pathname.endsWith('.pmtiles')) e.respondWith(archive(req, range, e, k).catch(() => fromNetwork(req, range)));
  else if (!range) e.respondWith(data(req, e, k).catch(() => fromNetwork(req)));
});
