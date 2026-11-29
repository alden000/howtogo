/**
 * QA 2.0.3: dialect aliases on the shipped resolver (src/shared/src/alias.ts expandAliases; no network).
 *   node qa/scripts/run-ts.mjs qa/scripts/aliases-203.ts
 *  - 三马路 / 五马路 / 妈祖宫 / 裕廊 (+ variants) → their research targets (docs/research/dialect-place-names.json), lead first
 *  - 义顺 (+ variants) → Yishun MRT Station first
 *  - every owner-approved term (docs/research/dialect-owner-review-2026-11-28, v=ok) resolves
 *  - 四马路 → Kwan Im Thong Hood Cho Temple (lead), Plaza Singapura stays itself (no display), KKH → KK Women's and
 *    Children's Hospital with the 竹脚妇幼医院 line; no hijack of 裕廊东 / Jurong Point / Thian Hock Keng / Queen Street.
 * Privacy (owner rules): no personal email, no owner domains/URLs/IPs/hostnames.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { expandAliases } from '../../src/shared/src/alias';

let pass = 0, fail = 0;
const ok = (c: boolean, m: string) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const show = (q: string) => JSON.stringify(expandAliases(q));
const plain = (n: string) => n.replace(/\s*\([^)]*\)\s*$/, '').trim(); // "Jurong East MRT Station (EW24 / NS1)" → name

const research = JSON.parse(readFileSync('docs/research/dialect-place-names.json', 'utf8')).entries as { term: string; variants: string[]; targets: { name: string }[] }[];
const R = (t: string) => research.find((e) => e.term === t)!;

// 1. the four new aliases → research targets, in order, lead on terms[0]
const NEW: Record<string, string[]> = { 三马路: ['Sa Beh Lor', 'Sah Beh Lor'], 五马路: ['Gor Beh Lor', 'Goh Beh Lor'], 妈祖宫: ['Ma Chor Keng'], 裕廊: ['裕廊七条石'] };
for (const [term, variants] of Object.entries(NEW)) {
  const want = R(term).targets.map((t) => plain(t.name));
  for (const q of [term, ...variants, `去${term}`]) {
    const x = expandAliases(q);
    ok(x.match !== 'none' && x.terms[0] === want[0], `${q} → ${want[0]} first; got ${show(q)}`);
    ok(want.every((w) => x.terms.includes(w)), `${q} carries all research targets ${want}; got ${x.terms}`);
    ok(!x.area, `${q} is not an area list`);
  }
}
ok(expandAliases('妈祖宫').lead === true, `妈祖宫 lead; got ${show('妈祖宫')}`);
console.log('info 三马路', show('三马路'), '| 裕廊', show('裕廊'));

// 2. 义顺 → Yishun MRT Station first
ok(plain(R('义顺').targets[0].name) === 'Yishun MRT Station', 'research target for 义顺 corrected to Yishun MRT Station');
for (const q of ['义顺', '去义顺', '义顺站', '宜信', 'Nee Soon', '曾厝港', 'Chan Chu Kang']) ok(expandAliases(q).terms[0] === 'Yishun MRT Station', `${q} → Yishun MRT Station; got ${show(q)}`);
ok(!expandAliases('义顺').terms.some((t) => /fair ?price/i.test(t)), '义顺 never routes to the FairPrice shop');

// 3. the owner-approved terms all resolve
const dir = 'docs/research/dialect-owner-review-2026-11-28/';
const okTerms = readdirSync(dir).map((f) => JSON.parse(readFileSync(dir + f, 'utf8'))).filter((j) => j.v === 'ok').map((j) => j.term as string);
ok(okTerms.length === 25, `25 owner-ok terms (found ${okTerms.length})`);
const firstHit: string[] = [];
for (const t of okTerms) {
  const x = expandAliases(t);
  ok(x.match !== 'none' && x.terms.length > 0, `owner-ok ${t} resolves; got ${show(t)}`);
  const r = research.find((e) => e.term === t);
  const target = r ? plain(r.targets[0]?.name ?? '') : '';
  firstHit.push(`${t}→${x.terms[0] ?? '∅'}${target && target !== x.terms[0] ? ` (research #1: ${target}${x.terms.includes(target) ? ', in list' : ', NOT in list'})` : ''}`);
}
console.log('info owner-ok:', firstHit.join(' · '));

// 4. regression search cases
ok(expandAliases('四马路').terms[0] === 'Kwan Im Thong Hood Cho Temple' && expandAliases('四马路').lead === true && !expandAliases('四马路').area, `四马路; got ${show('四马路')}`);
const ps = expandAliases('Plaza Singapura');
ok(!ps.terms.includes('Plaza Singapura') && !ps.display, `Plaza Singapura stays itself; got ${show('Plaza Singapura')}`);
ok(expandAliases('Plaza Singapura Exit').match === 'none', 'Plaza Singapura Exit: no hijack');
const k = expandAliases('KKH');
ok(k.terms[0] === "KK Women's and Children's Hospital" && k.display?.zh === '竹脚妇幼医院', `KKH; got ${show('KKH')}`);
for (const q of ['kkh', 'KK医院', '竹脚医院']) ok(expandAliases(q).terms[0] === "KK Women's and Children's Hospital", `${q} → KKH; got ${show(q)}`);
ok(expandAliases('KK Hospital Block 2').match === 'none', 'KK Hospital Block 2: no hijack');
// no hijack by the new keys
ok(expandAliases('裕廊东').terms[0] === 'Jurong East MRT Station', `裕廊东 → Jurong East MRT; got ${show('裕廊东')}`);
ok(expandAliases('裕廊西').terms[0] !== 'Jurong East MRT Station', `裕廊西 not Jurong East; got ${show('裕廊西')}`);
for (const q of ['Jurong', 'Jurong East', 'Jurong Point', 'Jurong West', 'Thian Hock Keng', 'Telok Ayer', 'Queen Street', 'Bencoolen']) {
  const x = expandAliases(q);
  ok(!x.terms.length || x.terms[0] === q || x.match === 'none' || !['Jurong East MRT Station', 'Queen Street Bus Terminal', 'Bencoolen MRT Station'].includes(x.terms[0]!) || q.startsWith('Jurong East'), `${q} stays a plain search; got ${show(q)}`);
  console.log(`info ${q}: ${show(q)}`);
}
ok(expandAliases('天福宫').terms[0] === 'Thian Hock Keng', `天福宫 → Thian Hock Keng; got ${show('天福宫')}`);

console.log(`aliases-203: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
