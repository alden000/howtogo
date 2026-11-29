/** 1.2.1: the HIGH-confidence dialect / old place names (generated alias-dialect.ts). */
import { describe, expect, it } from 'vitest';
import { ALIASES, DIALECT_ALIASES, MAX_ALIAS_TERMS, aliasIndex, expandAliases, normaliseAliasKey } from '../src/alias';
import { STATIONS } from '../src/data/stations';
import researchJson from '../../../docs/research/dialect-place-names.json';

interface ReviewAnswer {
  term: string;
  v: string;
  note: string;
}
declare global {
  interface ImportMeta {
    glob<T>(pattern: string, opts: { eager: true; import: 'default' }): Record<string, T>;
  }
}
/** 2.0.3: the owner's review answers (term → "ok" | "no" | ""), docs/research/dialect-owner-review-2026-11-28/. */
const reviewFiles = import.meta.glob<ReviewAnswer>('../../../docs/research/dialect-owner-review-2026-11-28/*.json', { eager: true, import: 'default' });
const review = new Map<string, { v: string; note: string }>(Object.values(reviewFiles).map((r) => [r.term, { v: r.v, note: r.note }]));
/** The medium terms the owner approved that were not answered before 2.0.3 (added as dialect aliases). */
const OWNER_ADDED = ['三马路', '五马路', '妈祖宫', '裕廊'];

interface ResearchEntry {
  term: string;
  confidence: string;
  targets?: { name: string }[];
}
const research = researchJson as { entries: ResearchEntry[] };
const key = (k: string) => normaliseAliasKey(k).replace(/\s+/g, '');

/** Keys that existed before 1.2.1: the curated table + official Chinese station names. */
const existing = new Map<string, readonly string[]>();
for (const e of ALIASES) for (const k of e.keys) existing.set(key(k), e.terms);
for (const st of STATIONS) if (!st.opens && st.zh && !existing.has(key(st.zh))) existing.set(key(st.zh), [st.en]);

