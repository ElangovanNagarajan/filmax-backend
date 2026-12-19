// TEMPORARY: does "XB Mall" resolve and return shows now?
import { checkWatch } from '../src/check-core.js';
import { shutdownBrowser } from '../src/browser.js';
for (const theaters of [['XB Mall'], ['xb'], ['XB Mall', 'Palazzo']]) {
  const w = { id: 'x' + theaters.join(), movie: 'Dune', city: 'Chennai', theaters, sites: ['bms', 'district'], dateFrom: '2026-12-19', dateTo: '2026-12-21', seenSids: [] };
  const t0 = Date.now();
  try {
    const { patch } = await checkWatch(w);
    const ss = patch.currentSessions;
    console.log(`\n== ${JSON.stringify(theaters)} (${Math.round((Date.now() - t0) / 1000)}s)`);
    console.log('status:', patch.lastStatus);
    const by = {};
    for (const x of ss) (by[`${x.watchTheater || x.theater}|${x.date}`] ||= []).push(x.time);
    console.log('shows:', JSON.stringify(by));
    console.log('seat links:', ss.filter((x) => /seat-layout/.test(x.resolvedSeatUrl || '')).length, '/', ss.length);
  } catch (e) { console.log('ERR', e.message); }
}
await shutdownBrowser();
