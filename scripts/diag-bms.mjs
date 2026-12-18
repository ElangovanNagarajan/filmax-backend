// TEMPORARY: can we get a clean, legible shot of the seat map (the quantity
// sheet covers the middle rows — the ones that matter)?
import { withPage, shutdownBrowser } from '../src/browser.js';
import fs from 'node:fs/promises';
const SEAT_URL = 'https://in.bookmyshow.com/movies/chennai/seat-layout/ET00526290/PVPZ/41559/20261219';
await withPage(async (page) => {
  await page.goto('https://in.bookmyshow.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1200);
  await page.goto(SEAT_URL, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(6000);

  // Hide overlays drawn ON TOP of the map in our own browser view: the
  // "How many seats?" sheet and its dimming backdrop. Nothing is bypassed —
  // the map underneath is already rendered and needs no login.
  const removed = await page.evaluate(() => {
    let n = 0;
    const vw = innerWidth, vh = innerHeight;
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
      const r = el.getBoundingClientRect();
      const coversMiddle = r.width > vw * 0.25 && r.height > vh * 0.15 && r.top < vh * 0.75 && r.bottom > vh * 0.25;
      const isBackdrop = r.width > vw * 0.9 && r.height > vh * 0.9 && Number(cs.zIndex || 0) > 0;
      if (el.querySelector('canvas')) continue;            // never the map itself
      if (coversMiddle || isBackdrop) { el.style.display = 'none'; n++; }
    }
    // Undim whatever the backdrop faded.
    for (const el of document.querySelectorAll('body *')) {
      const o = parseFloat(getComputedStyle(el).opacity || '1');
      if (o > 0 && o < 1) el.style.opacity = '1';
    }
    return n;
  });
  await page.waitForTimeout(800);
  console.log('overlays hidden:', removed);
  console.log('body now:', (await page.evaluate(() => document.body.innerText)).slice(0, 160).replace(/\n/g, ' | '));

  const box = await page.evaluate(() => {
    const c = [...document.querySelectorAll('canvas')].map((x) => x.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    return c ? { x: Math.max(0, c.x), y: Math.max(0, c.y), width: Math.min(c.width, innerWidth), height: Math.min(c.height, innerHeight) } : null;
  });
  console.log('canvas box:', JSON.stringify(box));
  await page.screenshot({ path: 'seat.png', type: 'jpeg', quality: 72, clip: box || undefined });
  const st = await fs.stat('seat.png');
  console.log('jpeg bytes:', st.size);
});
await shutdownBrowser();
