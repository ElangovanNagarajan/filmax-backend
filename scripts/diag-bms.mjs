// TEMPORARY, one-off exploration: can a screenshot of the seat page show seat
// availability? Not a crawler — a single page view, run once, to answer the
// question with evidence.
import { withPage, shutdownBrowser } from '../src/browser.js';
import fs from 'node:fs/promises';
const SEAT_URL = 'https://in.bookmyshow.com/movies/chennai/seat-layout/ET00526290/PVPZ/41559/20261219';
await withPage(async (page) => {
  await page.goto('https://in.bookmyshow.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.goto(SEAT_URL, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(6000);

  const report = async (tag) => {
    const info = await page.evaluate(() => {
      const cs = [...document.querySelectorAll('canvas')];
      return cs.map((c) => {
        let filled = 0, total = 0;
        try {
          const ctx = c.getContext('2d');
          const d = ctx.getImageData(0, 0, Math.min(c.width, 600), Math.min(c.height, 600)).data;
          for (let i = 0; i < d.length; i += 4 * 20) { total++; if (d[i + 3] > 10) filled++; }
        } catch (e) { return `${c.width}x${c.height} readback-blocked: ${e.message.slice(0, 40)}`; }
        return `${c.width}x${c.height} inked=${total ? Math.round(100 * filled / total) : 0}%`;
      });
    });
    console.log(`[${tag}] canvases:`, JSON.stringify(info));
    console.log(`[${tag}] body:`, (await page.evaluate(() => document.body.innerText)).slice(0, 220).replace(/\n/g, ' | '));
  };
  await report('initial');

  // Try to get past the "How many seats?" sheet, several ways.
  for (const how of ['role-2', 'aria', 'escape']) {
    try {
      if (how === 'role-2') await page.getByRole('button', { name: '2', exact: true }).first().click({ timeout: 6000 });
      if (how === 'aria') await page.locator('[aria-label*="2"]').first().click({ timeout: 6000 });
      if (how === 'escape') await page.keyboard.press('Escape');
      console.log('tried', how, 'ok');
    } catch (e) { console.log('tried', how, 'failed:', e.message.split('\n')[0].slice(0, 60)); }
    await page.waitForTimeout(2500);
  }
  await page.waitForTimeout(4000);
  await report('after');

  await page.screenshot({ path: 'seat.png', fullPage: false });
  const st = await fs.stat('seat.png');
  console.log('screenshot bytes:', st.size);
});
await shutdownBrowser();
