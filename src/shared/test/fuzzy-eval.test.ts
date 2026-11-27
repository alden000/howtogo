/**
 * 1.3 fuzzy eval (Director scope 2026-11-24): the 145 research typo cases (docs/research/zh-typos.json) plus a
 * negative set (50 real place queries, 20 nonsense strings). Pure: no OneMap, no Claude.
 *
 * A typo case is a hit when the query already resolves to the intended place as an exact alias, or one of the
 * top-N suggestions is the intended key, a key starting with it (章宜 → 樟宜机场 for "樟宜"), or the same place.
 * Control cases ("control" in detail) must get NO suggestion of the intended place.
 * Targets: ≥ 85 % top-3 on the typo set; 0 rewrites of exact hits; no suggestion for the nonsense strings.
 *
 * Numbers: `npx vitest run test/fuzzy-eval.test.ts` prints them (also in qa/evals/fuzzy/report.txt).
 */
import { describe, expect, it } from 'vitest';

declare const console: { log: (s: string) => void };
import typos from '../../../docs/research/zh-typos.json';
import { expandAliases } from '../src/alias';
import { fuzzySuggest } from '../src/fuzzy';

interface Case {
  typed: string;
  intended: string;
  kind: string;
  detail?: string;
}
const cases = (typos as { entries: Case[] }).entries;

/** Real place queries people type (zh exact aliases, English OneMap names). None may be rewritten. */
export const REAL = [
  '宏茂桥', '大巴窑', '中央医院', '陈笃生医院', '牛车水', '乌节路', '樟宜机场', '义顺', '裕廊东', '淡滨尼',
  '碧山', '后港', '榜鹅', '盛港', '兀兰', '勿洛', '金文泰', '武吉知马', '芽笼', '老巴刹',
  '竹脚', '四马路', '圣淘沙', '宏茂桥综合诊疗所', '去宏茂桥站',
  'Tampines', 'Bedok Mall', 'Lucky Plaza', 'Plaza Singapura', 'Toa Payoh Hub', 'Jewel Changi Airport', 'Bishan',
  'Ang Mo Kio Polyclinic', 'Tan Tock Seng Hospital', 'VivoCity', 'ION Orchard', 'Chinatown Point', 'Tekka Centre',
  'Lau Pa Sat', 'Raffles Place', 'Bugis Junction', 'Jurong Point', 'Northpoint City', 'Causeway Point',
  'Woodlands Civic Centre', 'Clementi Mall', 'Hougang Mall', 'Compass One', 'Waterway Point', 'Our Tampines Hub',
];
/** Nonsense: no suggestion at all. */
export const NONSENSE = [
  'qwerty', 'asdfgh', 'zzzz', 'xyzzy plugh', '哈哈哈', '你好', '随便', '吃饭了吗', '啊啊啊啊', '12345',
  'kkkkk', 'test test', 'lorem ipsum', '火星基地', '天气很好', '我的手机', 'abcde', 'hello world', '没有这个地方', '嘻嘻',
];

function evaluate() {
  let n = 0;
  let top1 = 0;
  let top3 = 0;
  let controls = 0;
  let controlFalse = 0;
  const misses: string[] = [];
  const byKind: Record<string, { n: number; top3: number }> = {};
  for (const c of cases) {
    const want = expandAliases(c.intended);
    const typed = expandAliases(c.typed);
    const s = fuzzySuggest(c.typed);
    const same = (key: string, term?: string) => key === c.intended || key.startsWith(c.intended) || (!!want.terms[0] && term === want.terms[0]);
    if (/control/i.test(c.detail ?? '')) {
      controls++;
      if (s.some((x) => same(x.key, x.terms[0]))) controlFalse++;
      continue;
    }
    n++;
    byKind[c.kind] ??= { n: 0, top3: 0 };
    byKind[c.kind]!.n++;
    const exactHit = typed.match !== 'none' && !!want.terms[0] && typed.terms[0] === want.terms[0];
    const rank = exactHit ? 0 : s.findIndex((x) => same(x.key, x.terms[0]));
    if (rank === 0) top1++;
    if (rank >= 0 && rank < 3) (top3++, byKind[c.kind]!.top3++);
    else misses.push(`${c.typed}→${c.intended} (${c.kind})`);
  }
  const realRewritten = REAL.filter((q) => fuzzySuggest(q).length > 0);
  const exactRewritten = REAL.filter((q) => expandAliases(q).match !== 'none' && fuzzySuggest(q).length > 0);
  const nonsenseSuggested = NONSENSE.filter((q) => fuzzySuggest(q).length > 0);
  return { n, top1, top3, controls, controlFalse, misses, byKind, realRewritten, exactRewritten, nonsenseSuggested };
}

describe('1.3 fuzzy eval (zh-typos.json + negative set)', () => {
  const r = evaluate();
  const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(1)} %`;
  // The numbers the dev log and qa/evals/fuzzy/report.txt quote.
  console.log(
    [
      `typo set: ${r.n} cases (+${r.controls} control)`,
      `top-1 ${r.top1}/${r.n} = ${pct(r.top1, r.n)}; top-3 ${r.top3}/${r.n} = ${pct(r.top3, r.n)}`,
      ...Object.entries(r.byKind).map(([k, v]) => `  ${k}: top-3 ${v.top3}/${v.n} = ${pct(v.top3, v.n)}`),
      `controls wrongly matched: ${r.controlFalse}/${r.controls}`,
      `misses: ${r.misses.join(', ')}`,
      `negative set: real ${REAL.length} → suggestions for ${r.realRewritten.length} (${r.realRewritten.join(', ') || 'none'}); exact hits rewritten ${r.exactRewritten.length}`,
      `nonsense ${NONSENSE.length} → suggestions for ${r.nonsenseSuggested.length} (${r.nonsenseSuggested.join(', ') || 'none'})`,
    ].join('\n'),
  );

  it('the research set is the 145 cases', () => {
    expect(cases).toHaveLength(145);
    expect(REAL).toHaveLength(50);
    expect(NONSENSE).toHaveLength(20);
  });
  it('≥ 85 % top-3 on the typo set', () => {
    expect(r.top3 / r.n).toBeGreaterThanOrEqual(0.85);
  });
  it('control cases are not matched', () => {
    expect(r.controlFalse).toBe(0);
  });
  it('0 rewrites of exact hits, and no real place query gets a suggestion', () => {
    expect(r.exactRewritten).toEqual([]);
    expect(r.realRewritten).toEqual([]);
  });
  it('nonsense strings get no suggestion', () => {
    expect(r.nonsenseSuggested).toEqual([]);
  });
});
