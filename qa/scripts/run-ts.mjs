// QA 2.0.3: bundles a qa/scripts/*.ts check on the shipped src (esbuild, root devDependency) into qa/.out and runs it.
//   node qa/scripts/run-ts.mjs qa/scripts/no-service-203.ts
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const src = path.resolve(process.argv[2]);
const out = path.resolve(path.dirname(src), '..', '.out', path.basename(src).replace(/\.ts$/, '.mjs'));
await build({
  entryPoints: [src], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'warning',
  // The Worker's Durable Object import has no Node build; a stub class is enough (stats are not exercised).
  plugins: [{ name: 'cf-stub', setup(b) {
    b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'cf', namespace: 'cf' }));
    b.onLoad({ filter: /.*/, namespace: 'cf' }, () => ({ contents: 'export class DurableObject {}', loader: 'js' }));
  } }],
});
await import(pathToFileURL(out).href);
