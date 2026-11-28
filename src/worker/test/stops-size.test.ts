/**
 * 2.0.1 stop index at PRODUCTION SIZE in workerd: SYNTHETIC /bus-stops (5 100 stops ≈ 0.65 MB) and /bus-routes
 * (26 000 rows with every DataMall field ≈ 6.1 MB) from a fake LTA_PROXY. Checks the step plan, per-step
 * subrequests (Workers Free: 50), the window bound (memory) and that the windowed regex scan gives exactly what
 * a full JSON.parse would. Phase timings are logged with HTG_SHOW_LOGS=1 (workerd's clock advances only on I/O,
 * so each phase is fenced by a KV round trip); CPU per step is measured in Node by scripts/bench-stops.mjs.
 */
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { compareService } from "@howtogo/shared/signs";
import {
  ROUTES_WINDOW_BYTES,
  STOPS_BUILD_KEY,
  STOPS_KEY,
  STOPS_LOCK_KEY,
  STOPS_META_KEY,
  STOPS_PART_PREFIX,
  STOPS_WINDOW_BYTES,
  lookupStops,
  refreshStep,
  resetStopIndexMemo,
  textLookup,
  type StepOutcome,
} from "../src/stops";
import { GROUPS, buildIndexGroup, readWindow, scanRoutesPart, scanStopsPart } from "../src/stops-scan";
import { fakeProxy, realisticDatasets } from "./proxy-datasets";

type E = typeof env;
const NOW = Date.UTC(2026, 10, 27, 23, 0, 0);

beforeEach(async () => {
  resetStopIndexMemo();
  for (const k of [STOPS_KEY, STOPS_META_KEY, STOPS_BUILD_KEY, STOPS_LOCK_KEY]) await env.TOKEN_KV.delete(k);
  for (const k of (await env.TOKEN_KV.list({ prefix: STOPS_PART_PREFIX })).keys) await env.TOKEN_KV.delete(k.name);
});

/** Wall time of `fn` in workerd: the clock is fenced by KV round trips before and after. */
async function timed<T>(fn: () => Promise<T> | T): Promise<[T, number]> {
  await env.TOKEN_KV.get("clock-fence");
  const t0 = performance.now();
  const out = await fn();
  await env.TOKEN_KV.get("clock-fence");
  return [out, Math.round((performance.now() - t0) * 10) / 10];
}

describe("stop index at production size (workerd)", () => {
  it("5 100 stops / 26 000 route rows: 3 + 8 window steps + 5 index steps, each ≤ 25 subrequests; same result as JSON.parse", async () => {
    const data = realisticDatasets();
    const enc = new TextEncoder();
    const routesBytes = enc.encode(data.routes).byteLength;
    const stopsBytes = enc.encode(data.stops).byteLength;
    expect(routesBytes).toBeGreaterThan(5_800_000);
    expect(routesBytes).toBeLessThan(6_800_000);
    expect(stopsBytes).toBeGreaterThan(550_000);

    const { fetcher, state } = fakeProxy(data, "ok", { native: true });
    const e = { ...env, LTA_PROXY: fetcher } as E;
    const kv = { n: 0 };
    for (const m of ["get", "put", "delete"] as const) {
      const orig = env.TOKEN_KV[m].bind(env.TOKEN_KV) as (...a: unknown[]) => unknown;
      vi.spyOn(env.TOKEN_KV, m).mockImplementation(((...a: unknown[]) => {
        if (a[0] !== "clock-fence") kv.n++;
        return orig(...a);
      }) as never);
    }
    const steps: { outcome: StepOutcome; ms: number; subrequests: number }[] = [];
    for (let i = 0; i < 30; i++) {
      const before = kv.n + state.paths.length;
      const [outcome, ms] = await timed(() => refreshStep(e, NOW));
      steps.push({ outcome, ms, subrequests: kv.n + state.paths.length - before });
      if (!["stops", "routes", "index"].includes(outcome)) break;
    }
    vi.restoreAllMocks();
    const plan = [
      ...Array(Math.ceil(stopsBytes / STOPS_WINDOW_BYTES)).fill("stops"),
      ...Array(Math.ceil(routesBytes / ROUTES_WINDOW_BYTES)).fill("routes"),
      ...Array(GROUPS.length - 1).fill("index"),
      "built",
    ];
    expect(steps.map((s) => s.outcome)).toEqual(plan);
    expect(Math.max(...steps.map((s) => s.subrequests))).toBeLessThanOrEqual(25);

    // Same answer as parsing everything at once.
    const ref: Record<string, { code: string; name: string; road: string; services?: string[] }> = {};
    for (const s of JSON.parse(data.stops) as { BusStopCode: string; Description: string; RoadName: string }[]) ref[s.BusStopCode] = { code: s.BusStopCode, name: s.Description, road: s.RoadName };
    for (const r of JSON.parse(data.routes) as { BusStopCode: string; ServiceNo: string }[]) {
      const list = (ref[r.BusStopCode]!.services ??= []);
      const no = r.ServiceNo.toUpperCase();
      if (!list.includes(no)) list.push(no);
    }
    for (const row of Object.values(ref)) row.services?.sort(compareService);
    const text = (await env.TOKEN_KV.get(STOPS_KEY))!;
    const codes = Object.keys(ref);
    const lookup = textLookup(text)!;
    for (let i = 0; i < codes.length; i += 12) {
      const batch = codes.slice(i, i + 12);
      expect(lookupStops(lookup, batch).stops).toEqual(batch.map((c) => ref[c]));
    }
    expect(await env.TOKEN_KV.get(STOPS_META_KEY, "json")).toMatchObject({ count: data.stopCount });

    // Phase timings in workerd (wall; logged only — a slow host must not flake the suite).
    const routesU8 = enc.encode(data.routes);
    const lastOffset = routesBytes - (routesBytes % ROUTES_WINDOW_BYTES || ROUTES_WINDOW_BYTES);
    const nativeBody = () => new Response(routesU8).body!;
    const [w, tRead] = await timed(() => readWindow(nativeBody(), lastOffset - ROUTES_WINDOW_BYTES, ROUTES_WINDOW_BYTES, routesBytes));
    const [win, tDecode] = await timed(() => new TextDecoder().decode(w.bytes));
    const [, tScanRoutes] = await timed(() => scanRoutesPart(win));
    const [, tScanStops] = await timed(() => scanStopsPart(data.stops.slice(0, STOPS_WINDOW_BYTES)));
    const sp = [scanStopsPart(data.stops).part];
    const rp: string[] = [];
    for (let o = 0; o < data.routes.length; o += ROUTES_WINDOW_BYTES) rp.push(scanRoutesPart(data.routes.slice(o, o + ROUTES_WINDOW_BYTES)).part);
    const [, tGroup] = await timed(() => buildIndexGroup(GROUPS.length - 1, sp, rp, compareService));
    const [, tLookup] = await timed(() => lookupStops(lookup, codes.slice(0, 12)));
    const [, tParseAll] = await timed(() => JSON.parse(data.routes));
    console.log(
      "stops-size",
      JSON.stringify({ stopsBytes, routesBytes, indexBytes: text.length, windows: { stops: STOPS_WINDOW_BYTES, routes: ROUTES_WINDOW_BYTES }, steps, readLateWindowMs: tRead, decodeMs: tDecode, scanRoutesWindowMs: tScanRoutes, scanStopsWindowMs: tScanStops, indexGroupMs: tGroup, lookup12Ms: tLookup, jsonParseAllRoutesMs: tParseAll }),
    );
    expect(text.length).toBeLessThan(600_000);
  }, 180_000);
});
