// TEMPORARY: verify captureSeatMap once (one page view) + that the cache
// prevents a second fetch.
import { captureSeatMap } from '../src/scrapers/seat-shot.js';
import { shutdownBrowser } from '../src/browser.js';
import fs from 'node:fs/promises';
const URL = 'https://in.bookmyshow.com/movies/chennai/seat-layout/ET00526290/PVPZ/41559/20261219';

const a = await captureSeatMap(URL);
console.log('first:', { error: a.error, cached: a.cached, at: a.at, bytes: a.image ? Math.round(a.image.length * 0.75) : 0 });
if (a.image) await fs.writeFile('seat.png', Buffer.from(a.image, 'base64'));

const b = await captureSeatMap(URL);
console.log('second (should be cached, no fetch):', { error: b.error, cached: b.cached, same: b.image === a.image });

const c = await captureSeatMap('https://example.com/not-a-seat-page');
console.log('non-BMS url refused:', c.error);
await shutdownBrowser();
