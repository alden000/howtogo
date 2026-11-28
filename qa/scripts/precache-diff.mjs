#!/usr/bin/env node
// QA 2.0.2: compares the service worker's offline pre-cache list (the PRECACHE array injected into sw.js at
// build time) between two builds, with content hashes stripped from asset names (Guide-Cz6On9tF.js → Guide.js).
// Usage: node qa/scripts/precache-diff.mjs <old dist> <new dist> [--allow speechRec.js,overview.js]
//   --allow: hash-stripped names that may appear or disappear (reviewed chunk splits/merges); listed as `allowed`.
// Prints `precache-diff ok` when both lists name the same entries, else the added / removed entries and exits 1.
// Local files only: no network.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

function list(dist) {
  const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
  const m = sw.match(/\["\/"(?:,"[^"]*")*\]/);
  if (!m) throw new Error(`no PRECACHE array in ${dist}/sw.js`);
  return JSON.parse(m[0]);
}
const norm = (u) => u.replace(/-[A-Za-z0-9_-]{6,12}(\.\w+)$/, '$1');

const args = process.argv.slice(2);
const ai = args.indexOf('--allow');
const allow = ai >= 0 ? (args.splice(ai, 2)[1] ?? '').split(',').filter(Boolean) : [];
const [a, b] = args;
if (!a || !b) {
  console.error('usage: precache-diff.mjs <old dist> <new dist>');
  process.exit(2);
}
const A = list(a).map(norm), B = list(b).map(norm);
// Multiset difference: some names repeat once hashes are stripped (two chunks both called launch-*.js).
const minus = (x, y) => {
  const left = [...y];
  return x.filter((v) => {
    const i = left.indexOf(v);
    if (i < 0) return true;
    left.splice(i, 1);
    return false;
  });
};
// Match by file name: Git Bash rewrites an argument that starts with "/" into a Windows path.
const ok = (x) => allow.some((n) => x.split('/').pop() === n.split(/[\\/]/).pop());
const removed0 = minus(A, B), added0 = minus(B, A);
const allowed = [...removed0, ...added0].filter((x) => ok(x));
const removed = removed0.filter((x) => !ok(x)), added = added0.filter((x) => !ok(x));
console.log(`precache: old ${A.length} entries, new ${B.length} entries${allowed.length ? `; allowed differences: ${allowed.join(' ')}` : ''}`);
if (!removed.length && !added.length) {
  console.log('precache-diff ok');
  process.exit(0);
}
console.log(`precache-diff FAIL\n  removed: ${removed.join(' ') || '-'}\n  added: ${added.join(' ') || '-'}`);
process.exit(1);
