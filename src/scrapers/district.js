import axios from 'axios';
import { normalizeLanguage, normalizeFormat, normalizeSubtitle, extractSubtitleFrom } from './show-labels.js';
import { theaterMatches, titleMatches } from './match.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function fetchHtml(url) {
  const { data } = await axios.get(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    decompress: true,
    timeout: 20000,
  });
  return data;
}

function extractNextData(html) {
  // Next.js has shipped this blob as __NEXT_DATA__ for years, but don't bet the
  // app on one id: fall back to any inline JSON script that holds show times.
  const blobs = [];
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (m) blobs.push(m[1]);
  for (const b of html.matchAll(/<script[^>]*type="application\/(?:ld\+)?json"[^>]*>([\s\S]*?)<\/script>/g)) {
    if (/showTime/.test(b[1])) blobs.push(b[1]);
  }
  for (const b of blobs) {
    try { return JSON.parse(b); } catch { /* next */ }
  }
  return null;
}

// Locate the per-cinema session lists by SHAPE, not by path. Any object with a
// `sessions` array whose entries carry a `showTime` is a cinema, wherever
// district moves it. The known path is tried first only because it's cheap.
function findCinemaLists(root) {
  const known = root?.props?.pageProps?.initialState?.movies?.movieSessions;
  const knownObj = known && known[Object.keys(known)[0]];
  if (knownObj?.arrangedSessions?.length) return { cinemas: knownObj.arrangedSessions, showDates: knownObj?.meta?.showDates || [] };

  const cinemas = [];
  let showDates = [];
  const seen = new Set();
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 25 || seen.has(o)) return;
    seen.add(o);
    if (Array.isArray(o)) { for (const v of o) walk(v, depth + 1); return; }
    if (Array.isArray(o.showDates) && !showDates.length) showDates = o.showDates;
    if (Array.isArray(o.sessions) && o.sessions.some((x) => x && typeof x.showTime === 'string')) { cinemas.push(o); return; }
    for (const v of Object.values(o)) walk(v, depth + 1);
  };
  walk(root, 0);
  return { cinemas, showDates };
}

