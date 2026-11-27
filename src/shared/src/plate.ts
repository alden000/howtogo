/**
 * 2.0 bilingual place plate (M7 D4; fixes QA-80): the official Chinese name of a search result when our
 * own data knows it, else nothing. No machine translation, no Claude, no pinyin-to-hanzi guess.
 *
 * Sources, in the M7 D4 order:
 *  1. `station` — the station table (LTA's official Chinese names): "Bishan MRT Station" → 碧山;
 *  2. `zhdb`    — the 1.3 zh place DB (`alias-zh.ts`, high + medium rows only; the low file is never read),
 *                 matched on the row's OneMap term or English display name; colloquial / old names
 *                 (四马路) are not plates;
 *  3. `alias`   — the curated alias table's zh display name for a single-place alias.
 *
 * Matching is exact after folding case, spacing and punctuation, and dropping OneMap's trailing station
 * code box ("Bishan MRT Station (NS17 / CC15)"). Heritage markers (QA-83) never get a name.
 * Pure; Worker-only (pulls in the alias tables, `@howtogo/shared/plate`).
 */
import { ALIASES } from './alias-data';
import { ZH_PLACES } from './alias-zh';
import { STATIONS } from './data/stations';
import { isHeritageMarker } from './placeRank';

export type ZhSource = 'station' | 'zhdb' | 'alias';

export interface Plate {
  zh: string;
  zhSource: ZhSource;
}

/** Trailing station-code box OneMap appends: "Bishan MRT Station (NS17 / CC15)". */
const CODE_BOX = /\s*\((?:\s*[A-Z]{2}\d{1,2}[A-Z]?\s*\/?)+\)\s*$/i;

/** Case, spacing, punctuation and a trailing code box ignored. */
export function plateKey(name: string): string {
  return name
    .normalize('NFKC')
    .replace(CODE_BOX, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

const HAN_ONLY = /^\p{Script=Han}+$/u;
const LRT_LINES = new Set(['BP', 'SE', 'SW', 'PE', 'PW']);

let byName: Map<string, Plate> | null = null;

function build(): Map<string, Plate> {
  const m = new Map<string, Plate>();
  const put = (en: string | undefined, zh: string | undefined, zhSource: ZhSource) => {
    if (!en || !zh) return;
    const k = plateKey(en);
    if (k && !m.has(k)) m.set(k, { zh, zhSource });
  };
  for (const st of STATIONS) {
    const label = st.lines.every((l) => LRT_LINES.has(l)) ? 'LRT' : 'MRT';
    put(`${st.en} ${label} Station`, st.zh, 'station');
    // Combined MRT/LRT stations (Bukit Panjang, Choa Chu Kang, Punggol, Sengkang): OneMap lists both.
    if (st.lines.some((l) => LRT_LINES.has(l))) put(`${st.en} LRT Station`, st.zh, 'station');
  }
  for (const [zh, , term, en, category] of ZH_PLACES) {
    if (category === 'colloquial') continue;
    put(term, zh, 'zhdb');
    put(en, zh, 'zhdb');
  }
  for (const e of ALIASES) {
    if (e.many || e.area || e.terms.length !== 1) continue;
    let zh = e.zh;
    if (!zh) for (const k of e.keys) if (HAN_ONLY.test(k) && (!zh || k.length > zh.length)) zh = k;
    // A postal-code term (QA-64) names the building by `en`; otherwise the term is the OneMap name.
    put(/^\d{6}$/.test(e.terms[0]!) ? e.en : e.terms[0], zh, 'alias');
  }
  return m;
}

/** The plate for a search result / place name, or undefined. */
export function plateFor(name: string | undefined): Plate | undefined {
  const n = (name ?? '').trim();
  if (!n || isHeritageMarker(n)) return undefined;
  byName ??= build();
  return byName.get(plateKey(n));
}

/** Copy of `p` with `zh` + `zhSource` set when known (an existing `zh` is kept as is). */
export function withPlate<T extends { name: string; zh?: string }>(p: T): T & Partial<Plate> {
  if (p.zh) return p;
  const plate = plateFor(p.name);
  return plate ? { ...p, ...plate } : p;
}
