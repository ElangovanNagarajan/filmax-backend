// One picture of a show's seat map, fetched only when the user asks for it.
//
// Why a picture and not data: BookMyShow draws the map on stacked <canvas>
// layers and decrypts its seat-status payload in the browser, so there is no
// readable per-seat feed. The rendered map, though, needs no login and is
// perfectly legible — row letters, seat numbers, grey for taken, green outline
// for free. So the honest division of labour is: the server fetches the page
// once and sends the image; the person reads it.
//
// Why the limits below are not optional: on 2026-12-18 a burst of six seat-page
// loads in ten minutes got the runner's IP served "you have been blocked".
// The show alerts are the app's whole point, so seat views must never put that
// at risk. Everything here exists to keep this looking like a person glancing
// at a page, because that is all it is.
import { withPage } from '../browser.js';

const CACHE_MS = 3 * 60 * 1000;      // re-use a picture this fresh, no refetch
const MIN_GAP_MS = 45 * 1000;        // never two fetches closer than this
const MAX_PER_HOUR = 12;
const MAX_PER_DAY = 60;

const cache = new Map();             // seatUrl -> { at, shot }
let lastFetchAt = 0;
let fetchLog = [];                   // timestamps, trimmed to the last day

function allowance(now) {
  fetchLog = fetchLog.filter((t) => now - t < 86400e3);
  const hour = fetchLog.filter((t) => now - t < 3600e3).length;
  if (fetchLog.length >= MAX_PER_DAY) return 'daily limit reached — try tomorrow';
  if (hour >= MAX_PER_HOUR) return 'hourly limit reached — try again later';
  if (now - lastFetchAt < MIN_GAP_MS) return `one view per ${MIN_GAP_MS / 1000}s — try again in a moment`;
  return null;
}

/**
 * @param {string} seatUrl a BookMyShow /seat-layout/ URL
 * @returns {Promise<{ image: string, at: string, cached: boolean } | { error: string, image?: string, at?: string }>}
 *          image is a base64 JPEG (no data: prefix).
 */
export async function captureSeatMap(seatUrl) {
  if (!/^https:\/\/in\.bookmyshow\.com\/.*\/seat-layout\//.test(seatUrl || '')) {
    return { error: 'not a BookMyShow seat page' };
  }
  const now = Date.now();
  const hit = cache.get(seatUrl);
  if (hit && now - hit.at < CACHE_MS) {
    return { image: hit.shot, at: new Date(hit.at).toISOString(), cached: true };
  }
  const blocked = allowance(now);
  if (blocked) {
    // Rather hand back a slightly stale picture than make a request we have
    // decided not to make.
    if (hit) return { image: hit.shot, at: new Date(hit.at).toISOString(), cached: true, note: blocked };
    return { error: blocked };
  }

  lastFetchAt = now;
  fetchLog.push(now);

  return await withPage(async (page) => {
    await page.goto('https://in.bookmyshow.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const resp = await page.goto(seatUrl, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => null);
    await page.waitForTimeout(5000);

    const body = await page.evaluate(() => document.body.innerText.slice(0, 200)).catch(() => '');
    if (/you have been blocked|unable to access/i.test(body)) {
      return { error: 'BookMyShow blocked this request — the show alerts are unaffected' };
    }
    if (resp && resp.status() >= 400) return { error: `BookMyShow returned ${resp.status()}` };

    // The seat map is already drawn; the "How many seats?" sheet simply sits on
    // top of it. Hide overlays in our own view so the picture shows the seats —
    // including the middle rows the sheet covers. Every canvas layer is kept:
    // one holds the seats, another the row letters.
    const shown = await page.evaluate(() => {
      const canvases = [...document.querySelectorAll('canvas')];
      if (!canvases.length) return -1;
      const main = canvases
        .map((c) => ({ c, r: c.getBoundingClientRect() }))
        .sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height)[0];
      const keep = new Set();
      for (const c of canvases) for (let el = c; el; el = el.parentElement) keep.add(el);
      const cr = main.r;
      let n = 0;
      for (const el of document.querySelectorAll('body *')) {
        if (keep.has(el) || el.tagName === 'CANVAS' || el.querySelector('canvas')) continue;
        const cs = getComputedStyle(el);
        if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const overlaps = r.right > cr.left && r.left < cr.right && r.bottom > cr.top && r.top < cr.bottom;
        if (overlaps && r.width * r.height > cr.width * cr.height * 0.05) { el.style.display = 'none'; n++; }
      }
      // The sheet dims the map behind it; undim the layers we kept.
      for (const c of canvases) for (let el = c; el && el !== document.body; el = el.parentElement) el.style.opacity = '1';
      return n;
    });
    if (shown === -1) return { error: 'seat map did not render' };
    await page.waitForTimeout(800);

    const buf = await page.screenshot({ type: 'jpeg', quality: 68 });
    const shot = buf.toString('base64');
    cache.set(seatUrl, { at: Date.now(), shot });
    // Keep the cache small — it holds base64 images.
    if (cache.size > 8) cache.delete(cache.keys().next().value);
    return { image: shot, at: new Date().toISOString(), cached: false };
  }).catch((e) => ({ error: `could not load the seat page (${String(e.message || e).slice(0, 60)})` }));
}
