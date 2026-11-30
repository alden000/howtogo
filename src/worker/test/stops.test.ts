/**
 * Stop index (M7 D1, AC 36/44/80; 2.0.1: built on demand from the LTA_PROXY datasets) and the D4 `zh` on search
 * rows (AC 24) + QA-83 order (AC 25). LTA, the proxy and OneMap are NEVER called for real: a fake proxy over
 * SYNTHETIC datasets (test/proxy-datasets.ts) and stubs.
 */
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index.embed";
import { evictCached, resetMemoryCache } from "../src/cache";
import { resetRateLimit } from "../src/ratelimit";
import {
  STOPS_BUILD_KEY,
  STOPS_KEY,
  STOPS_LOCK_KEY,
  STOPS_META_KEY,
  STOPS_PART_PREFIX,
  lookupStops,
  isStale,
  recordLookup,
  refreshStep,
  resetStopIndexMemo,
  textLookup,
  type StepOutcome,
  type StopRow,
} from "../src/stops";
import { fakeProxy, smallDatasets } from "./proxy-datasets";
import { jsonRes, stubFetch, tokenResponse } from "./helpers";

type E = typeof env;
const NOW = Date.UTC(2026, 10, 27, 23, 0, 0); // 07:00 SGT on 28 Nov
const SRC = "2026-11-27T19:01:12.000Z";

async function get(path: string, e: E = env): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request("https://api.test" + path), e, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

type Chunk = { stops?: number; routes?: number };
/** Tiny windows: several stops and routes steps over the small fixture. */
const TINY: Chunk = { stops: 150, routes: 200 };
/** Only the routes windows tiny (one stops step). */
const R_TINY: Chunk = { routes: 200 };
const DEFAULT_STEPS = ["stops", "routes", "index", "index", "index", "index", "built"];

/** Runs steps until the build is done (or `max` steps). */
async function buildAll(e: E, now = NOW, chunk?: Chunk, max = 60): Promise<StepOutcome[]> {
  const out: StepOutcome[] = [];
  for (let i = 0; i < max; i++) {
    const o = await refreshStep(e, now, { chunk });
    out.push(o);
    if (!["stops", "routes", "index", "restart"].includes(o)) break;
  }
  return out;
}

/** The published index: header + rows. */
async function readIndex(): Promise<{ header: Record<string, unknown>; stops: Record<string, StopRow> } | null> {
  const text = await env.TOKEN_KV.get(STOPS_KEY);
  if (!text) return null;
  const lines = text.split("\n").filter(Boolean);
  const stops: Record<string, StopRow> = {};
  for (const l of lines.slice(1)) {
    const f = l.split("\t");
    stops[f[0]!] = [f[1]!, f[2]!, f[3] ? f[3].split(",") : []];
  }
  return { header: JSON.parse(lines[0]!), stops };
}

const withProxy = (p: Fetcher): E => ({ ...env, LTA_PROXY: p }) as E;
const EXPECTED_SMALL = {
  "52009": ["Toa Payoh Int", "Lor 6 Toa Payoh", ["8", "139", "410W"]],
  "50111": ["Tan Tock Seng Hosp", "Jln Tan Tock Seng", ["139"]],
  "01012": ["Hotel Grand Pacific", "Victoria St", []],
  "54009": ["Ang Mo Kio Int", "Ang Mo Kio Ave 6", []],
};

beforeEach(async () => {
  resetStopIndexMemo();
  resetRateLimit?.();
  for (const k of [STOPS_KEY, STOPS_META_KEY, STOPS_BUILD_KEY, STOPS_LOCK_KEY]) await env.TOKEN_KV.delete(k);
  for (const k of (await env.TOKEN_KV.list({ prefix: STOPS_PART_PREFIX })).keys) await env.TOKEN_KV.delete(k.name);
});
afterEach(() => vi.restoreAllMocks());

