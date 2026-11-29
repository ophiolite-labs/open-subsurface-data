// E53 acceptance 2, run once on main before the switch: opens each hash of
// tests/fixtures/site/old-links.txt on the OLD front page (site/index.html + app.js) and writes what
// it listed to tests/fixtures/site/old-links.expected.json. Kept as the record of how the expectation
// was taken; the old page it reads is deleted by the same PR.
//   node docs/program/evidence/e53/record-old-links.mjs   (after `make build`)
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, serve, launch, offline, errorsOf, ready } from '../../../../tests/site/harness.mjs';

const links = (await readFile(join(ROOT, 'tests/fixtures/site/old-links.txt'), 'utf8'))
  .split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
const records = JSON.parse(await readFile(join(ROOT, 'site/data/records.json'), 'utf8'));
const server = await serve(), browser = await launch();
const out = { recorded: new Date().toISOString().slice(0, 10), page: 'old front page (site/index.html, app.js) at ' +
  (process.env.OSD_COMMIT || 'main'), catalogue: (Array.isArray(records) ? records : records.records).map(r => r.id).sort(), links: [] };
for (const hash of links) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await offline(context);
  await context.route(u => u.pathname.endsWith('/sw.js'), r => r.fulfill({ body: '// off', contentType: 'text/javascript' }));
  const page = await context.newPage(), errors = errorsOf(page);
  await page.goto(server.url + '#' + hash);
  await ready(page);
  const got = await page.evaluate(() => ({
    listed: [...document.querySelectorAll('#list li[data-id]')].map(li => li.dataset.id),
    selected: document.querySelector('#detail:not([hidden])') ? (new URLSearchParams(location.hash.slice(1)).get('sel')) : null,
    picked: [...document.querySelectorAll('#basket:not([hidden]) li[data-id]')].map(li => li.dataset.id) }));
  if (errors.length) throw new Error(`${hash}: ${errors.join('; ')}`);
  out.links.push({ hash, ...got });
  console.log(hash, got.listed.length, got.selected, got.picked.join(','));
  await context.close();
}
await browser.close(); server.close();
await writeFile(join(ROOT, 'tests/fixtures/site/old-links.expected.json'), JSON.stringify(out, null, 1) + '\n');
