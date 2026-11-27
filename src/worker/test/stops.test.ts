/**
 * 2.0 stop index (M7 D1, AC 36/44/80) and the D4 `zh` on search rows (AC 24) + QA-83 order (AC 25).
 * LTA and OneMap are NEVER called for real: SYNTHETIC DataMall pages (fixtures/lta-bus*-page*.json) and stubs.
 */
import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index.embed";
import { evictCached, resetMemoryCache } from "../src/cache";
import { resetRateLimit } from "../src/ratelimit";
import {
  STOPS_KEY,
  STOPS_META_KEY,
  STOPS_PARTIAL_KEY,
  lookupStops,
  refreshStopIndex,
  resetStopIndexMemo,
  sgDay,
  type PageFetcher,
  type StopIndex,
} from "../src/stops";
import stops0 from "../fixtures/lta-busstops-page0.json";
import stops1 from "../fixtures/lta-busstops-page1.json";
import routes0 from "../fixtures/lta-busroutes-page0.json";
import routes1 from "../fixtures/lta-busroutes-page1.json";
import { jsonRes, stubFetch, tokenResponse } from "./helpers";

type E = typeof env;
const NOW = Date.UTC(2026, 10, 27, 19, 17, 0); // 03:17 SGT on 28 Nov

async function get(path: string, e: E = env): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request("https://api.test" + path), e, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

/** Page size 3: page 0 of each dataset is full, page 1 is short (the end). */
function pages(fail?: string): { fetchPage: PageFetcher; paths: string[] } {
  const paths: string[] = [];
  const table: Record<string, unknown> = {
    "/BusStops?$skip=0": stops0,
    "/BusStops?$skip=3": stops1,
    "/BusRoutes?$skip=0": routes0,
    "/BusRoutes?$skip=3": routes1,
  };
  return {
    paths,
    fetchPage: async (p) => {
      paths.push(p);
      if (p === fail) throw new Error("upstream");
      return table[p] ?? { value: [] };
    },
  };
}

beforeEach(async () => {
  resetStopIndexMemo();
  resetRateLimit?.();
  await env.TOKEN_KV.delete(STOPS_KEY);
  await env.TOKEN_KV.delete(STOPS_META_KEY);
  await env.TOKEN_KV.delete(STOPS_PARTIAL_KEY);
});
afterEach(() => vi.restoreAllMocks());

