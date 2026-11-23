#!/usr/bin/env node
/**
 * Re-verify docs/research/zh-place-names*.json against the app's own search API (step=1 = OneMap only,
 * no paid AI). For each entry it searches `english_query`, picks the best-matching result the same way the
 * research build did (all significant words of the query present in the result name; for town/road/
 * colloquial entries the address also counts) and reports entries whose match vanished or moved > 150 m.
 *
 * Usage:  node docs/research/verify-zh.mjs [file.json ...] [--limit N] [--gap MS] [--cache DIR]
 *   default file: docs/research/zh-place-names.json; default gap 1100 ms between requests (min 400).
 *   --cache DIR stores raw responses so a rerun after an interruption does not re-query.
 * Exit code 1 if any entry fails. Stops after repeated HTTP 429 (backs off retry-after x attempt first).
 * User-Agent: HowToGo-Research/1.0 (no personal contact details, by project rule).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://howtogo.wwweeeiii.com/api/search?step=1&q=';
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1]; args.splice(i, 2); return v; };
const limit = +opt('--limit', 0) || Infinity;
const gap = Math.max(400, +opt('--gap', 1100));
const cacheDir = opt('--cache', null);
const files = args.length ? args : [path.join(here, 'zh-place-names.json')];
if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function search(q) {
  const cf = cacheDir && path.join(cacheDir, Buffer.from(q.toLowerCase()).toString('base64url').slice(0, 180) + '.json');
  if (cf && fs.existsSync(cf)) return JSON.parse(fs.readFileSync(cf, 'utf8'));
  for (let attempt = 1; attempt <= 4; attempt++) {
    const wait = gap - (Date.now() - last);
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const r = await fetch(API + encodeURIComponent(q), { headers: { 'User-Agent': 'HowToGo-Research/1.0' } });
    if (r.status === 429) {
      const ra = (+r.headers.get('retry-after') || 30) * attempt;
      console.error(`429 rate limited; backing off ${ra}s`);
      await sleep(ra * 1000);
      continue;
    }
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${q}`);
    const j = await r.json();
    if (cf) fs.writeFileSync(cf, JSON.stringify(j));
    return j;
  }
  throw new Error('giving up after repeated 429s; rerun later (use --cache to resume)');
}

const STOP = new Set(['THE', 'AND', 'OF', 'SINGAPORE', 'ST', 'S', 'AT']);
const norm = (s) => (' ' + String(s).toUpperCase().replace(/&/g, ' AND ').replace(/['’]/g, '').replace(/[^A-Z0-9]+/g, ' ') + ' ').replace(/\s+/g, ' ');
function best(q, results, area) {
  const toks = norm(q).trim().split(' ').filter((t) => t && !STOP.has(t));
  let top = null;
  for (const r of results || []) {
    const hay = norm(r.name) + (area ? norm(r.address || '') : '');
    const score = toks.length ? toks.filter((t) => hay.includes(' ' + t + ' ')).length / toks.length : 0;
    const len = norm(r.name).trim().split(' ').length;
    if (!top || score > top.score || (score === top.score && len < top.len)) top = { score, len, r };
  }
  if (!top) return null;
  const ok = top.score === 1 || (top.score >= 0.75 && toks.length >= 3);
  return ok ? top.r : null;
}
const metres = (a, b) => {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const AREA = new Set(['town_estate', 'road', 'colloquial']);

let checked = 0, failed = 0, skipped = 0;
for (const file of files) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const entries = Array.isArray(data) ? data : data.entries;
  console.log(`# ${path.basename(file)}: ${entries.length} entries`);
  for (const e of entries) {
    if (checked >= limit) break;
    if (!e.onemap) { skipped++; continue; }
    checked++;
    const res = (await search(e.english_query)).results || [];
    // a 6-digit english_query is a postal code: OneMap's first hit is the building
    const r = /^\d{6}$/.test(e.english_query) ? res[0] || null : best(e.english_query, res, AREA.has(e.category));
    if (!r) { failed++; console.log(`FAIL  ${e.zh}  "${e.english_query}": no matching OneMap result now`); continue; }
    const d = metres(e.onemap, { lat: +r.lat, lng: +r.lng });
    if (d > 150) { failed++; console.log(`MOVED ${e.zh}  "${e.english_query}": ${Math.round(d)} m (now "${r.name}" ${r.postal || ''})`); }
  }
}
console.log(`checked ${checked}, failed ${failed}, skipped (no OneMap record) ${skipped}`);
process.exit(failed ? 1 : 0);
