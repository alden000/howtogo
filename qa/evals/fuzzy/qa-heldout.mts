/**
 * QA 1.3.0 independent fuzzy eval. Run from src/shared:
 *   ../../node_modules/.bin/vite-node ../../qa/evals/fuzzy/qa-heldout.mts
 * Pure: no OneMap, no Claude, no network. Writes temporary variant copies of src/shared/src/fuzzy.ts
 * (look-alike tables filtered) next to it and deletes them afterwards.
 *  A. zh-typos.json re-run with the shipped tables.
 *  B. without LOOKALIKE_RESEARCH (the 32 pairs the dev took from zh-typos.json).
 *  C. without ANY pair that appears in a zh-typos.json look-alike case (curated or research) = no test leakage.
 *  D. 20 QA held-out typo cases written for this gate (not in zh-typos.json), top-3 shown, shipped + C tables.
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expandAliases } from '../../../src/shared/src/alias';
import * as shipped from '../../../src/shared/src/fuzzy';
import { LOOKALIKE_RESEARCH } from '../../../src/shared/src/pinyin-table';

const root = resolve(process.cwd(), '../..');
const typos = JSON.parse(readFileSync(resolve(root, 'docs/research/zh-typos.json'), 'utf8')) as {
  entries: { typed: string; intended: string; kind: string; detail?: string }[];
};
const cases = typos.entries;
type Fz = typeof shipped;

// ---- test-derived pairs: every (typed char, intended char) difference in look-alike cases
const testPairs = new Set<string>();
for (const c of cases.filter((c) => c.kind === 'lookalike')) {
  const a = Array.from(c.typed);
  const b = Array.from(c.intended);
  if (a.length !== b.length) continue;
  a.forEach((ch, i) => {
    if (ch !== b[i]) (testPairs.add(ch + b[i]), testPairs.add(b[i] + ch));
  });
}
const pairsOf = (s: string) => {
  const cs = Array.from(s);
  const out: string[] = [];
  for (let i = 0; i + 1 < cs.length; i += 2) out.push(cs[i]! + cs[i + 1]!);
  return out;
};
const src = readFileSync(resolve(root, 'src/shared/src/fuzzy.ts'), 'utf8').replace(/\r\n/g, '\n');
const m = src.match(/const LOOKALIKE_CURATED =\n([\s\S]*?);\n/)!;
const curated = [...m[1]!.matchAll(/'([^']*)'/g)].map((x) => x[1]).join('');
const curatedPairs = pairsOf(curated);
const researchPairs = pairsOf(LOOKALIKE_RESEARCH);
const curatedInTest = curatedPairs.filter((p) => testPairs.has(p));
const researchNotCurated = researchPairs.filter(
  (p) => !curatedPairs.includes(p) && !curatedPairs.includes(Array.from(p).reverse().join('')),
);

async function variant(name: string, cur: string[], res: string[]): Promise<Fz> {
  const file = resolve(root, `src/shared/src/qa-fuzzy-${name}.ts`);
  const code = src
    .replace(m[0], `const LOOKALIKE_CURATED = '${cur.join('')}';\n`)
    .replace(
      "import { LOOKALIKE_RESEARCH, PINYIN_GROUPS } from './pinyin-table';",
      `import { PINYIN_GROUPS } from './pinyin-table';\nconst LOOKALIKE_RESEARCH = '${res.join('')}';`,
    );
  if (!code.includes(`const LOOKALIKE_RESEARCH = '`)) throw new Error('variant patch failed');
  writeFileSync(file, code);
  try {
    return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Fz;
  } finally {
    rmSync(file);
  }
}

const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(1)} %`;

function evalSet(fz: Fz) {
  let n = 0;
  let top1 = 0;
  let top3 = 0;
  const byKind: Record<string, [number, number]> = {};
  const misses: string[] = [];
  for (const c of cases) {
    if (/control/i.test(c.detail ?? '')) continue;
    const want = expandAliases(c.intended);
    const typed = expandAliases(c.typed);
    const s = fz.fuzzySuggest(c.typed);
    const same = (k: string, t?: string) => k === c.intended || k.startsWith(c.intended) || (!!want.terms[0] && t === want.terms[0]);
    const exact = typed.match !== 'none' && !!want.terms[0] && typed.terms[0] === want.terms[0];
    const rank = exact ? 0 : s.findIndex((x) => same(x.key, x.terms[0]));
    n++;
    byKind[c.kind] ??= [0, 0];
    byKind[c.kind]![1]++;
    if (rank === 0) top1++;
    if (rank >= 0 && rank < 3) (top3++, byKind[c.kind]![0]++);
    else misses.push(`${c.typed}→${c.intended}`);
  }
  return [
    `top-1 ${top1}/${n} = ${pct(top1, n)}; top-3 ${top3}/${n} = ${pct(top3, n)}`,
    ...Object.entries(byKind).map(([k, [h, t]]) => `  ${k}: top-3 ${h}/${t} = ${pct(h, t)}`),
    `  misses (${misses.length}): ${misses.join(', ')}`,
  ].join('\n');
}

/** QA held-out: written 2026-11-27 for this gate. [typed, intended alias key or English place, kind] */
const HELDOUT: [string, string, string][] = [
  ['必山', '碧山', 'same_sound'],
  ['亿顺', '义顺', 'same_sound'],
  ['厚港', '后港', 'same_sound'],
  ['纽车水', '牛车水', 'same_sound'],
  ['彰宜机场', '樟宜机场', 'same_sound'],
  ['斯龙岗', '实龙岗', 'near_sound'],
  ['武吉资马', '武吉知马', 'near_sound'],
  ['森港', '盛港', 'near_sound'],
  ['裕兰东', '裕廊东', 'near_sound'],
  ['兀南', '兀兰', 'near_sound'],
  ['碧出', '碧山', 'lookalike'],
  ['午车水', '牛车水', 'lookalike'],
  ['车海岸', '东海岸', 'lookalike'],
  ['太巴窑', '大巴窑', 'lookalike'],
  ['买龙岗', '实龙岗', 'lookalike'],
  ['Tampnies', 'Tampines MRT Station', 'english'],
  ['Bishna', 'Bishan MRT Station', 'english'],
  ['Ang Mo Kio Polyclnic', 'Ang Mo Kio Polyclinic', 'english'],
  ['kk一院', 'kk医院', 'mixed'],
  ['去Jurng East站', 'Jurong East MRT Station', 'mixed'],
];

