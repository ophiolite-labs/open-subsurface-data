/* Open Subsurface Data, the map and the list on one page (E47; family "The map as a shop"). Static, one file, no
   framework, nothing imported from app.js. Reads what `make build` puts in data/: records.json (the
   list and the map's filter), files.txt, outlines.pmtiles or outlines.geojson and wells-z<z>.json (the
   map), collections.json and mirror.json (the selection, fetched when it is used), starters.json (a
   detail with a starter project). The URL hash is the only state; its keys are the live page's
   (q, k, t, dated, starter, sel, pick, map) plus `a` for access and `g` for the words (E56; an old `l` reads as g). The list follows the map window
   and is computed from records.json, never from the tiles (R-S7). */
(async function () {
  // E50 (ruling 17b): performance marks for the measuring mode's first-load timeline; nothing else reads them.
  const mark = n => { try { performance.mark('osd:' + n); } catch (e) { /* an old browser: no mark */ } };
  mark('app');
  if (/[?&]measure=1(&|$)/.test(location.search)) document.head.appendChild(Object.assign(document.createElement('script'), { src: 'measure.js' })); // E50: the measuring mode, only on ?measure=1
  const BASEMAP = 'https://tiles.openfreemap.org/styles/liberty';
  const PMTILES_JS = 'https://unpkg.com/pmtiles@4.5.0/dist/pmtiles.js';
  const CLUSTER_BELOW_ZOOM = 7;   // as the live page and the build's well grids (E36)
  const WORLD_ZOOM = 2;           // below it the window is the world: records with no place are listed
  const STALE_DAYS = 30;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---- Data
  // E50: records.json and the countries' area index are asked for at once, beside files.txt and the tile
  // headers, not one after the other (index.html preloads them while maplibre-gl.js downloads). E51 J13:
  // the index of the kind the hash draws is asked for with them; other kinds' when chosen.
  // E61: an ask/1 question in the address is the run from ask= to its count_only= (every ask/1 order ends
  // there); the page's own keys are the rest. With one, ask.js (a module of its own) shows the answer.
  const splitHash = () => { const h = location.hash.slice(1), p = h.split('&'), i = p.findIndex(x => x.startsWith('ask='));
    if (i < 0) return { ask: '', page: h };
    let j = p.findIndex((x, k) => k > i && x.startsWith('count_only=')); if (j < 0) j = p.length - 1;
    return { ask: p.slice(i, j + 1).join('&'), page: [...p.slice(0, i), ...p.slice(j + 1)].join('&') }; };
  const pageHash = () => new URLSearchParams(splitHash().page);
  let mapIs; window.osdAskHost = { split: splitHash, map: new Promise(r => mapIs = r) };
  const askNow = () => { const a = splitHash().ask, fit = !pageHash().has('map');
    if (window.osdAsk) window.osdAsk.show(a, fit);
    else if (a) document.body.append(Object.assign(document.createElement('script'), { src: 'ask.js?v=e61a', onload: () => window.osdAsk.show(splitHash().ask, fit) })); };
  const builtP = fetch('data/records.json').then(r => r.json()).then(j => { mark('records'); return j; });
  const indexOf = k => fetch(`data/areas-${k}.json`).then(r => r.ok ? r.json() : null).catch(() => null);
  const firstKinds = [...new Set(['country', pageHash().get('o') || 'country'])]
    .filter(k => /^(country|province|basin|licence)$/.test(k));
  const indexP = Object.fromEntries(firstKinds.map(k => [k, indexOf(k)]));
  builtP.catch(() => {}); // awaited below, where a failure still stops the page
  const files = (await fetch('data/files.txt').then(r => r.ok ? r.text() : '').catch(() => '')).split('\n').map(l => l.split('\t')[0]); // name, size, fingerprint (E50)
  const has = f => files.includes(f);
  // E55 (points 6, 7): licences are drawn when the address names no outline, so their index is asked for
  // as soon as files.txt says the build has it (countries' index is read to place the datasets that
  // state only a country; countries are never drawn).
  if (!pageHash().get('o') && has('areas-licence.json')) indexP.licence = indexOf('licence');
  const base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  // E50: a return visit can hold a stale byte range whose ETag the host no longer gives (GitHub
  // Pages' ETag for one file differs between its servers); the range then comes back as the whole
  // file, which the reader refuses. Asked once more past the browser's cache, the tiles stay on.
  // E48: the same for the area tiles.
  // E50 (OSD-D40): the byte ranges the first load reads, read again through the browser cache once
  // it is in place, so a return visit finds them there (see warmCache below).
  const ranges = new Set(), cached = 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
  const archive = (url, fresh) => { const src = new pmtiles.FetchSource(url); src.mustReload = fresh;
    const get = src.getBytes.bind(src);
    src.getBytes = (offset, length, ...rest) => { if (!cached) ranges.add(`${src.url} ${offset}-${offset + length - 1}`); return get(offset, length, ...rest); };
    return new pmtiles.PMTiles(src); };
  const pmtilesJs = (has('outlines.pmtiles') || has('areas.pmtiles')) && await new Promise(ok => {
    const s = document.createElement('script'); s.src = PMTILES_JS;
    s.onload = () => ok(true); s.onerror = () => ok(false); document.head.appendChild(s);
  });
  // E55 slice E (design 10): the map and the list wait on no tile archive. Each archive's header is
  // asked for here and its source added when it comes; one not there within HEADER_MS is asked again
  // past the cache worker, from the network (the query net=1, which the worker lets through untouched),
  // and the first answer is used. An archive that never answers leaves the map and the list working, without it.
  const HEADER_MS = 2000;
  const pastWorker = f => base + 'data/' + f + '?net=1';   // E50 ruling 19: sw.js lets net=1 pass untouched
  const tryHeader = async url => {
    for (const fresh of [false, true]) { const t = archive(url, fresh); if (await t.getHeader().then(() => true, () => false)) return t; }
    return null; };
  const headerOf = f => !pmtilesJs || !has(f) ? Promise.resolve(null) : new Promise(done => {
    let over = false, pending = 1, retried = false;
    const take = t => { pending--; if (over) return;
      if (t) { over = true; clearTimeout(timer); done(t); } else if (!retried) retry(); else if (!pending) { over = true; done(null); } };
    const retry = () => { if (retried) return; retried = true; clearTimeout(timer); pending++; tryHeader(pastWorker(f)).then(take); };
    const timer = setTimeout(retry, HEADER_MS);
    tryHeader(base + 'data/' + f).then(take);
  });
  let pmtilesMode = !!pmtilesJs && has('outlines.pmtiles');   // false again if the archive refuses (E15: the GeoJSON then)
  const tilesP = pmtilesMode ? headerOf('outlines.pmtiles') : Promise.resolve(null);
  const areaTilesP = headerOf('areas.pmtiles');
  let areaTiles = null, areasCame = !pmtilesJs || !has('areas.pmtiles');
  const protocol = pmtilesJs ? new pmtiles.Protocol() : null;
  if (protocol) maplibregl.addProtocol('pmtiles', protocol.tile);

  const built = await builtP;
  const LEVEL = s => Number((s || 'L0').slice(1));
  // E56 (OSD-D49): no level is shown; a dataset at L0 is not listed here (status.html keeps it).
  const catalogue = built.records.map(r => ({ ...r, reason: (built.reasons || {})[r.id] || '' }));
  const unlisted = Object.fromEntries(catalogue.filter(r => LEVEL(r.level) < 1).map(r => [r.id, r]));
  const records = catalogue.filter(r => !unlisted[r.id]);
  const byId = Object.fromEntries(records.map(r => [r.id, r]));
  // One word per listed dataset, from access and level (OSD-D49 default 1; `api` as anonymous, OSD-D48 b).
  const GET = { download: 'Download', publisher: 'At the publisher', step: 'After a step', buy: 'To buy' };
  const GET_LINK = { publisher: 'At the publisher', step: 'Sign up or ask at the publisher', buy: 'Buy at the publisher' };
  const getOf = (access, level) => LEVEL(level) < 1 ? null : access === 'purchase' ? 'buy'
    : access !== 'anonymous' && access !== 'api' ? 'step' : LEVEL(level) >= 2 ? 'download' : 'publisher';
  const wordOf = r => getOf(r.origin.access, r.level);
  const hasStarter = r => !!(r.starters && r.starters.length);
  const anyStarter = records.some(hasStarter);
  const isStale = r => !!r.checked_at && Date.now() - Date.parse(r.checked_at) > STALE_DAYS * 864e5;
  const collator = new Intl.Collator('en');
  const byTitle = (a, b) => collator.compare(a.title, b.title) || (a.id < b.id ? -1 : 1);

  // Which records the outlines draw: the tile set's own statistics (tippecanoe tilestats), or the
  // GeoJSON when that is the path. A record with a box and nothing drawn becomes one dot (design 6).
  let outlines = pmtilesMode ? null : has('outlines.geojson') ? await (await fetch('data/outlines.geojson')).json()
    : { type: 'FeatureCollection', features: [] };
  // E55 slice E: with tiles, read when their header has come (until then every boxed record is a dot).
  const drawnOf = t => t.getMetadata().then(m => {
    const a = ((m.tilestats || {}).layers || []).flatMap(l => l.attributes || []).find(a => a.attribute === 'record_id');
    return a && a.values.length === a.count ? a.values : [];
  }, () => []);
  let drawn = new Set(pmtilesMode ? [] : outlines.features.map(f => f.properties.record_id));

  // ---- Areas (E46, E48, E51 J13): the build's index of the areas that hold a dataset, per kind
  // The authority for which areas exist (R-S3); the page computes no containment. One file a kind,
  // areas-<kind>.json (the kind's entry of areas.json): the countries' and the drawn kind's at the first
  // load, another kind's when it is chosen, so the licences stay out of the first load.
  const KIND_LABEL = { country: 'Countries', province: 'Provinces', basin: 'Basins', licence: 'Licences' };
  const KINDS = Object.keys(KIND_LABEL).filter(k => has(`areas-${k}.json`));
  const index = { kinds: {} }, areaById = {}, loading = {};
  const loadKind = k => loading[k] ||= (indexP[k] || indexOf(k)).then(d => {
    index.kinds[k] = d && Array.isArray(d.areas) ? d : { sources: [], areas: [] };
    areaById[k] = Object.fromEntries(index.kinds[k].areas.map(a => [a.area_id, a]));
  });
  // E55 (points 6, 7, 9): the outlines a visitor can draw, Licences first and the default; Countries is
  // no choice (the base map shows them). #o=country from an old link, or #o=none, draws none.
  const OUTLINES = ['licence', 'basin', 'province'].filter(k => KINDS.includes(k));
  const DEFAULT_KIND = OUTLINES[0] || null;
  const kindOf = o => OUTLINES.includes(o) ? o : o === 'country' || o === 'none' ? null : DEFAULT_KIND;
  const hashKind = () => kindOf(pageHash().get('o'));
  await Promise.all([...new Set(['country', hashKind()])].filter(k => KINDS.includes(k)).map(loadKind));
  const areasOf = k => (index.kinds[k] || { areas: [] }).areas;
  // The credits of the sources whose areas are drawn; licences also name the regulator and the date of the
  // read that produced them ("Licences: Sodir, as of 2026-11-25"; the date is when the content was read).
  const regulator = s => (/\(([A-Z][A-Za-z]+)\)/.exec(s.name || '') || [])[1] || s.name;
  const creditOf = k => {
    const { sources, areas } = index.kinds[k], used = sources.filter(s => areas.some(a => a.source === s.file));
    const credits = [...new Set(used.map(s => s.credit).filter(Boolean))].join(', ');
    return k === 'licence' && used.length ? `Licences: ${used.map(s => `${regulator(s)}, as of ${s.retrieved}`).join('; ')}. ${credits}` : credits;
  };

  // ---- Where a record is
  // The record's bbox; without one the box of the countries the build placed it in (records[].areas,
  // the boxes from areas.json); without either, no place: listed only at the world view.
  function countriesBox(r) {
    const bs = ((r.areas || {}).country || []).map(id => (areaById.country || {})[id]).filter(Boolean).map(a => a.bbox);
    if (bs.length < 2) return bs[0] || null;
    if (bs.some(b => b[0] > b[2])) return [-180, Math.min(...bs.map(b => b[1])), 180, Math.max(...bs.map(b => b[3]))];
    return [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))];
  }
  const places = new Map(records.map(r => [r.id, (r.region && r.region.bbox) || countriesBox(r)]));
  const placeOf = r => places.get(r.id) || null;

  // The window as longitude ranges in [-180, 180] (two when it crosses the antimeridian) and latitudes.
  function windowOf() {
    const b = map.getBounds(), w = b.getWest(), e = b.getEast();
    let ranges;
    if (e - w >= 360) ranges = [[-180, 180]];
    else {
      const k = Math.floor((w + 180) / 360), w0 = w - 360 * k, e0 = e - 360 * k;
      ranges = e0 > 180 ? [[w0, 180], [-180, e0 - 360]] : [[w0, e0]];
    }
    const c = map.getCanvas(), earth = state.globe && 512 * 2 ** map.getZoom() / Math.PI <= Math.min(c.clientWidth, c.clientHeight);
    if (earth) return { ranges: [[-180, 180]], south: -90, north: 90, world: true };   // the whole globe in view: every dataset
    return { ranges, south: b.getSouth(), north: b.getNorth(), world: map.getZoom() < WORLD_ZOOM };
  }
  // 0 outside, 1 meets the window, 2 wholly inside it.
  function relation([w, s, e, n], win) {
    if (s > win.north || n < win.south) return 0;
    const box = w <= e ? [[w, e]] : [[w, 180], [-180, e]];
    if (!box.some(([a, b]) => win.ranges.some(([c, d]) => a <= d && b >= c))) return 0;
    return s >= win.south && n <= win.north && box.every(([a, b]) => win.ranges.some(([c, d]) => a >= c && b <= d)) ? 2 : 1;
  }

  // ---- State <-> hash
  //   #q=volve&k=field,seismic-3d&l=2&t=1990-2000&dated=1&a=anonymous&starter=1&sel=equinor/volve
  //   &pick=opm/norne,sodir/factpages&map=5.00/58.0000/3.0000&o=basin&area=usgs-5243&n=1&p=globe
  // o, area, n and p are E48's: the kind of area drawn, the area clicked, names on, the globe.
  const ACCESS = {
    anonymous: { label: 'Download', alt: 'download: anyone can take the files',
      line: 'Open to anyone: the files download without an account.',
      svg: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>' },
    registration: { label: 'Sign-in', alt: 'sign-in: an account at the publisher is needed',
      line: 'Sign in at the publisher\'s page to get the files.',
      svg: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>' },
    api: { label: 'API', alt: 'API: the publisher serves the data through an API',
      line: 'Through the publisher\'s API.',
      svg: '<path d="M9 4C7 4 6 5 6 7v2c0 1.5-1 2.5-2 3 1 .5 2 1.5 2 3v2c0 2 1 3 3 3"/><path d="M15 4c2 0 3 1 3 3v2c0 1.5 1 2.5 2 3-1 .5-2 1.5-2 3v2c0 2-1 3-3 3"/>' },
    request: { label: 'On request', alt: 'on request: ask the publisher for the files',
      line: 'On request: ask the publisher at its page.',
      svg: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>' },
    purchase: { label: 'Purchase', alt: 'purchase: the publisher sells the files',
      line: 'Sold by the publisher: buy the files at its page.',
      svg: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>' },
  };
  // E55 (point 12): the kinds a dataset holds, in readable names, on the chips, the rows and the opened
  // row; the address and the catalogue keep the slugs. One table; a slug missing here shows as itself.
  const KIND_NAMES = {
    'wellbore-headers': 'Well headers', 'wellbore-logs': 'Well logs', 'wellbore-paths': 'Well paths', tops: 'Formation tops',
    core: 'Core', 'time-depth': 'Time-depth', 'seismic-3d': '3D seismic', 'seismic-2d': '2D seismic', 'seismic-4d': '4D seismic',
    horizons: 'Horizons', surfaces: 'Surfaces', faults: 'Faults', 'reservoir-model': 'Reservoir model', production: 'Production',
    pressure: 'Pressure', geochemistry: 'Geochemistry', reports: 'Reports', 'source-list': 'Lists of datasets',
    'potential-fields': 'Gravity and magnetics', 'velocity-model': 'Velocity model', 'geological-model': 'Geological model',
    'airborne-em': 'Airborne EM', radiometrics: 'Radiometrics', stress: 'Stress' };
  const kindName = k => KIND_NAMES[k] || k;
  // E56 (OSD-D48, OSD-D49): with a kind pressed, the marks take the word of their dataset (GET, above);
  // what no listed dataset offers is drawn faint (KNOWN).
  const KNOWN = 'Known, no matching dataset';
  // With one of these kinds pressed, other datasets' marks of that sort stay, faint (design 3).
  const KNOWN_OF = { wellbore: ['wellbore-headers', 'wellbore-logs', 'wellbore-paths', 'tops', 'core', 'time-depth', 'pressure'],
    'survey-3d': ['seismic-3d', 'seismic-4d'], 'survey-2d': ['seismic-2d'], field: ['production', 'reservoir-model'], block: ['production', 'reservoir-model'] };
  const accessIcon = a => { const x = ACCESS[a] || ACCESS.request;
    return `<span class="acc" data-access="${esc(a)}" tabindex="0" role="img" aria-label="${esc(x.alt)}"><svg viewBox="0 0 24 24" aria-hidden="true">${x.svg}</svg><span class="word" aria-hidden="true">${esc(x.label)}</span></span>`; };
  // E55 (points 10, 11): every how-obtained icon says its words in a tooltip on hover and on keyboard
  // focus, one element over the page so a row's overflow never clips it; on touch the word stands beside it.
  const tip = document.createElement('div'); tip.id = 'acc-tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.append(tip);
  const showTip = el => { const x = ACCESS[el.dataset.access] || ACCESS.request, b = el.getBoundingClientRect();
    tip.textContent = x.alt[0].toUpperCase() + x.alt.slice(1); tip.hidden = false; el.setAttribute('aria-describedby', 'acc-tip');
    const w = tip.offsetWidth, h = tip.offsetHeight, below = b.top - h - 8 < 0;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, b.left + b.width / 2 - w / 2))}px`;
    tip.style.top = `${below ? b.bottom + 8 : b.top - h - 8}px`; };
  const hideTip = el => { tip.hidden = true; if (el) el.removeAttribute('aria-describedby'); };
  document.addEventListener('mouseover', e => { const el = e.target.closest && e.target.closest('.acc'); if (el) showTip(el); });
  document.addEventListener('mouseout', e => { const el = e.target.closest && e.target.closest('.acc'); if (el && !el.contains(e.relatedTarget)) hideTip(el); });
  document.addEventListener('focusin', e => { if (e.target.classList && e.target.classList.contains('acc')) showTip(e.target); });
  document.addEventListener('focusout', e => { if (e.target.classList && e.target.classList.contains('acc')) hideTip(e.target); });
  document.addEventListener('scroll', () => hideTip(), true);

  const state = { q: '', kinds: new Set(), words: new Set(), gone: null, from: null, to: null, dated: false, access: new Set(), starter: false, sel: null, pick: [],
    kind: DEFAULT_KIND, area: null, names: true, dnames: true, wnames: true, globe: false };
  function readHash() {
    const h = pageHash();
    state.q = (h.get('q') || '').trim().toLowerCase();
    state.kinds = new Set((h.get('k') || '').split(',').filter(Boolean));
    // E56: the word chips (g); an old l=L2 (or 2, or higher) presses Download, l=L0 and l=L1 are read past.
    state.words = new Set((h.get('g') || '').split(',').filter(w => GET[w]));
    if (Number((h.get('l') || '').replace(/^L/i, '')) >= 2) state.words.add('download');
    const t = /^(\d{4})?-(\d{4})?$/.exec(h.get('t') || '') || [];
    state.from = t[1] ? Number(t[1]) : null;
    state.to = t[2] ? Number(t[2]) : null;
    state.dated = h.get('dated') === '1';
    state.access = new Set((h.get('a') || '').split(',').filter(a => ACCESS[a]));
    state.starter = anyStarter && h.get('starter') === '1';
    state.sel = byId[h.get('sel')] ? h.get('sel') : null;
    state.gone = unlisted[h.get('sel')] ? h.get('sel') : null;   // an old address naming a dataset no longer listed
    state.pick = [...new Set((h.get('pick') || '').split(',').filter(id => byId[id]))];
    state.kind = kindOf(h.get('o'));
    state.area = state.kind && (areaById[state.kind] || {})[h.get('area')] ? h.get('area') : null;
    // E56 slice 0 (owner, c-wan843): names have no switch; the areas drawn, the datasets and the wells are
    // named where they fit. n=, nd= and nw= of old addresses are read past, without error.
    state.globe = h.get('p') === 'globe';
    const m = (h.get('map') || '').split('/').map(Number);
    return m.length === 3 && m.every(Number.isFinite) ? { zoom: m[0], center: [m[2], m[1]] } : null;
  }
  function writeHash() {
    const h = new URLSearchParams();
    if (state.q) h.set('q', state.q);
    if (state.kinds.size) h.set('k', [...state.kinds].sort().join(','));
    if (state.words.size) h.set('g', [...state.words].sort().join(','));
    if (state.from !== null || state.to !== null) h.set('t', `${state.from ?? ''}-${state.to ?? ''}`);
    if (state.dated) h.set('dated', '1');
    if (state.access.size) h.set('a', [...state.access].sort().join(','));
    if (state.starter) h.set('starter', '1');
    if (state.sel) h.set('sel', state.sel);
    if (state.pick.length) h.set('pick', state.pick.join(','));
    if (state.kind !== DEFAULT_KIND) h.set('o', state.kind || 'none');
    if (state.area) h.set('area', state.area);
    if (state.globe) h.set('p', 'globe');
    if (map && mapReady) {
      const c = map.getCenter();
      h.set('map', `${map.getZoom().toFixed(2)}/${c.lat.toFixed(4)}/${c.lng.toFixed(4)}`);
    }
    const s = [splitHash().ask, h.toString().replace(/%2F/g, '/').replace(/%2C/g, ',')].filter(Boolean).join('&');
    if (s !== location.hash.slice(1)) history.replaceState(null, '', s ? '#' + s : location.pathname + location.search);
  }

  // ---- Filters: the live page's meaning (app.js matches), plus access
  const year = s => s ? Number(String(s).slice(0, 4)) : null;
  const span = r => r.period && (r.period.start || r.period.end)
    ? [year(r.period.start) ?? -Infinity, year(r.period.end) ?? new Date().getUTCFullYear()] : null;
  const yearsLabel = r => { const [a, b] = [year(r.period.start), year(r.period.end)]; return a === b ? String(a) : `${a ?? ''}–${b ?? 'today'}`; };
  // E64: passes(r, true) holds every filter but the kind (the chips' numbers); matches(r) holds them all and
  // stays one argument, since it is handed to filter() (which passes the index).
  function matches(r) { return passes(r, false); }
  function passes(r, anyKind) {
    if (state.words.size && !state.words.has(wordOf(r))) return false;
    const p = span(r);
    if (state.dated && !p) return false;
    if (state.starter && !hasStarter(r)) return false;
    if (p && ((state.to !== null && p[0] > state.to) || (state.from !== null && p[1] < state.from))) return false;
    if (!anyKind && state.kinds.size && !r.kinds.some(k => state.kinds.has(k))) return false;
    if (state.access.size && !state.access.has(r.origin.access)) return false;
    if (state.q) {
      const hay = [r.title, r.publisher.name, r.region && r.region.basin, r.region && r.region.country, r.id, ...r.kinds.map(kindName)].join(' ').toLowerCase();
      if (!hay.includes(state.q)) return false;
    }
    return true;
  }
  // The area clicked (E48): its datasets are the build's ids for it, met with the filters, not the window.
  const inArea = r => !state.area || areaById[state.kind][state.area].ids.includes(r.id);
  // The Filters panel's count: what is set inside it; the bar's chips show their own state.
  const filterCount = () => [state.from !== null || state.to !== null, state.dated,
    state.access.size, state.starter].filter(Boolean).length;

  // ---- The map
  const view = readHash();
  askNow();
  let map = null, mapReady = false, listOn = false;   // E55 slice E: the list is drawn before the map's style is read
  map = new maplibregl.Map({ container: 'map', style: BASEMAP, center: view ? view.center : [6, 56], zoom: view ? view.zoom : 3.3,
    attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0,
    // E50 (R-S7): five zoom levels of tiles kept for zooming back; no refetch of tiles the host's
    // max-age=600 marks expired (the files do not change within a visit); names without the fade.
    maxTileCacheZoomLevels: 5, refreshExpiredTiles: false, fadeDuration: 0 });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  window.osdMap = map; // for the site test and the console; not an API
  map.on('moveend', () => { renderList(); writeHash(); });
  mark('map');
  // E50 (OSD-D40): the browser cache for data/ (site/sw.js), registered after the first idle so it never
  // competes with the first load. site/sw-off.txt, once published, switches it off for every visitor.
  // On the first visit the page is not yet under it: once it is, what the first load read is asked
  // once more (from the browser's HTTP cache, cache: 'force-cache'), and the worker keeps it.
  const warmCache = () => {
    for (const e of performance.getEntriesByType('resource')) if (/\/data\/[^/]+\.(json|txt)$/.test(new URL(e.name).pathname)) fetch(e.name, { cache: 'force-cache' }).catch(() => {});
    for (const r of ranges) { const [u, b] = r.split(' '); fetch(u, { cache: 'force-cache', headers: { range: 'bytes=' + b } }).catch(() => {}); }
    ranges.clear();
  };
  if ('serviceWorker' in navigator) map.once('idle', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(() => cached || (navigator.serviceWorker.controller ? warmCache()
      : navigator.serviceWorker.addEventListener('controllerchange', warmCache, { once: true }))).catch(() => {}));
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

  // The map's own switches (E48): the kind of area and Names bottom left, Flat | Globe bottom right.
  const control = (html, at) => { const el = document.createElement('div'); el.className = 'maplibregl-ctrl osd-ctrl'; el.innerHTML = html;
    map.addControl({ onAdd: () => el, onRemove: () => el.remove() }, at); return el; };
  const seg = (label, items) => `<div class="seg" role="group" aria-label="${label}">${items.map(([v, t]) =>
    `<button type="button" data-v="${v}" aria-pressed="false">${t}</button>`).join('')}</div>`;
  // E55 (point 9): each outline choice with a small picture of what it draws, as a map's layer chooser
  // shows (inline, no request); a second click on the one drawn draws none.
  const THUMB = {
    licence: '<path d="M2 3h12v8H2zM14 3h12v8H14zM26 3h10v8H26zM2 11h12v8H2zM14 11h12v8H14zM26 11h10v8H26zM2 19h12v6H2zM14 19h12v6H14zM26 19h10v6H26z" class="ln"/><path d="M14 11h12v8H14zM26 19h10v6H26z" class="fl"/>',
    basin: '<path d="M5 15c0-7 7-11 15-11s14 3 14 9-5 10-13 10S5 21 5 15z" class="fl"/><path d="M5 15c0-7 7-11 15-11s14 3 14 9-5 10-13 10S5 21 5 15z" class="ln"/><path d="M11 15c2-3 6-5 10-4s7 2 8 4" class="ln th"/>',
    province: '<path d="M2 4l11-1 2 9-13 3zM13 3l12 2-3 8-7-1zM25 5l11 1-1 10-13-3zM2 15l13-3 7 1-2 12H3zM22 13l13 3-1 9H20z" class="ln"/><path d="M13 3l12 2-3 8-7-1z" class="fl"/>' };
  const thumb = k => `<svg class="thumb" viewBox="0 0 38 28" aria-hidden="true">${THUMB[k] || ''}</svg>`;
  // E56 slice 0 (owner, c-wan843): the outline choice alone; the Names switch left the map.
  const kindCtl = OUTLINES.length ? control(seg('Areas drawn', OUTLINES.map(k => [k, `${thumb(k)}<span>${KIND_LABEL[k]}</span>`])), 'bottom-left') : null;
  const projCtl = control(seg('Projection', [['flat', 'Flat'], ['globe', 'Globe']]), 'bottom-right');
  if (kindCtl) kindCtl.querySelectorAll('.seg[aria-label="Areas drawn"] button').forEach(b => b.onclick = () => setKind(b.dataset.v === state.kind ? null : b.dataset.v));
  projCtl.querySelectorAll('button').forEach(b => b.onclick = () => setGlobe(b.dataset.v === 'globe'));
  // E53: the opened credits (bottom right) wrap before they reach the switch of the kind of area (bottom left).
  // E55 F: where that leaves the credits too narrow (an 850 px window), they open above the switch instead, at full width.
  if (kindCtl && 'ResizeObserver' in window) { const mc = map.getContainer(), left = kindCtl.parentNode, ro = new ResizeObserver(() => {
    mc.style.setProperty('--left-w', left.offsetWidth + 'px'); mc.style.setProperty('--left-h', left.offsetHeight + 'px');
    mc.classList.toggle('credits-lift', mc.offsetWidth - left.offsetWidth - 12 < 420); }); ro.observe(left); ro.observe(mc); }
  function syncMapControls() {
    if (kindCtl) kindCtl.querySelectorAll('.seg[aria-label="Areas drawn"] button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === state.kind)));
    projCtl.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === 'globe') === state.globe)));
    for (const b of document.querySelectorAll('#list .blk')) b.hidden = state.kind !== 'licence';
  }
  syncMapControls();

  // Box-only records (no shapes of their own), E64 design 3 under its stop rule (inbox note 8): the catalogue
  // cannot tell a single place from a region, so two marks: a national register is its box, dashed; the rest a
  // ring at the box's middle, with the number of things inside where the catalogue counts them. Names beside.
  const markOf = r => drawn.has(r.id) ? 'shape' : !(r.region && r.region.bbox) ? null : r.region.national ? 'box' : 'ring';
  let boxIds, boxes, regions;
  const boxesOf = () => {
    boxIds = records.filter(r => markOf(r) === 'box' || markOf(r) === 'ring').map(r => r.id);
    const at = id => { const [w, s, e, n] = byId[id].region.bbox; return [w, s, e + (w > e ? 360 : 0), n]; };
    boxes = { type: 'FeatureCollection', features: boxIds.map((id, i) => { const [w, s, e, n] = at(id), r = byId[id];
      return { type: 'Feature', id: i, properties: { record_id: id, name: r.title, mark: markOf(r), ...(r.inside && r.inside.total ? { n: r.inside.total } : {}) },
        geometry: { type: 'Point', coordinates: [((w + e) / 2 + 180) % 360 - 180, (s + n) / 2] } };
    }) };
    regions = { type: 'FeatureCollection', features: boxIds.map((id, i) => { const [w, s, e, n] = at(id);
      return markOf(byId[id]) === 'box' && { type: 'Feature', id: i, properties: { record_id: id }, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } }; }).filter(Boolean) };
  };
  boxesOf();

  // Wells below CLUSTER_BELOW_ZOOM: the build's grids (E36; rows [cx, cy, record index, exact, approx,
  // lon, lat]); on the GeoJSON path without them, the page counts its own points the same way.
  const gridCells = z => 2 ** (z + 3);
  function cellOf([lon, lat], n) {
    const y = Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI / 180;
    const cl = v => Math.min(n - 1, Math.max(0, Math.floor(v * n)));
    return [cl((lon + 180) / 360), cl((1 - Math.log(Math.tan(y) + 1 / Math.cos(y)) / Math.PI) / 2)];
  }
  let wellPoints = outlines ? outlines.features.filter(f => f.properties.kind === 'wellbore' && f.geometry.type === 'Point') : [];
  function countWells(z) {
    const n = gridCells(z), ri = new Map(), cells = new Map();
    for (const f of wellPoints) {
      const id = f.properties.record_id, [cx, cy] = cellOf(f.geometry.coordinates, n);
      if (!ri.has(id)) ri.set(id, ri.size);
      const k = `${cx}/${cy}/${ri.get(id)}`;
      const c = cells.get(k) || cells.set(k, [cx, cy, ri.get(id), 0, 0, 0, 0]).get(k);
      c[f.properties.approximate ? 4 : 3]++; c[5] += f.geometry.coordinates[0]; c[6] += f.geometry.coordinates[1];
    }
    return { records: [...ri.keys()], rows: [...cells.values()].map(c => (c[5] /= c[3] + c[4], c[6] /= c[3] + c[4], c)) };
  }
  const grids = {};
  const gridAt = z => grids[z] = grids[z] || (has(`wells-z${z}.json`)
    ? fetch(`data/wells-z${z}.json`).then(r => r.ok ? r.json() : { records: [], rows: [] }).catch(() => ({ records: [], rows: [] }))
    : Promise.resolve(countWells(z)));
  const abbrev = n => n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n);
  let wellRecords = [], wellBy = [];   // wells feature id -> the record ids it counts (row highlight); -> {id: wells} (its card)
  // E56: a cell's wells are counted apart for each look (the word of their dataset, or known), so a
  // cluster has one look; with no kind pressed every match has the one look 'all', as before.
  function clusters(g, lookOf) {
    const cells = new Map();
    for (const [cx, cy, ri, exact, approx, lon, lat] of g.rows) {
      const id = g.records[ri], look = lookOf(id), k = look ? exact + approx : 0;
      if (!k) continue;
      const key = `${cx}/${cy}/${look}`;
      const c = cells.get(key) || cells.set(key, { n: 0, lon: 0, lat: 0, ids: new Set(), by: {}, look }).get(key);
      c.n += k; c.lon += lon * k; c.lat += lat * k; c.ids.add(id); c.by[id] = (c.by[id] || 0) + k;
    }
    wellRecords = [...cells.values()].map(c => c.look === 'known' ? new Set() : c.ids); wellBy = [...cells.values()].map(c => c.by);
    return [...cells.values()].map((c, i) => ({ type: 'Feature', id: i, geometry: { type: 'Point', coordinates: [c.lon / c.n, c.lat / c.n] },
      properties: c.n > 1 ? { point_count: c.n, point_count_abbreviated: abbrev(c.n), look: c.look } : { record_id: [...c.ids][0], kind: 'wellbore', look: c.look } }));
  }
  let wellsShown = null, wellFeats = [];
  const lookOf = id => marks.look[id] || (marks.known.wellbore && marks.known.ids.has(id) ? 'known' : null);
  async function drawWells(force) {
    const z = Math.floor(map.getZoom()), want = z < CLUSTER_BELOW_ZOOM ? Math.max(0, z) : 'single';
    if (want === wellsShown && !force) return;
    wellsShown = want;
    let features;
    if (want !== 'single') features = clusters(await gridAt(want), lookOf);
    else {
      features = pmtilesMode ? [] : wellPoints.filter(f => lookOf(f.properties.record_id))
        .map((f, i) => ({ ...f, id: i, properties: { ...f.properties, look: lookOf(f.properties.record_id) } }));
      wellRecords = features.map(f => new Set(f.properties.look === 'known' ? [] : [f.properties.record_id]));
    }
    if (wellsShown === want && map.getSource('wells')) { wellFeats = features; map.getSource('wells').setData({ type: 'FeatureCollection', features }); highlight(lit.id); }
  }

  const HL = ['boolean', ['feature-state', 'hl'], false];
  const IS_RING = ['==', ['get', 'mark'], 'ring'];
  const NIGHT = '#101824';
  const SURVEY = ['in', ['get', 'kind'], ['literal', ['survey-3d', 'survey-2d']]];
  const FIELD = ['in', ['get', 'kind'], ['literal', ['field', 'block']]];
  const DERIVED = ['!', ['get', 'approximate']];
  const PLACEHOLDER = ['==', ['get', 'approximate'], true];
  const WELL = ['all', ['==', ['get', 'kind'], 'wellbore'], ['==', ['geometry-type'], 'Point']];
  const LAYER_BASE = {
    'fields-fill': FIELD, 'fields-line': ['all', FIELD, DERIVED], 'fields-dash': ['all', FIELD, PLACEHOLDER],
    'surveys-fill': SURVEY, 'surveys-line': ['all', SURVEY, DERIVED], 'surveys-dash': ['all', SURVEY, PLACEHOLDER],
    ...(pmtilesMode ? { 'wells-tiles': WELL } : {}),
  };
  // Label layers (E55) take the same filters where the base map has glyphs to draw them.
  const LABEL_BASE = { 'outlines-name': ['all', ['in', ['get', 'kind'], ['literal', ['survey-3d', 'survey-2d', 'field', 'block']]], ['==', ['geometry-type'], 'Polygon']],
    ...(pmtilesMode ? { 'wells-tiles-name': WELL } : {}) };
  const CLICKABLE = ['surveys-fill', 'fields-fill', 'wells', 'boxes', 'regions-hit', ...(pmtilesMode ? ['wells-tiles'] : [])];

  // ---- E56: with a kind pressed, the marks say whether the data can be got
  // Each mark takes its dataset's word's look, by shape as well as colour; known marks small, grey, faint.
  const LOOK_INK = { download: '#2f9e63', publisher: '#c2861b', step: '#2c6bd6', buy: '#8a3ffc', known: '#8a94a3' };
  const LOOKS = ['download', 'publisher', 'step', 'buy'];
  const NONE = ['in', ['get', 'record_id'], ['literal', []]];
  const IS_KNOWN = ['==', ['get', 'look'], 'known'], NOT_KNOWN = ['!=', ['get', 'look'], 'known'];
  const KNOWN_DOT = { 'circle-color': LOOK_INK.known, 'circle-opacity': 0.5, 'circle-radius': 2.5, 'circle-stroke-width': 0 };
  const KNOWN_LAYERS = ['known-line', 'known-wells', 'known-wells-tiles'];
  const by = (L, vals, other) => ['match', L, ...Object.entries(vals).flat(), other];
  const dot = (L, r) => ({ 'circle-color': by(L, { download: LOOK_INK.download, step: '#ffffff', buy: LOOK_INK.buy, publisher: LOOK_INK.publisher }, LOOK_INK.known),
    'circle-opacity': by(L, { publisher: 0.6 }, 1),
    'circle-radius': ['case', HL, r + 1, by(L, { buy: r + 1.2, publisher: r - 1 }, r)],
    'circle-stroke-color': ['case', HL, NIGHT, by(L, { step: LOOK_INK.step, buy: NIGHT }, '#ffffff')],
    'circle-stroke-width': ['case', HL, 1.5, by(L, { download: 1, step: 2.5, buy: 2 }, 0)] });
  // Outlines step back below zoom 7 as before (dense grids would hide the rest) and keep their look.
  const byZoom = (lo, hi) => ['interpolate', ['linear'], ['zoom'], 4, lo, 7, hi];
  const fillOf = (L, f) => ['case', HL, 0.45, by(L, { download: 0.07 * f, buy: 0.28 * f, publisher: 0.04 * f }, 0)];
  const fill = L => ({ 'fill-color': by(L, LOOK_INK, LOOK_INK.known), 'fill-opacity': byZoom(fillOf(L, 0.5), fillOf(L, 1)) });
  const edge = (L, lit = 2.5) => ({ 'line-color': ['case', HL, NIGHT, by(L, LOOK_INK, LOOK_INK.known)],
    'line-width': ['case', HL, lit, by(L, { download: 1.4, step: 2.4, buy: 1.4 }, 0.9)],
    'line-opacity': byZoom(['case', HL, 1, by(L, { publisher: 0.55 }, 0.7)], ['case', HL, 1, by(L, { publisher: 0.75 }, 0.95)]) });
  const LOOK_PAINT = {
    wells: L => dot(L, 4), 'wells-tiles': L => dot(L, 4), boxes: L => dot(L, 5.5), regions: edge,
    'wells-cluster': L => ({ 'circle-color': dot(L, 0)['circle-color'], 'circle-opacity': by(L, { publisher: 0.55, step: 0.92 }, 0.85),
      'circle-stroke-color': ['case', HL, NIGHT, by(L, { step: LOOK_INK.step, buy: NIGHT }, '#ffffff')],
      'circle-stroke-width': ['case', HL, 3, by(L, { step: 3, buy: 2.5, publisher: 0 }, 1)] }),
    'wells-count': L => ({ 'text-color': by(L, { step: '#1b4f9c', publisher: '#4d3307' }, '#ffffff') }),
    'fields-fill': fill, 'surveys-fill': fill, 'fields-line': edge, 'fields-dash': edge, 'surveys-line': L => edge(L, 1.5), 'surveys-dash': L => edge(L, 1.5) };   // E56 slice 0: lit surveys 1.5, other lines 2.5
  // marks: the look of each matching dataset (its word with a kind pressed, else 'all') and what is known.
  let marks = { on: false, look: {}, known: { ids: new Set(), wellbore: false, outlines: [] } };
  const today = {};   // a layer's paint of before, read the first time it takes the looks
  function restyle() {
    const ofId = ['match', ['get', 'record_id'], ...LOOKS.flatMap(w => { const ids = Object.keys(marks.look).filter(id => marks.look[id] === w);
      return ids.length ? [ids, w] : []; }), 'none'];
    for (const [l, paint] of Object.entries(LOOK_PAINT)) {
      if (!map.getLayer(l)) continue;
      const L = map.getLayer(l).source === 'wells' ? ['get', 'look'] : ofId.length > 3 ? ofId : 'none';
      const want = paint(L);
      if (!today[l]) today[l] = Object.fromEntries(Object.keys(want).map(p => [p, map.getPaintProperty(l, p)]));
      if (!marks.on && !today[l].on) continue;
      for (const [p, v] of Object.entries(marks.on ? want : today[l])) if (p !== 'on') map.setPaintProperty(l, p, v);
      today[l].on = marks.on;
    }
    const k = marks.known, ids = ['in', ['get', 'record_id'], ['literal', [...k.ids]]];
    if (map.getLayer('known-line')) map.setFilter('known-line', k.outlines.length ? ['all', ['in', ['get', 'kind'], ['literal', k.outlines]], ids] : NONE);
    if (map.getLayer('known-wells-tiles')) map.setFilter('known-wells-tiles', k.wellbore ? ['all', WELL, ids] : NONE);
  }

  // E64: one strip: what is in the view with its mark (wells, rings and national boxes counted from what the page
  // holds; surveys and fields named, answer 8), then with a kind pressed the looks (E56). It folds.
  const stripEl = document.createElement('div'); stripEl.id = 'strip'; stripEl.className = 'maplibregl-ctrl osd-strip';
  stripEl.setAttribute('role', 'note'); stripEl.setAttribute('aria-label', 'What the marks say');
  const countsEl = stripEl.appendChild(document.createElement('div')); countsEl.className = 'part counts';
  const keyEl = stripEl.appendChild(document.createElement('div')); keyEl.className = 'part looks'; keyEl.hidden = true;
  const foldEl = stripEl.appendChild(document.createElement('button')); foldEl.type = 'button'; foldEl.className = 'fold';
  const store = (k, v) => { try { return v === undefined ? sessionStorage.getItem(k) : sessionStorage.setItem(k, v); } catch { return null; } };
  const fold = f => { stripEl.classList.toggle('folded', f); foldEl.textContent = f ? 'In view' : 'Fold';
    foldEl.setAttribute('aria-expanded', String(!f)); store('osd-strip', f ? 'folded' : 'open'); };
  fold(store('osd-strip') === 'folded'); foldEl.onclick = () => fold(!stripEl.classList.contains('folded'));
  const sw = m => `<i class="sw" data-m="${m}"></i>`;
  const OUTLINED = [['s3', '3D surveys', KNOWN_OF['survey-3d']], ['s2', '2D surveys', KNOWN_OF['survey-2d']], ['field', 'fields and blocks', KNOWN_OF.field]];
  async function wellsIn(b) {   // [count, by cell?]: the circles drawn, or the finest grid where the tiles draw each well
    if (wellsShown !== 'single' || !pmtilesMode) return [wellFeats.reduce((n, f) => n + (f.properties.look !== 'known' && b.contains(f.geometry.coordinates) ? f.properties.point_count || 1 : 0), 0), false];
    const g = await gridAt(CLUSTER_BELOW_ZOOM - 1).catch(() => null); let n = 0;
    for (const [, , ri, e, a, lon, lat] of g ? g.rows : []) { const l = lookOf(g.records[ri]); if (l && l !== 'known' && b.contains([lon, lat])) n += e + a; }
    return [n, true];
  }
  let countsShown = '', counting = 0;
  async function updateCounts() {
    if (!mapReady) return;
    const b = map.getBounds(), me = ++counting, [w, about] = await wellsIn(b);
    if (me !== counting) return;
    const on = f => marks.look[f.properties.record_id], ring = boxes.features.filter(f => on(f) && f.properties.mark === 'ring' && b.contains(f.geometry.coordinates)).length;
    const box = regions.features.filter(f => { const [[w, s], , [e, n]] = f.geometry.coordinates[0]; return on(f) && w < b.getEast() && e > b.getWest() && s < b.getNorth() && n > b.getSouth(); }).length;
    const n = (x, one, many) => `${about && one === 'well' ? 'about ' : ''}${x.toLocaleString('en')} ${x === 1 ? one : many}`;
    const items = [w && ['wells', n(w, 'well', 'wells'), w], ring && ['ring', n(ring, 'dataset with no shapes', 'datasets with no shapes'), ring], box && ['box', n(box, 'national register by its box', 'national registers by their box'), box],
      ...OUTLINED.filter(([, , ks]) => shown.ids.some(id => byId[id].kinds.some(k => ks.includes(k)))).map(([m, t]) => [m, t, ''])].filter(Boolean);
    const html = items.length ? `<ul>${items.map(([m, t, x]) => `<li data-thing="${m}" data-n="${x}">${sw(m)}${esc(t)}</li>`).join('')}</ul>` : '<p class="limit">Nothing drawn here</p>';
    if (html !== countsShown) countsEl.innerHTML = countsShown = html;
  }
  map.addControl({ onAdd: () => stripEl, onRemove: () => stripEl.remove() }, 'top-left');
  const KEY_LAYERS = [...Object.keys(LOOK_PAINT).filter(l => l !== 'wells-count'), ...KNOWN_LAYERS];
  let keyShown = '';
  function updateKey() {
    const seen = new Set();
    if (marks.on && mapReady) for (const f of map.queryRenderedFeatures({ layers: KEY_LAYERS.filter(l => map.getLayer(l)) })) {
      const l = f.layer.id;
      seen.add(KNOWN_LAYERS.includes(l) ? 'known' : f.properties.look || marks.look[f.properties.record_id]);
    }
    const looks = [...LOOKS, 'known'].filter(w => seen.has(w)), sig = marks.on ? looks.join() + '|' : '';
    stripEl.style.maxWidth = `${Math.min(520, map.getContainer().clientWidth - 64)}px`;   // clear of the zoom buttons at any width
    if (sig === keyShown) return;
    keyShown = sig; keyEl.hidden = !marks.on;
    keyEl.innerHTML = marks.on ? `<ul>${looks.map(w => `<li data-look="${w}">${sw(w)}${esc(GET[w] || KNOWN)}</li>`).join('')}</ul>
      <p class="limit">by dataset, not by well</p>` : '';
  }

  // E50: our sources and layers go in as soon as the base map's style is read ('style.load'), not
  // at 'load', which waits for every base map tile, sprite and font: our tiles load beside them.
  // The outlines' source and layers: at once from the GeoJSON; with tiles when their header has come,
  // placed under the wells and the dots as they would have been (E55 slice E).
  function addOutlines(t, late) {
    if (t) protocol.add(t);
    const src = pmtilesMode ? { source: 'outlines', 'source-layer': 'outlines' } : { source: 'outlines' };
    const first = (...ids) => ids.find(id => map.getLayer(id));
    map.addSource('outlines', pmtilesMode
      ? { type: 'vector', url: 'pmtiles://' + t.source.getKey(), promoteId: { outlines: 'feature_id' } }
      : { type: 'geojson', data: outlines, promoteId: 'feature_id' });
    // E56 slice 0 (owner, c-9y3bqe): a lit shape is thinner, its colour and fill carry it: 2.5 for fields, 1.5 for surveys.
    const line = (color, dash) => ({ 'line-color': ['case', HL, NIGHT, color], 'line-width': ['case', HL, 2.5, 2], ...(dash ? { 'line-dasharray': [2, 2] } : {}) });
    // Survey outlines step back below zoom 7 (a neutral ink, faint; dense grids would hide the areas)
    // and take their orange where one survey can be read; a lit one is night blue at every zoom.
    const SURVEY_INK = '#7b8592', SURVEY_ORANGE = '#d98a1c';
    const surveyLine = dash => ({ 'line-color': ['step', ['zoom'], ['case', HL, NIGHT, SURVEY_INK], 7, ['case', HL, NIGHT, SURVEY_ORANGE]],
      'line-width': ['case', HL, 1.5, 0.8], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, ['case', HL, 1, 0.3], 7, ['case', HL, 1, 0.75]],
      ...(dash ? { 'line-dasharray': [2, 2] } : {}) });
    const under = first('known-wells', 'wells-cluster');
    // E56: outlines known but offered by no matching dataset, faint, under the others; never clickable.
    map.addLayer({ id: 'known-line', type: 'line', ...src, filter: NONE, paint: { 'line-color': LOOK_INK.known, 'line-width': 0.8, 'line-opacity': 0.6 } }, under);
    map.addLayer({ id: 'fields-fill', type: 'fill', ...src, filter: LAYER_BASE['fields-fill'], paint: { 'fill-color': '#e5484d', 'fill-opacity': ['case', HL, 0.4, 0.18] } }, under);
    map.addLayer({ id: 'fields-line', type: 'line', ...src, filter: LAYER_BASE['fields-line'], paint: line('#e5484d') }, under);
    map.addLayer({ id: 'fields-dash', type: 'line', ...src, filter: LAYER_BASE['fields-dash'], paint: line('#e5484d', true) }, under);
    map.addLayer({ id: 'surveys-fill', type: 'fill', ...src, filter: LAYER_BASE['surveys-fill'], paint: { 'fill-color': '#f2a93b', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 4, ['case', HL, 0.45, 0], 7, ['case', HL, 0.45, 0.06]] } }, under);
    map.addLayer({ id: 'surveys-line', type: 'line', ...src, filter: LAYER_BASE['surveys-line'], paint: surveyLine(false) }, under);
    map.addLayer({ id: 'surveys-dash', type: 'line', ...src, filter: LAYER_BASE['surveys-dash'], paint: surveyLine(true) }, under);
    if (!t && !late) return;   // the GeoJSON path at the start: the rest is added in order below
    if (t) map.addLayer({ id: 'known-wells-tiles', type: 'circle', ...src, filter: NONE, minzoom: CLUSTER_BELOW_ZOOM, paint: KNOWN_DOT }, first('boxes'));
    if (t) map.addLayer({ id: 'wells-tiles', type: 'circle', ...src, filter: WELL, minzoom: CLUSTER_BELOW_ZOOM, paint: WELL_PAINT }, first('boxes'));
    if (map.getStyle().glyphs) {
      map.addLayer({ id: 'outlines-name', type: 'symbol', ...src, minzoom: 8, filter: LABEL_BASE['outlines-name'], layout: OUTLINE_NAME(), paint: OUTLINE_TEXT }, first('wells-name', 'areas-name'));
      if (t) map.addLayer({ id: 'wells-tiles-name', type: 'symbol', ...src, minzoom: 10, filter: LABEL_BASE['wells-tiles-name'], layout: WELL_NAME(), paint: WELL_TEXT }, first('areas-name'));
    }
    applyFilters();
    if (lit.id) highlight(lit.id);
  }
  const WELL_PAINT = { 'circle-color': '#2f9e63', 'circle-radius': ['case', HL, 5, 4], 'circle-stroke-color': ['case', HL, NIGHT, '#ffffff'], 'circle-stroke-width': ['case', HL, 1.5, 1] };
  const OUTLINE_NAME = () => ({ 'text-field': ['get', 'name'], 'text-size': 11, 'text-font': ['Noto Sans Regular'], 'text-max-width': 10, 'text-padding': 4,
    visibility: state.dnames ? 'visible' : 'none' });
  const OUTLINE_TEXT = { 'text-color': '#7a4a0c', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 };
  const WELL_NAME = () => ({ 'text-field': ['get', 'name'], 'text-size': 10, 'text-font': ['Noto Sans Regular'], 'text-anchor': 'left', 'text-offset': [0.7, 0],
    'text-optional': true, 'text-padding': 3, visibility: state.wnames ? 'visible' : 'none' });
  const WELL_TEXT = { 'text-color': '#1f6d43', 'text-halo-color': '#ffffff', 'text-halo-width': 1.3 };

  let styled;
  const styleP = new Promise(ok => { styled = ok; });
  map.once('style.load', () => {
    mark('style');
    if (!pmtilesMode) addOutlines(null);
    map.addSource('wells', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addSource('boxes', { type: 'geojson', data: boxes });
    map.addSource('regions', { type: 'geojson', data: regions });
    const glyphs = !!map.getStyle().glyphs;
    // E56: known wells (no matching dataset offers them) in a layer of their own, under the others, never clickable.
    map.addLayer({ id: 'known-wells', type: 'circle', source: 'wells', filter: IS_KNOWN, paint: { ...KNOWN_DOT,
      'circle-radius': ['case', ['has', 'point_count'], ['step', ['get', 'point_count'], 5, 50, 7, 500, 9, 5000, 11], KNOWN_DOT['circle-radius']],
      'circle-opacity': ['case', ['has', 'point_count'], 0.4, 0.5], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': ['case', ['has', 'point_count'], 1, 0], 'circle-stroke-opacity': 0.6 },
      ...(pmtilesMode ? { maxzoom: CLUSTER_BELOW_ZOOM } : {}) });
    map.addLayer({ id: 'wells-cluster', type: 'circle', source: 'wells', filter: ['all', ['has', 'point_count'], NOT_KNOWN], maxzoom: CLUSTER_BELOW_ZOOM,
      paint: { 'circle-color': '#2f9e63', 'circle-opacity': 0.85, 'circle-stroke-color': ['case', HL, NIGHT, '#ffffff'], 'circle-stroke-width': ['case', HL, 3, 1],
        'circle-radius': ['step', ['get', 'point_count'], 10, 50, 14, 500, 19, 5000, 25] } });
    if (glyphs) map.addLayer({ id: 'wells-count', type: 'symbol', source: 'wells', filter: ['all', ['has', 'point_count'], NOT_KNOWN], maxzoom: CLUSTER_BELOW_ZOOM,
      layout: { 'text-field': ['step', ['get', 'point_count'], ['get', 'point_count_abbreviated'], 500, ['concat', ['get', 'point_count_abbreviated'], '\nwells']],
        'text-size': 11, 'text-line-height': 1.05, 'text-font': ['Noto Sans Regular'] },
      paint: { 'text-color': '#ffffff' } });
    map.addLayer({ id: 'wells', type: 'circle', source: 'wells', filter: ['all', ['!', ['has', 'point_count']], NOT_KNOWN], paint: WELL_PAINT,
      ...(pmtilesMode ? { maxzoom: CLUSTER_BELOW_ZOOM } : {}) }); // from it the tiles draw the wells
    map.addLayer({ id: 'regions', type: 'line', source: 'regions', paint: { 'line-color': NIGHT, 'line-width': ['case', HL, 2.5, 1.2], 'line-opacity': ['case', HL, 1, 0.6], 'line-dasharray': [3, 2.5] } });
    map.addLayer({ id: 'regions-hit', type: 'line', source: 'regions', paint: { 'line-color': NIGHT, 'line-width': 10, 'line-opacity': 0.01 } });
    map.addLayer({ id: 'boxes', type: 'circle', source: 'boxes', filter: IS_RING,
      paint: { 'circle-color': '#ffffff', 'circle-radius': ['case', ['has', 'n'], 11, HL, 7, 5.5], 'circle-stroke-color': NIGHT, 'circle-stroke-width': ['case', HL, 3.5, 2.5] } });
    if (glyphs) map.addLayer({ id: 'boxes-n', type: 'symbol', source: 'boxes', filter: ['all', IS_RING, ['has', 'n']],
      layout: { 'text-field': ['to-string', ['get', 'n']], 'text-size': 10.5, 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true }, paint: { 'text-color': NIGHT } });
    if (glyphs) map.addLayer({ id: 'boxes-name', type: 'symbol', source: 'boxes',
      layout: { 'text-field': ['get', 'name'], 'text-size': 10.5, 'text-font': ['Noto Sans Regular'], 'text-anchor': 'left', 'text-offset': [1.1, 0],
        'text-optional': true, 'text-max-width': 12, 'text-padding': 6, visibility: state.dnames ? 'visible' : 'none' },
      paint: { 'text-color': '#3d4756', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 } });
    // E55 (point 8): an outlined dataset's parts by their names (a survey, a field) where one can be read;
    // wells by their names where single wells are drawn.
    // (with tiles, the outlines' names and the tiles' wells come with their header: addOutlines)
    if (glyphs && !pmtilesMode) map.addLayer({ id: 'outlines-name', type: 'symbol', source: 'outlines', minzoom: 8, filter: LABEL_BASE['outlines-name'],
      layout: OUTLINE_NAME(), paint: OUTLINE_TEXT });
    if (glyphs) map.addLayer({ id: 'wells-name', type: 'symbol', source: 'wells', minzoom: 10, filter: ['all', ['!', ['has', 'point_count']], NOT_KNOWN], layout: WELL_NAME(), paint: WELL_TEXT });

    if (KINDS.length) {
      map.addSource('area-labels', { type: 'geojson', data: labelsOf(state.kind) });
      if (glyphs) map.addLayer({ id: 'areas-name', type: 'symbol', source: 'area-labels',
        layout: { 'text-field': ['get', 'name'], 'text-size': 13, 'text-font': ['Noto Sans Bold'], 'text-max-width': 9,
          'text-padding': 1, visibility: state.names && state.kind ? 'visible' : 'none' },
        paint: { 'text-color': AREA_TEXT, 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 } });
      drawKind(state.kind);
      // A dataset feature under the pointer wins; otherwise the area is the filter (a second click clears it).
      map.on('click', 'areas-fill', e => {
        if (map.queryRenderedFeatures(e.point, { layers: [...CLICKABLE, 'wells-cluster', ...KNOWN_LAYERS].filter(l => map.getLayer(l)) }).length) return;
        if (e.features[0].source !== areaSource(state.kind)) return;   // the kind chosen is not drawn yet
        const id = e.features[0].properties.area_id;
        setArea(id === state.area ? null : id, true);
      });
    }
    for (const l of CLICKABLE) map.on('click', l, e => { if (l === 'wells' || map.queryRenderedFeatures(e.point, { layers: l === 'regions-hit' ? ['wells-cluster', 'boxes'] : ['wells-cluster'] }).length) return;
      openRow(e.features[0].properties.record_id); shapeCard(e.features[0], e.lngLat); });   // a circle's card wins (E64), a ring over a box's edge
    map.on('click', 'wells-cluster', e => wellCard(e.features[0]));
    for (const l of [...CLICKABLE, 'wells-cluster', ...(KINDS.length ? ['areas-fill'] : [])]) {
      map.on('mouseenter', l, () => map.getCanvas().style.cursor = 'pointer');
      map.on('mouseleave', l, () => map.getCanvas().style.cursor = '');
    }
    map.on('zoom', () => drawWells());
    map.on('idle', () => { updateCounts(); updateKey(); });   // the strip once the view has settled, never during a move
    // Tiles that arrive after the highlight get it too (debounced: sourcedata fires per tile).
    let again = 0;
    map.on('sourcedata', e => { if (e.sourceId === 'outlines' && e.tile && lit.id) { clearTimeout(again); again = setTimeout(() => highlight(lit.id), 120); } });
    if (state.globe) map.setProjection({ type: 'globe' });
    // The credits start folded under their (i) at every width (E55 F; a phone only before), so the map and its
    // switches stay in view, and stay folded when a source's credits arrive later (the licences' are long and
    // drawn at the start), until the visitor opens them with the (i).
    for (const at of document.querySelectorAll('.maplibregl-ctrl-attrib')) {
      let asked = false;
      const fold = () => { if (!asked && at.classList.contains('maplibregl-compact-show')) at.classList.remove('maplibregl-compact-show'); };
      at.addEventListener('click', e => { if (e.target.closest('.maplibregl-ctrl-attrib-button')) asked = true; }, true);
      fold(); new MutationObserver(fold).observe(at, { attributes: true, attributeFilter: ['class'] });
    }
    mapReady = true; mapIs(map);
    applyFilters();
    if (state.area) { selectArea(); if (!view) fitArea(); }
    if (state.sel) highlight(state.sel);
    if (state.sel && !view) fitTo(state.sel);
    styled();
  });
  // E55 slice E: the tiles' outlines, and the area tiles, join the map when their headers have come.
  // An archive that refuses byte ranges, past the worker too, gives way to the GeoJSON as before (E15).
  if (pmtilesMode) Promise.all([tilesP, styleP]).then(async ([t]) => {
    if (t) { addOutlines(t); drawn = new Set(await drawnOf(t)); boxesOf(); setBoxes(); applyFilters(); if (lit.id) highlight(lit.id); return; }
    if (!has('outlines.geojson')) return;
    outlines = await fetch('data/outlines.geojson').then(r => r.json()).catch(() => null);
    if (!outlines) return;
    pmtilesMode = false;
    wellPoints = outlines.features.filter(f => f.properties.kind === 'wellbore' && f.geometry.type === 'Point');
    drawn = new Set(outlines.features.map(f => f.properties.record_id)); boxesOf(); setBoxes();
    map.setLayerZoomRange('wells', 0, 24); map.setLayerZoomRange('known-wells', 0, 24);
    addOutlines(null, true);
  });
  if (!areasCame) areaTilesP.then(t => { areaTiles = t; if (t) protocol.add(t); return styleP; })
    .then(() => { areasCame = true; if (state.kind) { drawKind(state.kind); selectArea(); } });

  // ---- Areas on the map (E48): one kind at a time; its source added the first time it is chosen and
  // kept, its two layers the only area layers in the style; the same lilac for every area (R-S2).
  const AREA = '#34465f', AREA_TEXT = '#1d2838';   // one neutral slate for every area (R-S2)
  const SEL = ['boolean', ['feature-state', 'sel'], false];
  const labelsOf = k => ({ type: 'FeatureCollection', features: areasOf(k).map(a => ({ type: 'Feature',
    properties: { area_id: a.area_id, name: a.name }, geometry: { type: 'Point', coordinates: a.label } })) });
  const areaSource = k => `areas-${k}`;
  const areaTarget = (k, id) => ({ source: areaSource(k), ...(areaTiles ? { sourceLayer: `areas_${k}` } : {}), id });
  function drawKind(k) {
    for (const l of ['areas-fill', 'areas-line']) if (map.getLayer(l)) map.removeLayer(l);
    if (!k) { map.getSource('area-labels').setData({ type: 'FeatureCollection', features: [] }); baseNames(); return; }
    map.getSource('area-labels').setData(labelsOf(k));
    if (!areasCame) { baseNames(); return; }   // E55 slice E: the area tiles' header has not come; drawn when it does
    if (!map.getSource(areaSource(k))) map.addSource(areaSource(k), areaTiles
      ? { type: 'vector', url: 'pmtiles://' + areaTiles.source.getKey(), promoteId: { [`areas_${k}`]: 'area_id' }, attribution: creditOf(k) }
      : { type: 'geojson', data: base + `data/areas-${k}.geojson`, promoteId: 'area_id', attribution: creditOf(k) });
    const src = { source: areaSource(k), ...(areaTiles ? { 'source-layer': `areas_${k}` } : {}) };
    const below = ['fields-fill', 'known-line', 'known-wells', 'wells-cluster'].find(l => map.getLayer(l));   // E56: under the known marks too
    map.addLayer({ id: 'areas-fill', type: 'fill', ...src, paint: { 'fill-color': AREA, 'fill-opacity': ['case', SEL, 0.3, 0.14] } }, below);
    map.addLayer({ id: 'areas-line', type: 'line', ...src, paint: { 'line-color': AREA, 'line-opacity': 0.85, 'line-width': ['case', SEL, 2.5, 1.4] } }, below);
    map.getSource('area-labels').setData(labelsOf(k));
    if (map.getLayer('areas-name')) map.setLayerZoomRange('areas-name', k === 'licence' ? 6 : 0, 24);   // licences' names where they fit
    baseNames();
  }
  function selectArea() {
    for (const k of KINDS) if (map.getSource(areaSource(k))) map.removeFeatureState({ source: areaSource(k), ...(areaTiles ? { sourceLayer: `areas_${k}` } : {}) });
    if (state.area && state.kind && map.getSource(areaSource(state.kind))) map.setFeatureState(areaTarget(state.kind, state.area), { sel: true });
  }
  function fitArea() {
    const b = areaById[state.kind][state.area].bbox;
    map.fitBounds(b[0] <= b[2] ? [[b[0], b[1]], [b[2], b[3]]] : [[b[0], b[1]], [b[2] + 360, b[3]]], { padding: 40, maxZoom: 9 });
  }
  function setArea(id, ease) {
    state.area = id;
    if (mapReady) { selectArea(); if (id && ease) fitArea(); }
    applyFilters();
  }
  // The switch answers at once; a kind not read yet is drawn when its index arrives (unless another was chosen).
  async function setKind(k) {
    if (k === state.kind) return;
    state.kind = k; state.area = null; syncMapControls();
    if (k && !index.kinds[k]) { await loadKind(k); if (k !== state.kind) return; }
    if (mapReady) { drawKind(k); selectArea(); }
    syncMapControls(); applyFilters();
  }
  const NAME_LAYERS = { names: ['areas-name'], dnames: ['boxes-name', 'outlines-name'], wnames: ['wells-name', 'wells-tiles-name'] };
  function showNames() {
    for (const [k, ls] of Object.entries(NAME_LAYERS)) for (const l of ls)
      if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', state[k] && (k !== 'names' || state.kind) ? 'visible' : 'none');
    baseNames();
  }
  // E53: with Names on, the base map's own names of the same kind of area give way to ours, so a
  // country is named once (the base map's place labels of class country; state for provinces).
  const BASE_NAMES = { country: /\["==",\["get","class"\],"country"\]/, province: /\["==",\["get","class"\],"(state|province)"\]/ };
  function baseNames() {
    const same = state.names && BASE_NAMES[state.kind];
    for (const l of map.getStyle().layers) {
      if (l.type !== 'symbol' || l['source-layer'] !== 'place') continue;
      const ofKind = Object.values(BASE_NAMES).some(re => re.test(JSON.stringify(l.filter || '')));
      if (ofKind) map.setLayoutProperty(l.id, 'visibility', same && same.test(JSON.stringify(l.filter || '')) ? 'none' : 'visible');
    }
  }
  function setGlobe(on) {
    state.globe = on;
    if (mapReady) map.setProjection({ type: on ? 'globe' : 'mercator' });
    syncMapControls(); writeHash();
    if (mapReady) map.once('render', () => renderList());
  }

  function fitTo(id) {
    const b = placeOf(byId[id]);
    // a box across the date line (west > east, E55) is fitted the short way, its east end carried past 180
    if (b) map.fitBounds([[b[0], b[1]], [b[2] + (b[0] > b[2] ? 360 : 0), b[3]]], { padding: 40, maxZoom: 9, duration: 0 });
  }

  const setBoxes = () => { map.getSource('boxes').setData(boxes); map.getSource('regions').setData(regions); };
  // A row hovered or opened lights its features by feature state; the style itself never changes.
  const lit = { id: null, targets: [] };
  function highlight(id) {
    for (const t of lit.targets) map.removeFeatureState(t, 'hl');
    lit.id = id; lit.targets = [];
    if (!id || !mapReady) return;
    const add = t => { map.setFeatureState(t, { hl: true }); lit.targets.push(t); };
    const o = pmtilesMode ? { source: 'outlines', sourceLayer: 'outlines' } : { source: 'outlines' };
    if (drawn.has(id) && map.getSource('outlines')) for (const f of map.querySourceFeatures('outlines', { ...(pmtilesMode ? { sourceLayer: 'outlines' } : {}),
      filter: ['==', ['get', 'record_id'], id] })) if (f.id !== undefined) add({ ...o, id: f.id });
    const b = boxIds.indexOf(id);
    if (b >= 0) { add({ source: 'boxes', id: b }); add({ source: 'regions', id: b }); }
    wellRecords.forEach((ids, i) => { if (ids.has(id)) add({ source: 'wells', id: i }); });
  }

  function applyFilters() {
    renderList();
    syncFilterButtons();
    writeHash();
    if (!mapReady) return;
    const ids = records.filter(inArea).filter(matches).map(r => r.id);
    const on = state.kinds.size > 0, kinds = on ? Object.keys(KNOWN_OF).filter(f => KNOWN_OF[f].some(k => state.kinds.has(k))) : [];
    marks = { on, look: Object.fromEntries(ids.map(id => [id, on ? wordOf(byId[id]) : 'all'])),
      known: { ids: new Set(kinds.length ? records.filter(inArea).map(r => r.id).filter(id => !ids.includes(id)) : []),
        wellbore: kinds.includes('wellbore'), outlines: kinds.filter(k => k !== 'wellbore') } };
    restyle();
    const idFilter = ['in', ['get', 'record_id'], ['literal', ids]];
    for (const [l, f] of Object.entries(LAYER_BASE)) if (map.getLayer(l)) map.setFilter(l, ['all', f, idFilter]);
    for (const [l, f] of Object.entries(LABEL_BASE)) if (map.getLayer(l)) map.setFilter(l, ['all', f, idFilter]);
    map.setFilter('boxes', ['all', IS_RING, idFilter]);
    for (const l of ['boxes-name', 'regions', 'regions-hit']) if (map.getLayer(l)) map.setFilter(l, idFilter);
    if (map.getLayer('boxes-n')) map.setFilter('boxes-n', ['all', IS_RING, ['has', 'n'], idFilter]);
    drawWells(true);
  }

  // ---- The list
  const levelBadge = r => `${r.blocked_since ? `<span class="blocked" title="${esc(r.reason)}">blocked since ${esc(r.blocked_since.slice(0, 10))}</span>` : ''}${isStale(r)
    ? `<span class="stale" title="last checked ${esc(r.checked_at)}, more than ${STALE_DAYS} days ago">stale</span>` : ''}`;
  // E56 (OSD-D49 c): Download selects and opens the Selection; the others open the publisher's page.
  // Only the icons of what the click-through costs stay (answer 5).
  const costIcon = r => ['step', 'buy'].includes(wordOf(r)) ? accessIcon(r.origin.access) : '';
  const getLink = (r, long) => { const w = wordOf(r);
    return w === 'download'
      ? `<button type="button" class="getlink" data-word="download" aria-label="Download ${esc(r.title)}: select it and get the data">${esc(GET.download)}</button>`
      : `<a class="getlink" data-word="${w}" href="${esc(r.origin.url)}" target="_blank" rel="noopener" aria-label="${esc(GET_LINK[w])}: ${esc(r.title)} (opens the publisher's page)">${esc(long ? GET_LINK[w] : GET[w])}</a>`; };
  const takeDownload = id => { if (!isSelected(id)) toggleSelected(id); setSelection(true); };
  const isSelected = id => state.pick.includes(id);
  const plusButton = r => `<button type="button" class="plus" aria-pressed="${isSelected(r.id)}" aria-label="${isSelected(r.id) ? `Remove ${esc(r.title)} from the selection` : `Select ${esc(r.title)}`}"></button>`;
  // J13: while Licences are drawn the row names the blocks of the licences the dataset sits in
  // (records[].blocks, for 1 to 25 licences), else how many licences it sits in.
  const blocksLabel = r => r.blocks ? `blocks ${r.blocks.slice(0, 4).join(', ')}${r.blocks.length > 4 ? ` +${r.blocks.length - 4}` : ''}`
    : ((r.areas || {}).licence || []).length ? `in ${r.areas.licence.length} licences` : '';
  const rows = new Map();
  function rowOf(r) {
    let li = rows.get(r.id);
    if (li) return li;
    li = document.createElement('li'); li.dataset.id = r.id; li.tabIndex = 0;
    li.innerHTML = `${plusButton(r)}<div class="t"><span class="title">${esc(r.title)}</span><span class="p">${esc(r.publisher.name)}</span>
      <span class="m">${esc(r.kinds.map(kindName).join(', '))}${span(r) ? ` · <span class="yr">${esc(yearsLabel(r))}</span>` : ''}${blocksLabel(r)
        ? `<span class="blk"${state.kind === 'licence' ? '' : ' hidden'}> · ${esc(blocksLabel(r))}</span>` : ''}</span></div>
      <div class="s"><span class="badges">${levelBadge(r)}${getLink(r)}</span>${costIcon(r)}</div>`;
    li.querySelector('.plus').onclick = e => { e.stopPropagation(); toggleSelected(r.id); };
    li.querySelector('.getlink').onclick = e => { e.stopPropagation(); if (e.currentTarget.dataset.word === 'download') takeDownload(r.id); };
    li.onclick = () => openRow(r.id);
    li.onkeydown = e => { if (e.key === 'Enter' && e.target === li) openRow(r.id); };
    li.onmouseenter = () => highlight(r.id);
    li.onmouseleave = () => highlight(state.sel);
    rows.set(r.id, li);
    return li;
  }
  let shown = { ids: [], noplace: [] };
  function renderList() {
    if (!listOn) { $('count').textContent = ''; return; }
    renderChip();
    if (state.area) {
      const a = areaById[state.kind][state.area], inIt = records.filter(r => a.ids.includes(r.id) && matches(r)).sort(byTitle);
      chipNumbers(records.filter(r => a.ids.includes(r.id) && passes(r, true)));
      shown = { ids: inIt.map(r => r.id), noplace: [] };
      $('count').textContent = `${inIt.length} dataset${inIt.length === 1 ? '' : 's'} in ${a.name}`;
      document.querySelector('#list > ul').replaceChildren(...inIt.map(rowOf));
      $('noplace').hidden = true; $('more').hidden = true;
      return;
    }
    const win = windowOf(), placed = [], noplace = [], outside = [], here = [];
    for (const r of records) {
      if (!passes(r, true)) continue;
      const b = placeOf(r), rel = b && relation(b, win);
      if (rel || (!b && win.world)) here.push(r);
      if (!matches(r)) continue;
      if (!b) { if (win.world) noplace.push(r); else outside.push(r); continue; }
      if (rel) placed.push([rel, r]); else outside.push(r);
    }
    chipNumbers(here);
    placed.sort((x, y) => (y[0] - x[0]) || byTitle(x[1], y[1]));
    noplace.sort(byTitle);
    shown = { ids: placed.map(p => p[1].id), noplace: noplace.map(r => r.id) };
    const n = placed.length + noplace.length;
    $('count').textContent = `${n} dataset${n === 1 ? '' : 's'}`;
    document.querySelector('#list > ul').replaceChildren(...placed.map(p => rowOf(p[1])));
    $('noplace').hidden = !noplace.length;
    $('noplace').querySelector('ul').replaceChildren(...noplace.map(rowOf));
    const more = $('more');
    more.hidden = !(state.q && outside.length);
    if (!more.hidden) {
      more.innerHTML = `<button type="button">${outside.length} more outside this view</button>`;
      more.firstChild.onclick = () => showAll(outside);
    }
  }
  // E56 (OSD-D49 default 3): an old address naming a dataset that is not listed says so in one line, with the
  // publisher's page, and opens nothing.
  const goneEl = document.createElement('p'); goneEl.id = 'gone'; goneEl.setAttribute('role', 'status'); goneEl.hidden = true;
  $('list').before(goneEl);
  function renderGone() {
    const r = unlisted[state.gone];
    goneEl.hidden = !r;
    if (r) goneEl.innerHTML = `We could not check this dataset, so it is not listed. The publisher's page: <a href="${esc(r.origin.url)}" target="_blank" rel="noopener">${esc(r.title)}</a>`;
  }
  function renderChip() {
    const c = $('area-chip'), a = state.area && areaById[state.kind][state.area];
    c.hidden = !a;
    if (!a) return;
    c.innerHTML = `<span>${esc(a.name)}</span><button type="button" aria-label="Clear the area ${esc(a.name)}">✕</button>`;
    c.querySelector('button').onclick = () => setArea(null);
  }
  function showAll(list) {
    const bs = list.map(placeOf).filter(b => b && b[0] <= b[2]);
    if (!bs.length) { map.easeTo({ zoom: WORLD_ZOOM - 0.5 }); return; }
    map.fitBounds([[Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1]))], [Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))]],
      { padding: 40, maxZoom: 8 });
  }
  function refreshRow(id) {
    const li = rows.get(id);
    if (li) { const p = li.querySelector('.plus'); p.setAttribute('aria-pressed', String(isSelected(id)));
      p.setAttribute('aria-label', isSelected(id) ? `Remove ${byId[id].title} from the selection` : `Select ${byId[id].title}`); }
    const d = $('detail').querySelector(`.plus[data-id="${CSS.escape(id)}"]`);
    if (d) { d.setAttribute('aria-pressed', String(isSelected(id))); d.lastChild.textContent = isSelected(id) ? 'Selected' : 'Select'; }
  }

  // ---- Filters panel
  // E55: the kinds in the bar at the top, those most datasets hold first.
  const kindTally = records.flatMap(r => r.kinds).reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());
  const allKinds = [...kindTally.keys()].sort((a, b) => kindTally.get(b) - kindTally.get(a) || (a < b ? -1 : 1));
  const chip = (el, value, label, set) => {
    const c = document.createElement('button'); c.type = 'button'; c.className = 'chip'; c.textContent = label; c.dataset.value = value;
    c.onclick = () => { set().has(value) ? set().delete(value) : set().add(value); syncControls(); applyFilters(); };
    el.appendChild(c); return c;
  };
  const kindChips = allKinds.map(k => chip($('kinds'), k, kindName(k), () => state.kinds));
  // E64 design 4: each kind chip carries how many datasets of the view hold that kind, whatever kind is pressed
  // (the other filters hold). A bare number in a small badge after the name (CSS, data-n): datasets, not
  // things on the map, which the strip counts with its unit word.
  function chipNumbers(here) {
    const n = {}; for (const r of here) for (const k of new Set(r.kinds)) n[k] = (n[k] || 0) + 1;
    for (const c of kindChips) { const k = c.dataset.value, x = n[k] || 0;
      c.dataset.n = x; c.title = `${x} dataset${x === 1 ? '' : 's'} in this view hold${x === 1 ? 's' : ''} ${kindName(k)}`; }
  }
  const accessValues = Object.keys(ACCESS).filter(a => records.some(r => r.origin.access === a));
  const accessChips = accessValues.map(a => chip($('access'), a, ACCESS[a].label, () => state.access));
  const yearOf = v => /^\d{4}$/.test(v.trim()) ? Number(v) : null;
  // E56 (OSD-D49): the four words as chips in the place of the level chips, each only when a listed dataset has it.
  const wordChips = Object.keys(GET).filter(w => records.some(r => wordOf(r) === w)).map(w => chip($('checks'), w, GET[w], () => state.words));
  $('from').oninput = e => { state.from = yearOf(e.target.value); applyFilters(); };
  $('to').oninput = e => { state.to = yearOf(e.target.value); applyFilters(); };
  $('dated').onchange = e => { state.dated = e.target.checked; applyFilters(); };
  $('starter').onchange = e => { state.starter = e.target.checked; applyFilters(); };
  $('starterfilter').hidden = !anyStarter;
  $('q').oninput = e => { state.q = e.target.value.trim().toLowerCase(); applyFilters(); };
  $('clear').onclick = () => { Object.assign(state, { kinds: new Set(), words: new Set(), from: null, to: null, dated: false, access: new Set(), starter: false });
    syncControls(); applyFilters(); };
  const setFilters = open => {
    $('filters').hidden = !open;
    for (const b of [$('filters-btn'), $('filters-btn-sheet')]) b.setAttribute('aria-expanded', String(open));
    if (open) { closeDetail(true); $('side').classList.add('up'); }
  };
  $('filters-btn').onclick = $('filters-btn-sheet').onclick = () => setFilters($('filters').hidden);
  $('filters-done').onclick = () => setFilters(false);

  function syncControls() {
    kindChips.forEach(c => c.setAttribute('aria-pressed', String(state.kinds.has(c.dataset.value))));
    accessChips.forEach(c => c.setAttribute('aria-pressed', String(state.access.has(c.dataset.value))));
    wordChips.forEach(c => c.setAttribute('aria-pressed', String(state.words.has(c.dataset.value))));
    if ($('q').value.trim().toLowerCase() !== state.q) $('q').value = state.q;
    for (const k of ['from', 'to']) if (yearOf($(k).value) !== state[k]) $(k).value = state[k] ?? '';
    $('dated').checked = state.dated;
    $('starter').checked = state.starter;
  }
  function syncFilterButtons() {
    const n = filterCount();
    for (const b of [$('filters-btn'), $('filters-btn-sheet')]) { const s = b.querySelector('.n'); s.hidden = !n; s.textContent = n; }
  }

  // E64 slice 2: a click on a circle opens its card: the wells in full by dataset (they sum to the circle),
  // what else lies under the circle (outlines, placed dots), each opening its row; and "Zoom in".
  let card = null;
  function wellCard(f) {
    const at = f.geometry.coordinates, n = f.properties.point_count, by = Object.entries(wellBy[f.id] || {}).sort((a, b) => b[1] - a[1]);
    const p = map.project(at), r = n < 50 ? 10 : n < 500 ? 14 : n < 5000 ? 19 : 25, also = new Map(), WHAT = { 'survey-3d': '3D surveys', 'survey-2d': '2D surveys', field: 'fields', block: 'blocks' };
    for (const g of map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: ['surveys-fill', 'surveys-line', 'fields-fill', 'boxes', 'regions-hit'].filter(l => map.getLayer(l)) })) {
      const id = g.properties.record_id, w = g.layer.id === 'boxes' ? 'no shapes, a ring' : g.layer.id === 'regions-hit' ? 'national register, its box' : WHAT[g.properties.kind];
      if (byId[id] && w) also.set(id, [...new Set([...(also.get(id) || []), w])]);
    }
    const b = (id, t) => `<button type="button" class="to-row" data-id="${esc(id)}">${esc(byId[id].title)}</button>${t}`;
    if (card) card.remove();
    card = new maplibregl.Popup({ className: 'osd-card', maxWidth: '300px', focusAfterOpen: true }).setLngLat(at).setHTML(`<h3>${n.toLocaleString('en')} wells</h3>
      <ul class="by">${by.map(([id, k]) => `<li data-id="${esc(id)}" data-n="${k}">${b(id, ` <span>${k.toLocaleString('en')}</span>`)}</li>`).join('')}</ul>
      ${also.size ? `<h4>Also here</h4><ul class="also">${[...also].map(([id, w]) => `<li data-id="${esc(id)}">${b(id, ` <span>${w.join(', ')}</span>`)}</li>`).join('')}</ul>` : ''}
      <button type="button" class="zoom">Zoom in</button>`).addTo(map);
    const el = card.getElement();
    el.querySelectorAll('.to-row').forEach(x => x.onclick = () => { card.remove(); openRow(x.dataset.id); });
    el.querySelector('.zoom').onclick = () => { card.remove(); map.easeTo({ center: at, zoom: Math.min(Math.floor(map.getZoom()) + 2, CLUSTER_BELOW_ZOOM) }); };
  }

  // E64 slice 5: a shape whose catalogue entry reads the publisher's attributes (E63: group, file) is named in
  // the publisher's words, and its own file linked, in a card where it was clicked; its row opens as before.
  function shapeCard(f, at) {
    const p = f.properties, r = byId[p.record_id], by = r && r.inside && r.inside.by;
    if (!r || !p.name || !(p.group || p.file)) return;
    if (card) card.remove();
    card = new maplibregl.Popup({ className: 'osd-card shape', maxWidth: '300px' }).setLngLat(at).setHTML(`<h3>${esc(p.name)}</h3>
      ${p.group ? `<p class="group">${by ? `${esc(by)}: ` : ''}${esc(p.group)}</p>` : ''}
      ${p.file ? `<p class="file"><a href="${esc(p.file)}" target="_blank" rel="noopener">Its file, at the publisher ↗</a></p>` : ''}
      <p class="of">${esc(r.title)}</p>`).addTo(map);
  }
  // "Inside" (E63, records.json inside): what the dataset's shapes are, counted, in the publisher's groups.
  const insideOf = n => `${n.total.toLocaleString('en')} ${esc(n.thing)}` + Object.entries(n.counts || {}).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([g, k]) => `, ${k.toLocaleString('en')} ${esc(g.toLowerCase())}`).join('');

  // ---- The detail: today's panel as plain sections
  const day = s => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  function openRow(id) {
    state.sel = id;
    setFilters(false);
    renderDetail(byId[id]);
    highlight(id);
    writeHash();
  }
  function closeDetail(quiet) {
    if (!state.sel && $('detail').hidden) return;
    state.sel = null; $('detail').hidden = true; $('list').hidden = false;
    highlight(null);
    if (!quiet) writeHash();
  }
  function renderDetail(r) {
    const d = $('detail'), geo = base + 'data/outlines.geojson', l = r.licence;
    const region = [r.region && r.region.basin, r.region && r.region.country].filter(Boolean).join(', ');
    const acc = ACCESS[r.origin.access] || ACCESS.request;
    // E55 (point 12): the summary, then a short table; why this level and known issues are on status.html
    // and in the catalogue; the QGIS and Python lines stay, folded, below.
    const when = r.period ? esc(`${r.period.start || 'start of record'} to ${r.period.end || 'today'}`) + (r.period.stated ? `<span class="stated">${esc(r.period.stated)}</span>` : '') : 'Not stated by the publisher.';
    d.innerHTML = `
      <button type="button" class="back" aria-label="Back to the list"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Back</button>
      <h2 class="title">${esc(r.title)}</h2>
      <p class="pub"><a href="${esc(r.publisher.url)}" target="_blank" rel="noopener">${esc(r.publisher.name)}</a> <span class="badges">${levelBadge(r)}</span> ${costIcon(r)}</p>
      <button type="button" class="plus wide" data-id="${esc(r.id)}" aria-pressed="${isSelected(r.id)}"><span>${isSelected(r.id) ? 'Selected' : 'Select'}</span></button>
      <p class="summary">${esc(r.summary || '')}</p>
      <table class="facts"><tbody>
        <tr class="when"><th scope="row">When</th><td>${when}</td></tr>
        <tr class="get"><th scope="row">Get it</th><td>${getLink(r, true)}${wordOf(r) === 'download' ? `<span class="also">or at <a href="${esc(r.origin.url)}" target="_blank" rel="noopener" title="${esc(acc.line)}">the publisher's page</a></span>` : ''}</td></tr>
        <tr class="licence"><th scope="row">Licence</th><td>${esc(l.name)}${l.spdx && l.spdx !== l.name ? ` (${esc(l.spdx)})` : ''}<span class="terms">attribution ${esc(l.attribution)}, redistribution ${esc(l.redistribution)}</span></td></tr>
        ${r.inside ? `<tr class="inside"><th scope="row">Inside</th><td>${insideOf(r.inside)}</td></tr>` : ''}
        <tr class="holds"><th scope="row">Holds</th><td><ul>${r.kinds.map(k => `<li data-kind="${esc(k)}">${esc(kindName(k))}</li>`).join('')}</ul>${region ? `<span class="where">${esc(region)}</span>` : ''}</td></tr>
      </tbody></table>
      ${hasStarter(r) ? '<section class="starter"><h3>Starter project</h3><p class="hint">…</p></section>' : ''}
      <details class="use"><summary>Open in QGIS or Python</summary>
      <section class="qgis"><h3>Open in QGIS</h3><p>Layer → Add Layer → Vector, protocol HTTP, this address; filter on record_id.</p><pre><code>${esc(geo)}</code></pre></section>
      <section class="python"><h3>Read in Python</h3><pre><code>import json, urllib.request
fc = json.load(urllib.request.urlopen("${esc(geo)}"))
mine = [f for f in fc["features"] if f["properties"]["record_id"] == "${esc(r.id)}"]</code></pre></section></details>
      <p class="how"><a href="how.html">How it works</a> · <a href="status.html">known issues, on Status</a></p>`;
    d.querySelector('.back').onclick = () => closeDetail();
    d.querySelector('tr.get .getlink').onclick = e => { if (e.currentTarget.dataset.word === 'download') takeDownload(r.id); };
    // the direct file link where the catalogue has one file (collections.json, read when such a row is opened)
    if (wordOf(r) === 'download') filesOf(r).then(fs => { const td = d.querySelector('tr.get td');
      if (fs.length === 1 && state.sel === r.id && td) td.insertAdjacentHTML('beforeend', `<span class="file">The file: <a href="${esc(fs[0].href)}" download>${esc(fs[0].name.split('/').filter(Boolean).pop() || fs[0].name)}</a> <span class="size">${esc(bytes(fs[0].bytes))}</span></span>`); }).catch(() => {});
    d.querySelector('.plus').onclick = () => toggleSelected(r.id);
    d.hidden = false; $('list').hidden = true; d.scrollTop = 0;
    if (hasStarter(r)) starterSection(d.querySelector('section.starter'), r);
  }

  // ---- Starter projects (E43), rewritten small: the pack's buttons, licence line, steps, manifest ----
  const APPS = { opendtect: 'OpendTect', resinsight: 'ResInsight', python: 'Python' };
  let packs = null;
  const loadPacks = () => packs = packs || fetch('data/starters.json').then(r => r.ok ? r.json() : { starters: [] })
    .then(d => Object.fromEntries(d.starters.map(p => [p.id, p])), () => ({}));
  const anchor = id => id.replaceAll('/', '__');
  const packLicence = l => [l.spdx || l.name, l.attribution === 'required' ? 'attribution required' : '', l.share_alike === true ? 'share-alike' : ''].filter(Boolean).join(' · ');
  const manifestName = p => anchor(p.id) + '.manifest.json';
  const sha256 = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
  async function starterManifest(p) {
    const r = byId[p.record_id], assets = {};
    for (const t of p.targets) for (const a of t.artefacts) {
      const title = assets[a.path] ? assets[a.path].title : `${a.path} (${t.application} ${t.version})`;
      assets[a.path] = { href: a.href, title, 'file:size': a.bytes, 'file:checksum': '1220' + a.sha256 };
    }
    for (const [key, rel, title] of [['starter.json', anchor(p.id) + '.json', 'the pack document with its decision log (osd.starter/1)'],
      ['fidelity.json', p.fidelity, 'the fidelity record (osd.fidelity/1)']]) {
      const buf = await (await fetch('data/starters/' + rel)).arrayBuffer();
      assets[key] = { href: base + 'data/starters/' + rel, title, 'file:size': buf.byteLength, 'file:checksum': '1220' + await sha256(buf) };
    }
    const { sources, ...licence } = p.licence;
    const entry = { collection_id: collectionId(r.id), record_id: r.id, title: p.title, origin_url: r.origin.url,
      access: r.origin.access, licence, assets, coverage: 'complete' };
    if (r.known_issues && r.known_issues.length) entry.known_issues = [...r.known_issues];
    return { format: MANIFEST_FORMAT_4, created: now(), catalog_url: base + 'data/stac/catalog.json', selection: 'collections',
      entries: [entry], metadata: { catalog: { ...built.catalog } } };
  }
  async function starterSection(sec, r) {
    const all = await loadPacks();
    if (!sec.isConnected) return;
    const list = r.starters.map(id => all[id]).filter(Boolean);
    if (!list.length) { sec.remove(); return; }
    sec.innerHTML = '<h3>Starter project</h3>' + list.map(p => `<div class="pack" data-pack="${esc(p.id)}">
      <div class="apps">${p.targets.map((t, i) => `<button type="button" class="app" data-app="${esc(t.application)}" aria-pressed="${i === 0}">${esc(APPS[t.application] || t.application)} <span>${esc(t.version)}</span></button>`).join('')}</div>
      <p class="lic">${esc(packLicence(p.licence))} · <a href="starters.html#${esc(anchor(p.id))}-decisions">what we decided</a></p>
      <p class="steps"></p>
      <button type="button" class="starter-download">Download the pack manifest</button></div>`).join('');
    for (const el of sec.querySelectorAll('.pack')) {
      const p = all[el.dataset.pack];
      const steps = app => {
        const t = p.targets.find(t => t.application === app);
        el.querySelector('.steps').innerHTML = `1. download the pack manifest · 2. <code>osd get ${esc(manifestName(p))} --dest ${esc(anchor(p.record_id))}</code> · 3. run <code>${esc(t.import)}</code> (${esc(APPS[app] || app)} ${esc(t.version)})`;
        for (const b of el.querySelectorAll('.app')) b.setAttribute('aria-pressed', String(b.dataset.app === app));
      };
      el.querySelectorAll('.app').forEach(b => b.onclick = () => steps(b.dataset.app));
      steps(p.targets[0].application);
      el.querySelector('.starter-download').onclick = async () => save(await starterManifest(p), manifestName(p));
    }
  }

  // ---- The selection (OSD-D44)
  // The manifest is the object the live page's select mode writes (E06; /4 when an entry is sold or
  // states terms, E19), which `osd manifest` writes for the same ids. The direct links are the files
  // the catalogue holds: mirror copies (mirror.json) and the verifier's assets of anonymous datasets.
  const MANIFEST_FORMAT = 'osd.manifest/1', MANIFEST_FORMAT_4 = 'osd.manifest/4';
  const LICENCE_FIELDS = ['name', 'spdx', 'url', 'redistribution', 'attribution', 'share_alike', 'statement', 'terms'];
  const ASSET_FIELDS = ['href', 'title', 'roles', 'file:size', 'file:checksum'];
  const collectionId = id => id.replaceAll('/', '--');
  const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const pickKeys = (o, keys) => Object.fromEntries(keys.filter(k => k in o).map(k => [k, o[k]]));
  let collections = null, mirror = null;
  const loadCollections = () => collections = collections || fetch('data/collections.json').then(r => r.json())
    .then(d => Object.fromEntries(d.collections.map(c => [c.id, c])));
  const loadMirror = () => mirror = mirror || fetch('data/mirror.json').then(r => r.ok ? r.json() : { copies: [] })
    .then(d => d.copies || [], () => []);
  function noAssetsReason(r) {
    const a = r.origin.access;
    return a === 'registration' || a === 'request' ? `access ${a}: sign in or ask at the origin page; no file address is published to us`
      : a === 'purchase' ? 'access purchase: the publisher sells the files; buy them at the origin page'
      : 'the verifier has hashed no file with a fetch address for this record; get the files at the origin page';
  }
  function manifestEntry(r, col) {
    const e = { collection_id: collectionId(r.id), record_id: r.id, title: r.title, origin_url: r.origin.url,
      access: r.origin.access, licence: pickKeys(r.licence, LICENCE_FIELDS) };
    if (r.known_issues && r.known_issues.length) e.known_issues = [...r.known_issues];
    e.assets = Object.fromEntries(Object.entries((col && col.assets) || {}).map(([k, a]) => [k, pickKeys(a, ASSET_FIELDS)]));
    if (Object.keys(e.assets).length) e.coverage = 'sampled'; else e.unresolved = noAssetsReason(r);
    return e;
  }
  async function buildManifest() {
    const cols = await loadCollections();
    const entries = state.pick.map(id => manifestEntry(byId[id], cols[collectionId(id)]));
    const v4 = entries.some(e => e.access === 'purchase' || 'terms' in e.licence);
    const doc = { format: v4 ? MANIFEST_FORMAT_4 : MANIFEST_FORMAT, created: now(),
      catalog_url: base + 'data/stac/catalog.json', selection: 'collections', entries };
    if (v4) doc.metadata = { catalog: { ...built.catalog } };
    return doc;
  }
  function save(doc, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function filesOf(r) {
    const [cols, held] = await Promise.all([loadCollections(), loadMirror()]);
    const out = held.filter(c => c.record_id === r.id)
      .map(c => ({ name: c.path, href: c.href, bytes: c.bytes, sha256: c.sha256, where: 'our mirror' }));
    if (r.origin.access === 'anonymous') for (const [k, a] of Object.entries((cols[collectionId(r.id)] || {}).assets || {}))
      if (a.href && !out.some(o => o.href === a.href)) out.push({ name: k, href: a.href, bytes: a['file:size'],
        sha256: String(a['file:checksum'] || '').replace(/^1220/, ''), where: 'the publisher' });
    return out;
  }
  const bytes = n => n == null ? 'size not stated' : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} kB`
    : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`;
  const licenceLine = l => `${l.name}${l.spdx ? ' (' + l.spdx + ')' : ''} · attribution ${l.attribution} · ${l.share_alike === true
    ? `share-alike: derived work must carry ${l.spdx || l.name}` : l.share_alike === false ? 'share-alike: no' : 'share-alike: not stated'}`;

  // ---- The Python file (E49): the text `osd script <ids>` writes, rule table T1-T8 of
  // docs/program/charters/E49-the-python-file-STRATEGY.md; the site test holds it equal to the golden file.
  const PY_INSTALL = 'pip install "osd[readers] @ git+https://github.com/ophiolite-labs/open-subsurface-data"';
  const PY_KEYWORDS = new Set(('False None True and as assert async await break class continue def del elif else except finally ' +
    'for from global if import in is lambda nonlocal not or pass raise return try while with yield osd').split(' '));
  const PY_MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  const PY_READERS = [[['.las'], 'logs', 'well_logs', 'a table per well'], [['.csv'], 'tables', 'tables', 'a table per file'],
    [['.sgy', '.segy'], 'cubes', 'segy', 'headers per SEG-Y file']];
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  function pyVariable(id, taken) {
    let v = id.slice(id.indexOf('/') + 1).toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (/^[0-9]/.test(v)) v = 'd_' + v;
    if (PY_KEYWORDS.has(v)) v += '_';
    let out = v;
    for (let n = 2; taken.has(out); n++) out = `${v}_${n}`;
    taken.add(out);
    return out;
  }
  function pyComment(r, assets) {
    const a = Object.values(assets);
    if (!a.length) return ({ registration: 'sign-in needed: left out, sign in at ', request: 'request needed: left out, ask at ',
      purchase: 'for sale: left out, see ' }[r.origin.access] || 'no file address known: left out, see ') + r.origin.url;
    const summed = a.filter(x => 'file:checksum' in x), m = summed.filter(x => x.alternate && Object.keys(x.alternate).length).length;
    const p = a.length - m, k = summed.length;
    const where = !p ? `${plural(m, 'file')} from our mirror` : !m ? `${plural(p, 'file')} from the publisher`
      : `${plural(a.length, 'file')}: ${m} from our mirror and ${p} from the publisher`;
    return `${where}, ${k === a.length ? 'checked' : !k ? 'no checksum recorded' : k + ' checked'}`;
  }
  async function pythonFile(today = new Date()) {
    const cols = await loadCollections(), taken = new Set();
    const ds = [...new Set(state.pick)].map(id => ({ id, assets: (cols[collectionId(id)] || {}).assets || {} }))
      .map(d => ({ ...d, code: `${pyVariable(d.id, taken)} = osd.get("${d.id}")`, why: pyComment(byId[d.id], d.assets) }));
    const width = Math.max(...ds.map(d => d.code.length)) + 2, name = d => d.code.split(' = ')[0];
    const lines = [`# open-subsurface-data, made ${today.getDate()} ${PY_MONTHS[today.getMonth()]} ${today.getFullYear()} for ${plural(ds.length, 'dataset')}`,
      `# ${PY_INSTALL}`, '', 'import osd', '', ...ds.map(d => d.code.padEnd(width) + '# ' + d.why), '', ...ds.map(d => `print(${name(d)})`)];
    for (const [ext, v, method, what] of PY_READERS) {
      const d = ds.find(x => Object.keys(x.assets).some(k => ext.some(e => k.toLowerCase().endsWith(e))));
      if (d) { lines.push('', `${v} = ${name(d)}.${method}()  # ${what}`, method === 'segy' ? `print(next(iter(${v}.values())))`
        : `print(next(iter(${v}.values())).head())`); break; }
    }
    return lines.join('\n') + '\n';
  }
  function saveText(text, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/x-python' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function toggleSelected(id) {
    const i = state.pick.indexOf(id);
    if (i < 0) state.pick.push(id); else state.pick.splice(i, 1);
    refreshRow(id); renderSelection(); writeHash();
  }
  const setSelection = open => {
    $('selection').hidden = !open; $('sel-btn').setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('selection-open', open);
    if (open) renderSelection();
  };
  $('sel-btn').onclick = () => setSelection($('selection').hidden);
  // E56 design 5: "3 to download, 1 at the publisher and 1 after a step."
  const SAY = { download: 'to download', publisher: 'at the publisher', step: 'after a step', buy: 'to buy' };
  const sentenceOf = ids => { const n = {}; for (const id of ids) { const w = wordOf(byId[id]); n[w] = (n[w] || 0) + 1; }
    const parts = Object.keys(SAY).filter(w => n[w]).map(w => `${n[w]} ${SAY[w]}`);
    return parts.length < 2 ? (parts[0] || '') + '.' : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}.`; };
  function renderSelection() {
    const n = state.pick.length;
    $('sel-btn').querySelector('.n').textContent = n;
    const b = $('selection');
    if (b.hidden) return;
    const items = state.pick.map(id => { const r = byId[id];
      return `<li data-id="${esc(id)}" data-word="${wordOf(r)}"><div class="h"><b>${esc(r.title)}</b><button type="button" class="x" aria-label="Remove ${esc(r.title)} from the selection">Remove</button></div>
        <p class="lic">${esc(licenceLine(r.licence))}</p>
        <p class="acc-line">${accessIcon(r.origin.access)} ${wordOf(r) === 'publisher' ? 'Open to anyone at the publisher&#39;s page, no account.' : esc((ACCESS[r.origin.access] || ACCESS.request).line)}${wordOf(r) === 'download' ? '' : ` ${getLink(r)}`}</p></li>`; }).join('');
    b.innerHTML = `<header><h2>Your selection <span class="n">${n}</span></h2><button type="button" class="close" aria-label="Close your selection">✕</button></header>
      ${n ? `<p class="say" role="status">${esc(sentenceOf(state.pick))}</p><ul class="items">${items}</ul>
      <section class="get"><h3>Get the data</h3>
      <button id="python" type="button" class="amber">Python file</button>
      <button id="download" type="button" class="quiet">File list</button></section>
      <div id="files" hidden></div>`
      : '<p class="empty">Nothing selected yet. The green plus on a row selects a dataset.</p>'}`;
    b.querySelector('.close').onclick = () => setSelection(false);
    b.querySelectorAll('.x').forEach(x => x.onclick = () => toggleSelected(x.closest('li').dataset.id));
    if (n) { $('download').onclick = download; $('python').onclick = async () => saveText(await pythonFile(), 'osd_get.py'); }
  }
  async function download() {
    save(await buildManifest(), 'osd.manifest.json');
    const per = await Promise.all(state.pick.map(async id => [byId[id], await filesOf(byId[id])]));
    const f = $('files');
    if (!f) return;
    f.innerHTML = `<h3>The manifest</h3><p><code>osd.manifest.json</code> is saved. Run, in the same folder:</p>
      <pre><code>osd get osd.manifest.json --dest data</code></pre>
      <p class="hint">It fetches the files, checks each sha256 and writes ATTRIBUTION.md.</p>
      <h3>Direct links</h3><ul class="links">${per.map(([r, fs]) => `<li data-id="${esc(r.id)}"><b>${esc(r.title)}</b>${fs.length
        ? `<ul>${fs.map(x => `<li class="file"><a href="${esc(x.href)}" download>${esc(x.name)}</a> <span class="size">${esc(bytes(x.bytes))}</span> · from ${esc(x.where)}<br><span class="sha">sha256 <code>${esc(x.sha256)}</code></span></li>`).join('')}</ul>`
        : `<p class="none">${r.origin.access === 'registration' || r.origin.access === 'request'
          ? `Sign in at <a href="${esc(r.origin.url)}" target="_blank" rel="noopener">the publisher's page</a> to get the files: no file address is published to us.`
          : r.origin.access === 'purchase' ? `Buy the files at <a href="${esc(r.origin.url)}" target="_blank" rel="noopener">the publisher's page</a>.`
          : `No file address yet: get the files at <a href="${esc(r.origin.url)}" target="_blank" rel="noopener">the origin page</a>.`}</p>`}</li>`).join('')}</ul>`;
    f.hidden = false;
  }

  // ---- Phone: the list is a sheet under the map, pulled up by its head
  const sheet = $('side');
  $('grip').onclick = () => sheet.classList.toggle('up');
  let drag = null;
  $('sheet-head').addEventListener('pointerdown', e => { drag = { y: e.clientY }; });
  window.addEventListener('pointerup', e => {
    if (!drag) return;
    const dy = e.clientY - drag.y; drag = null;
    if (dy < -30) sheet.classList.add('up'); else if (dy > 30) sheet.classList.remove('up');
  });

  // A pasted or edited hash in the same tab applies too.
  window.addEventListener('hashchange', async () => {
    askNow();
    await loadKind(hashKind());
    const was = { kind: state.kind, globe: state.globe };
    const v = readHash(); syncControls(); syncMapControls(); renderGone();
    if (mapReady) {
      if (state.kind !== was.kind) drawKind(state.kind);
      selectArea();
      if (state.globe !== was.globe) map.setProjection({ type: state.globe ? 'globe' : 'mercator' });
      showNames();
    }
    applyFilters(); renderSelection();
    if (state.sel) { renderDetail(byId[state.sel]); highlight(state.sel); } else closeDetail(true);
    for (const id of rows.keys()) refreshRow(id);
    if (v) map.jumpTo(v);
  });

  // For the site test and the console; not an API.
  window.osdShop = { listIds: () => [...shown.ids], noPlaceIds: () => [...shown.noplace], worldZoom: WORLD_ZOOM, getOf, markOf, open: openRow, records: () => records, words: { ...GET, known: KNOWN } };

  syncControls(); renderGone();
  listOn = true;
  applyFilters();
  mark('list');
  renderSelection();
  if (state.sel) { renderDetail(byId[state.sel]); }
})();
