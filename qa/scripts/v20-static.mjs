#!/usr/bin/env node
// Gate step `v20-static` (M7 2.0): static checks on the source and the release build that need no browser.
//   AC 1  no 1.x colour hex literal left in src/web/src/styles (1.x set = tokens.css at tag v1.3.0, minus the
//         brand constants and every hex STYLE-GUIDE v2.0 §1.1 also uses)
//   AC 3  no font weight above 600 in CSS or inline styles (src/web/src)
//   AC 2  Lexend 400/600 self-hosted woff2, ≤ 20 KB each, ≤ 40 KB total; Atkinson files and @font-face gone;
//         exactly one font preload in index.html and it is Lexend 600
//   AC 66 budgets (Home entry ≤ 100 KB, app JS excl. MapLibre ≤ 250 KB, viewer ≤ 60 KB, CSS ≤ 30 KB; shared with
//         size.mjs) + the lazy-chunk rule: nothing statically reachable from the Home entry is a sign-card,
//         step-card, timeline, answer-card, Other routes, Trip detail, More help, driver or map chunk.
// Usage: node qa/scripts/v20-static.mjs [distDir]. Prints one line per check, "v20-static ok|FAIL (n)".
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { basename, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { checkBudgets } from '../../src/web/scripts/budget.mjs';

const QA = fileURLToPath(new URL('..', import.meta.url));
const ROOT = join(QA, '..');
const WEB = join(ROOT, 'src/web');
const dist = process.argv[2] ?? join(QA, '.out/dist');
const fails = [];
const ok = (name, cond, detail) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`);
  if (!cond) fails.push(name);
};
const walk = (dir, exts) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? (e.name === 'node_modules' || e.name === 'gallery' ? [] : walk(p, exts)) : exts.includes(extname(e.name)) ? [p] : [];
  });
const hexes = (s) => new Set([...s.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi)].map((m) => m[0].toUpperCase()));

// ---------------------------------------------------------------- AC 1
let old = new Set();
try {
  old = hexes(execFileSync('git', ['show', 'v1.3.0:src/web/src/styles/tokens.css'], { cwd: ROOT, encoding: 'utf8' }));
} catch {
  ok('AC 1 1.x hex set', false, 'git tag v1.3.0 not found');
}
const guide = readFileSync(join(ROOT, 'creative/STYLE-GUIDE.md'), 'utf8');
// STYLE-GUIDE v2.0 §1.1: "Transit line colours (official) — archive §1.1 table, unchanged": the official line hexes stay.
const archive = readFileSync(join(ROOT, 'creative/archive/STYLE-GUIDE-v1.7.md'), 'utf8');
const lineHexes = [...archive.matchAll(/^\| `line-[a-z]+`[^|]*\| `(#[0-9A-Fa-f]{6})`/gm)].map((m) => m[1].toUpperCase());
const allowed = new Set([...hexes(guide), ...lineHexes, '#9A3412', '#FBF5EC', '#FFD23F', '#23201B', '#F6F2EA', '#FFFFFF', '#FFF', '#000', '#000000']);
const legacy = [...old].filter((h) => !allowed.has(h));
const styleHits = [];
for (const f of walk(join(WEB, 'src/styles'), ['.css'])) {
  // STYLE-GUIDE v2.0 §1.1: map tokens (`m-*`) and transit line colours (`line-*`) are "archive §1.1, unchanged":
  // their declarations are exempt (only as token definitions; a raw 1.x hex anywhere else still fails).
  const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/--(?:m|line)-[a-z0-9-]+\s*:\s*#[0-9a-f]{3,6}\b/gi, '');
  for (const h of hexes(src)) if (legacy.includes(h)) styleHits.push(`${basename(f)} ${h}`);
}
ok('AC 1 no 1.x hex literal in src/web/src/styles', old.size > 0 && styleHits.length === 0, styleHits.slice(0, 16).join(', ') || `${legacy.length} legacy hexes checked`);

// ---------------------------------------------------------------- AC 3
const heavy = [];
for (const f of walk(join(WEB, 'src'), ['.css', '.tsx', '.ts'])) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/font-weight\s*:\s*(700|800|900|bold(?:er)?)\b|fontWeight\s*:\s*['"]?(700|800|900|bold)/g)) heavy.push(`${basename(f)}: ${m[0]}`);
}
ok('AC 3 no font weight above 600 (CSS + inline)', heavy.length === 0, heavy.slice(0, 6).join(' | '));

// ---------------------------------------------------------------- AC 2
const distFiles = existsSync(dist) ? walk(dist, ['.woff2', '.woff', '.ttf', '.html', '.js', '.css']) : [];
ok('build present', distFiles.length > 0, dist);
const fonts = distFiles.filter((f) => /\.(woff2?|ttf)$/.test(f));
const lex = fonts.filter((f) => /lexend/i.test(basename(f)));
const atk = fonts.filter((f) => /atkinson/i.test(basename(f)));
const sizes = lex.map((f) => [basename(f), statSync(f).size]);
ok('AC 2 Lexend files present (400 + 600)', lex.length >= 2, sizes.map(([n, s]) => `${n} ${(s / 1024).toFixed(1)} KB`).join(', '));
ok('AC 2 each Lexend weight ≤ 20 KB', sizes.every(([, s]) => s <= 20 * 1024));
ok('AC 2 Lexend total ≤ 40 KB', sizes.reduce((a, [, s]) => a + s, 0) <= 40 * 1024);
ok('AC 2 Atkinson Hyperlegible removed (files)', atk.length === 0, atk.map((f) => basename(f)).join(', '));
const css = distFiles.filter((f) => f.endsWith('.css')).map((f) => readFileSync(f, 'utf8')).join('\n');
ok('AC 2 no Atkinson @font-face', !/atkinson/i.test(css));
ok('AC 2 no third-party font URL in CSS', !/url\((['"]?)https?:/i.test(css.replace(/url\((['"]?)data:/g, '')));
const html = existsSync(join(dist, 'index.html')) ? readFileSync(join(dist, 'index.html'), 'utf8') : '';
const preloads = [...html.matchAll(/<link[^>]+rel="?preload"?[^>]+as="?font"?[^>]*>/g)].map((m) => m[0]);
ok('AC 2 exactly one font preload, Lexend 600', preloads.length === 1 && /lexend[^"]*600/i.test(preloads[0] ?? ''), preloads.join(' ') || 'none');

// ---------------------------------------------------------------- AC 66
if (existsSync(dist)) {
  const b = checkBudgets(dist);
  ok('AC 66 budgets (Home ≤ 100, app ≤ 250, viewer ≤ 60, CSS ≤ 30 KB gz)', b.ok, b.line + (b.fails.length ? ' · ' + b.fails.join('; ') : ''));
  const entry = html.match(/<script[^>]+type="module"[^>]+src="\/?([^"]+)"/)?.[1];
  const seen = new Set();
  const visit = (rel) => {
    if (!rel || seen.has(rel)) return;
    seen.add(rel);
    const p = join(dist, rel);
    if (!existsSync(p)) return;
    const src = readFileSync(p, 'utf8');
    for (const m of src.matchAll(/(?:^|[;}\s])import\s*(?:[\w${},*\s]+from\s*)?["']\.\/([^"']+\.js)["']/g)) visit(join(rel, '..', m[1]).replace(/\\/g, '/'));
  };
  visit(entry);
  const LAZY = /signCard|signs|stepCard|timeline|answerCard|OtherWays|otherRoutes|TripDetail|MoreHelp|helpSheet|DriverCard|tripSheets|maplibre|MapView|GuideMap/i;
  const bad = [...seen].filter((f) => LAZY.test(basename(f)));
  ok('AC 66 lazy chunks not statically reachable from the Home entry', !!entry && bad.length === 0, bad.join(', ') || `${seen.size} static chunks from ${entry}`);
  const homeGz = [...seen].reduce((s, f) => s + (existsSync(join(dist, f)) ? gzipSync(readFileSync(join(dist, f))).length : 0), 0);
  ok('AC 66 Home static JS graph ≤ 100 KB gz', homeGz <= 100 * 1024, `${(homeGz / 1024).toFixed(1)} KB`);
}

console.log(fails.length ? `v20-static FAIL (${fails.length}): ${fails.join('; ')}` : 'v20-static ok');
process.exit(fails.length ? 1 : 0);
