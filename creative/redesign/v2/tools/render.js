// 2.0 prototype renders + self-audit (Creative). Usage: node render.js shots v2 | node render.js audit v2. Local files only, no network except Google Fonts (exploration).
// node render.js shots A B C       -> concepts/<X>/shots/<screen>-<theme>.png  (390×844, zh, 200 %)
// node render.js audit A B C       -> audit-<X>.json + console summary (360/390 × 100/200 % × light/dark)
// node render.js tokens A B C      -> colour-token contrast table (markdown) to stdout
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { chromium } = require('D:/GIT/howtogo/qa/node_modules/playwright');
const ROOT = path.resolve(__dirname, '..');
const SCREENS = ['size','home','voice','list','routes','alts','walk','wait','ride','transfer','now','arrive','help','driver','share','settings','places','viewer'];
const [mode, ...concepts] = process.argv.slice(2);
const url = (c, q) => pathToFileURL(path.join(ROOT, 'prototype', 'index.html')).href + '?noui=1&' + new URLSearchParams(q);

async function load(page, c, q) {
  await page.goto(url(c, q));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
}

const AUDIT = () => {
  const out = { hscroll: false, clipped: [], small: [], overlap: [], contrast: [] };
  const vw = innerWidth;
  const sc = document.getElementById('phone') || document.scrollingElement;
  out.hscroll = document.scrollingElement.scrollWidth > vw + 1 || sc.scrollWidth > sc.clientWidth + 1;
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('[hidden],.tools,.sr') && !(document.documentElement.classList.contains('big') && el.closest('.sr-big')); };
  const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 30);
  const all = [...document.querySelectorAll('.screen:not([hidden]) *')].filter(vis);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 && !el.closest('svg')) out.clipped.push('offscreen: ' + name(el) + ' right=' + Math.round(r.right));
    const cs = getComputedStyle(el);
    if ((cs.overflowX === 'hidden' || cs.overflow === 'hidden') && el.scrollWidth > el.clientWidth + 1 && el.textContent.trim() && !el.closest('svg')) out.clipped.push('clipped: ' + name(el));
  }
  const ctrls = all.filter((el) => el.matches('button,a,input,[data-go],[role=button]') && !el.closest('svg'));
  const top = ctrls.filter((el) => !ctrls.some((o) => o !== el && o.contains(el)));
  for (const el of top) { const r = el.getBoundingClientRect(); if (Math.round(r.width) < 56 || Math.round(r.height) < 56) { if (!el.classList.contains('ghost')) out.small.push(name(el) + ' ' + Math.round(r.width) + '×' + Math.round(r.height)); } }
  for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
    const a = top[i].getBoundingClientRect(), b = top[j].getBoundingClientRect();
    const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    const dk = (e) => e.classList.contains('ghost') || e.closest('.dock'); // sticky dock: content scrolls under it by design
    if (ix > 2 && iy > 2 && !dk(top[i]) && !dk(top[j])) out.overlap.push(name(top[i]) + ' ⟷ ' + name(top[j]));
  }
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const blend = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
  const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (let k = stack.length - 1; k >= 0; k--) bg = blend(stack[k], bg); return bg; };
  for (const el of all) {
    if (el.closest('svg') || el.closest('[data-deco]')) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() && /[\p{L}\p{N}]/u.test(n.textContent));
    if (!own) continue;
    const cs = getComputedStyle(el); const fg = parse(cs.color); if (!fg) continue;
    const bg = bgOf(el); const f = blend(fg, bg);
    const L1 = lum(f), L2 = lum(bg); const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    if (cr < 7) out.contrast.push(name(el) + ' ' + cr.toFixed(2) + ' (' + cs.fontSize + ')');
  }
  return out;
};