function heldout(fz: Fz, show: boolean) {
  const lines: string[] = [];
  let t1 = 0;
  let t3 = 0;
  const by: Record<string, [number, number]> = {};
  for (const [q, want, kind] of HELDOUT) {
    if (typos.entries.some((e) => e.typed === q)) throw new Error(`${q} is in zh-typos.json`);
    const w = expandAliases(want);
    const wantTerm = (w.terms[0] ?? want).toLowerCase();
    const s = fz.fuzzySuggest(q);
    const rank = s.findIndex(
      (x) => x.key === want || x.terms[0]!.toLowerCase() === wantTerm || x.terms[0]!.toLowerCase().startsWith(want.toLowerCase()),
    );
    by[kind] ??= [0, 0];
    by[kind]![1]++;
    if (rank === 0) t1++;
    if (rank >= 0) (t3++, by[kind]![0]++);
    if (show)
      lines.push(
        `  ${rank >= 0 ? `#${rank + 1}` : 'MISS'}  ${q} → want ${want}  | top-3: ${
          s.map((x) => `${x.display.zh ? x.display.zh + '/' : ''}${x.display.en} [${x.kind}]`).join('; ') || '(none)'
        }`,
      );
  }
  lines.unshift(
    `held-out top-1 ${t1}/20, top-3 ${t3}/20  (${Object.entries(by).map(([k, [h, t]]) => `${k} ${h}/${t}`).join(', ')})`,
  );
  return lines.join('\n');
}

const v1 = await variant('noresearch', curatedPairs, []);
const v2 = await variant(
  'noleak',
  curatedPairs.filter((p) => !testPairs.has(p)),
  researchPairs.filter((p) => !testPairs.has(p)),
);
console.log(`QA 1.3.0 fuzzy eval (independent re-run, ${new Date().toISOString().slice(0, 10)})`);
console.log(
  `look-alike tables: curated ${curatedPairs.length} pairs, research ${researchPairs.length}; test-derived pairs (zh-typos look-alike cases) ${testPairs.size / 2}; curated pairs that are test pairs ${curatedInTest.length}; research pairs not also curated ${researchNotCurated.length}`,
);
console.log('\nA. shipped tables (zh-typos.json, 144 + 1 control)\n' + evalSet(shipped));
console.log('\nB. without LOOKALIKE_RESEARCH (32 research pairs removed)\n' + evalSet(v1));
console.log('\nC. without every test-derived look-alike pair (curated + research): no leakage\n' + evalSet(v2));
console.log('\nD. QA held-out 20 (shipped tables)\n' + heldout(shipped, true));
console.log('\nD2. QA held-out 20 (tables as in C)\n' + heldout(v2, false));
const rewritten = HELDOUT.filter(([, w]) => expandAliases(w).match !== 'none' && shipped.fuzzySuggest(w).length > 0);
console.log(`\nE. held-out targets typed exactly: ${rewritten.length} get a suggestion (want 0)`);
