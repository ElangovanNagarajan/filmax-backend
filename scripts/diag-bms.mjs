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
    const canvases = [...document.querySelectorAll('canvas')];
    const canvas = canvases.sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height
      - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0];
    if (!canvas) return -1;
    // The map is drawn across SEVERAL stacked canvases — one holds the seats,
    // another the row letters. Hiding any of them loses part of the picture.
    const keep = new Set();
    for (const c of canvases) for (let el = c; el; el = el.parentElement) keep.add(el);
    const cr = canvas.getBoundingClientRect();
    let n = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (keep.has(el) || el.tagName === 'CANVAS' || el.querySelector('canvas')) continue;
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // Overlaps the map and is stacked over it -> it is covering seats.
      const overlaps = r.right > cr.left && r.left < cr.right && r.bottom > cr.top && r.top < cr.bottom;
      if (overlaps && r.width * r.height > cr.width * cr.height * 0.05) { el.style.display = 'none'; n++;
        (window.__hidden ||= []).push(`${el.tagName}.${(el.className || '').toString().slice(0, 24)} ${Math.round(r.width)}x${Math.round(r.height)}`); }
    }
    // Undim anything the backdrop faded (the map is drawn at reduced opacity
    // while the sheet is up).
    for (let el = canvas; el && el !== document.body; el = el.parentElement) el.style.opacity = '1';
    return n;
  });
  await page.waitForTimeout(800);
  console.log('overlays hidden:', removed);
  console.log('body now:', (await page.evaluate(() => document.body.innerText)).slice(0, 160).replace(/\n/g, ' | '));

  console.log('hidden detail:', JSON.stringify(await page.evaluate(() => window.__hidden || [])));
  console.log('row letters still shown:', await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.children.length) continue;
      const t = (el.textContent || '').trim();
      if (!/^[A-O]$/.test(t)) continue;
      const cs = getComputedStyle(el);
      out.push(`${t}:${cs.display !== 'none' && parseFloat(cs.opacity || '1') > 0.3 ? 'visible' : 'HIDDEN'}`);
    }
    return out.join(' ');
  }));
  const box = await page.evaluate(() => {
    const c = [...document.querySelectorAll('canvas')].map((x) => x.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    return c ? { x: Math.max(0, c.x), y: Math.max(0, c.y), width: Math.min(c.width, innerWidth), height: Math.min(c.height, innerHeight) } : null;
  });
  console.log('canvas box:', JSON.stringify(box));
  await page.screenshot({ path: 'seat.png', type: 'jpeg', quality: 68 });
  const st = await fs.stat('seat.png');
  console.log('jpeg bytes:', st.size);
});
await shutdownBrowser();
