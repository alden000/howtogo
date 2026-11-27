/**
 * QA-71 (1.2): deterministic ranking of search hits. Places an older rider actually travels to (MRT/LRT
 * stations, bus interchanges, hospitals and polyclinics, markets and food centres, landmarks) come before
 * tenant entries OneMap lists under the same building or station ("7 Eleven Mart Chinatown MRT Station",
 * ATMs, kiosks, shop units). Pure: no I/O. Ties keep the incoming order (OneMap relevance, alias hits first).
 */

export interface RankablePlace {
  name: string;
  address?: string;
}

/** Tenant / shop entries: a shop name in front of the place people mean. Checked first (they often END in "MRT Station"). */
const TENANT =
  /\b(7[\s-]?eleven|seven[\s-]?eleven|cheers|atm|axs|kiosk|mini[\s-]?mart|minimart|mart|convenience|pharmacy|guardian|watsons|unity|starbucks|mcdonald'?s|kfc|subway|burger king|toast box|ya kun|old chang kee|mr bean|gong cha|koi|liho|each a cup|popular|bengawan solo|four leaves|polar|boost|fairprice xpress|xpress|money ?changer|remittance|optical|salon|barber|laundry|tuition|singapore pools|vending|locker|popstation|parcel|kopi|cafe|bakery|bubble tea|tea house|florist|pawn)\b/i;

/** Transport nodes. */
const TRANSPORT = /\b(mrt|lrt) station\b|\bbus (interchange|terminal)\b|\binterchange$/i;
/** Health and daily-life places. */
const CIVIC = /\b(hospital|polyclinic|medical centre|clinic|market|food cent(re|er)|hawker cent(re|er)|community (club|centre)|cc$|library|post office|town council|senior activity centre)\b/i;
/** Landmarks. */
const LANDMARK = /\b(park|garden|gardens|museum|temple|church|mosque|stadium|sports (centre|hall)|swimming complex|shopping cent(re|er)|mall|plaza|city|square|hub|polytechnic|university|school|college|airport|terminal \d|ferry terminal|zoo|reservoir|beach)\b/i;

/**
 * QA-83 (2.0): OneMap heritage markers ("H.S. of Tan Tock Seng Hospital (Historic Site)", "Historic Site of …")
 * are plaques, not the place an older rider travels to. Checked before everything else.
 */
const HERITAGE = /^(?:h\.?\s?s\.?|historic(?:al)? site)\s+of\b|\(\s*historic(?:al)? site\s*\)/i;

export function isHeritageMarker(name: string): boolean {
  return HERITAGE.test(name.trim());
}

/** Category points: higher ranks first. */
export function placeCategoryScore(p: RankablePlace): number {
  const name = p.name.trim();
  if (HERITAGE.test(name)) return -3;
  if (TENANT.test(name)) return -2;
  if (TRANSPORT.test(name)) return 3;
  if (CIVIC.test(name)) return 2;
  if (LANDMARK.test(name)) return 1;
  return 0;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Score for one hit against the typed query: category + exact/prefix name match. */
export function placeScore(p: RankablePlace, query = ''): number {
  let s = placeCategoryScore(p);
  const q = norm(query);
  if (q) {
    const n = norm(p.name);
    if (n === q) s += 4;
    else if (n.startsWith(`${q} `)) s += 1;
  }
  return s;
}

/**
 * Stable best-first order (ties keep the incoming order). Returns a new array. `bonus` adds caller points,
 * e.g. the Worker's +2 for a curated alias hit (the place the typed short form names). QA-83: heritage markers
 * always go after every other row, whatever bonus they carry.
 */
export function rankPlaces<T extends RankablePlace>(places: readonly T[], query = '', bonus?: (p: T) => number): T[] {
  return places
    .map((p, i) => ({ p, i, m: isHeritageMarker(p.name) ? 1 : 0, s: placeScore(p, query) + (bonus ? bonus(p) : 0) }))
    .sort((a, b) => a.m - b.m || b.s - a.s || a.i - b.i)
    .map((x) => x.p);
}

const TRANSPORT_TAIL = /\b(mrt station|lrt station|bus interchange)$/;
/** Street names are not buildings ("Upper Bishan Road" is not a tenant of "Bishan Road"). */
const STREET_TAIL =
  /\b(road|rd|street|st|avenue|ave|drive|dr|lane|crescent|cres|close|way|link|walk|place|pl|central|north|south|east|west|ring|grove|rise|view|hill|park|garden|gardens|terrace|boulevard|highway|expressway)$/;

/**
 * QA-79 (1.3): tenant rows that share a building ("Blood Bank Dhoby Ghaut MRT Station", "Dao Dao Dhoby Ghaut
 * MRT Station" …) collapse under it so they do not crowd the other results. A row is a tenant of building B
 * when its name is "<something> B" and B is another row's name (2+ words), or B is a "… MRT/LRT Station" /
 * "… Bus Interchange" tail (3+ words) that 2+ rows end with. If B is listed (its own row, or rows starting
 * with its name such as "B (CC1)" or "B Exit A"), all its tenants go
 * to the end; otherwise the best-ranked tenant stays in place (it stands for B) and the rest go to the end.
 * Stable; returns a new array.
 */
export function collapseTenants<T extends RankablePlace>(places: readonly T[]): T[] {
  const words = places.map((p) => norm(p.name).split(' ').filter(Boolean));
  const names = new Set(words.map((w) => w.join(' ')));
  const tailCount = new Map<string, number>();
  for (const w of words)
    for (let k = 3; k < w.length; k++) {
      const tail = w.slice(-k).join(' ');
      if (TRANSPORT_TAIL.test(tail)) tailCount.set(tail, (tailCount.get(tail) ?? 0) + 1);
    }
  const building = (w: string[]): string | undefined => {
    for (let k = w.length - 1; k >= 2; k--) {
      const tail = w.slice(-k).join(' ');
      if ((names.has(tail) && !STREET_TAIL.test(tail)) || (k >= 3 && (tailCount.get(tail) ?? 0) >= 2)) return tail;
    }
    return undefined;
  };
  /** The building itself is listed: its own row, or rows that start with its name ("… MRT Station (CC1)", "… Exit A"). */
  const present = (b: string) => [...names].some((n) => n === b || n.startsWith(`${b} `));
  const main: T[] = [];
  const tail: T[] = [];
  const standIn = new Set<string>();
  places.forEach((p, i) => {
    const b = building(words[i]!);
    if (!b) main.push(p);
    else if (!present(b) && !standIn.has(b)) {
      standIn.add(b);
      main.push(p);
    } else tail.push(p);
  });
  return [...main, ...tail];
}