describe("stop index from LTA_PROXY (2.0.1, on demand)", () => {
  it("normal: stops step, routes windows, finish → {v, asOf, sourceLastUpdated, stops}; services distinct, natural order; then fresh with no writes", async () => {
    const { fetcher, state } = fakeProxy(smallDatasets(SRC));
    const e = withProxy(fetcher);
    const steps = await buildAll(e, NOW, TINY);
    expect(steps.filter((s) => s === "stops").length).toBeGreaterThan(1);
    expect(steps.filter((s) => s === "routes").length).toBeGreaterThan(1);
    expect(steps.slice(-5)).toEqual(["index", "index", "index", "index", "built"]); // one step per code group, the last publishes
    expect(await readIndex()).toEqual({ header: { v: 2, geo: 1, asOf: new Date(NOW).toISOString(), sourceLastUpdated: SRC }, stops: EXPECTED_SMALL });
    expect(await env.TOKEN_KV.get(STOPS_META_KEY, "json")).toEqual({ v: 2, asOf: new Date(NOW).toISOString(), sourceLastUpdated: SRC, count: 4, geo: true });
    for (const k of [STOPS_BUILD_KEY, STOPS_LOCK_KEY]) expect(await env.TOKEN_KV.get(k), k).toBeNull();
    // The request path reads the TSV with indexOf.
    expect(lookupStops(textLookup(await env.TOKEN_KV.get(STOPS_KEY)), ["52009", "01012"]).stops).toEqual([
      { code: "52009", name: "Toa Payoh Int", road: "Lor 6 Toa Payoh", services: ["8", "139", "410W"] },
      { code: "01012", name: "Hotel Grand Pacific", road: "Victoria St" },
    ]);
    // Only the proxy was asked (never LTA): status before every step, each dataset path.
    expect(new Set(state.paths)).toEqual(new Set(["/cache/status", "/bus-stops", "/bus-routes"]));
    // Fresh: one status call, no dataset fetch, no KV write.
    const put = vi.spyOn(env.TOKEN_KV, "put");
    state.paths.length = 0;
    expect(await refreshStep(e, NOW + 3600_000)).toBe("fresh");
    expect(state.paths).toEqual(["/cache/status"]);
    expect(put).not.toHaveBeenCalled();
  });

  it("the default windows build the small fixture in 7 steps (stops, routes, 5 index groups)", async () => {
    const { fetcher } = fakeProxy(smallDatasets(SRC));
    expect(await buildAll(withProxy(fetcher))).toEqual(DEFAULT_STEPS);
  });

  it("stale: older than 24 h → rebuilt; a newer proxy lastUpdated → rebuilt; same source within 24 h → fresh", async () => {
    const { fetcher, state } = fakeProxy(smallDatasets(SRC));
    const e = withProxy(fetcher);
    await buildAll(e, NOW);
    expect(await refreshStep(e, NOW + 23 * 3600_000)).toBe("fresh");
    expect(await buildAll(e, NOW + 24 * 3600_000)).toEqual(DEFAULT_STEPS);
    expect((await readIndex())!.header.asOf).toBe(new Date(NOW + 24 * 3600_000).toISOString());
    const later = NOW + 25 * 3600_000;
    state.data = smallDatasets("2026-11-28T19:01:00.000Z");
    expect(await buildAll(e, later)).toEqual(DEFAULT_STEPS);
    expect((await readIndex())!.header.sourceLastUpdated).toBe("2026-11-28T19:01:00.000Z");
    // An OLDER version of the blob counts as missing.
    await env.TOKEN_KV.put(STOPS_META_KEY, JSON.stringify({ v: 1, asOf: new Date(later).toISOString(), sourceLastUpdated: SRC, count: 4 }));
    expect(await refreshStep(e, later)).toBe("stops");
  });

  it("503 / down / never populated: no index → nothing invented (/api/stops has no stops); an old index is kept and served", async () => {
    const { fetcher, state } = fakeProxy(smallDatasets(SRC), "503");
    const e = withProxy(fetcher);
    // /cache/status 503 → unavailable without any KV write.
    const put = vi.spyOn(env.TOKEN_KV, "put");
    expect(await refreshStep(e, NOW)).toBe("unavailable");
    expect(put).not.toHaveBeenCalled();
    put.mockRestore();
    state.mode = "down";
    expect(await refreshStep(e, NOW)).toBe("unavailable");
    state.mode = "ok";
    state.data = { ...smallDatasets(SRC), lastUpdated: null }; // proxy cache never populated
    expect(await refreshStep(e, NOW)).toBe("unavailable");
    expect(await env.TOKEN_KV.get(STOPS_KEY)).toBeNull();
    const res = await get("/api/stops?codes=52009", e);
    expect(await res.json()).toEqual({ asOf: null, stops: [] });
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=300");

    // Datasets 503 "Cache not populated" while the status answers → the old index stays; a back-off lock is held.
    const oldAsOf = new Date(NOW - 30 * 3600_000).toISOString();
    const old = `${JSON.stringify({ v: 2, asOf: oldAsOf, sourceLastUpdated: "2026-11-26T19:01:00.000Z" })}\n52009\tOld\tRd\t1\n`;
    await env.TOKEN_KV.put(STOPS_KEY, old);
    await env.TOKEN_KV.put(STOPS_META_KEY, JSON.stringify({ v: 2, asOf: oldAsOf, sourceLastUpdated: "2026-11-26T19:01:00.000Z", count: 1 }));
    state.data = smallDatasets(SRC);
    state.mode = "status-only";
    expect(await refreshStep(e, NOW)).toBe("unavailable");
    expect(await env.TOKEN_KV.get(STOPS_KEY)).toBe(old);
    expect(await env.TOKEN_KV.get(STOPS_LOCK_KEY)).toBe("backoff");
    expect(await refreshStep(e, NOW)).toBe("busy"); // backing off
    resetStopIndexMemo();
    expect(((await (await get("/api/stops?codes=52009", e)).json()) as { stops: unknown[] }).stops).toEqual([{ code: "52009", name: "Old", road: "Rd", services: ["1"] }]);

    // A failure in the middle of the routes steps keeps the old index AND the partial build (it resumes).
    await env.TOKEN_KV.delete(STOPS_LOCK_KEY);
    state.mode = "ok";
    expect(await refreshStep(e, NOW, { chunk: R_TINY })).toBe("stops");
    expect(await refreshStep(e, NOW, { chunk: R_TINY })).toBe("routes");
    state.mode = "status-only";
    expect(await refreshStep(e, NOW, { chunk: R_TINY })).toBe("unavailable");
    expect(await env.TOKEN_KV.get(STOPS_KEY)).toBe(old);
    expect(await env.TOKEN_KV.get(STOPS_BUILD_KEY)).not.toBeNull();
    await env.TOKEN_KV.delete(STOPS_LOCK_KEY);
    state.mode = "ok";
    const rest = await buildAll(e, NOW, R_TINY);
    expect(rest[0]).toBe("routes"); // resumed, not restarted
    expect(rest.at(-1)).toBe("built");
    expect((await readIndex())!.stops).toEqual(EXPECTED_SMALL);
  });

  it("a routes dataset with no usable rows never publishes an index (all services would be empty)", async () => {
    const { fetcher } = fakeProxy({ ...smallDatasets(SRC), routes: "[]" });
    expect(await buildAll(withProxy(fetcher), NOW)).toEqual(["stops", "unavailable"]);
    expect(await env.TOKEN_KV.get(STOPS_BUILD_KEY)).toBeNull();
    expect(await env.TOKEN_KV.get(STOPS_KEY)).toBeNull();
  });

  it("concurrent: a held lock → busy (no dataset fetch); one step per isolate at a time; overlapping steps still build the right index", async () => {
    const { fetcher, state } = fakeProxy(smallDatasets(SRC));
    const e = withProxy(fetcher);
    await env.TOKEN_KV.put(STOPS_LOCK_KEY, "other", { expirationTtl: 60 });
    expect(await refreshStep(e, NOW)).toBe("busy");
    expect(state.paths).toEqual([]);
    await env.TOKEN_KV.delete(STOPS_LOCK_KEY);

    // Ten simultaneous /api/stops requests in one isolate start ONE step.
    const ctxs = Array.from({ length: 10 }, () => createExecutionContext());
    const res = await Promise.all(ctxs.map((c) => worker.fetch(new Request("https://api.test/api/stops?codes=52009"), e, c)));
    expect(res.every((r) => r.status === 200)).toBe(true);
    await Promise.all(ctxs.map((c) => waitOnExecutionContext(c)));
    expect(state.paths.filter((p) => p === "/bus-stops")).toHaveLength(1);
    expect(state.paths.filter((p) => p === "/cache/status")).toHaveLength(1);
    expect(await env.TOKEN_KV.get(STOPS_BUILD_KEY)).not.toBeNull();

    // Two steps racing past the (eventually consistent) lock repeat a window; merges are idempotent.
    const [a, b] = await Promise.all([refreshStep(e, NOW, { chunk: R_TINY }), refreshStep(e, NOW, { chunk: R_TINY })]);
    expect([a, b]).toEqual(["routes", "routes"]);
    await env.TOKEN_KV.delete(STOPS_LOCK_KEY);
    expect((await buildAll(e, NOW, R_TINY)).at(-1)).toBe("built");
    expect((await readIndex())!.stops).toEqual(EXPECTED_SMALL);
  });

  it("a source change in the middle of a build restarts it (new lastUpdated, or a different routes body)", async () => {
    const { fetcher, state } = fakeProxy(smallDatasets(SRC));
    const e = withProxy(fetcher);
    expect(await refreshStep(e, NOW, { chunk: R_TINY })).toBe("stops");
    expect(await refreshStep(e, NOW, { chunk: R_TINY })).toBe("routes");
    state.data = { ...state.data, routes: " " + state.data.routes }; // same lastUpdated, different bytes
    expect(await refreshStep(e, NOW, { chunk: R_TINY })).toBe("restart");
    expect(await env.TOKEN_KV.get(STOPS_BUILD_KEY)).toBeNull();
    state.data = smallDatasets("2026-11-28T19:01:00.000Z");
    const steps = await buildAll(e, NOW, R_TINY);
    expect(steps[0]).toBe("stops");
    expect(steps.at(-1)).toBe("built");
    expect((await readIndex())!.header.sourceLastUpdated).toBe("2026-11-28T19:01:00.000Z");
  });

  it("/api/stops answers at once and runs the step in waitUntil; without LTA_PROXY nothing is fetched", async () => {
    const { fetcher, state } = fakeProxy(smallDatasets(SRC));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = { fetch: async (i: RequestInfo | URL) => (await gate, fetcher.fetch(i)), connect: fetcher.connect } as unknown as Fetcher;
    const ctx = createExecutionContext();
    const res = await worker.fetch(new Request("https://api.test/api/stops?codes=52009"), withProxy(slow), ctx);
    expect(await res.json()).toEqual({ asOf: null, stops: [] }); // answered while the proxy is still pending
    expect(state.paths).toEqual([]);
    release();
    await waitOnExecutionContext(ctx);
    expect(state.paths).toContain("/bus-stops");
    const { spy } = stubFetch(() => jsonRes({}));
    expect(await refreshStep({ ...env, LTA_PROXY: undefined } as E, NOW)).toBe("no_proxy");
    expect(spy).not.toHaveBeenCalled(); // and never LTA DataMall directly
  });
});

