/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { APP_VERSION } from './src/version.ts';
import { VIEWER_INPUT, isViewerFile, viewerEntry } from './vite.viewer.ts';

declare const process: { env: Record<string, string | undefined> };
/** M5 L2: the build date (UTC day) shown on About and written to /version.json; BUILD_DATE pins it. */
const BUILT = process.env.BUILD_DATE ?? new Date().toISOString().slice(0, 10);
/**
 * 2.0 components gallery (gallery.html, dev/e2e only; docs/process/2.0-ui-contract.md). Built by default so the gate's
 * dev-e2e Docker suite can screenshot it; HTG_GALLERY=0 (build:release, scripts/deploy.mjs) leaves it out of
 * production. Never an app route, never precached, not counted in the app budgets (scripts/budget.mjs).
 */
const GALLERY = process.env.HTG_GALLERY !== '0';
export const isGalleryFile = (f: string) => /(^|\/)gallery/i.test(f);

/**
 * Service worker: src/sw/sw.ts is a second build entry emitted as /sw.js (no hash).
 * After bundling, the placeholder string '__PRECACHE__' is replaced with the list of
 * emitted shell files and `__SW_VERSION__` with a content hash, so every deploy
 * yields a byte-different sw.js → browser update flow.
 */
function serviceWorker(): Plugin {
  return {
    name: 'howtogo-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const sw = Object.values(bundle).find((c) => c.type === 'chunk' && c.fileName === 'sw.js');
      if (!sw || sw.type !== 'chunk') return;
      const files = Object.keys(bundle)
        .filter((f) => f !== 'sw.js' && !f.endsWith('.map'))
        // MapLibre is big: cached at runtime on first map view, not precached.
        .filter((f) => !/maplibre/i.test(f))
        // QA-19: demo/mock fixtures are not shell: never precached; `?demo=1`/`?mock=1` loads them on demand (runtime cache).
        .filter((f) => !/(^|\/)mock-/i.test(f))
        // M4: the family viewer (/t/:id) is a separate entry, never part of the app shell.
        .filter((f) => !isViewerFile(f))
        // 2.0: the dev-only components gallery is never part of the shell.
        .filter((f) => !isGalleryFile(f))
        // M5 AC 33: deploy metadata, always fetched fresh (smoke:deploy), never precached.
        .filter((f) => f !== 'version.json')
        .map((f) => '/' + f);
      const precache = ['/', '/manifest.webmanifest', ...files.filter((f) => f !== '/index.html')];
      let h = 0;
      const src = precache.join('|') + Object.values(bundle).map((c) => (c.type === 'chunk' ? c.code.length : 0)).join(',');
      for (let i = 0; i < src.length; i++) h = (Math.imul(31, h) + src.charCodeAt(i)) | 0;
      sw.code = sw.code
        .replace(/(["'`])__PRECACHE__\1/g, JSON.stringify(precache))
        .replace(/__SW_VERSION__/g, (h >>> 0).toString(36));
    },
  };
}

/**
 * M5 AC 33/43: `/version.json` = { version, built } (built = UTC date only). The post-deploy smoke checks it
 * against the expected version; the Worker serves it `no-cache`.
 */
function versionJson(): Plugin {
  return {
    name: 'howtogo-version-json',
    apply: 'build',
    generateBundle() {
      const version = APP_VERSION;
      const built = BUILT;
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, built }) + '\n' });
    },
  };
}

/**
 * M5 AC 5: inline the app stylesheet (first run + Home + everything else, ≈ 11 KB gz) into index.html, so the
 * first paint needs no extra render-blocking request. The CSP allows inline styles ('unsafe-inline' is already
 * required by MapLibre). The hashed .css file is still emitted (precache / lazy references) but not linked.
 */
function inlineCss(): Plugin {
  return {
    name: 'howtogo-inline-css',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle || !/index\.html$/.test(ctx.filename)) return html;
        return html.replace(/<link rel="stylesheet"(?: crossorigin)? href="\/(assets\/[^"]+\.css)">/g, (tag, file: string) => {
          const asset = ctx.bundle![file];
          if (!asset || asset.type !== 'asset') return tag;
          const css = typeof asset.source === 'string' ? asset.source : new TextDecoder().decode(asset.source);
          return `<style data-inline="${file}">${css.replace(/<\/style/gi, '<\\/style')}</style>`;
        });
      },
    },
  };
}

