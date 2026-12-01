/* Open Subsurface Data, the front page's measuring mode (E50, R-S7). Loaded by app.js only when the
   address carries ?measure=1, so the normal page carries none of it. It watches the page load, then
   runs one fixed script, the same on every device, and shows four numbers in a small readout:
     1  usable: milliseconds from navigation start to the map's first `idle` (and to the list's
        first count);
     2  pictures a second over a scripted drag and zoom (and the longest frame), beside the display's
      own rate measured at rest before the script ("30 fps of 30" is a capped display, such as a
      phone in Low Power Mode, not a slow page);
     3  requests and bytes from the site while zooming out three levels and back (the coming back
        is an area visited before: target 0);
     4  requests and bytes from the site since load (records.json and the tiles named apart, with
        what the browser says it did: network, revalidated, from cache).
   More adds the first load's timeline (ruling 17b): in ms from navigation start, when the page,
   app.js, style.css, the map library, records.json, the countries' index, the first range of each
   tile archive and the base map's style were asked for and came back, and how (net, from the
   browser's cache, from the worker's cache: site/sw.js says so in Server-Timing), and under each
   answer the worker gave, how long it held it and where (ruling 18: its check, with files.txt,
   sw-off.txt, a HEAD and the cache names apart, the cache lookup, the network); app.js's marks
   (running, records parsed, map made, list drawn, base style read: in the order they came), the map's load, usable; and the
   longest main-thread gaps before usable (long tasks where the browser reports them, else the gaps
   between frames from this script's start).
   Bytes are the Performance API's transferSize (headers and body over the wire; 0 when served from
   the browser's cache). Everything is in window.osdMeasure for a script that drives the browser.
   The ground: the address's view is what a map 900 x 600 px or larger shows; a narrower map (a phone) is
   zoomed out to show the same ground before its first load, so every device measures one place.
   No dependency, nothing stored, nothing sent. */