(async () => {
  const browser = await chromium.launch();
  try {
    if (mode === 'shots') {
      for (const c of concepts) {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        const page = await ctx.newPage();
        for (const s of SCREENS) for (const theme of ['light', 'dark']) {
          await load(page, c, { s, theme, ts: 2 });
          await page.screenshot({ path: path.join(ROOT, 'shots', `${s}-${theme}.png`) });
        }
        // 100 % references for the comparison page
        for (const s of ['home', 'walk', 'routes', 'list', 'ride']) { await load(page, c, { s, theme: 'light', ts: 1 }); await page.screenshot({ path: path.join(ROOT, 'shots', `${s}-light-100.png`) }); }
        await ctx.close();
        const dctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }); const dp = await dctx.newPage(); for (const theme of ['light','dark']) { await load(dp, c, { s: 'viewerd', theme, ts: 1 }); await dp.screenshot({ path: path.join(ROOT, 'shots', `viewer-desktop-${theme}.png`) }); } await dctx.close();
        console.log(c, 'shots done');
      }
    } else if (mode === 'audit') {
      for (const c of concepts) {
        const report = []; let fails = 0;
        for (const [w, h] of [[360, 740], [390, 844], [1280, 800]]) {
          const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
          const page = await ctx.newPage();
          for (const ts of [1, 2]) for (const theme of ['light', 'dark']) for (const s of (w > 1000 ? ['viewerd'] : SCREENS)) {
            await load(page, c, { s, theme, ts });
            const r = await page.evaluate(AUDIT);
            const bad = r.hscroll || r.clipped.length || r.small.length || r.overlap.length || r.contrast.length;
            if (bad) { fails++; report.push({ c, s, w, ts, theme, ...r }); }
          }
          await ctx.close();
        }
        fs.writeFileSync(path.join(__dirname, `audit-${c}.json`), JSON.stringify(report, null, 1));
        console.log(c, 'configs with issues:', fails, '/', 2*2*2*SCREENS.length + 4);
        for (const r of report.slice(0, 40)) console.log(` ${r.s} ${r.w} ${r.ts * 100}% ${r.theme}:`, r.hscroll ? 'HSCROLL' : '', r.clipped.slice(0, 3).join(' | '), r.small.length ? 'SMALL ' + r.small.slice(0, 4).join(', ') : '', r.overlap.length ? 'OVERLAP ' + r.overlap.slice(0, 3).join(', ') : '', r.contrast.length ? 'CONTRAST ' + r.contrast.slice(0, 4).join(', ') : '');
      }
    } else if (mode === 'fold') {
      // Big-text rule 1: the first hero (.btn.hero / .hb.call / .voice) ends above the fold at 200 %.
      const bad = [];
      for (const [w, h] of [[360, 740], [390, 844]]) {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
        const page = await ctx.newPage();
        for (const theme of ['light', 'dark']) for (const s of SCREENS) {
          await load(page, concepts[0], { s, theme, ts: 2 });
          const b = await page.evaluate(() => { const h = document.querySelector('.screen:not([hidden])').querySelector('.btn.hero,.hb.call,.voice'); return h ? Math.round(h.getBoundingClientRect().bottom) : null; });
          if (b && b > h) bad.push(`${s} ${w} ${theme}: ${b} > ${h}`);
        }
        await ctx.close();
      }
      console.log('hero below the fold at 200 %:', bad.length ? bad.join(' | ') : 'none');
    } else if (mode === 'tokens') {
      for (const c of concepts) {
        const page = await browser.newPage();
        const rows = {};
        for (const theme of ['light', 'dark']) {
          await load(page, c, { s: 'home', theme, ts: 1 });
          rows[theme] = await page.evaluate(() => {
            const cs = getComputedStyle(document.documentElement);
            const names = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).filter((r) => r.selectorText === ':root').flatMap((r) => [...r.style]).filter((n) => n.startsWith('--c-'));
            return Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(n).trim()]));
          });
        }
        const PAIRS = JSON.parse(fs.readFileSync(path.join(ROOT, c, 'pairs.json'), 'utf8'));
        const hex = (h) => { h = h.replace('#', ''); return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) }; };
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
        const cr = (a, b) => { const x = lum(hex(a)), y = lum(hex(b)); return ((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toFixed(2); };
        console.log(`\n### ${c}\n| Token | Light | Dark |\n|---|---|---|`);
        for (const n of Object.keys(rows.light)) console.log(`| \`${n.slice(2)}\` | \`${rows.light[n]}\` | \`${rows.dark[n] || rows.light[n]}\` |`);
        console.log(`\n| Text on background | Light | Dark |\n|---|---|---|`);
        for (const [fg, bg] of PAIRS) { const L = rows.light, D = rows.dark; console.log(`| \`${fg}\` on \`${bg}\` | ${cr(L['--c-' + fg], L['--c-' + bg])} : 1 | ${cr(D['--c-' + fg] || L['--c-' + fg], D['--c-' + bg] || L['--c-' + bg])} : 1 |`); }
        await page.close();
      }
    }
  } finally { await browser.close(); }
})();
