// TEMPORARY: verify format/language filters + release data on real watches.
import { checkWatch } from '../src/check-core.js';
import { shutdownBrowser } from '../src/browser.js';
const W = (movie, theaters, d, extra = {}) => ({ id: movie + JSON.stringify(extra), movie, city: 'Chennai', theaters, sites: ['bms', 'district'], dateFrom: d, dateTo: d, seenSids: [], ...extra });
const CASES = [
  W('Dune Part Three', ['Palazzo'], '2026-12-19'),
  W('Dune Part Three', ['Palazzo'], '2026-12-19', { formats: ['IMAX'] }),
  W('Dune Part Three', ['Palazzo'], '2026-12-19', { formats: ['4DX'] }),
  W('Avengers Doomsday', ['Palazzo'], '2026-12-19', { languages: ['English'] }),
  W('Avengers Doomsday', ['Palazzo'], '2026-12-19', { languages: ['Tamil'] }),
  W('Avengers Doomsday', ['Palazzo'], '2026-12-19', { formats: ['Infinity Vision'] }),
];
for (const w of CASES) {
  const t0 = Date.now();
  try {
    const { patch } = await checkWatch(w);
    const ss = patch.currentSessions;
    console.log(`\n== ${w.movie} fmt=${JSON.stringify(w.formats || [])} lang=${JSON.stringify(w.languages || [])} (${Math.round((Date.now() - t0) / 1000)}s)`);
    console.log('status:', patch.lastStatus);
    console.log('shows:', ss.map((s) => `${s.time}[${s.format}${s.attributes ? '/' + s.attributes : ''}|${s.language}]`).join(' ') || '(none)');
    console.log('seat links:', ss.filter((s) => /seat-layout/.test(s.resolvedSeatUrl || '')).length, '/', ss.length,
      '| district-only fallbacks:', ss.filter((s) => !s.resolvedSeatUrl && !s.bmsCinemaCode && s.districtUrl).length);
    const withCats = ss.find((s) => (s.categories || []).length);
    if (withCats) console.log('categories sample:', withCats.time, JSON.stringify(withCats.categories));
  } catch (e) { console.log('ERR', w.movie, e.message); }
}
await shutdownBrowser();
