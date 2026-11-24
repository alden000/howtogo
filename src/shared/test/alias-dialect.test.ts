/** 1.2.1: the HIGH-confidence dialect / old place names (generated alias-dialect.ts). */
import { describe, expect, it } from 'vitest';
import { ALIASES, DIALECT_ALIASES, MAX_ALIAS_TERMS, aliasIndex, expandAliases, normaliseAliasKey } from '../src/alias';
import { STATIONS } from '../src/data/stations';
import researchJson from '../../../docs/research/dialect-place-names.json';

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
  it('holds exactly the HIGH-confidence research entries that have targets (no medium/low)', () => {
    const high = research.entries.filter((e) => e.confidence === 'high' && (e.targets?.length ?? 0) > 0).map((e) => e.term);
    expect(DIALECT_ALIASES.map((e) => e.zh)).toEqual(high);
    expect(high.length).toBe(43);
    const others = new Set(research.entries.filter((e) => e.confidence !== 'high').map((e) => e.term));
    for (const e of DIALECT_ALIASES) expect(others.has(e.zh!)).toBe(false);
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

  it('plain English official names stay plain OneMap searches (no alias)', () => {
    for (const q of ['Toa Payoh', 'Ang Mo Kio', 'Tanjong Pagar', 'Bukit Merah', 'toa poh']) expect(expandAliases(q).match, q).toBe('none');
  });
});