describe('dialect aliases (1.2.1)', () => {
  it('holds exactly the HIGH-confidence research entries with targets, plus the 4 owner-approved medium ones (2.0.3)', () => {
    const want = research.entries
      .filter((e) => (e.confidence === 'high' || OWNER_ADDED.includes(e.term)) && (e.targets?.length ?? 0) > 0)
      .map((e) => e.term);
    expect(DIALECT_ALIASES.map((e) => e.zh)).toEqual(want);
    expect(want.length).toBe(47);
    // No medium/low entry the owner left blank or did not review.
    for (const e of DIALECT_ALIASES) {
      const r = research.entries.find((x) => x.term === e.zh)!;
      if (r.confidence !== 'high') expect(review.get(e.zh!)?.v, e.zh).toBe('ok');
    }
  });

  it.each(DIALECT_ALIASES.map((e) => [e.zh!, e] as const))('%s: well-formed, every key resolves to a non-empty term list', (_zh, e) => {
    expect(e.kind).toBe('dialect');
    expect(e.terms.length).toBeGreaterThan(0);
    expect(e.terms.length).toBeLessThanOrEqual(MAX_ALIAS_TERMS);
    expect(new Set(e.terms).size).toBe(e.terms.length);
    for (const t of e.terms) expect(t).not.toMatch(/\([A-Z]{2}\d+\)$/); // station codes stripped for OneMap
    if (e.area) expect(e.terms.length).toBeGreaterThan(1);
    for (const k of e.keys) {
      expect(expandAliases(k).terms.length, k).toBeGreaterThan(0);
      expect(aliasIndex().get(key(k))?.terms.length, k).toBeGreaterThan(0);
    }
  });

  it('never overrides an existing alias or station name (existing wins)', () => {
    const idx = aliasIndex();
    let clashes = 0;
    for (const e of DIALECT_ALIASES)
      for (const k of e.keys) {
        const prior = existing.get(key(k));
        if (!prior) continue;
        clashes++;
        expect(idx.get(key(k))!.source, k).not.toBe('dialect');
      }
    expect(clashes).toBeGreaterThan(0); // e.g. 牛车水, 宏茂桥, 中央医院 keep their 1.1 meaning
  });

  it('no two dialect entries claim one key with different places', () => {
    const seen = new Map<string, string>();
    for (const e of DIALECT_ALIASES)
      for (const k of e.keys) {
        const prev = seen.get(key(k));
        if (prev !== undefined) expect(prev, k).toBe(e.terms.join('|'));
        seen.set(key(k), e.terms.join('|'));
      }
  });

  it('owner report: 四马路 (also 去四马路) → Kwan Im Thong Hood Cho Temple first', () => {
    for (const q of ['四马路', '去四马路', '四馬路', 'Si Beh Lor']) expect(expandAliases(q).terms[0], q).toBe('Kwan Im Thong Hood Cho Temple');
    expect(expandAliases('四马路').area).toBeUndefined();
    expect(expandAliases('四马路').lead).toBe(true); // the temple ranks above its nearest MRT
    expect(expandAliases('坡底').lead).toBeUndefined();
    expect(expandAliases('观音堂').lead).toBeUndefined(); // curated entries keep the 1.2.0 ranking
  });

  it('area names are marked for the "Did you mean:" list; one-place names get the "means" line', () => {
    for (const q of ['坡底', '坡低', '大坡', '小坡', '芽笼', '结霜桥', '黑桥']) expect(expandAliases(q).area, q).toBe(true);
    expect(expandAliases('坡底').terms).toEqual(['Raffles Place MRT Station', 'Chinatown MRT Station']);
    expect(expandAliases('皇家山')).toMatchObject({ terms: ['Fort Canning MRT Station'], display: { zh: '皇家山', en: 'Fort Canning MRT Station' } });
    expect(expandAliases('四排坡').terms[0]).toBe('Singapore General Hospital');
  });

  it('whole query only: an alias key inside a longer name never fires (no hijack)', () => {
    // Each of these contains a key as a substring ("o kio", "tekka", "geylang", "sio poh", "kk", "plaza sing" …).
    for (const q of ['Singapore General Hospital', 'Sengkang General Hospital', 'Ang Mo Kio Hub', 'Geylang Serai Market', 'Tekka Place', 'Kallang Wave Mall', 'Chinatown Point', 'Bugis Junction', 'Toa Payoh Central', 'KK Hospital Block 2', 'Plaza Singapura Exit']) {
      expect(expandAliases(q).match, q).toBe('none');
    }
    // A query that is itself one of its alias's places only gains the others (never loses itself).
    const ps = expandAliases('Plaza Singapura');
    expect(ps.terms).not.toContain('Plaza Singapura');
    expect(ps.display).toBeUndefined();
  });

  it('no dialect key is the full official name of some other place in the tables', () => {
    const officialNames = new Set([...ALIASES.flatMap((e) => e.terms), ...DIALECT_ALIASES.flatMap((e) => e.terms), ...STATIONS.map((s) => s.en)].map(key));
    for (const e of DIALECT_ALIASES) for (const k of e.keys) if (officialNames.has(key(k))) expect(e.terms.map(key), k).toContain(key(k));
  });

  // 2.0.3 owner review (2026-11-28).
  it('every term the owner marked ok resolves (exact, typed as written)', () => {
    const ok = [...review].filter(([, r]) => r.v === 'ok').map(([t]) => t);
    expect(ok.length).toBe(25);
    for (const t of ok) expect(expandAliases(t).terms.length, t).toBeGreaterThan(0);
  });

  it.each([
    ['三马路', 'Queen Street Bus Terminal', ['Queen Street Bus Terminal', 'Bugis MRT Station']],
    ['Sa Beh Lor', 'Queen Street Bus Terminal', ['Queen Street Bus Terminal', 'Bugis MRT Station']],
    ['五马路', 'Bencoolen MRT Station', ['Bencoolen MRT Station']],
    ['Gor Beh Lor', 'Bencoolen MRT Station', ['Bencoolen MRT Station']],
    ['妈祖宫', 'Thian Hock Keng', ['Thian Hock Keng', 'Telok Ayer MRT Station']],
    ['Ma Chor Keng', 'Thian Hock Keng', ['Thian Hock Keng', 'Telok Ayer MRT Station']],
    ['裕廊', 'Jurong East MRT Station', ['Jurong East MRT Station']],
    ['裕廊七条石', 'Jurong East MRT Station', ['Jurong East MRT Station']],
  ])('owner ok: %s → %s', (q, first, terms) => {
    const x = expandAliases(q);
    expect(x.match).toBe('exact');
    expect(x.terms[0]).toBe(first);
    expect(x.terms).toEqual(terms);
    expect(x.area).toBeUndefined(); // one place each, never a "Did you mean:" list
    expect(aliasIndex().get(key(q))?.source).toBe('dialect');
  });

  it('owner ok 妈祖宫 / 三马路: the temple / terminal ranks above its MRT; one-place names get the "means" line', () => {
    expect(expandAliases('妈祖宫').lead).toBe(true);
    expect(expandAliases('三马路').lead).toBe(true);
    expect(expandAliases('五马路').display).toEqual({ zh: '五马路', en: 'Bencoolen MRT Station' });
    expect(expandAliases('裕廊').display).toEqual({ zh: '裕廊', en: 'Jurong East MRT Station' });
    expect(expandAliases('去三马路').terms[0]).toBe('Queen Street Bus Terminal');
  });

  it('owner "no" on 义顺 (note "Yishun MRT Station"): 义顺 and its old names resolve to Yishun MRT Station', () => {
    expect(review.get('义顺')).toEqual({ v: 'no', note: 'Yishun MRT Station' });
    for (const q of ['义顺', '去义顺', '义顺站', '宜信', 'Nee Soon', '曾厝港', 'Chan Chu Kang']) expect(expandAliases(q).terms[0], q).toBe('Yishun MRT Station');
    const r = research.entries.find((e) => e.term === '义顺')!;
    expect(r.targets!.map((t) => t.name)).toEqual(['Yishun MRT Station']); // not the FairPrice shop OneMap returned
    expect(JSON.stringify(DIALECT_ALIASES)).not.toMatch(/Fair ?Price/i);
  });

  it('the new keys hijack nothing: neighbours and longer names keep their own answer', () => {
    // Official stations / curated places next to the new names keep their meaning.
    expect(expandAliases('裕廊东').terms[0]).toBe('Jurong East MRT Station');
    expect(expandAliases('裕廊西').terms[0]).not.toBe('Jurong East MRT Station');
    expect(expandAliases('天福宫').terms).toEqual(['Thian Hock Keng']); // curated wins over the 妈祖宫 variant
    expect(aliasIndex().get(key('天福宫'))!.source).toBe('curated');
    expect(expandAliases('四马路').terms[0]).toBe('Kwan Im Thong Hood Cho Temple');
    expect(expandAliases('二马路').terms[0]).toBe('Victoria Street');
    expect(expandAliases('Bencoolen').match).toBe('none');
    expect(expandAliases('Queen Street').match).toBe('none');
    for (const q of ['Jurong', 'Jurong East', 'Jurong Point', 'Jurong West', 'Thian Hock Keng', 'Telok Ayer']) expect(expandAliases(q).match, q).toBe('none');
    // Owner-ok terms that already resolved keep their earlier source (not re-routed through the dialect table).
    for (const [t, src] of [['实龙岗', 'curated'], ['人民公园', 'zhdb'], ['吊桥头', 'zhdb'], ['白沙浮', 'zhdb'], ['林厝港', 'zhdb']] as const) {
      expect(aliasIndex().get(key(t))!.source, t).toBe(src);
    }
  });

  it('plain English official names stay plain OneMap searches (no alias)', () => {
    for (const q of ['Toa Payoh', 'Ang Mo Kio', 'Tanjong Pagar', 'Bukit Merah', 'toa poh']) expect(expandAliases(q).match, q).toBe('none');
  });
});