(function () {
  const t0 = performance.now();
  try { performance.setResourceTimingBufferSize(10000); } catch (e) { /* the default 250 then */ }
  const R = { version: 1, loadedAt: Math.round(t0), userAgent: navigator.userAgent,
    screen: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio }, idleMs: null, listMs: null,
    late: false, view: null, refreshHz: null, atIdle: null, firstLoad: null, timeline: null, marks: {}, script: null, zoomOutBack: null, site: null, layers: null, done: false };
  let ready, map = null;
  // The address stays the one opened: app.js writes the view into the hash at every move, so without
  // this a reload (or a reopened tab) would measure the script's last view, the ground fit's zoom out
  // included (one level less on a 450 px map at every reload, ruling 13 of 26 Nov). Held from the
  // load to the script's end; "Run again" holds the address it starts from.
  let address = location.href, holding = true;
  const hold = () => { if (holding && location.href !== address) history.replaceState(history.state, '', address); };
  const done = new Promise(ok => { ready = ok; });
  window.osdMeasure = { result: R, done, run: () => runScript() };

  // ---- Main-thread gaps before usable -------------------------------------------------------------
  const gaps = [];
  let longtasks = false;
  try {
    longtasks = PerformanceObserver.supportedEntryTypes.includes('longtask');
    if (longtasks) new PerformanceObserver(l => { for (const e of l.getEntries()) gaps.push({ at: Math.round(e.startTime), ms: Math.round(e.duration) }); })
      .observe({ type: 'longtask', buffered: true });
  } catch (e) { longtasks = false; }
  if (!longtasks) { // Safari: frames more than 50 ms apart, from this script's start to usable
    let last = performance.now();
    const tick = t => { if (t - last > 50) gaps.push({ at: Math.round(last), ms: Math.round(t - last) }); last = t; if (R.idleMs === null) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  // ---- Watching the first load ----------------------------------------------------------------
  // app.js sets window.osdMap right after it makes the map, before the map can be idle.
  const attach = m => {
    if (map) return;
    map = m;
    m.on('moveend', () => setTimeout(hold, 0)); // after app.js's own moveend has written the hash
    if (m.loaded()) R.marks.load = null; else m.once('load', () => { R.marks.load = Math.round(performance.now()); });
    if (m.loaded() && m.areTilesLoaded()) { R.late = true; R.idleMs = Math.round(performance.now()); start(); return; }
    // The same ground as a map 900 x 600 (a laptop's, or larger): never zoomed in, only out on a smaller map.
    const c = m.getCanvas(), w = c.clientWidth, h = c.clientHeight, z = m.getZoom();
    const zoom = w && h ? z + Math.min(0, Math.log2(Math.min(w / 900, h / 600))) : z;
    R.view = { addressZoom: +z.toFixed(2), zoom: +zoom.toFixed(2), center: m.getCenter().toArray().map(v => +v.toFixed(4)), map: [w, h] };
    if (zoom < z) m.jumpTo({ zoom });
    m.once('idle', () => { R.idleMs = Math.round(performance.now()); start(); });
  };
  if (window.osdMap) attach(window.osdMap);
  else {
    let v;
    Object.defineProperty(window, 'osdMap', { configurable: true, enumerable: true,
      get: () => v, set: m => { v = m; if (m) attach(m); } });
  }
  const watchList = () => {
    const c = document.getElementById('count');
    if (!c) return false;
    const seen = () => { if (R.listMs === null && c.textContent) { R.listMs = Math.round(performance.now()); return true; } return R.listMs !== null; };
    if (!seen()) new MutationObserver((_, o) => { if (seen()) o.disconnect(); }).observe(c, { childList: true, characterData: true, subtree: true });
    return true;
  };
  if (!watchList()) document.addEventListener('DOMContentLoaded', watchList, { once: true });

  // ---- What came from the site ----------------------------------------------------------------
  const ours = () => performance.getEntriesByType('resource').filter(e => e.name.startsWith(location.origin));
  // Chrome counts a response's headers as 300 bytes (Resource Timing): a body over the wire gives
  // transferSize = encodedBodySize + 300; a 304 gives 300 with the cached body's size beside it.
  // An answer of the cache worker says so in Server-Timing (site/sw.js): 'worker' from its cache,
  // 'worker net' fetched by it (Chromium reports both with transferSize 0, which read as 'cache').
  const by = (e, n) => (e.serverTiming || []).some(t => t.name === n);
  const how = e => by(e, 'osd-cache') ? 'worker' : by(e, 'osd-hold') ? 'worker net'
    : e.transferSize === undefined ? 'unknown' : e.transferSize === 0 ? (e.decodedBodySize > 0 ? 'cache' : 'no body')
    : e.transferSize < e.encodedBodySize + 300 ? 'revalidated' : 'network';
  function sum(entries) {
    const files = {};
    for (const e of entries) {
      const f = new URL(e.name).pathname.split('/').pop() || 'index.html';
      const s = files[f] || (files[f] = { requests: 0, bytes: 0, body: 0, how: {}, status: {} });
      s.requests++; s.bytes += e.transferSize || 0; s.body += e.encodedBodySize || 0;
      s.how[how(e)] = (s.how[how(e)] || 0) + 1;
      if (e.responseStatus) s.status[e.responseStatus] = (s.status[e.responseStatus] || 0) + 1;
    }
    return { requests: entries.length, bytes: entries.reduce((a, e) => a + (e.transferSize || 0), 0), files };
  }
  function siteSinceLoad() {
    const nav = performance.getEntriesByType('navigation')[0];
    return sum(nav ? [nav, ...ours()] : ours());
  }

  // ---- The script: the same on every device ---------------------------------------------------
  // settled: the map is idle now or at its next `idle`; after a jump, always the next `idle` (a jump
  // renders, and tiles are only asked for in that render).
  const settled = () => new Promise(ok => map.loaded() && map.areTilesLoaded() && !map.isMoving() ? ok() : map.once('idle', ok));
  const jump = o => { const p = new Promise(ok => map.once('idle', ok)); map.jumpTo(o); return p; };
  const moved = () => new Promise(ok => map.once('moveend', ok));
  function frames(run) {
    return new Promise(ok => {
      const ts = [];
      let on = true;
      const tick = t => { ts.push(t); if (on) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      run().then(() => { on = false; requestAnimationFrame(() => {
        const span = ts.length > 1 ? ts[ts.length - 1] - ts[0] : 0;
        let longest = 0;
        for (let i = 1; i < ts.length; i++) longest = Math.max(longest, ts[i] - ts[i - 1]);
        ok({ frames: ts.length - 1, ms: Math.round(span), fps: span ? Math.round((ts.length - 1) / span * 1000 * 10) / 10 : null, longestFrameMs: Math.round(longest) });
      }); });
    });
  }
  async function dragAndZoom() {
    // A drag is a pan of 40 % of the map's width and back by way of 30 % of its height, at the pace
    // of a hand (800 ms a stroke), then one level in and out; sized to the map, so the same on a phone.
    const c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight, z = map.getZoom();
    for (const [dx, dy] of [[0.4 * w, 0], [-0.4 * w, 0.3 * h], [0, -0.3 * h]]) {
      const m = moved(); map.panBy([dx, dy], { duration: 800, easing: t => t }); await m;
    }
    for (const to of [z + 1, z]) { const m = moved(); map.zoomTo(to, { duration: 800 }); await m; }
  }
  async function outAndBack() {
    // Three levels out, then back where it was, each a jump (no in-between levels), each waited to idle.
    const z = map.getZoom(), before = ours().length;
    await jump({ zoom: Math.max(0, z - 3) });
    const mid = ours().length;
    await jump({ zoom: z });
    const all = ours();
    return { out: sum(all.slice(before, mid)), back: sum(all.slice(mid)) };
  }
  let running = false;
  async function runScript() {
    if (running || !map) return R;
    running = true;
    if (!holding) { address = location.href; holding = true; }
    const view = { center: map.getCenter(), zoom: map.getZoom() };
    await settled();
    R.script = await frames(dragAndZoom);
    await settled();
    R.zoomOutBack = await outAndBack();
    await jump(view);
    R.site = siteSinceLoad();
    R.layers = map.getStyle().layers.map(l => ({ id: l.id, type: l.type, source: l.source || null,
      minzoom: l.minzoom ?? null, maxzoom: l.maxzoom ?? null }));
    R.done = true;
    hold(); holding = false;
    running = false;
    show();
    ready(R);
    return R;
  }
  // The display's own rate: the median interval between frames at rest (the map idle).
  function refresh(ms) {
    return new Promise(ok => { const ts = [], t0 = performance.now();
      const tick = t => { ts.push(t); if (t - t0 < ms || (ts.length < 6 && t - t0 < 10 * ms)) requestAnimationFrame(tick); else { // at least 5 intervals: a slow first frame (a busy machine) can outlast ms alone
        const d = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b);
        ok(d.length ? Math.round(1000 / d[d.length >> 1]) : null); } };
      requestAnimationFrame(tick); });
  }
  function start() {
    R.atIdle = siteSinceLoad(); // the first-load budget (R-S7, E36): under 1 MB from the site
    // Where the first load's time went: every request until the first idle, any origin, by when it ended.
    const nav = performance.getEntriesByType('navigation')[0];
    R.firstLoad = [nav, ...performance.getEntriesByType('resource')].filter(Boolean).map(e => ({
      name: e.name.replace(/^https?:\/\//, '').slice(0, 120), start: Math.round(e.startTime), end: Math.round(e.responseEnd),
      bytes: e.transferSize ?? null })).sort((a, b) => a.end - b.end);
    R.timeline = timeline();
    show();
    // Let the list settle (the readout already shows the load numbers) and read the display's rate.
    refresh(500).then(hz => { R.refreshHz = hz; runScript(); });
  }

  // The first load's timeline (ruling 17b), read at usable.
  function timeline() {
    const nav = performance.getEntriesByType('navigation')[0], res = performance.getEntriesByType('resource');
    // 'worker': from the worker's cache; 'worker net': the worker fetched it (Chromium then reports
    // transferSize 0, which alone read as 'cache' before ruling 18); 'cache': the browser's own cache.
    const st = e => (e.serverTiming || []).map(t => t.name);
    const how = e => st(e).includes('osd-cache') ? 'worker' : st(e).includes('osd-hold') ? 'worker net' : e.transferSize > 0 ? 'net'
      : e.decodedBodySize > 0 ? 'cache' : e.workerStart > 0 ? 'via worker' : '?';
    const ms = v => v > 0 ? Math.round(v) : null; // 0: not told (another origin without Timing-Allow-Origin)
    // How long the cache worker held the answer and in which parts (ruling 18; site/sw.js's Server-Timing).
    const held = e => { const h = {}; for (const t of e.serverTiming || []) if (t.name.startsWith('osd-') && t.name !== 'osd-cache') h[t.name.slice(4)] = Math.round(t.duration);
      return 'hold' in h ? h : null; };
    const row = (label, e) => e && { label, start: Math.round(e.startTime), worker: ms(e.workerStart), first: ms(e.responseStart),
      end: Math.round(e.responseEnd), bytes: e.transferSize ?? null, how: how(e), held: held(e) };
    const first = re => res.filter(e => re.test(e.name)).sort((a, b) => a.startTime - b.startTime)[0];
    const rows = [row('page', nav), row('app.js', first(/\/app\.js(\?|$)/)), row('style.css', first(/\/style\.css(\?|$)/)),
      row('maplibre', first(/maplibre-gl[^/]*\.js(\?|$)/)), row('records', first(/\/data\/records\.json/)),
      row('countries', first(/\/data\/areas-country\.json/)), row('outlines', first(/\/data\/outlines\.pmtiles(?!\?net=1)/)),
      row('areas', first(/\/data\/areas\.pmtiles(?!\?net=1)/)),
      // A header asked again past the worker (app.js after 2 s; ?net=1, ruling 19; %73 before it): only when it was.
      row('outl. net', first(/\/data\/outlines\.pmtile(s\?net=1|%73)/)), row('areas net', first(/\/data\/areas\.pmtile(s\?net=1|%73)/)), row('base style', first(/\/styles\//))].filter(Boolean);
    const marks = {};
    for (const m of performance.getEntriesByType('mark')) if (m.name.startsWith('osd:')) marks[m.name.slice(4)] = Math.round(m.startTime);
    if (R.marks.load) marks.load = R.marks.load;
    marks.usable = R.idleMs;
    return { rows, marks, gapsBy: longtasks ? 'long tasks' : 'frames apart',
      gaps: gaps.filter(g => g.at < R.idleMs).sort((a, b) => b.ms - a.ms).slice(0, 3) };
  }

  // ---- The readout ----------------------------------------------------------------------------
  const kb = b => b >= 1e6 ? `${(b / 1e6).toFixed(2)} MB` : `${Math.round(b / 1e3)} kB`;
  // The worker's parts that took 1 ms or more, the waits first: "(check 9070: list 9060, off 120; match 2)".
  const parts = h => { const w = ['list', 'off', 'head', 'keys'].filter(n => h[n] >= 1).map(n => `${n} ${h[n]}`), o = ['match', 'net'].filter(n => h[n] >= 1).map(n => `${n} ${h[n]}`);
    const c = 'check' in h ? `check ${h.check}${w.length ? ': ' + w.join(', ') : ''}` : '';
    return c || o.length ? ` (${[c, o.join(', ')].filter(Boolean).join('; ')})` : ''; };
  const hows = f => f ? Object.entries(f.how).map(([k, n]) => `${n} ${k}`).join(', ') : 'not asked';
  let hidden = false, more = innerWidth > 720; // a phone shows the four lines; More shows the rest
  function show() {
    let box = document.getElementById('osd-measure');
    if (!box) {
      if (!document.body) return;
      box = document.createElement('section');
      box.id = 'osd-measure';
      box.setAttribute('aria-label', 'Measuring mode');
      // On a phone the list fills the lower half: the box sits on the map's top left instead.
      const narrow = innerWidth <= 720, top = narrow && document.getElementById('map') ? Math.round(document.getElementById('map').getBoundingClientRect().top) + 8 : null;
      box.style.cssText = `position:fixed;left:8px;${top === null ? 'bottom:8px' : `top:${top}px`};z-index:9999;max-width:min(360px,calc(100vw - 72px));` +
        `background:#101824;color:#fff;font:${narrow ? 11 : 12}px/1.4 ui-monospace,Menlo,Consolas,monospace;padding:${narrow ? '6px 8px' : '8px 10px'};` +
        'border-radius:6px;box-shadow:0 2px 8px rgba(0,0,0,.35);opacity:.94';
      document.body.appendChild(box);
    }
    const s = R.script, zb = R.zoomOutBack, site = R.site;
    const tiles = site && Object.entries(site.files).filter(([f]) => f.endsWith('.pmtiles'));
    const lines = [
      `<b>Measuring mode</b> (E50) ${R.done ? '' : '· running…'}`,
      `1 usable <b>${R.idleMs ?? '…'} ms</b>${R.late ? ' (late)' : ''} · list ${R.listMs ?? '…'} ms`,
      `2 drag+zoom <b>${s ? s.fps : '…'} fps</b>${R.refreshHz ? ` of ${R.refreshHz}` : ''}${s ? ` · longest frame ${s.longestFrameMs} ms` : ''}`,
      `3 zoom back <b>${zb ? `${zb.back.requests} req, ${kb(zb.back.bytes)}` : '…'}</b>${zb ? ` · out ${zb.out.requests} req, ${kb(zb.out.bytes)}` : ''}`,
      `4 site since load <b>${site ? `${site.requests} req, ${kb(site.bytes)}` : '…'}</b>${R.atIdle ? ` · at idle ${R.atIdle.requests} req, ${kb(R.atIdle.bytes)}` : ''}`,
    ];
    if (site) {
      lines.push(`&nbsp; records.json: ${hows(site.files['records.json'])}`);
      for (const [f, v] of tiles) lines.push(`&nbsp; ${f}: ${v.requests} ranges, ${kb(v.bytes)} (${hows(v)})`);
      lines.push(`&nbsp; layers ${R.layers.length} · ${R.screen.w}×${R.screen.h}@${R.screen.dpr}`);
      if (R.view) lines.push(`&nbsp; view z${R.view.zoom}${R.view.zoom !== R.view.addressZoom ? ` (address z${R.view.addressZoom})` : ''} ${R.view.center[1]}/${R.view.center[0]} · map ${R.view.map.join('×')}`);
    }
    const T = R.timeline;
    if (T) {
      lines.push('<b>first load</b>, ms from navigation:');
      for (const r of T.rows) lines.push(`<span style="white-space:pre">${r.label.padEnd(10)} ${String(r.start).padStart(4)}–${String(r.end).padEnd(4)} ${r.how}` +
        `${r.bytes ? ' ' + kb(r.bytes) : ''}${r.first ? ` · 1st byte ${r.first}` : ''}${r.worker ? ` · wk ${r.worker}` : ''}</span>` +
        (r.held ? `<br>&nbsp; worker held ${r.held.hold}${parts(r.held)}` : ''));
      lines.push(Object.entries(T.marks).map(([k, v]) => `${k} ${v ?? '–'}`).join(' · '));
      lines.push(`gaps (${T.gapsBy}): ${T.gaps.length ? T.gaps.map(g => `${g.ms} at ${g.at}`).join(', ') : 'none over 50 ms'}`);
    }
    const btn = (k, t) => `<button type="button" data-k="${k}" style="margin:6px 6px 0 0;font:inherit;color:#101824;background:#e0912f;border:0;border-radius:4px;padding:2px 8px">${t}</button>`;
    box.innerHTML = (hidden ? lines.slice(0, 1) : more ? lines : lines.slice(0, 5)).map(l => `<div>${l}</div>`).join('') +
      (R.done && !hidden ? btn('run', 'Run again') : '') + (site && !hidden ? btn('more', more ? 'Less' : 'More') : '') + btn('hide', hidden ? 'Show' : 'Hide');
    box.querySelector('[data-k=hide]').onclick = () => { hidden = !hidden; show(); };
    const m = box.querySelector('[data-k=more]');
    if (m) m.onclick = () => { more = !more; show(); };
    const b = box.querySelector('[data-k=run]');
    if (b) b.onclick = () => { R.done = false; show(); runScript(); };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show, { once: true });
})();
