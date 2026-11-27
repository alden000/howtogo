/** 1.3 "Chinese & typo search": zh place DB in the alias index, fuzzy layer pure functions, QA-79 tenant collapse. */
import { describe, expect, it } from 'vitest';
import { aliasIndex, aliasKeys, expandAliases, zhPlacesCompiled } from '../src/alias';
import { ZH_PLACES } from '../src/alias-zh';
import {
  allowedEdits,
  charPinyin,
  damerauLevenshtein,
  foldSyllable,
  fuzzySuggest,
  isLookalike,
  lookalikePairCount,
  nearForms,
  toPinyin,
} from '../src/fuzzy';
import { collapseTenants } from '../src/placeRank';

describe('zh place DB → alias index', () => {
  it('compiles the 724 high + medium rows; most win at least one key, the rest were taken by earlier sources', () => {
    expect(ZH_PLACES).toHaveLength(724);
    expect(zhPlacesCompiled()).toBeGreaterThan(600);
    expect(zhPlacesCompiled()).toBeLessThanOrEqual(724);
  });
  it('a DB name, its traditional form and its pinyin find the place (whole query)', () => {
    expect(expandAliases('安微尼亚山医院')).toMatchObject({ match: 'exact', terms: ['Mount Alvernia Hospital'], display: { zh: '安微尼亚山医院', en: 'Mount Alvernia Hospital' } });
    expect(expandAliases('安微尼亞山醫院').terms).toEqual(['Mount Alvernia Hospital']);
    expect(expandAliases('an wei ni ya shan yi yuan').terms).toEqual(['Mount Alvernia Hospital']);
    expect(expandAliases('去安微尼亚山医院').match).toBe('filler');
    // whole-query only: a DB name inside a longer text is not an alias hit (the 1.2.1 rule)
    expect(expandAliases('安微尼亚山医院附近的咖啡店').match).toBe('none');
  });
  it('existing keys win: curated, station and dialect meanings are kept', () => {
    expect(aliasIndex().get('陈笃生医院')!.source).toBe('curated');
    expect(aliasIndex().get('海军部')!.source).toBe('station');
    expect(expandAliases('牛车水').terms[0]).toBe('Chinatown MRT Station');
  });
  it('community clubs accept either suffix (民众俱乐部 / 民众联络所)', () => {
    expect(expandAliases('榜鹅民众联络所').terms).toEqual(['Punggol Community Club']);
    expect(expandAliases('阿裕尼民众俱乐部').terms).toEqual(['Aljunied Community Centre']);
  });
  it('a pinyin key that spells the English name is left out ("bishan" stays a plain OneMap search)', () => {
    expect(aliasIndex().get('yishun')?.source).not.toBe('zhdb');
    for (const [k, v] of aliasIndex())
      if (v.source === 'zhdb' && /^[a-z]+$/.test(k)) expect(v.terms[0]!.toLowerCase().replace(/[^a-z]/g, '').startsWith(k)).toBe(false);
  });
  it('low-confidence research entries are not used', () => {
    expect(expandAliases('建国先贤纪念园').match).toBe('none');
    expect(expandAliases('海滩站巴士终站').match).toBe('none');
  });
  it('every key is listed once for the fuzzy layer', () => {
    expect(aliasKeys().length).toBe(aliasIndex().size);
  });
});

describe('pinyin + folding', () => {
  it('toneless readings, polyphones, rare and traditional characters', () => {
    expect(charPinyin('乔')).toEqual(['qiao']);
    expect(charPinyin('长')).toEqual(expect.arrayContaining(['chang', 'zhang']));
    expect(charPinyin('刹')).toEqual(expect.arrayContaining(['sha']));
    expect(charPinyin('峇')).toContain('ba');
    expect(charPinyin('厝')).toContain('cuo');
    expect(charPinyin('橋')).toEqual(['qiao']);
    expect(charPinyin('绿')).toContain('lv');
    expect(charPinyin('x')).toEqual([]);
    expect(toPinyin('宏茂桥')).toBe('hong mao qiao');
    expect(toPinyin('kk医院')).toBe('k k yi yuan');
  });
  it('Singapore-Mandarin near sounds fold together', () => {
    for (const [a, b] of [
      ['zhu', 'zu'], ['che', 'ce'], ['sheng', 'sen'], ['zhang', 'zan'], ['ning', 'lin'], ['nan', 'lang'], ['fa', 'hua'],
      ['fei', 'hui'], ['fang', 'huang'], ['fen', 'feng'],
    ])
      expect(foldSyllable(a!)).toBe(foldSyllable(b!));
    expect(nearForms('feng')).toContain('hong');
    expect(foldSyllable('nan')).not.toBe(foldSyllable('hong'));
    expect(foldSyllable('qiao')).toBe('qiao');
  });
  it('look-alike table: curated ~200 pairs + the research pairs, symmetric', () => {
    expect(lookalikePairCount()).toBeGreaterThanOrEqual(200);
    expect(isLookalike('乌', '鸟')).toBe(true);
    expect(isLookalike('鸟', '乌')).toBe(true);
    expect(isLookalike('己', '已')).toBe(true);
    expect(isLookalike('宏', '红')).toBe(false);
  });
});