describe("GET /api/stops", () => {
  it("AC 44: known codes with name/road/services, unknown codes absent, asOf; cached 24 h", async () => {
    const e = withProxy(fakeProxy(smallDatasets(SRC)).fetcher);
    await buildAll(e);
    resetStopIndexMemo();
    const res = await get("/api/stops?codes=52009,54009,11111,52009", e);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=86400");
    expect(await res.json()).toEqual({
      asOf: new Date(NOW).toISOString(),
      stops: [
        { code: "52009", name: "Toa Payoh Int", road: "Lor 6 Toa Payoh", services: ["8", "139", "410W"] },
        { code: "54009", name: "Ang Mo Kio Int", road: "Ang Mo Kio Ave 6" },
      ],
    });
  });

  it("no index yet → asOf null, empty list, short cache (every card uses the missing rules)", async () => {
    const res = await get("/api/stops?codes=52009");
    expect(await res.json()).toEqual({ asOf: null, stops: [] });
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=300");
  });

  it("validates codes: 1–12 five-digit codes", async () => {
    for (const q of ["", "codes=", "codes=1234", "codes=52009,abcde", `codes=${Array.from({ length: 13 }, (_, i) => String(10000 + i)).join(",")}`]) {
      const res = await get(`/api/stops?${q}`);
      expect(res.status, q).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_codes");
    }
  });

  it("2.0.4: the index carries stop coordinates; near() finds the nearest stop within the radius, never a services field", async () => {
    const { fetcher } = fakeProxy(smallDatasets(SRC));
    await buildAll(withProxy(fetcher), NOW, TINY);
    const ix = textLookup(await env.TOKEN_KV.get(STOPS_KEY))!;
    expect(ix.row("52009")).toEqual(["Toa Payoh Int", "Lor 6 Toa Payoh", ["8", "139", "410W"]]);
    expect(ix.near(1.3301, 103.85, 150)).toEqual({ code: "52009", name: "Toa Payoh Int", road: "Lor 6 Toa Payoh", m: 11 });
    expect(ix.near(1.3401, 103.86, 150)).toBeNull();
    // An index without coordinates (2.0.1–2.0.4-rc.1) still serves rows, finds no stop, and counts as stale.
    expect(textLookup('{"v":2,"asOf":"2026-11-27T23:00:00.000Z"}\n52009\tToa Payoh Int\tLor 6 Toa Payoh\t8,139\n')!.near(1.33, 103.85, 150)).toBeNull();
    expect(isStale({ v: 2, asOf: new Date(NOW).toISOString(), sourceLastUpdated: SRC, count: 4 }, SRC, NOW)).toBe(true);
  });

  it("2.0.4: /api/revgeocode with no address answers the nearest stop (fixture index in fixture mode)", async () => {
    const res = await get("/api/revgeocode?lat=1.33270&lng=103.84750", { ...env, FIXTURE_MODE: "1" } as E);
    expect(await res.json()).toEqual({ name: "", address: "", postal: "", sample: true, stop: { code: "52009", name: "Toa Payoh Int", road: "Lor 6 Toa Payoh", m: 9 } });
    const far = await get("/api/revgeocode?lat=1.4386&lng=103.8039", { ...env, FIXTURE_MODE: "1" } as E);
    expect(await far.json()).toEqual({ name: "", address: "", postal: "", sample: true });
  });

  it("fixture mode answers from the synthetic fixture index", async () => {
    const res = await get("/api/stops?codes=52009,50111", { ...env, FIXTURE_MODE: "1" } as E);
    expect(res.headers.get("X-Fixture")).toBe("1");
    const body = (await res.json()) as { stops: { code: string; services?: string[] }[] };
    expect(body.stops.map((s) => s.code)).toEqual(["52009", "50111"]);
    expect(body.stops[1]!.services).toContain("139");
  });

  it("AC 80 / 2.0.1: /api/health reports stops {source: proxy, age, asOf, sourceLastUpdated, count, building}", async () => {
    const e = withProxy(fakeProxy(smallDatasets(SRC)).fetcher);
    const h = async (x: E = e) => ((await (await get("/api/health", x)).json()) as { stops: Record<string, unknown> }).stops;
    expect(await h()).toEqual({ source: "proxy", age: null, asOf: null, sourceLastUpdated: null, count: 0, building: false });
    await refreshStep(e, Date.now());
    expect((await h()).building).toBe(true);
    await buildAll(e, Date.now() - 7200_000);
    const s = await h();
    expect(s).toMatchObject({ source: "proxy", sourceLastUpdated: SRC, count: 4, building: false });
    expect(s.age).toBeGreaterThanOrEqual(7199);
    expect(s.age).toBeLessThan(7300);
    expect(await h({ ...env, FIXTURE_MODE: "1" } as E)).toMatchObject({ source: "fixture", age: null, count: 4 });
  });

  it("lookupStops leaves out empty roads and services", () => {
    expect(lookupStops(recordLookup({ asOf: "x", stops: { "10001": ["A", "", []] } }), ["10001"])).toEqual({ asOf: "x", stops: [{ code: "10001", name: "A" }] });
    expect(lookupStops(null, ["10001"])).toEqual({ asOf: null, stops: [] });
  });
});

