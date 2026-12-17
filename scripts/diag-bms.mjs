// TEMPORARY: dump the seatlayout API fully + try grid endpoints.
import { withPage, shutdownBrowser } from '../src/browser.js';
const SEAT_URL = 'https://in.bookmyshow.com/movies/chennai/seat-layout/ET00526290/PVPZ/41559/20261219';
await withPage(async (page) => {
  await page.goto('https://in.bookmyshow.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.goto(SEAT_URL, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(5000);

  const full = await page.evaluate(async () => {
    const r = await fetch('/api/movies-data/seatlayout/v1/primary?eventCode=ET00526290&dateCode=20261219&regionCode=CHEN&venueCode=PVPZ', { headers: { accept: 'application/json' } });
    return await r.text();
  });
  console.log('=== primary full (', full.length, ') ===');
  console.log(full);

  const cands = [
    '/api/movies-data/seatlayout/v1/secondary?eventCode=ET00526290&dateCode=20261219&regionCode=CHEN&venueCode=PVPZ&sessionId=41559',
    '/api/movies-data/seatlayout/v2/primary?eventCode=ET00526290&dateCode=20261219&regionCode=CHEN&venueCode=PVPZ&sessionId=41559',
    '/api/movies-data/seatlayout/v1/seats?eventCode=ET00526290&dateCode=20261219&regionCode=CHEN&venueCode=PVPZ&sessionId=41559',
    '/api/movies-data/seatlayout/v1/primary?eventCode=ET00526290&dateCode=20261219&regionCode=CHEN&venueCode=PVPZ&sessionId=41559&fullSeatLayout=true',
    '/serv/getData?cmd=GETSEATLAYOUT&venueCode=PVPZ&sessionId=41559&eventCode=ET00526290&dateCode=20261219&regionCode=CHEN',
  ];
  console.log('\n=== candidates ===');
  const res = await page.evaluate(async (cands) => {
    const out = [];
    for (const c of cands) {
      try {
        const r = await fetch(c, { headers: { accept: 'application/json' } });
        const t = await r.text();
        out.push({ c, s: r.status, len: t.length, grid: /seatStatus|rowDesc|"seats"|SeatLayout|AVAIL/i.test(t), head: t.slice(0, 900) });
      } catch (e) { out.push({ c, err: e.message }); }
    }
    return out;
  }, cands);
  for (const r of res) console.log(`\n${r.s} len=${r.len} grid=${r.grid} ${r.c}\n   ${(r.head || r.err || '').slice(0, 900)}`);
});
await shutdownBrowser();
