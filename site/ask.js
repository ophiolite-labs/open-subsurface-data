// E61: Ask, the result from the link. A deletable module: app.js asks for it only when the address carries
// ask=; without this file the page works as before. Two parts: the answerer, a port of src/osd/ask.py that
// gives the engine's canonical ask/1 answer byte for byte (tests/site/ask.test.mjs runs the 18 goldens), and
// the panel that shows it in the list's place, with the answer's wells marked on the map.
(() => {
  'use strict';
  // ---- ask/1 (schema/ask.schema.json): the questions, their address order, the tables each needs ----
  const ORDER = { wells_in_area: ['area_kind', 'area', 'count_only'], wells_reached_unit: ['publisher', 'unit', 'count_only'],
    wells_in_area_reached_unit: ['area_kind', 'area', 'publisher', 'unit', 'count_only'], units_met_by_well: ['well', 'count_only'] };
  const QUESTIONS = Object.keys(ORDER), TABLES = ['wells', 'tops', 'units'];
  const NEEDS = { wells_in_area: ['wells'], wells_reached_unit: TABLES, wells_in_area_reached_unit: TABLES, units_met_by_well: TABLES };
  const WELL_COLS = ['well', 'name', 'publisher_id', 'source', 'licence', 'read', 'lon', 'lat'];
  const AREA_KINDS = ['country', 'province', 'basin', 'licence'];
  const SLUG = '^[a-z0-9]+(-[a-z0-9]+)*$', WELL = '^[a-z0-9]+(-[a-z0-9]+)*/[a-z0-9]+(-[a-z0-9]+)*#.+$';
  // wells/1, tops/1, units/1: the columns in order and how a cell is read (s string, n number, n? number or
  // empty, a space-separated list, s? string or empty)
  const COLS = {
    wells: { well: 's', name: 's', publisher_id: 's', lon: 'n', lat: 'n', country: 'a', province: 'a', basin: 'a', licence_area: 'a', source: 's', licence: 's', read: 's' },
    tops: { well: 's', publisher: 's', unit: 's', unit_name: 's', level: 's', top: 'n?', bottom: 'n?', length_unit: 's', top_measure: 's', top_reference: 's',
      bottom_measure: 's', bottom_reference: 's', source: 's', licence: 's', read: 's' },
    units: { publisher: 's', unit: 's', name: 's', level: 's', parent: 's?', source: 's', licence: 's', read: 's' } };

  class AskError extends Error {}
  class QuestionError extends AskError {}
  class TablesError extends AskError {}

  // ---- canonical form: Python's json.dumps(sort_keys=True, separators=(',', ':'), ensure_ascii=False) ----
  // A cell written with a point or an exponent is a float to json.loads, and Python prints it as one ('-110.0').
  class PyFloat { constructor(v) { this.v = v; } valueOf() { return this.v; } toJSON() { return this.v; } }
  function pyFloat(v) {
    if (v === 0) return Object.is(v, -0) ? '-0.0' : '0.0';
    const [m, e] = v.toExponential().split('e'), x = Number(e), neg = m[0] === '-', d = m.replace('-', '').replace('.', '');
    let s;
    if (x >= -4 && x < 16) s = x >= 0 ? d.slice(0, x + 1).padEnd(x + 1, '0') + '.' + (d.slice(x + 1) || '0') : '0.' + '0'.repeat(-x - 1) + d;
    else s = (d.length > 1 ? d[0] + '.' + d.slice(1) : d) + 'e' + (x < 0 ? '-' : '+') + String(Math.abs(x)).padStart(2, '0');
    return (neg ? '-' : '') + s;
  }
  function canonical(v) {
    if (v === null) return 'null';
    if (v instanceof PyFloat) return pyFloat(v.v);
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : pyFloat(v);
    if (typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }
  const num = raw => /^-?(0|[1-9]\d*)$/.test(raw) ? Number(raw) : new PyFloat(Number(raw));

  // ---- the address (ask/1): Python's quote(x, safe=':/') and unquote ----
  const quote = s => Array.from(new TextEncoder().encode(s), b => b < 128 && /[A-Za-z0-9_.\-~:/]/.test(String.fromCharCode(b))
    ? String.fromCharCode(b) : '%' + b.toString(16).toUpperCase().padStart(2, '0')).join('');
  const unquote = s => s.replace(/(%[0-9A-Fa-f]{2})+/g, run => new TextDecoder().decode(new Uint8Array(run.slice(1).split('%').map(h => parseInt(h, 16)))));
  const address = q => 'ask=' + q.ask + ORDER[q.ask].map(a => `&${a}=${typeof q[a] === 'boolean' ? String(q[a]) : quote(q[a])}`).join('');
  const part = p => { const i = p.indexOf('='); return i < 0 ? [p, ''] : [p.slice(0, i), p.slice(i + 1)]; };
  function parseAddress(s) {
    if (s.includes('#')) s = s.slice(s.indexOf('#') + 1);
    const [head, ...parts] = s.split('&'), [k, name] = part(head);
    if (k !== 'ask' || !QUESTIONS.includes(name)) throw new QuestionError(`Not an ask/1 address: '${s}' (it starts 'ask=' and one of ${QUESTIONS.join(', ')}).`);
    const pairs = parts.map(part);
    if (pairs.map(p => p[0]).join('\0') !== ORDER[name].join('\0') || pairs.length !== ORDER[name].length)
      throw new QuestionError(`Not an ask/1 address: ${name} takes ${ORDER[name].join(', ')}, each once, in that order; got ${pairs.map(p => p[0]).join(', ') || 'none'}.`);
    const q = { ask: name };
    for (const [a, x] of pairs) {
      if (a === 'count_only') {
        if (x !== 'true' && x !== 'false') throw new QuestionError(`Not an ask/1 address: count_only is true or false, not '${x}'.`);
        q[a] = x === 'true';
      } else q[a] = unquote(x);
    }
    return checkQuestion(q);
  }
  // The question's values against ask/1, in jsonschema's words (the engine's refusals).
  const pyRepr = s => { const qt = s.includes("'") && !s.includes('"') ? '"' : "'";
    return qt + s.replace(/[\\\n\r\t]|[\x00-\x1f\x7f]/g, c => ({ '\\': '\\\\', '\n': '\\n', '\r': '\\r', '\t': '\\t' })[c] || '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0'))
      .replace(qt === "'" ? /'/g : /(?!)/g, "\\'") + qt; };
  function checkQuestion(q) {
    const errs = [];
    for (const a of ORDER[q.ask]) {
      const v = q[a];
      if (a === 'area_kind' && !AREA_KINDS.includes(v)) errs.push([a, `${pyRepr(v)} is not one of ['country', 'province', 'basin', 'licence']`]);
      if ((a === 'area' || a === 'unit') && v === '') errs.push([a, "'' should be non-empty"]);
      if (a === 'publisher' && !new RegExp(SLUG).test(v)) errs.push([a, `${pyRepr(v)} does not match '${SLUG}'`]);
      if (a === 'well' && !new RegExp(WELL).test(v)) errs.push([a, `${pyRepr(v)} does not match '${WELL}'`]);
    }
    errs.sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0);
    if (errs.length) throw new QuestionError(`Not an ask/1 question: ${errs[0][0]}: ${errs[0][1]}.`);
    return q;
  }

  // ---- reading the tables: each file against its header's sha256 before use ----
  const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  const gunzip = async bytes => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  // CSV as Python's csv module reads it (comma, double quote, doubled quotes inside, \n or \r\n between rows)
  function parseCsv(text) {
    const rows = [], n = text.length;
    let i = 0;
    while (i < n) {
      let end = text.indexOf('\n', i); if (end < 0) end = n;
      const line = text.charCodeAt(end - 1) === 13 ? text.slice(i, end - 1) : text.slice(i, end);
      if (!line.includes('"')) { rows.push(line.split(',')); i = end + 1; continue; }
      const row = []; let cell = '', q = false, j = i;
      for (; j < n; j++) {
        const c = text[j];
        if (q) { if (c === '"') { if (text[j + 1] === '"') { cell += '"'; j++; } else q = false; } else cell += c; }
        else if (c === '"') q = true;
        else if (c === ',') { row.push(cell); cell = ''; }
        else if (c === '\n' || (c === '\r' && text[j + 1] === '\n')) { if (c === '\r') j++; break; }
        else cell += c;
      }
      row.push(cell); rows.push(row); i = j + 1;
    }
    return rows;
  }
  class Table {
    constructor(name, headerText, header, rows) {
      Object.assign(this, { name, headerText, header, rows });
      this.cols = Object.keys(COLS[name]); this.at = Object.fromEntries(this.cols.map((c, i) => [c, i]));
    }
    cell(row, col) {
      const raw = row[this.at[col]], k = COLS[this.name][col];
      if (raw === '' && k.endsWith('?')) return null;
      if (k === 'a') return raw ? raw.split(' ') : [];
      if (k[0] === 'n') return num(raw);
      return raw;
    }
    asDict(row, cols) { const o = {}; for (const c of cols || this.cols) o[c] = this.cell(row, c); return o; }
  }
  async function readTable(name, get, headerText, progress) {
    const hname = `${name}.json`, want = `${name}/1`;
    let header;
    try { header = JSON.parse(headerText); } catch (e) { throw new TablesError(`${hname}: not JSON (${e.message})`); }
    if (!header || typeof header !== 'object' || header.version !== want)
      throw new TablesError(`${hname}: version ${JSON.stringify(header && header.version !== undefined ? header.version : null)}; this engine reads ${want}`);
    const f = (header.files || []).find(x => x.format === 'csv' || x.format === 'csv-gzip');
    if (!f) throw new TablesError(`${hname}: not a ${want} header: no csv file`);
    let data = await get(f.file, f.bytes, progress);
    const digest = hex(await crypto.subtle.digest('SHA-256', data));
    if (digest !== f.sha256 || data.length !== f.bytes)
      throw new TablesError(`${f.file}: its bytes are not the ones ${hname} names: sha256 ${digest} (${data.length} bytes), the header says ${f.sha256} (${f.bytes} bytes)`);
    if (f.format === 'csv-gzip') data = await gunzip(data);
    const rows = parseCsv(new TextDecoder().decode(data));
    if (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
    const cols = Object.keys(COLS[name]), head = rows.shift() || [];
    if (head.join(',') !== cols.join(',')) throw new TablesError(`${f.file}: the columns are not ${want}'s, in its order`);
    if (rows.length !== header.rows) throw new TablesError(`${f.file}: ${rows.length} rows, ${hname} says ${header.rows}`);
    if (rows.some(r => r.length !== cols.length)) throw new TablesError(`${f.file}: a row without ${cols.length} cells`);
    return new Table(name, headerText, header, rows);
  }
  // A location's tables, kept for the visit: the headers are read at each question, a table anew only when
  // its header changed (the engine's rule), so the wells file is fetched once.
  const held = new Map();
  async function fetchBytes(url, size, progress) {
    let r;
    try { r = await fetch(url); } catch (e) { throw new TablesError(`could not read ${url.split('/').pop()}: ${e.message}`); }
    if (!r.ok) throw new TablesError(`could not read ${url.split('/').pop()}: HTTP ${r.status}`);
    if (!progress || !r.body) return new Uint8Array(await r.arrayBuffer());
    const parts = [], rd = r.body.getReader(); let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress(got, size); }
    const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  async function load(root, names, onFile) {
    const base = root.endsWith('/') ? root : root + '/', mine = held.get(base) || new Map(), got = {};
    held.set(base, mine);
    for (const n of names) {
      if (onFile) onFile(`${n}.json`, null, 0);
      const ht = new TextDecoder().decode(await fetchBytes(base + n + '.json'));
      let t = mine.get(n);
      if (!t || t.headerText !== ht) {
        t = await readTable(n, (file, size, p) => { if (onFile) onFile(file, size, 0); return fetchBytes(base + file, size, p); }, ht,
          onFile && ((g, size) => onFile(null, size, g)));
        mine.set(n, t);
      }
      got[n] = t;
    }
    return new Snapshot(got);
  }

  // ---- answering (src/osd/ask.py: Snapshot, _core, answer) ----
  const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const sorted = xs => [...xs].sort(cmp);
  class Snapshot {
    constructor(t, rows) { this.t = t; this.rows = rows || Object.fromEntries(Object.entries(t).map(([n, x]) => [n, x.rows])); this.ix = new Map(); }
    withheld(w) { const out = {}; for (const [n, t] of Object.entries(this.t)) { const i = t.at.licence; out[n] = this.rows[n].filter(r => !w.has(r[i])); } return new Snapshot(this.t, out); }
    memo(k, build) { if (!this.ix.has(k)) this.ix.set(k, build()); return this.ix.get(k); }
    wells() { return this.memo('wells', () => new Map(this.rows.wells.map(r => [r[0], r]))); }
    inArea(kind, area) {
      return this.memo('area:' + kind, () => {
        const col = this.t.wells.at[kind === 'licence' ? 'licence_area' : kind], ix = new Map();
        for (const r of this.rows.wells) if (r[col]) for (const a of r[col].split(' ')) { if (!ix.has(a)) ix.set(a, []); ix.get(a).push(r[0]); }
        for (const [a, ws] of ix) ix.set(a, sorted(ws));
        return ix;
      }).get(area) || [];
    }
    topsByWell() { return this.memo('tops', () => { const m = new Map(); for (const r of this.rows.tops) { if (!m.has(r[0])) m.set(r[0], []); m.get(r[0]).push(r); } return m; }); }
    units() { return this.memo('units', () => new Map(this.rows.units.map(r => [r[0] + '\0' + r[1], r]))); }
    publishers() { return this.memo('pubs', () => { const m = new Map(); for (const s of this.t.units.header.sources) if (!m.has(s.publisher)) m.set(s.publisher, { name: s.publisher_name, hierarchy: s.hierarchy }); return m; }); }
    areaNames() { return this.t.wells.header.area_names; }
  }
  const topOf = (T, r) => { const d = T.asDict(r); delete d.well; return d; };
  const topKey = (a, b) => (a.top === null) - (b.top === null) || (a.top === null ? 0 : a.top) - (b.top === null ? 0 : b.top) || cmp(a.publisher, b.publisher) || cmp(a.unit, b.unit);
  const pubName = (pubs, p) => (pubs.get(p) || {}).name || p;
  function depth(tops, pubs) {
    if (!tops.length) return null;
    const out = [];
    for (const p of sorted(new Set(tops.map(r => r.publisher)))) {
      for (const end of ['top', 'bottom']) {
        const said = new Set(tops.filter(r => r.publisher === p).map(r => JSON.stringify([r[end + '_measure'], r[end + '_reference'], r.length_unit])));
        const word = end[0].toUpperCase() + end.slice(1);
        if (said.size === 1) { const [m, ref, u] = JSON.parse([...said][0]); out.push(`${word} depths from ${pubName(pubs, p)}: measure ${m}, reference ${ref}, unit ${u}.`); }
        else out.push(`${word} depths from ${pubName(pubs, p)}: stated per row.`);
      }
    }
    return out.join(' ');
  }
  const ruleWords = pub => pub.hierarchy ? ` or of a unit below it in ${pub.name}'s hierarchy` : ` (exactly this unit: ${pub.name} gives no hierarchy)`;
  function core(q, s) {
    const ask = q.ask, W = s.t.wells, wells = s.wells(), names = s.areaNames();
    const out = { refused: null, rule: null, depth: null, counts: { in_scope: null, matched: null, with_publisher_tops: null, without_publisher_tops: null } };
    const refuse = (what, value) => Object.assign(out, { refused: `unknown ${what}`, sentence: `Not in the tables: ${what} ${value}.`, rows: [] });
    if ('area' in q && !Object.prototype.hasOwnProperty.call(names[q.area_kind] || {}, q.area)) return refuse('area', `${q.area_kind} ${q.area}`);
    if ('unit' in q && !s.units().has(q.publisher + '\0' + q.unit)) return refuse('unit', `${q.publisher} ${q.unit}`);
    if (ask === 'units_met_by_well' && !wells.has(q.well)) return refuse('well', q.well);
    const wellRow = (w, tops) => ({ ...W.asDict(wells.get(w), WELL_COLS), tops: [...tops].sort(topKey) });
    if (ask === 'units_met_by_well') {
      const T = s.t.tops, pubs = s.publishers(), w = W.asDict(wells.get(q.well));
      const tops = (s.topsByWell().get(q.well) || []).map(r => topOf(T, r)).sort(topKey);
      const label = `${w.name || w.publisher_id} (${w.well})`;
      out.sentence = tops.length ? `Published tops of ${label}: ${tops.length}, from ${sorted(new Set(tops.map(r => r.publisher))).map(p => pubName(pubs, p)).join(', ')}.`
        : `Published tops of ${label}: none, so which units it met is not known.`;
      Object.assign(out.counts, { in_scope: 1, matched: tops.length });
      out.depth = depth(tops, pubs); out.rows = tops;
      return out;
    }
    let inArea = null, areaLabel;
    if ('area' in q) { inArea = s.inArea(q.area_kind, q.area); areaLabel = `${q.area_kind} ${names[q.area_kind][q.area]} (${q.area})`; }
    if (ask === 'wells_in_area') {
      Object.assign(out.counts, { in_scope: inArea.length, matched: inArea.length });
      out.sentence = `Wells in ${areaLabel}: ${inArea.length}.`;
      out.rows = inArea.map(w => wellRow(w, []));
      return out;
    }
    const T = s.t.tops, units = s.units(), pubs = s.publishers(), p_ = q.publisher, target = q.unit, pub = pubs.get(p_), up = s.t.units.at.parent;
    const reaches = unit => {
      if (!pub.hierarchy) return unit === target;
      const seen = new Set();
      while (unit && !seen.has(unit)) { if (unit === target) return true; seen.add(unit); const r = units.get(p_ + '\0' + unit); unit = r ? r[up] : null; }
      return false;
    };
    const tbw = s.topsByWell(), ip = T.at.publisher, iu = T.at.unit, memo = new Map();
    const reached = u => { if (!memo.has(u)) memo.set(u, reaches(u)); return memo.get(u); };
    out.rule = pub.hierarchy ? 'unit or below' : 'exactly the unit';
    const scope = inArea !== null ? inArea : sorted(wells.keys());
    const withP = scope.filter(w => (tbw.get(w) || []).some(r => r[ip] === p_));
    const hits = new Map();
    for (const w of withP) { const h = tbw.get(w).filter(r => r[ip] === p_ && reached(r[iu])); if (h.length) hits.set(w, h.map(r => topOf(T, r))); }
    const unitName = units.get(p_ + '\0' + target)[s.t.units.at.name], words = ruleWords(pub);
    if (ask === 'wells_reached_unit') {
      Object.assign(out.counts, { in_scope: withP.length, matched: hits.size, with_publisher_tops: withP.length });
      out.sentence = `Wells with a published top of ${unitName}${words}: ${hits.size} of the ${withP.length} wells with published tops from ${pub.name}.`;
    } else {
      const x = withP.length - hits.size, y = scope.length - withP.length;
      Object.assign(out.counts, { in_scope: scope.length, matched: hits.size, with_publisher_tops: x, without_publisher_tops: y });
      out.sentence = `Wells in ${areaLabel} with a published top of ${unitName}${words}: ${hits.size} of ${scope.length}. With published tops from ${pub.name} that do not include it: ${x}. With no published tops from ${pub.name}, so not known: ${y}.`;
    }
    out.rows = sorted(hits.keys()).map(w => wellRow(w, hits.get(w)));
    out.depth = depth([...hits.values()].flat(), pubs);
    return out;
  }
  function leftOut(ask, full, got) {
    if (ask === 'units_met_by_well') { const g = new Set(got.map(canonical)); return new Set(full.map(canonical).filter(c => !g.has(c))).size; }
    const kept = new Map(got.map(r => [r.well, r]));
    let n = 0;
    for (const r of full) {
      if (!kept.has(r.well)) n += 1;
      else { const g = new Set(kept.get(r.well).tops.map(canonical)); n += new Set(r.tops.map(canonical).filter(c => !g.has(c))).size; }
    }
    return n;
  }
  function answer(q, s, withhold = []) {
    const w = new Set(withhold), full = core(q, s);
    let got = w.size && !full.refused ? core(q, s.withheld(w)) : full, left;
    if (got.refused && !full.refused) {
      got = { ...got, refused: 'withheld by terms', sentence: 'Withheld by terms: what the question names.', rule: null, depth: null,
        counts: Object.fromEntries(Object.keys(got.counts).map(k => [k, null])) };
      left = leftOut(q.ask, full.rows, []);
    } else left = got !== full ? leftOut(q.ask, full.rows, got.rows) : 0;
    return {
      version: 'ask/1', question: q, address: address(q), refused: got.refused, rule: got.rule,
      counts: { ...got.counts, left_out_by_terms: left },
      sentence: got.sentence + (left ? ` Rows left out by terms: ${left}.` : ''),
      depth: got.depth,
      rows: q.count_only || got.refused ? [] : got.rows,
      tables: NEEDS[q.ask].map(t => {
        const h = s.t[t].header, pairs = new Map();
        for (const x of h.sources) for (const i of x.inputs) pairs.set(JSON.stringify([x.source, i.read]), [x.source, i.read]);
        return { table: h.version, built: h.built, sources: [...pairs.values()].sort((a, b) => cmp(a[0], b[0]) || cmp(a[1], b[1])).map(([source, read]) => ({ source, read })) };
      }),
    };
  }
  async function ask(question, root, { withhold = [], onFile } = {}) {
    const q = typeof question === 'string' ? parseAddress(question) : checkQuestion(question);
    return answer(q, await load(root, NEEDS[q.ask], onFile), withhold);
  }
  window.osdAskEngine = { ask, answer, load, parseAddress, address, canonical, AskError, QuestionError, TablesError };
})();
