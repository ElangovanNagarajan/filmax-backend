// How a typed theater name is matched against a site's cinema name. Shared by
// both scrapers so "Rohini", "rohini silver", "Rohini Silver Screens" and the
// typo "rohini sliver" all land on the same cinema on BookMyShow and district.

// Words that carry no identity — every other cinema has them.
const FILLER = new Set(['the', 'cinema', 'cinemas', 'theatre', 'theatres', 'theater', 'theaters', 'screen', 'screens', 'multiplex', 'mall', 'chennai', 'coimbatore']);

function words(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
}

// One-edit tolerance (insert, delete, substitute, or swap two neighbours), so
// "sliver" still finds "silver" and "pheonix" finds "phoenix".
function withinOneEdit(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);
}

function wordMatches(typed, siteWords) {
  return siteWords.some((w) =>
    w === typed
    || (typed.length >= 3 && w.startsWith(typed))                 // "sathy" -> "sathyam"
    || (typed.length >= 5 && w.length >= 5 && withinOneEdit(typed, w)) // typos
    || (typed.length >= 5 && w.length >= 5 && withinOneEdit(typed.replace(/s$/, ''), w.replace(/s$/, ''))));
}

// Every meaningful word the user typed must appear in the cinema's name.
// Filler words ("screens", "cinemas") are optional — but if the user typed
// only filler, fall back to requiring all of it.
export function theaterMatches(siteName, typed) {
  const site = words(siteName);
  let want = words(typed).filter((w) => !FILLER.has(w));
  if (!want.length) want = words(typed);
  if (!want.length) return false;
  return want.every((w) => wordMatches(w, site));
}

// Movie titles compare on letters and digits only, so "Spider-Man" ==
// "Spiderman". The user's text must be contained in the site title (typing
// "Godzilla" finds "Godzilla Minus Zero"); the reverse is allowed only for
// substantial titles, so a stray "A" on the page can't match everything.
export function slugKey(s) {
  return String(s || '').toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]/g, '');
}
export function titleMatches(siteTitle, typed) {
  const want = slugKey(typed);
  const k = slugKey(siteTitle);
  if (!want || !k) return false;
  if (k.includes(want)) return true;
  if (k.length >= 4 && want.includes(k)) return true;
  // Last resort, word by word with the same one-typo tolerance as theaters:
  // "gozilla" finds "Godzilla", while "Godzilla Minus One" still does NOT
  // match "Godzilla Minus Zero" (short words must match exactly).
  const site = words(siteTitle);
  const typedWords = words(typed).filter((w) => !['the', 'a', 'an'].includes(w));
  return typedWords.length > 0 && typedWords.every((w) => wordMatches(w, site));
}

// ---------------------------------------------------------------------------
// Format and language matching.
//
// Deliberately OPEN-ENDED: no list of known formats. Whatever a site calls a
// screen ("IMAX 2D", "INFINITY VISION", "4DX 3D", or something invented next
// year) is compared against whatever the user typed. A closed list would need a
// code change every time a distributor coins a new format.

function labelTokens(s) {
  return String(s || '')
    .toLowerCase()
    // "IMAX2D" / "4DX3D" -> split the digits+D suffix off so it tokenises.
    .replace(/([a-z])(\d+d)\b/g, '$1 $2')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

// Every word the user typed must appear in the site's label. Words of 5+
// characters tolerate one typo ("infinty" finds "infinity"); short ones like
// "2d", "ice" or "xl" must match exactly, since a single edit there would turn
// one real format into a different real format.
export function labelMatches(siteLabel, typed) {
  const site = labelTokens(siteLabel);
  const want = labelTokens(typed);
  if (!want.length || !site.length) return false;
  return want.every((w) => site.some((t) => t === w
    || (w.length >= 4 && t.startsWith(w))
    || (w.length >= 5 && t.length >= 5 && withinOneEdit(w, t))));
}

// Dedupe the words: the label we match against is the event's dimension plus
// the show's attributes, which overlap ("IMAX 2D" + "IMAX"). Without this,
// typing "imax 2d" could never be an EXACT match for an IMAX 2D show, and the
// documented "an exact name wins" rule would quietly not hold.
export function labelKey(s) {
  return [...new Set(labelTokens(s))].join(' ');
}

/**
 * Keep only the sessions matching any of `wanted`.
 *
 * Two passes, because "2D" is both a format in its own right and a substring of
 * "IMAX 2D": an EXACT label match wins outright, so typing "2D" gives plain-2D
 * shows when the theater has them. Only when nothing matches exactly does it
 * fall back to word containment, so "IMAX" still finds "IMAX 2D" and "IMAX 3D".
 * Sessions whose label the site never published are kept — dropping a show
 * because a site omitted its format would hide a real screening.
 */
export function filterByLabels(sessions, wanted, labelOf) {
  const terms = (wanted || []).map((w) => String(w).trim()).filter(Boolean);
  if (!terms.length) return { kept: sessions, seen: [] };
  // For the "playing: ..." message, collapse repeated words — the format label
  // is the event's dimension plus the show's attributes, which overlap
  // ("IMAX 2D" + "IMAX" would otherwise read "IMAX 2D IMAX").
  const seen = [...new Set(sessions
    .map((s) => [...new Set(labelTokens(labelOf(s)))].join(' ').toUpperCase().trim())
    .filter(Boolean))];
  const wantKeys = new Set(terms.map(labelKey));
  const exact = sessions.filter((s) => wantKeys.has(labelKey(labelOf(s))));
  if (exact.length) return { kept: exact, seen };
  const loose = sessions.filter((s) => {
    const label = labelOf(s);
    if (!String(label || '').trim()) return true; // site didn't say — don't hide it
    return terms.some((t) => labelMatches(label, t));
  });
  return { kept: loose, seen };
}
