// E55 evidence (slice A, then B): laptop (1280x800) and phone (393x690) screenshots into docs/program/evidence/e55/.
// Offline over site/data; one row of the view is shown blocked (no record in the build is) to show the plus in line.
// Run by hand: node docs/program/evidence/e55/shots.mjs
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, serve, launch } from '../../../../tests/site/harness.mjs';
import { frontOffline, frontReady } from '../../../../tests/site/front-harness.mjs';

const OUT = join(ROOT, 'docs', 'program', 'evidence', 'e55');
const committed = JSON.parse(await readFile(join(ROOT, 'site', 'data', 'records.json'), 'utf8'));
const server = await serve(), browser = await launch();
const VIEW = 'map=5.00/57.0000/3.0000';
const LAPTOP = { width: 1280, height: 800 }, PHONE = { viewport: { width: 393, height: 690 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
async function open(opts, hash, blocked) {
  const context = await browser.newContext(opts);
  await frontOffline(context, []);
  if (blocked) await context.route('**/data/records.json', r => r.fulfill({ json: { ...committed,
    records: committed.records.map(x => x.id === blocked ? { ...x, blocked_since: '2026-10-21T08:00:00Z' } : x) } }));
  const page = await context.newPage();
  await page.goto(server.url + '#' + hash);
  await frontReady(page);
  return { context, page };
}
try {
  let v = await open({ viewport: LAPTOP }, VIEW);
  const second = await v.page.locator('#list > ul > li').nth(1).getAttribute('data-id');
  await v.context.close();
  v = await open({ viewport: LAPTOP }, VIEW, second);
  await v.page.locator('#list > ul > li').nth(2).locator('.acc').hover();
  await v.page.screenshot({ path: join(OUT, 'a-laptop-front.png') });
  await v.page.locator('#list > ul > li').first().click();
  await v.page.locator('#detail .pub .acc').focus();
  await v.page.screenshot({ path: join(OUT, 'a-laptop-opened-row-tooltip.png') });
  await v.context.close();
  v = await open(PHONE, VIEW, second);
  await v.page.screenshot({ path: join(OUT, 'a-phone-front.png') });
  await v.context.close();
  // Slice B: rows at every level (the build's records are all L0 until verify runs), the bar at the top, one chip pressed.
  const levelled = { ...committed, records: committed.records.map((x, i) => ({ ...x, level: `L${i % 5}` })) };
  for (const [name, opts] of [['b-laptop-bar', { viewport: LAPTOP }], ['b-phone-bar', PHONE]]) {
    const context = await browser.newContext(opts);
    await frontOffline(context, []);
    await context.route('**/data/records.json', r => r.fulfill({ json: levelled }));
    const page = await context.newPage();
    await page.goto(server.url + '#' + VIEW); await frontReady(page);
    await page.screenshot({ path: join(OUT, `${name}.png`) });
    await page.locator('#checks .chip', { hasText: /^Files checked$/ }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(OUT, `${name}-files-checked.png`) });
    await context.close();
  }
  { const context = await browser.newContext({ viewport: LAPTOP }); await frontOffline(context, []);
    await context.route('**/data/records.json', r => r.fulfill({ json: levelled }));
    const page = await context.newPage();
    await page.goto(server.url + 'how.html#levels'); await page.waitForLoadState('networkidle');
    await page.screenshot({ path: join(OUT, 'b-laptop-how.png') });
    await page.goto(server.url + 'status.html'); await page.waitForFunction(() => document.querySelectorAll('#status tbody tr').length > 0);
    await page.screenshot({ path: join(OUT, 'b-laptop-status.png') });
    await context.close(); }
} finally { await browser.close(); server.close(); }