/**
 * QA-90 (LCP): first-screen chunk hints. Without them the first run's Welcome chunk, the Settings chunk and the
 * demo/mock chunks are only requested after the whole entry graph has loaded and run (a second network wave before
 * the first paint). A tiny async module in <head> (`/assets/hints-<hash>.js`, same origin, so the CSP's
 * script-src 'self' allows it) reads the path, the first-run flag and the demo/mock mode and adds
 * <link rel="modulepreload"> for exactly that screen's chunks, in parallel with the entry. Nothing else is
 * preloaded, so Home and live users fetch no extra bytes.
 */
function routeHints(): Plugin {
  const groups: Record<string, RegExp> = {
    W: /src[\\/]views[\\/]Welcome\.tsx$/,
    S: /src[\\/]views[\\/]Settings\.tsx$/,
    M: /src[\\/]api[\\/]mock\.ts$/,
    F: /src[\\/]platform[\\/]fake\.ts$/,
  };
  // Written in writeBundle: the bundler does not take new assets from transformIndexHtml.
  let out: { fileName: string; code: string } | null = null;
  return {
    name: 'howtogo-route-hints',
    apply: 'build',
    enforce: 'post',
    async writeBundle(opts) {
      if (!out || !opts.dir) return;
      const fs = (await import('node:fs' as string)) as { writeFileSync(p: string, d: string): void; readFileSync(p: string, e: string): string; existsSync(p: string): boolean };
      fs.writeFileSync(`${opts.dir}/${out.fileName}`, out.code);
      // Precache it with the shell (offline cold start must not log a failed script).
      const sw = `${opts.dir}/sw.js`;
      if (fs.existsSync(sw)) fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace('"/manifest.webmanifest",', `"/manifest.webmanifest","/${out.fileName}",`));
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle || !/index\.html$/.test(ctx.filename)) return html;
        type C = { type: 'chunk'; fileName: string; imports: string[]; facadeModuleId: string | null; isEntry: boolean; name: string };
        const chunks = Object.values(bundle).filter((c) => c.type === 'chunk') as unknown as C[];
        const byFile = new Map(chunks.map((c) => [c.fileName, c]));
        const closure = (start: string[], into = new Set<string>()) => {
          for (const f of start) {
            if (into.has(f)) continue;
            into.add(f);
            closure(byFile.get(f)?.imports ?? [], into);
          }
          return into;
        };
        const entry = chunks.find((c) => c.isEntry && c.name === 'index');
        if (!entry) return html;
        const eager = closure([entry.fileName]);
        const lists: Record<string, string[]> = {};
        for (const [k, re] of Object.entries(groups)) {
          const c = chunks.find((x) => x.facadeModuleId && re.test(x.facadeModuleId));
          lists[k] = c ? [...closure([c.fileName])].filter((f) => !eager.has(f)) : [];
        }
        const code =
          `// QA-90 first-screen chunk hints (vite.config.ts routeHints).\n` +
          `const G=${JSON.stringify(lists)};` +
          `try{const p=location.pathname.replace(/\\/+$/,'')||'/',q=location.search,ss=sessionStorage;let s=null;` +
          `try{s=JSON.parse(localStorage.getItem('howtogo.settings')||'null')}catch{}` +
          `const first=(p==='/'||p==='/welcome')&&!(s&&s.onboarded===true);` +
          `const demo=/[?&]demo=1/.test(q)||(ss.getItem('howtogo.mode.demo')==='1'&&!/[?&]demo=0/.test(q));` +
          `const mock=demo||/[?&]mock=1/.test(q)||ss.getItem('howtogo.mode.mock')==='1';` +
          `const L=[...(first||p.startsWith('/welcome')?G.W:p==='/settings'||p.startsWith('/settings/')?G.S:[]),...(mock?G.M:[]),...(demo?G.F:[])];` +
          `for(const f of L){const l=document.createElement('link');l.rel='modulepreload';l.href='/'+f;l.crossOrigin='';document.head.appendChild(l)}}catch{}\n`;
        let h = 0;
        for (let i = 0; i < code.length; i++) h = (Math.imul(31, h) + code.charCodeAt(i)) | 0;
        const fileName = `assets/hints-${(h >>> 0).toString(36)}.js`;
        out = { fileName, code };
        return html.replace('<script type="module"', `<script type="module" async src="/${fileName}"></script>\n    <script type="module"`);
      },
    },
  };
}

