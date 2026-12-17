// TEMPORARY: find the per-seat grid (available vs blocked/sold).
import { withPage, shutdownBrowser } from '../src/browser.js';
const SEAT_URL = 'https://in.bookmyshow.com/movies/chennai/seat-layout/ET00526290/PVPZ/41559/20261219';
await withPage(async (page) => {
  const api = [];
  page.on('response', async (r) => {
    const u = r.url();
    if (!/bookmyshow\.com\/api\//.test(u)) return;
    try { const t = await r.text(); api.push({ u, s: r.status(), len: t.length, t }); } catch {}
  });
  await page.goto('https://in.bookmyshow.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.goto(SEAT_URL, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(5000);
  const before = api.length;

  // "How many seats?" → pick 2, then Select Seats.
  const clicked = await page.evaluate(() => {
    const two = [...document.querySelectorAll('body *')].find((e) => !e.children.length && (e.textContent || '').trim() === '2');
    if (two) { two.click(); return 'qty'; }
    return 'no-qty';
  });
  await page.waitForTimeout(2500);
  const clicked2 = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('body *')].find((e) => !e.children.length && /select seats?|continue|proceed/i.test((e.textContent || '').trim()));
    if (btn) { btn.click(); return (btn.textContent || '').trim(); }
    return 'no-btn';
  });
  await page.waitForTimeout(7000);
  console.log('qty:', clicked, '| btn:', clicked2, '| url:', page.url());
  console.log('body:', (await page.evaluate(() => document.body.innerText)).slice(0, 700).replace(/\n/g, ' | '));

  console.log('\n--- api AFTER quantity ---');
  for (const a of api.slice(before)) {
    const seatish = /seatLayout|"seats"|rowDesc|seatStatus|"SeatsLayout"|availStatus/i.test(a.t);
    console.log(`${a.s} len=${a.len} seatish=${seatish} ${a.u.slice(0, 190)}`);
    if (seatish) console.log('   ', a.t.slice(0, 2500));
  }
  // Does the rendered DOM carry seat labels + state?
  const dom = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.children.length) continue;
      const t = (el.textContent || '').trim();
      if (!/^[A-Z]{1,2}[- ]?\d{1,3}$/.test(t)) continue;
      const cs = getComputedStyle(el);
      const p = el.parentElement;
      out.push({ t, color: cs.color, bg: cs.backgroundColor, border: cs.borderColor, cls: (el.className || '').toString().slice(0, 40), pcls: (p?.className || '').toString().slice(0, 40), aria: el.getAttribute('aria-label') || p?.getAttribute('aria-label') || '' });
      if (out.length > 25) break;
    }
    return out;
  });
  console.log('\n--- seat-looking DOM nodes ---');
  console.log(JSON.stringify(dom, null, 1).slice(0, 2500));
});
await shutdownBrowser();