describe("search rows: D4 zh + QA-83", () => {
  const row = (building: string, postal: string) => ({
    SEARCHVAL: building, BUILDING: building, BLK_NO: "11", ROAD_NAME: "JALAN TAN TOCK SENG",
    ADDRESS: `11 JALAN TAN TOCK SENG ${building} SINGAPORE ${postal}`, POSTAL: postal, LATITUDE: "1.3214", LONGITUDE: "103.8458",
  });

  it("AC 24/25: zh + zhSource on known places only; heritage marker after the real place", async () => {
    resetMemoryCache();
    for (const t of ["tan tock seng", "tan tock seng hospital"]) await evictCached(`search:v2:${t}`);
    stubFetch((url) => {
      if (url.pathname.includes("/auth/")) return tokenResponse("tok");
      if (url.pathname.includes("/elastic/search")) {
        return jsonRes({
          found: 3, totalNumPages: 1, pageNum: 1,
          results: [row("H.S. OF TAN TOCK SENG HOSPITAL (HISTORIC SITE)", "308433"), row("TAN TOCK SENG HOSPITAL", "308433"), row("TAN TOCK SENG HOSPITAL CLINIC 1A", "308433")],
        });
      }
      return new Response("unexpected", { status: 500 });
    });
    const res = await get("/api/search?q=tan%20tock%20seng");
    const body = (await res.json()) as { results: { name: string; zh?: string; zhSource?: string }[] };
    expect(body.results[0]).toMatchObject({ name: "Tan Tock Seng Hospital", zh: "陈笃生医院", zhSource: "zhdb" });
    expect(body.results.at(-1)!.name).toMatch(/^H\.S\. of/);
    expect(body.results.at(-1)).not.toHaveProperty("zh");
    expect(body.results.find((r) => /Clinic/.test(r.name))).not.toHaveProperty("zh");
  });

  it("AC 24: fixture search rows carry zh for stations", async () => {
    const res = await get("/api/search?q=bishan", { ...env, FIXTURE_MODE: "1" } as E);
    const body = (await res.json()) as { results: { name: string; zh?: string }[] };
    const st = body.results.find((r) => /MRT Station/.test(r.name));
    if (st) expect(st.zh).toBe("碧山");
  });
});