/**
 * QA-56 (M5 AC 6): `virtual:maplibre-url` exports the hashed URL of the MapLibre chunk (build) or null (dev),
 * so Home can add `<link rel="prefetch">` for it after 3 s idle without importing it. The URL is a bundler
 * file reference (import.meta.ROLLUP_FILE_URL_*), so the referencing chunk's hash follows MapLibre's.
 */
function maplibreUrl(): Plugin {
  const ID = 'virtual:maplibre-url';
  let build = false;
  return {
    name: 'howtogo-maplibre-url',
    configResolved(c) {
      build = c.command === 'build';
    },
    resolveId(id) {
      return id === ID ? ' ' + ID : null;
    },
    async load(id) {
      if (id !== ' ' + ID) return null;
      if (!build) return 'export default null;';
      const r = await this.resolve('maplibre-gl');
      if (!r) return 'export default null;';
      const ref = this.emitFile({ type: 'chunk', id: r.id, name: 'maplibre-gl' });
      return `export default import.meta.ROLLUP_FILE_URL_${ref};`;
    },
  };
}

export default defineConfig({
  plugins: [preact({ prerender: { enabled: false } }), versionJson(), serviceWorker(), viewerEntry(), inlineCss(), routeHints(), maplibreUrl()],
  define: { __BUILD_DATE__: JSON.stringify(BUILT) },
  build: {
    target: 'es2022',
    sourcemap: false,
    reportCompressedSize: false,
    chunkSizeWarningLimit: 1200,
    // The native step pictures (views/m6.tsx) are fetched as text and inlined into the DOM: never as data: URIs.
    assetsInlineLimit: (file: string) => (/[\\/]assets[\\/]m6[\\/]/.test(file) ? false : undefined),
    rollupOptions: {
      input: { index: 'index.html', sw: 'src/sw/sw.ts', ...VIEWER_INPUT, ...(GALLERY ? { gallery: 'gallery.html' } : {}) },
      output: {
        entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
        // M5 note: manual chunk groups (rolldown `codeSplitting.groups`) were measured and made the eager set
        // larger (lazy-only modules and the mock got pulled in); the default split is smaller.
        // 2.0 perf (docs/process/2.0-perf.md): two NARROW groups, no dependency pull-in. Lighthouse's simulated slow
        // 4G charges every first-paint request a share of 6 HTTP/1.1 connections at 150 ms RTT, and the default
        // split gave the entry 18 static chunks (9 of them < 1.5 KB gz). `core` merges modules that are already
        // eager (same bytes, 10 requests fewer): all of src/shared except the station data, log.ts and the tiny
        // state/api/follow modules. It must stay closed under its own imports apart from preact/signals and
        // shared/data (which never import back): a narrower `core` (state + trip/geo/simulate only) made a
        // core ↔ log chunk cycle that broke Home in the gallery build (preact `options` undefined).
        // `ui20` merges the small 2.0 UI pieces + i18n tables the lazy screens share (Settings' first screen:
        // 12 → 5 chunks); they import only eager modules, so no cycle. Neither group adds a module to the Home
        // entry graph (v20-static AC 66) and the viewer entry is unchanged. Check: no static import cycle between
        // emitted chunks, release and gallery builds alike.
        codeSplitting: {
          groups: [
            {
              name: 'core',
              includeDependenciesRecursively: false,
              test: /src[\\/](web[\\/]src[\\/](log|state[\\/](store|storage|family|location)|api[\\/](errors|offline)|map[\\/]follow)|shared[\\/]src[\\/](index|types|geo|lines|names|onemap|rank|placeRank|steps|journey|guidance|speech|share|trip|simulate|battery|i18n[\\/]steps))\.ts$/,
            },
            {
              name: 'ui20',
              includeDependenciesRecursively: false,
              test: /src[\\/]web[\\/]src[\\/](ui[\\/](button|row|topbar|plate)\.tsx|i18n[\\/](v20ui|m5lazy|other20)\.ts|m6[\\/]core\.ts)$/,
            },
          ],
        },
      },
    },
  },
  server: { port: 5173 },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.ts'],
    // share-contract.test.ts imports the Worker's validator; its Durable Object import is stubbed.
    alias: { 'cloudflare:workers': new URL('./test/stubs/cloudflare-workers.ts', import.meta.url).pathname },
  },
});
