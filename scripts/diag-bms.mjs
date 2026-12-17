// TEMPORARY: legacy getData.bms + a real (trusted) click through quantity.
import { withPage, shutdownBrowser } from '../src/browser.js';
const SEAT_URL = 'https://in.bookmyshow.com/movies/chennai/seat-layout/ET00526290/PVPZ/41559/20261219';
await withPage(async (page) => {
  const api = [];
  page.on('response', async (r) => {
    const u = r.url();
    if (!/bookmyshow\.com/.test(u) || /\.(png|jpg|webp|svg|css|woff2?|js)(\?|$)/.test(u)) return;
    try { const t = await r.text(); api.push({ u, s: r.status(), len: t.length, t }); } catch {}
  });
  await page.goto('https://in.bookmyshow.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1500);

  console.log('=== legacy getData.bms ===');
  const legacy = await page.evaluate(async () => {
    const urls = [
      '/serv/getData.bms?cmd=GETSEATLAYOUT&venueCode=PVPZ&sessionId=41559&eventCode=ET00526290&dateCode=20261219&regionCode=CHEN',
      '/serv/getData.bms?cmd=GETSEATLAYOUT&f=json&venueCode=PVPZ&sessionId=41559&eventCode=ET00526290&dateCode=20261219&regionCode=CHEN',
    ];
    const out = [];
    for (const u of urls) {
      try { const r = await fetch(u); const t = await r.text(); out.push({ u, s: r.status, len: t.length, head: t.slice(0, 700) }); }
      catch (e) { out.push({ u, err: e.message }); }
    }
    return out;
  });
  for (const l of legacy) console.log(`${l.s} len=${l.len} ${l.u.slice(0, 120)}\n   ${(l.head || l.err || '').replace(/\s+/g, ' ').slice(0, 600)}`);

  await page.goto(SEAT_URL, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(5000);
  const before = api.length;

  // Real pointer clicks (trusted events) through the quantity sheet.
  try {
    await page.getByText('2', { exact: true }).first().click({ timeout: 8000 });
    console.log('clicked qty 2');
    await page.waitForTimeout(2000);
  } catch (e) { console.log('qty click failed:', e.message.slice(0, 80)); }
  try {
    await page.getByText(/select seats/i).first().click({ timeout: 8000 });
    console.log('clicked Select Seats');
  } catch (e) { console.log('select click failed:', e.message.slice(0, 80)); }
  await page.waitForTimeout(8000);
  console.log('url:', page.url());
  console.log('body:', (await page.evaluate(() => document.body.innerText)).slice(0, 800).replace(/\n/g, ' | '));
  console.log('\n--- responses after click ---');
  for (const a of api.slice(before)) {
    const grid = /seatStatus|rowDesc|"seats"|SeatLayout|availStatus|"GRID"/i.test(a.t);
    console.log(`${a.s} len=${a.len} grid=${grid} ${a.u.slice(0, 170)}`);
    if (grid && a.len > 2000) console.log('   ', a.t.slice(0, 2000));
  }
  console.log('\ncanvas count:', await page.evaluate(() => document.querySelectorAll('canvas').length));
});
await shutdownBrowser();
