// TEMPORARY: can we read per-seat availability (blocked vs free)?
import { withPage, shutdownBrowser } from '../src/browser.js';
const SEAT_URL = 'https://in.bookmyshow.com/movies/chennai/seat-layout/ET00526290/PVPZ/41559/20261219';
await withPage(async (page) => {
  const api = [];
  page.on('response', async (r) => {
    const u = r.url();
    if (!/bookmyshow\.com\/api\//.test(u)) return;
    try { api.push({ u, status: r.status(), body: (await r.text()).slice(0, 400) }); } catch {}
  });
  await page.goto('https://in.bookmyshow.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.goto(SEAT_URL, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => console.log('nav:', e.message.slice(0, 60)));
  await page.waitForTimeout(6000);
  console.log('url ->', page.url());
  const body = await page.evaluate(() => document.body.innerText.slice(0, 500));
  console.log('body:', body.replace(/\n/g, ' | '));
  console.log('\n--- api calls seen ---');
  for (const a of api) console.log(a.status, a.u.slice(0, 170), '\n   ', a.body.replace(/\s+/g, ' ').slice(0, 300));

  // Call the seat-layout API directly from the page (cookies + headers intact).
  const direct = await page.evaluate(async () => {
    const tries = [
      '/api/movies-data/seatlayout/v1/primary?eventCode=ET00526290&dateCode=20261219&regionCode=CHEN&venueCode=PVPZ',
      '/api/movies-data/seatlayout/v1/primary?eventCode=ET00526290&dateCode=20261219&regionCode=CHEN&venueCode=PVPZ&sessionId=41559',
    ];
    const out = [];
    for (const t of tries) {
      try {
        const r = await fetch(t, { headers: { accept: 'application/json' } });
        const txt = await r.text();
        out.push({ t, status: r.status, len: txt.length, head: txt.slice(0, 1200) });
      } catch (e) { out.push({ t, err: e.message }); }
    }
    return out;
  });
  console.log('\n--- direct API ---');
  for (const d of direct) console.log(JSON.stringify(d).slice(0, 2000), '\n');
});
await shutdownBrowser();
