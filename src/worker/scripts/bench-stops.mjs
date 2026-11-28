#!/usr/bin/env node
/**
 * CPU bench for the 2.0.1 on-demand stop index (src/stops-scan.ts) at production size, in Node (same V8 engine
 * as workerd). Prints the CPU per build step so the window size (src/stops.ts WINDOW_BYTES) can be checked
 * against the Workers Free limit (10 ms CPU per invocation). Usage: node scripts/bench-stops.mjs [stopsWindow] [routesWindow]
 * process.cpuUsage() is coarse on Windows (~15.6 ms ticks), so each phase is averaged over many runs.
 */
import { GROUPS, buildIndexGroup, indexRow, joinIndex, readWindow, scanRoutesPart, scanStopsPart } from "../src/stops-scan.ts";
import { realisticDatasets } from "../test/realistic-datasets.ts";

const WINDOW = { stops: Number(process.argv[2] ?? 250_000), routes: Number(process.argv[3] ?? 800_000) };
const compare = (a, b) => {
  const na = parseInt(a, 10), nb = parseInt(b, 10);
  if (Number.isNaN(na) !== Number.isNaN(nb)) return Number.isNaN(na) ? 1 : -1;
  if (!Number.isNaN(na) && na !== nb) return na - nb;
  return a < b ? -1 : a > b ? 1 : 0;
};
function cpu(fn, n = 40) {
  fn();
  const a = process.cpuUsage();
  for (let i = 0; i < n; i++) fn();
  const d = process.cpuUsage(a);
  return +((d.user + d.system) / 1000 / n).toFixed(2);
}
/** A byte stream (BYOB-capable, like a native workerd body) serving `bytes` in ≤ 64 KB default chunks. */
const stream = (bytes, chunk = 65_536) => {
  let i = 0;
  return new ReadableStream({
    type: "bytes",
    pull(c) {
      if (i >= bytes.length) {
        c.close();
        c.byobRequest?.respond(0);
        return;
      }
      const req = c.byobRequest;
      if (req) {
        const n = Math.min(req.view.byteLength, bytes.length - i);
        req.view.set(bytes.subarray(i, i + n));
        i += n;
        req.respond(n);
      } else {
        c.enqueue(bytes.slice(i, i + chunk));
        i += chunk;
      }
    },
  });
};

const data = realisticDatasets();
const enc = new TextEncoder();
const steps = [];
const parts = { stops: [], routes: [] };
for (const ds of ["stops", "routes"]) {
  const bytes = enc.encode(data[ds]);
  let offset = 0;
  for (;;) {
    const w = await readWindow(stream(bytes), offset, WINDOW[ds], bytes.length);
    // readWindow is async (stream reads): time it separately, averaged.
    const t0 = process.cpuUsage();
    for (let i = 0; i < 10; i++) await readWindow(stream(bytes), offset, WINDOW[ds], bytes.length);
    const tr = process.cpuUsage(t0);
    const read = +((tr.user + tr.system) / 1000 / 10).toFixed(2);
    const text = new TextDecoder().decode(w.bytes);
    const scan = ds === "stops" ? scanStopsPart : scanRoutesPart;
    const out = scan(text);
    parts[ds].push(out.part);
    steps.push({ step: ds, offset, bytes: w.bytes.length, readMs: read, decodeMs: cpu(() => new TextDecoder().decode(w.bytes)), scanMs: cpu(() => scan(text)), partBytes: out.part.length });
    offset += w.bytes.length;
    if (w.end) break;
  }
}
const groups = [];
GROUPS.forEach((_, g) => {
  const r = buildIndexGroup(g, parts.stops, parts.routes, compare);
  groups.push(r.lines);
  steps.push({ step: `index ${g}`, buildMs: cpu(() => buildIndexGroup(g, parts.stops, parts.routes, compare), 20), count: r.count, withServices: r.withServices });
});
const text = joinIndex({ v: 2, asOf: new Date().toISOString(), sourceLastUpdated: data.lastUpdated }, groups);
steps.push({ step: "publish", buildMs: cpu(() => joinIndex({ v: 2 }, groups), 20), indexBytes: text.length });
console.table(steps);
console.log("lookup 12 codes (request path) ms:", cpu(() => { for (let i = 0; i < 12; i++) indexRow(text, String(10000 + i * 17 * 401)); }, 200));
console.log("for comparison, JSON.parse(all routes) ms:", cpu(() => JSON.parse(data.routes), 10), "routes bytes:", enc.encode(data.routes).length);