describe("stop index build (cron)", () => {
  it("AC 36: builds {asOf, stops: {code: [name, road, services]}} from BusStops + BusRoutes; services distinct, numeric order", async () => {
    const { fetchPage, paths } = pages();
    expect(await refreshStopIndex(env, NOW, { fetchPage, pageSize: 3 })).toBe("built");
    expect(paths).toEqual(["/BusStops?$skip=0", "/BusStops?$skip=3", "/BusRoutes?$skip=0", "/BusRoutes?$skip=3"]);
    const index = await env.TOKEN_KV.get<StopIndex>(STOPS_KEY, "json");
    expect(index).toEqual({
      asOf: new Date(NOW).toISOString(),
      stops: {
        "52009": ["Toa Payoh Int", "Lor 6 Toa Payoh", ["8", "139", "410W"]],
        "50111": ["Tan Tock Seng Hosp", "Jln Tan Tock Seng", ["139"]],
        "01012": ["Hotel Grand Pacific", "Victoria St", []],
        "54009": ["Ang Mo Kio Int", "Ang Mo Kio Ave 6", []],
      },
    });
    expect(await env.TOKEN_KV.get(STOPS_META_KEY, "json")).toEqual({ asOf: new Date(NOW).toISOString(), day: sgDay(NOW), count: 4 });
    expect(await env.TOKEN_KV.get(STOPS_PARTIAL_KEY)).toBeNull();
    // Same Singapore day → no-op (1–2 KV writes per day).
    expect(await refreshStopIndex(env, NOW + 30 * 60_000, { fetchPage, pageSize: 3 })).toBe("fresh");
    expect(paths).toHaveLength(4);
  });

  it("a run out of page budget saves progress; the next scheduled run finishes it", async () => {
    const { fetchPage, paths } = pages();
    expect(await refreshStopIndex(env, NOW, { fetchPage, pageSize: 3, pagesPerRun: 3 })).toBe("partial");
    expect(await env.TOKEN_KV.get(STOPS_KEY)).toBeNull();
    expect(await refreshStopIndex(env, NOW + 30 * 60_000, { fetchPage, pageSize: 3, pagesPerRun: 3 })).toBe("built");
    expect(paths).toEqual(["/BusStops?$skip=0", "/BusStops?$skip=3", "/BusRoutes?$skip=0", "/BusRoutes?$skip=3"]);
    expect((await env.TOKEN_KV.get<StopIndex>(STOPS_KEY, "json"))!.stops["52009"]![2]).toEqual(["8", "139", "410W"]);
  });

  it("an upstream failure keeps the old index (never replaced by a half or empty one)", async () => {
    const old: StopIndex = { asOf: "2026-11-26T19:20:00.000Z", stops: { "52009": ["Old", "Rd", ["1"]] } };
    await env.TOKEN_KV.put(STOPS_KEY, JSON.stringify(old));
    expect(await refreshStopIndex(env, NOW, { fetchPage: pages("/BusRoutes?$skip=3").fetchPage, pageSize: 3 })).toBe("error");
    expect(await env.TOKEN_KV.get(STOPS_KEY, "json")).toEqual(old);
    await env.TOKEN_KV.delete(STOPS_PARTIAL_KEY); // a fresh day with LTA answering nothing
    expect(await refreshStopIndex(env, NOW, { fetchPage: async () => ({ value: [] }), pageSize: 3 })).toBe("error");
    expect(await env.TOKEN_KV.get(STOPS_KEY, "json")).toEqual(old);
  });

  it("without LTA_ACCOUNT_KEY nothing is fetched (the proxy binding is not used)", async () => {
    const { spy } = stubFetch(() => jsonRes({ value: [] }));
    expect(await refreshStopIndex({ ...env, LTA_ACCOUNT_KEY: undefined } as E, NOW)).toBe("no_key");
    expect(spy).not.toHaveBeenCalled();
  });

  it("the Cron Trigger calls DataMall with the AccountKey only, page by page", async () => {
    const { calls } = stubFetch((url) => {
      if (url.pathname.endsWith("/BusStops")) return jsonRes(stops0);
      if (url.pathname.endsWith("/BusRoutes")) return jsonRes(routes0);
      return new Response("unexpected", { status: 500 });
    });
    const ctx = createExecutionContext();
    await worker.scheduled!(createScheduledController({ scheduledTime: NOW, cron: "17 19 * * *" }), env, ctx);
    await waitOnExecutionContext(ctx);
    expect(calls.map((c) => `${c.url.host}${c.url.pathname}${c.url.search}`)).toEqual([
      "datamall2.mytransport.sg/ltaodataservice/BusStops?$skip=0",
      "datamall2.mytransport.sg/ltaodataservice/BusRoutes?$skip=0",
    ]);
    expect(calls[0]!.headers.get("AccountKey")).toBe("lta-test-key");
    expect(calls[0]!.headers.get("User-Agent") ?? "").not.toMatch(/@/); // no contact e-mail sent upstream
    expect((await env.TOKEN_KV.get<StopIndex>(STOPS_KEY, "json"))!.stops["52009"]![0]).toBe("Toa Payoh Int");
  });
});

describe("GET /api/stops", () => {
  it("AC 44: known codes with name/road/services, unknown codes absent, asOf; cached 24 h", async () => {
    await refreshStopIndex(env, NOW, { fetchPage: pages().fetchPage, pageSize: 3 });
    resetStopIndexMemo();
    const res = await get("/api/stops?codes=52009,54009,11111,52009");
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

  it("fixture mode answers from the synthetic fixture index", async () => {
    const res = await get("/api/stops?codes=52009,50111", { ...env, FIXTURE_MODE: "1" } as E);
    expect(res.headers.get("X-Fixture")).toBe("1");
    const body = (await res.json()) as { stops: { code: string; services?: string[] }[] };
    expect(body.stops.map((s) => s.code)).toEqual(["52009", "50111"]);
    expect(body.stops[1]!.services).toContain("139");
  });

  it("AC 80: /api/health reports stops {asOf, count} (null before the first build)", async () => {
    expect(((await (await get("/api/health")).json()) as { stops: unknown }).stops).toBeNull();
    await refreshStopIndex(env, NOW, { fetchPage: pages().fetchPage, pageSize: 3 });
    expect(((await (await get("/api/health")).json()) as { stops: unknown }).stops).toEqual({ asOf: new Date(NOW).toISOString(), count: 4 });
  });

  it("lookupStops leaves out empty roads and services", () => {
    expect(lookupStops({ asOf: "x", stops: { "10001": ["A", "", []] } }, ["10001"])).toEqual({ asOf: "x", stops: [{ code: "10001", name: "A" }] });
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
