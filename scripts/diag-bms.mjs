// TEMPORARY: where is the canvas seat grid's data?
import { withPage, shutdownBrowser } from '../src/browser.js';
const SEAT_URL = 'https://in.bookmyshow.com/movies/chennai/seat-layout/ET00526290/PVPZ/41559/20261219';
await withPage(async (page) => {
  const all = [];
  page.on('response', async (r) => {
    try { const t = await r.text(); all.push({ u: r.url(), s: r.status(), len: t.length, t }); } catch { all.push({ u: r.url(), s: r.status(), len: -1, t: '' }); }
  });
  await page.goto('https://in.bookmyshow.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.goto(SEAT_URL, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(9000);

  // 1. Any response that smells like a seat grid (row letters + seat numbers).
  console.log('=== responses mentioning seat-grid markers ===');
  for (const a of all) {
    if (a.len < 500) continue;
    const hits = ['seatStatus', 'rowDesc', 'SeatLayout', 'seatsLayout', 'strSeats', 'seatNo', 'GRID_', 'areaCatCode'].filter((k) => a.t.includes(k));
    if (hits.length) console.log(`${a.s} len=${a.len} [${hits}] ${a.u.slice(0, 150)}`);
  }
  console.log('\ntotal responses:', all.length);

  // 2. Walk window state for anything holding seat rows.
  const state = await page.evaluate(() => {
    const res = { globals: [], samples: [] };
    const seatish = (s) => /"seatStatus"|"rowDesc"|"seatNo"|"strSeats"|SEAT_AVAIL/i.test(s);
    for (const k of Object.keys(window)) {
      let v; try { v = window[k]; } catch { continue; }
      if (!v || typeof v !== 'object') continue;
      let s; try { s = JSON.stringify(v); } catch { continue; }
      if (!s || s.length < 500) continue;
      if (seatish(s)) {
        res.globals.push({ k, len: s.length });
        const i = s.search(/"seatStatus"|"rowDesc"|"seatNo"|"strSeats"/i);
        res.samples.push(s.slice(Math.max(0, i - 500), i + 1500));
      }
    }
    return res;
  });
  console.log('\n=== window globals with seat data ===');
  console.log(JSON.stringify(state.globals));
  for (const s of state.samples.slice(0, 2)) console.log('\nSAMPLE:', s);

  // 3. Grab the canvas legend colours and whether seats are drawn as images.
  console.log('\ncanvases:', await page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => `${c.width}x${c.height}`)));
});
await shutdownBrowser();
