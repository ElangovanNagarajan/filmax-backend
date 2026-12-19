// TEMPORARY: why doesn't "XB Mall" resolve on BookMyShow?
import { withPage, shutdownBrowser } from '../src/browser.js';
import { theaterMatches } from '../src/scrapers/match.js';
await withPage(async (page) => {
  await page.goto('https://in.bookmyshow.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const url = 'https://in.bookmyshow.com/movies/chennai/x/buytickets/ET00526290/20261219';
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => console.log('nav:', e.message.slice(0, 50)));
  await page.waitForTimeout(4000);
  const body = await page.evaluate(() => document.body.innerText.slice(0, 160));
  console.log('blocked?', /you have been blocked/i.test(body), '| body:', body.replace(/\n/g, ' | '));

  const links = await page.evaluate(() => [...document.querySelectorAll('a[href*="/cinemas/"]')]
    .map((a) => ({ href: a.href, text: (a.innerText || '').trim().split('\n')[0] })));
  console.log('\ncinema links:', links.length);
  for (const l of links) {
    const m = l.href.match(/\/cinemas\/([a-z-]+)\/([a-z0-9-]+)\/buytickets\/([A-Z0-9]+)/);
    if (!m) { console.log('  (unparsed)', l.href.slice(0, 90)); continue; }
    const name = `${l.text} ${m[2].replace(/-/g, ' ')}`;
    const hit = theaterMatches(name, 'XB Mall');
    console.log(`  ${hit ? 'MATCH ' : '      '} code=${m[3]} slug=${m[2]} text="${l.text}"`);
  }
  // Is XB named anywhere on the page at all?
  const xb = await page.evaluate(() => (document.body.innerText.match(/.*XB.*/gi) || []).slice(0, 5));
  console.log('\nlines mentioning XB:', JSON.stringify(xb));
});
await shutdownBrowser();