// Collapse a title to just its letters and digits, so "Spider-Man: Brand New
// Day", "Spiderman Brand New Day" and "spider man brand new day" all reduce to
// the same key. The old matcher built a regex straight from the typed name, so
// a missing hyphen ("Spiderman" vs the site's "spider-man") produced a NO MATCH
// that surfaced to the user as "movie not listed" — a spelling slip masquerading
// as an absent movie.
function slugKey(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function findMovieUrl(movie, city) {
  const html = await fetchHtml('https://www.district.in/movies/');
  const slugCity = String(city || 'chennai').toLowerCase().replace(/\s+/g, '-');
  const wantKey = slugKey(movie.replace(/^(the|a|an)\s+/i, ''));
  if (!wantKey) return null;

  // Walk every movie link on the page and compare on the letters-and-digits
  // key. Prefer a link that already carries our city; fall back to any city
  // (forcing our city into the slug) so a movie listed only in another city's
  // block still resolves.
  const linkRe = /https:\/\/www\.district\.in\/movies\/([a-z0-9-]+?)-movie-tickets(?:-in-([a-z0-9-]+))?-MV\d+/gi;
  let cityMatch = null;
  let looseMatch = null;
  let links = 0;
  let m;
  while ((m = linkRe.exec(html))) {
    links++;
    const url = m[0];
    const urlCity = m[2] || '';
    // Shared matcher: letters-and-digits containment either way, then a
    // one-typo word match ("gozilla" -> "godzilla-minus-zero").
    if (!titleMatches(m[1].replace(/-/g, ' '), movie)) continue;
    // An exact title beats a longer one that merely contains it, so "Scene"
    // picks Scene over "Crime Scene".
    const exact = slugKey(m[1]) === wantKey;
    if (urlCity === slugCity && (exact || !cityMatch)) { cityMatch = url; if (exact) break; }
    if (!looseMatch || exact) looseMatch = url;
  }
  // No movie links at all means the page changed or was a wall — that's
  // "couldn't look", and must not read as "this movie isn't listed".
  if (!links) throw new Error('movie list did not load');
  if (cityMatch) return cityMatch;
  if (looseMatch) {
    return looseMatch.replace(/-movie-tickets(-in-[a-z0-9-]+)?-MV/, `-movie-tickets-in-${slugCity}-MV`);
  }
  return null;
}

function utcToIST(isoNoTz) {
  const [date, time] = isoNoTz.split('T');
  if (!time) return { date, time: '', display: isoNoTz };
  const [yyyy, mm, dd] = date.split('-').map(Number);
  const [hh, min] = time.split(':').map(Number);
  const utcMs = Date.UTC(yyyy, mm - 1, dd, hh, min);
  const ist = new Date(utcMs + 5.5 * 60 * 60 * 1000);
  const istDate = ist.toISOString().slice(0, 10);
  const istHH = String(ist.getUTCHours()).padStart(2, '0');
  const istMM = String(ist.getUTCMinutes()).padStart(2, '0');
  const h12 = ((ist.getUTCHours() + 11) % 12) + 1;
  const ampm = ist.getUTCHours() >= 12 ? 'PM' : 'AM';
  return {
    date: istDate,
    time: `${istHH}:${istMM}`,
    display: `${istDate} ${String(h12).padStart(2, '0')}:${istMM} ${ampm}`,
  };
}

function tierFromAvail(avail, total, status) {
  if (typeof avail === 'number' && typeof total === 'number' && total > 0) {
    if (avail === 0) return 'sold-out';
    const pct = avail / total;
    if (pct < 0.05) return 'critical';
    if (pct < 0.2) return 'almost-full';
    if (pct < 0.5) return 'filling';
    return 'available';
  }
  const s = (status || '').toLowerCase();
  if (s.includes('sold out')) return 'sold-out';
  if (s.includes('almost full')) return 'almost-full';
  if (s.includes('fast filling') || s.includes('filling fast')) return 'filling';
  if (s.includes('available')) return 'available';
  return 'unknown';
}

function extractSessions(nextData) {
  const { cinemas, showDates } = findCinemaLists(nextData);
  let movieMid = '';
  const result = [];
  for (const c of cinemas) {
    const theater = c.entityName || c?.data?.name || c.name || c.cinemaName || c.label || 'Unknown theater';
    for (const s of c.sessions || []) {
      if (s.mcd && !movieMid) movieMid = s.mcd;
      const ist = utcToIST(s.showTime);
      const avail = s.avail ?? null;
      const total = s.total ?? null;
      const status = s.seatStatus || '';
      const soldOut = avail === 0 || /sold out/i.test(status);
      // Language / format / subtitle are kept as three SEPARATE fields and are
      // never concatenated here — the app composes the display line itself.
      // district's session payload spells these a few different ways depending
      // on the endpoint version, so check each known key.
      const rawLang = s.lang || s.language || s.langName || s.movieLang || '';
      const language = normalizeLanguage(rawLang);
      // scrnFmt is like "2D", "3D", "IMAX 3D" — but sometimes arrives as
      // "2D ENG" with the subtitle glued on. Split the format out cleanly.
      const scrnFmt = s.scrnFmt || s.screenFormat || '';
      const format = normalizeFormat(scrnFmt);
      // Subtitle language, e.g. "ENG". Ignore it when it merely repeats the
      // audio language (an English film subtitled ENG tells the user nothing).
      const subtitle = normalizeSubtitle(s.subtitle || extractSubtitleFrom(scrnFmt), language);
      const encSessionId = s.encSessionId || `${c.entityCode}-${s.sid}-${s.mid?.toLowerCase?.() || ''}-${c.entityCode}`;
      result.push({
        sid: String(s.sid),
        cid: String(c.entityCode || s.cid || ''),
        theater,
        date: ist.date,
        time: ist.time,
        display: ist.display,
        format,
        language,
        subtitle,
        avail,
        total,
        seatStatus: status,
        soldOut,
        tier: tierFromAvail(avail, total, status),
        // Per-price-category seat counts. district publishes real numbers here
        // (BookMyShow only publishes a bucket), so when a theater releases a
        // held block the count jumps and we can say so.
        categories: (s.areas || []).map((a) => ({
          name: String(a.label || a.description || ''),
          price: String(a.price ?? ''),
          avail: typeof a.sAvail === 'number' ? a.sAvail : null,
          total: typeof a.sTotal === 'number' ? a.sTotal : null,
          seatStatus: String(a.seatStatus || ''),
        })).filter((a) => a.name),
        encSessionId,
        source: 'district',
      });
    }
  }
  return { sessions: result, showDates, movieMid };
}

export async function checkDistrict({ movie, city, theaters = [], dateFrom, dateTo }) {
  try {
    const movieUrl = await findMovieUrl(movie, city);
    if (!movieUrl) return { sessions: [], showDates: [], reason: 'movie-not-listed' };

    const html = await fetchHtml(movieUrl);
    const next = extractNextData(html);
    if (!next) return { sessions: [], showDates: [], reason: 'no-next-data', movieUrl };
    const initial = extractSessions(next);
    const showDates = initial.showDates || [];

    let datesToFetch = showDates;
    if (dateFrom || dateTo) {
      datesToFetch = showDates.filter((d) => {
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
        return true;
      });
    }
    if (!datesToFetch.length) datesToFetch = showDates;

    const all = [];
    const seen = new Set();
    let movieMid = '';
    for (const d of datesToFetch) {
      // district.in picks the day from `fromdate`. It silently ignores the old
      // `?date=` and serves today's shows instead — which the date check below
      // then discarded, so every future date read as zero shows.
      const dateUrl = `${movieUrl}?fromdate=${d}`;
      try {
        const dHtml = await fetchHtml(dateUrl);
        const dNext = extractNextData(dHtml);
        if (!dNext) continue;
        const { sessions: dSessions, movieMid: mid } = extractSessions(dNext);
        if (mid && !movieMid) movieMid = mid;
        for (const s of dSessions) {
          // Only accept sessions whose actual date matches what we asked for
          if (s.date !== d) continue;
          if (seen.has(s.sid)) continue;
          seen.add(s.sid);
          const bookUrl = movieMid
            ? `https://www.district.in/movies/seat-layout/${movieMid}?encsessionid=${encodeURIComponent(s.encSessionId)}&freeseating=false&fromsessions=true&type=MOVIES&contentid=undefined`
            : '';
          all.push({ ...s, requestedDate: d, bookUrl });
        }
      } catch {}
    }

    // Tag each show with the watched theater it matched, so check-core can
    // line it up with the same theater's BookMyShow show.
    const wanted = theaters.length
      ? all.flatMap((s) => {
        const t = theaters.find((term) => theaterMatches(s.theater, term));
        return t ? [{ ...s, watchTheater: t }] : [];
      })
      : all;
    const inRange = wanted.filter((s) => {
      const d = s.requestedDate || s.date;
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      return true;
    });
    const final = inRange.map((s) => ({ ...s, date: s.requestedDate || s.date }));

    return { sessions: final, allSessions: all, showDates, movieUrl };
  } catch (err) {
    // A dropped connection arrives as an AggregateError with an empty message;
    // fall back to its code so it's recognised (and retried) as a network blip.
    return { sessions: [], showDates: [], reason: `error: ${err.message || err.code || 'network error'}` };
  }
}