describe('Damerau-Levenshtein', () => {
  it('counts substitutions, insertions, deletions and adjacent transpositions', () => {
    expect(damerauLevenshtein('bedok', 'bedok')).toBe(0);
    expect(damerauLevenshtein('bedok', 'bedko')).toBe(1);
    expect(damerauLevenshtein('bedok', 'bedk')).toBe(1);
    expect(damerauLevenshtein('tampenis', 'tampines')).toBe(2);
    expect(damerauLevenshtein('kitten', 'sitting')).toBe(3);
    expect(damerauLevenshtein('abcdef', 'zzzzzz', 2)).toBeGreaterThan(2);
  });
  it('≤ 1 edit up to 6 letters, ≤ 2 longer, none under 4', () => {
    expect([3, 4, 6, 7, 20].map(allowedEdits)).toEqual([0, 1, 1, 2, 2]);
  });
});

describe('fuzzySuggest', () => {
  const top = (q: string) => fuzzySuggest(q)[0];
  it('same sound (IME homophone): 宏茂乔 → 宏茂桥, 大八窑 → 大巴窑', () => {
    expect(top('宏茂乔')).toMatchObject({ key: '宏茂桥', kind: 'same_sound' });
    expect(top('宏茂乔')!.terms[0]).toBe('Ang Mo Kio MRT Station');
    expect(top('大八窑')!.terms[0]).toBe('Toa Payoh MRT Station');
    expect(top('去宏茂乔站')!.key).toBe('宏茂桥');
  });
  it('near sound only when no same-sound candidate: 生林 / 宗央医院 → 中央医院', () => {
    expect(top('宗央医院')).toMatchObject({ key: '中央医院', kind: 'near_sound' });
    expect(top('分加')!.terms[0]).toBe(expandAliases('丰加').terms[0]);
  });
  it('handwriting look-alike: 鸟节路 → 乌节路', () => {
    expect(top('鸟节路')).toMatchObject({ key: '乌节路', kind: 'lookalike' });
  });
  it('a short Chinese name may match the start of a longer key (章宜 → a 樟宜 place)', () => {
    expect(top('章宜')!.key.startsWith('樟宜')).toBe(true);
  });
  it('English spelling slips: Damerau-Levenshtein against alias keys and English place names', () => {
    expect(top('tampenis')!.terms[0]).toBe('Tampines MRT Station');
    expect(top('tan tok seng')!.terms[0]).toBe('Tan Tock Seng Hospital');
    expect(top('Ang Mo Kio Polyclnic')!.terms[0]).toBe('Ang Mo Kio Polyclinic');
  });
  it('mixed zh + en: 去 KK 医园 → KK hospital', () => {
    expect(top('去 KK 医园')!.terms[0]).toBe("KK Women's and Children's Hospital");
  });
  it('never rewrites an exact alias or a known place name; nothing for short or far-off text', () => {
    expect(fuzzySuggest('宏茂桥')).toEqual([]);
    expect(fuzzySuggest('KKH')).toEqual([]);
    expect(fuzzySuggest('Bishan')).toEqual([]);
    expect(fuzzySuggest('Tampines')).toEqual([]);
    expect(fuzzySuggest('kx')).toEqual([]);
    expect(fuzzySuggest('南茂桥')).toEqual([]);
    expect(fuzzySuggest('乔')).toEqual([]);
  });
  it('at most 3 suggestions, one per place, best first', () => {
    const s = fuzzySuggest('红茂桥');
    expect(s.length).toBeLessThanOrEqual(3);
    expect(new Set(s.map((x) => x.terms[0])).size).toBe(s.length);
    expect(s[0]!.key).toBe('宏茂桥');
  });
});

describe('QA-79 collapseTenants', () => {
  const p = (name: string) => ({ name });
  it('tenant rows of a station collapse under it (Plaza Singapura results)', () => {
    const rows = [
      'Plaza Singapura', 'Blood Bank Dhoby Ghaut MRT Station', 'Dao Dao Dhoby Ghaut MRT Station', 'Cheers Dhoby Ghaut MRT Station',
      'Dhoby Ghaut MRT Station', 'Plaza Singapura (Carpark)', 'The Atrium@Orchard',
    ].map(p);
    expect(collapseTenants(rows).map((r) => r.name)).toEqual([
      'Plaza Singapura', 'Dhoby Ghaut MRT Station', 'Plaza Singapura (Carpark)', 'The Atrium@Orchard',
      'Blood Bank Dhoby Ghaut MRT Station', 'Dao Dao Dhoby Ghaut MRT Station', 'Cheers Dhoby Ghaut MRT Station',
    ]);
  });
  it('without the building row, the best tenant stands in for it and the rest go to the end', () => {
    const rows = ['Blood Bank Dhoby Ghaut MRT Station', 'Dao Dao Dhoby Ghaut MRT Station', 'Plaza Singapura (Carpark)'].map(p);
    expect(collapseTenants(rows).map((r) => r.name)).toEqual(['Blood Bank Dhoby Ghaut MRT Station', 'Plaza Singapura (Carpark)', 'Dao Dao Dhoby Ghaut MRT Station']);
  });
  it('a shop named after another row collapses; streets and distinct stations do not', () => {
    expect(collapseTenants(['Starbucks Plaza Singapura', 'Plaza Singapura', 'Istana Park'].map(p)).map((r) => r.name)).toEqual([
      'Plaza Singapura', 'Istana Park', 'Starbucks Plaza Singapura',
    ]);
    const plain = ['Upper Bishan Road', 'Bishan Road', 'Tampines East MRT Station', 'Tampines West MRT Station'].map(p);
    expect(collapseTenants(plain)).toEqual(plain);
  });
});
