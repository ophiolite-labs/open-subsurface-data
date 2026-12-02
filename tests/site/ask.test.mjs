// E61: Ask on the site. The module's answerer against the 18 goldens of ask/1 over the fixture tables (served
// by a route, as the site serves data/tables/), the file checks, and (slice 2) the panel and the marks.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, serve, launch, errorsOf } from './harness.mjs';
import { frontOffline } from './front-harness.mjs';

const FIX = join(ROOT, 'tests', 'fixtures', 'ask');
const CALLS = JSON.parse(await readFile(join(FIX, 'golden', 'calls.json'), 'utf8'));
let server, browser;
before(async () => { server = await serve(); browser = await launch(); });
after(async () => { await browser.close(); server.close(); });

// The fixture tables at data/tables/ (the page's own address for them); `tamper` changes one file's bytes.
export async function fixtureTables(context, { tamper, log } = {}) {
  await context.route(/\/data\/tables\/[^/]+$/, async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    let body;
    try { body = await readFile(join(FIX, 'tables', name)); } catch { return route.fulfill({ status: 404, body: '' }); }
    if (tamper === name) body = Buffer.concat([body.subarray(0, body.length - 2), Buffer.from('9\n')]);
    if (log) log.push(name);
    return route.fulfill({ body, contentType: name.endsWith('.json') ? 'application/json' : 'text/csv' });
  });
}

async function engine(opts) {
  const context = await browser.newContext();
  await frontOffline(context);
  await fixtureTables(context, opts);
  const page = await context.newPage(), errors = errorsOf(page);
  await page.goto(server.url + 'how.html');
  await page.addScriptTag({ url: server.url + 'ask.js' });
  return { context, page, errors };
}

test('E61 (acceptance 1) all 18 goldens: the module\'s canonical answer equals the golden\'s, byte for byte', async () => {
  const { context, page, errors } = await engine();
  assert.equal(CALLS.length, 18);
  for (const c of CALLS) {
    const want = (await readFile(join(FIX, 'golden', c.golden), 'utf8')).replace(/\n$/, '');
    const got = await page.evaluate(async ({ q, w }) => { const E = window.osdAskEngine; return E.canonical(await E.ask(q, 'data/tables/', { withhold: w })); },
      { q: c.question, w: c.withhold });
    assert.equal(got, want, c.golden);
    if (!c.withhold.length) {   // the same answer from the address form
      const addr = JSON.parse(want).address;
      assert.equal(await page.evaluate(async a => { const E = window.osdAskEngine; return E.canonical(await E.ask(a, 'data/tables/')); }, addr), want, `${c.golden} by its address`);
    }
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('E61 (acceptance 3, the answerer) addresses refused in the engine\'s words: unknown, out of order, missing, bad values', async () => {
  const { context, page, errors } = await engine();
  const refusal = a => page.evaluate(async a => { try { await window.osdAskEngine.ask(a, 'data/tables/'); return null; } catch (e) { return e.message; } }, a);
  // The sentences are src/osd/ask.py's (parse_address, check_question with jsonschema 4's words).
  assert.equal(await refusal('ask=wells_in_area&area_kind=licence&area=ZZ:9046&colour=red&count_only=false'),
    'Not an ask/1 address: wells_in_area takes area_kind, area, count_only, each once, in that order; got area_kind, area, colour, count_only.');
  assert.equal(await refusal('ask=wells_in_area&area=ZZ:9046&area_kind=licence&count_only=false'),
    'Not an ask/1 address: wells_in_area takes area_kind, area, count_only, each once, in that order; got area, area_kind, count_only.');
  assert.equal(await refusal('ask=wells_in_area&area_kind=licence&area=ZZ:9046'),
    'Not an ask/1 address: wells_in_area takes area_kind, area, count_only, each once, in that order; got area_kind, area.');
  assert.equal(await refusal('ask=wells_everywhere&count_only=false'),
    "Not an ask/1 address: 'ask=wells_everywhere&count_only=false' (it starts 'ask=' and one of wells_in_area, wells_reached_unit, wells_in_area_reached_unit, units_met_by_well).");
  assert.equal(await refusal('ask=wells_in_area&area_kind=licence&area=ZZ:9046&count_only=yes'), "Not an ask/1 address: count_only is true or false, not 'yes'.");
  assert.equal(await refusal('ask=wells_in_area&area_kind=block&area=ZZ:9046&count_only=false'),
    "Not an ask/1 question: area_kind: 'block' is not one of ['country', 'province', 'basin', 'licence'].");
  assert.equal(await refusal('ask=wells_reached_unit&publisher=Fix%20A&unit=F1&count_only=false'),
    "Not an ask/1 question: publisher: 'Fix A' does not match '^[a-z0-9]+(-[a-z0-9]+)*$'.");
  assert.deepEqual(errors, []);
  await context.close();
});

test('E61 (acceptance 3, the files) a table whose bytes are not the ones its header names is refused, with both digests', async () => {
  const { context, page, errors } = await engine({ tamper: 'wells.csv' });
  const msg = await page.evaluate(async () => { try { await window.osdAskEngine.ask('ask=wells_in_area&area_kind=licence&area=ZZ:9046&count_only=false', 'data/tables/'); return null; } catch (e) { return [e.constructor.name, e.message]; } });
  assert.equal(msg[0], 'TablesError');
  assert.match(msg[1], /^wells\.csv: its bytes are not the ones wells\.json names: sha256 [0-9a-f]{64} \(1300 bytes\), the header says d1f2305a3ab3ff63fa40acfbe03cf14c1e7cec30c75d9d050e3d563958f93b8f \(1300 bytes\)$/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('E61 only the tables the question needs are fetched (wells_in_area: the wells pair), each once per visit', async () => {
  const log = [];
  const { context, page } = await engine({ log });
  await page.evaluate(() => window.osdAskEngine.ask('ask=wells_in_area&area_kind=licence&area=ZZ:9046&count_only=false', 'data/tables/'));
  assert.deepEqual(log, ['wells.json', 'wells.csv']);
  await page.evaluate(() => window.osdAskEngine.ask('ask=wells_in_area_reached_unit&area_kind=licence&area=ZZ:9046&publisher=fixa&unit=F1&count_only=false', 'data/tables/'));
  assert.deepEqual(log, ['wells.json', 'wells.csv', 'wells.json', 'tops.json', 'tops.csv', 'units.json', 'units.csv'], 'the wells file not fetched again; the headers are read at each question');
  await context.close();
});
