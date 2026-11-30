/**
 * Stop index (M7 D1, AC 36/44/80; 2.0.1 source change): code → [LTA Description, RoadName, services[]], read by
 * `GET /api/stops?codes=…` for the sign cards. A route answer never waits for it: the PWA asks once when a
 * route is chosen and stores the answer with the trip.
 *
 * 2.0.1 source: the owner's `whereisthebus-lta-proxy` Worker (service binding `LTA_PROXY`), which refreshes
 * LTA DataMall BusStops/BusRoutes nightly into its own cache and serves them as plain JSON arrays
 * (`/bus-stops` ≈ 0.7 MB, `/bus-routes` ≈ 6 MB; 503 "Cache not populated" when empty; `/cache/status` →
 * `{lastUpdated}`). howtogo never calls LTA for the index and has NO cron: the index is refreshed ON DEMAND.
 *
 * On demand: `/api/stops`, `/api/route` and `/api/bus-arrival` call `maybeRefreshStops`, which runs ONE small
 * build step in `ctx.waitUntil` (never blocking the response) when the index is missing, older than 24 h, from
 * an older version, or the proxy's `lastUpdated` is newer. Steps are sized for the Workers Free limits (10 ms CPU,
 * 50 subrequests, 128 MB; measured in scripts/bench-stops.mjs and test/stops-size.test.ts, dev-log 2.0.1):
 *   stops ×3   GET /bus-stops, keep one ≤ STOPS_WINDOW_BYTES byte window cut at a record end, regex-scan it
 *   routes ×8  GET /bus-routes, the same with ≤ ROUTES_WINDOW_BYTES   (each window → one TSV "part" in KV)
 *   index ×5   one code group (src/stops-scan.ts GROUPS) of all parts → merged, sorted lines; the last one
 *              joins the groups and publishes `stops:v2` + `stops:v2:meta`.
 * No step parses the whole dataset or holds more than one window. The published index is TSV text read with
 * indexOf, so the request path never JSON-parses it.
 * Concurrency: a KV lock key with a TTL (LOCK_TTL_S; best effort, KV is eventually consistent) plus an
 * in-isolate flag. A duplicated step is harmless: the state (offset + part count) is one KV value and parts are
 * keyed by build id and number, so a repeated step rewrites the same part. A changed source (`lastUpdated`, a
 * dataset's byte length, a window that does not start at a record boundary, a missing part) restarts the build.
 * The proxy unavailable / 503 / not populated → the step stops, the old index is kept (or there is none: every
 * card omits services — never invented) and the lock is held FAIL_BACKOFF_S.
 *
 * KV (`TOKEN_KV`):
 *   stops:v2                  '{"v":2,"geo":1,"asOf","sourceLastUpdated"}\n' + "code\tname\troad\tsvc,svc[\tlat,lng]\n" … (2.0.4: lat,lng)
 *   stops:v2:meta             {v, asOf, sourceLastUpdated, count, geo} (no `geo` → rebuilt; the old index is served meanwhile)
 *   stops:v2:build            build state (TTL 1 day)
 *   stops:v2:part:<id>:<s|r|g><n>  parts and finished groups of build <id> (TTL 1 day, left to expire)
 *   stops:v2:lock             lock / failure back-off (TTL)
 * A fresh check costs 3 KV reads + 1 proxy status call and NO writes (at most once per CHECK_FRESH_MS per isolate).
 * Logs carry event names and counts only.
 */
import type { Env } from "./env";
import { HttpError, json } from "./http";
import { compareService } from "@howtogo/shared/signs";
import { GROUPS, buildIndexGroup, indexHeader, indexRow, joinIndex, metres, nearestInText, readWindow, scanRoutesPart, scanStopsPart, startsAtBoundary, type NearStop, type StopRow } from "./stops-scan";

export type { NearStop, StopRow };
export const INDEX_VERSION = 2;
export const STOPS_KEY = "stops:v2";
export const STOPS_META_KEY = "stops:v2:meta";
export const STOPS_BUILD_KEY = "stops:v2:build";
export const STOPS_LOCK_KEY = "stops:v2:lock";
export const STOPS_PART_PREFIX = "stops:v2:part:";
/** Rebuild when the index is older than this. */
export const MAX_AGE_MS = 24 * 3600_000;
/** Bytes per step (≈ 4 ms of regex scan each on the dev host; scripts/bench-stops.mjs). */
export const STOPS_WINDOW_BYTES = 250_000;
export const ROUTES_WINDOW_BYTES = 800_000;
/** KV's minimum expirationTtl is 60 s; a step finishes in well under a second. */
export const LOCK_TTL_S = 60;
/** After a proxy failure, no step for this long (the lock is kept with this TTL). */
export const FAIL_BACKOFF_S = 600;
/** Per isolate: how often an up-to-date index re-checks the proxy's lastUpdated. */
export const CHECK_FRESH_MS = 3600_000;
/** Per isolate: wait after a busy / unavailable answer. */
export const CHECK_RETRY_MS = 60_000;
/** /api/stops: at most this many codes per request. */
export const MAX_CODES = 12;
export const PROXY_ORIGIN = "https://lta-proxy";
const PART_TTL_S = 86_400;

/** The fixture index shape (fixtures/stops.ts). */
export interface StopIndex {
  asOf: string;
  stops: Record<string, StopRow>;
}
/** What `/api/stops` reads: a published TSV index or the fixture record. */
export interface StopLookup {
  asOf: string;
  row(code: string): StopRow | undefined;
  /** 2.0.4: the nearest stop within `maxM` metres (null when none, or the index has no coordinates). */
  near(lat: number, lng: number, maxM: number): NearStop | null;
}
export interface StopMeta {
  v: number;
  /** When this Worker built the index. */
  asOf: string;
  /** The proxy's `lastUpdated` the index was built from. */
  sourceLastUpdated: string;
  count: number;
  /** 2.0.4: the index lines carry stop coordinates (an index without them is rebuilt). */
  geo?: boolean;
}
type Stage = "stops" | "routes" | "index";
interface Build {
  v: number;
  id: string;
  source: string;
  stage: Stage;
  /** Byte offset in the current dataset (stops / routes). */
  offset: number;
  /** The current dataset's byte length once seen. */
  total: number | null;
  parts: { stops: number; routes: number };
  /** Records seen: stops kept, route rows matched. */
  counts: { stops: number; routes: number };
  /** Next index group. */
  group: number;
  withServices: number;
  startedAt: string;
}

export const recordLookup = (ix: StopIndex): StopLookup => ({
  asOf: ix.asOf,
  row: (c) => ix.stops[c],
  near: (lat, lng, maxM) => {
    let best: NearStop | null = null;
    for (const [code, row] of Object.entries(ix.stops)) {
      if (!row[3]) continue;
      const m = metres(lat, lng, row[3][0], row[3][1]);
      if (m <= maxM && (!best || m < best.m)) best = { code, name: row[0], road: row[1], m: Math.round(m) };
    }
    return best;
  },
});

/** A published index text → lookup (null when it is not a v2 index). */
export function textLookup(text: string | null): StopLookup | null {
  if (!text) return null;
  const h = indexHeader(text);
  if (!h || h.v !== INDEX_VERSION || typeof h.asOf !== "string") return null;
  return { asOf: h.asOf, row: (c) => indexRow(text, c), near: (lat, lng, maxM) => nearestInText(text, lat, lng, maxM) };
}

// ---------- proxy ----------
class ProxyUnavailable extends Error {}
class SourceChanged extends Error {}
class EmptyDataset extends Error {}

async function proxyGet(env: Env, path: string): Promise<Response> {
  let res: Response;
  try {
    res = await env.LTA_PROXY!.fetch(new Request(PROXY_ORIGIN + path, { headers: { Accept: "application/json" } }));
  } catch {
    console.error("stops_proxy_error", path, "fetch");
    throw new ProxyUnavailable();
  }
  if (!res.ok || !res.body) {
    console.error("stops_proxy_error", path, res.status);
    await res.body?.cancel();
    throw new ProxyUnavailable();
  }
  return res;
}

/** `/cache/status` → lastUpdated (ISO) or null when the proxy's cache was never populated. */
async function proxyLastUpdated(env: Env): Promise<string | null> {
  const res = await proxyGet(env, "/cache/status");
  try {
    const v = ((await res.json()) as { lastUpdated?: unknown } | null)?.lastUpdated;
    return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null;
  } catch {
    throw new ProxyUnavailable();
  }
}

// ---------- refresh ----------
export type StepOutcome = "no_proxy" | "fresh" | "busy" | "unavailable" | "stops" | "routes" | "index" | "restart" | "built" | "error";

export function isStale(meta: StopMeta | null, lastUpdated: string | null, now: number): boolean {
  if (!meta || meta.v !== INDEX_VERSION || !meta.geo) return true;
  if (now - Date.parse(meta.asOf) >= MAX_AGE_MS) return true;
  return !!lastUpdated && Date.parse(lastUpdated) > Date.parse(meta.sourceLastUpdated);
}

const kvJson = <T>(env: Env, key: string) => env.TOKEN_KV.get<T>(key, "json").catch(() => null);
const partKey = (b: Build, kind: "s" | "r" | "g", n: number) => `${STOPS_PART_PREFIX}${b.id}:${kind}${n}`;
const putPart = (env: Env, key: string, text: string) => env.TOKEN_KV.put(key, text, { expirationTtl: PART_TTL_S });
async function readParts(env: Env, b: Build, kind: "s" | "r" | "g", n: number): Promise<string[]> {
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => env.TOKEN_KV.get(partKey(b, kind, i))));
  if (parts.some((p) => p === null)) throw new SourceChanged(); // expired or from another build
  return parts as string[];
}

/** One window of a dataset → one part. */
async function windowStep(env: Env, build: Build, chunk: Partial<Record<"stops" | "routes", number>>): Promise<StepOutcome> {
  const ds = build.stage as "stops" | "routes";
  const res = await proxyGet(env, ds === "stops" ? "/bus-stops" : "/bus-routes");
  const len = Number(res.headers.get("Content-Length"));
  const known = Number.isInteger(len) && len > 0 ? len : null;
  const max = chunk[ds] ?? (ds === "stops" ? STOPS_WINDOW_BYTES : ROUTES_WINDOW_BYTES);
  const { bytes, total, end } = await readWindow(res.body!, build.offset, max, known);
  if (build.total !== null && build.total !== total) throw new SourceChanged();
  if (build.offset > 0 && !startsAtBoundary(bytes)) throw new SourceChanged();
  if (!end && bytes.length === 0) throw new SourceChanged(); // no record end inside a whole window
  const text = new TextDecoder().decode(bytes);
  const { part, n } = ds === "stops" ? scanStopsPart(text) : scanRoutesPart(text);
  await putPart(env, partKey(build, ds === "stops" ? "s" : "r", build.parts[ds]), part);
  build.parts[ds]++;
  build.counts[ds] += n;
  build.offset += bytes.length;
  build.total = total;
  if (end) {
    if (build.counts[ds] === 0) {
      console.error("stops_proxy_error", ds === "stops" ? "/bus-stops" : "/bus-routes", "empty");
      throw new EmptyDataset();
    }
    build.stage = ds === "stops" ? "routes" : "index";
    build.offset = 0;
    build.total = null;
  }
  await env.TOKEN_KV.put(STOPS_BUILD_KEY, JSON.stringify(build), { expirationTtl: PART_TTL_S });
  console.log("stops_index_step", ds, n, build.offset, total);
  return ds;
}
/** One index group; the last one publishes. */
async function indexStep(env: Env, build: Build, now: number): Promise<StepOutcome> {
  const [stopParts, routeParts] = await Promise.all([readParts(env, build, "s", build.parts.stops), readParts(env, build, "r", build.parts.routes)]);
  const g = build.group;
  const { lines, withServices } = buildIndexGroup(g, stopParts, routeParts, compareService);
  build.withServices += withServices;
  if (g < GROUPS.length - 1) {
    await putPart(env, partKey(build, "g", g), lines);
    build.group++;
    await env.TOKEN_KV.put(STOPS_BUILD_KEY, JSON.stringify(build), { expirationTtl: PART_TTL_S });
    console.log("stops_index_step", "index", g);
    return "index";
  }
  if (build.withServices === 0) {
    // Routes without one matching stop: never publish an index whose service lists are all empty.
    console.error("stops_proxy_error", "/bus-routes", "no_match");
    throw new EmptyDataset();
  }
  const groups = [...(await readParts(env, build, "g", g)), lines];
  const asOf = new Date(now).toISOString();
  const text = joinIndex({ v: INDEX_VERSION, geo: 1, asOf, sourceLastUpdated: build.source }, groups);
  const real = countLines(text);
  await env.TOKEN_KV.put(STOPS_KEY, text);
  await env.TOKEN_KV.put(STOPS_META_KEY, JSON.stringify({ v: INDEX_VERSION, asOf, sourceLastUpdated: build.source, count: real, geo: true } satisfies StopMeta));
  await env.TOKEN_KV.delete(STOPS_BUILD_KEY);
  memo = { at: now, index: textLookup(text) };
  console.log("stops_index_built", real);
  return "built";
}

function countLines(text: string): number {
  let n = -1; // the header line
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) n++;
  return n;
}

/** One build step (see the header). Safe to call from many requests at once. `chunk` overrides window sizes (tests). */
export async function refreshStep(env: Env, now = Date.now(), opts: { chunk?: Partial<Record<"stops" | "routes", number>> } = {}): Promise<StepOutcome> {
  if (!env.LTA_PROXY) return "no_proxy";
  const [meta, build0, lock] = await Promise.all([kvJson<StopMeta>(env, STOPS_META_KEY), kvJson<Build>(env, STOPS_BUILD_KEY), env.TOKEN_KV.get(STOPS_LOCK_KEY)]);
  if (lock) return "busy";
  let lastUpdated: string | null;
  try {
    lastUpdated = await proxyLastUpdated(env);
  } catch {
    return "unavailable";
  }
  let build = build0 && build0.v === INDEX_VERSION && build0.source === lastUpdated ? build0 : null;
  if (!build && !isStale(meta, lastUpdated, now)) return "fresh";
  if (!lastUpdated) return "unavailable"; // the proxy's cache was never populated: keep what we have
  await env.TOKEN_KV.put(STOPS_LOCK_KEY, String(now), { expirationTtl: LOCK_TTL_S });
  let backoff = false;
  try {
    build ??= {
      v: INDEX_VERSION,
      id: now.toString(36),
      source: lastUpdated,
      stage: "stops",
      offset: 0,
      total: null,
      parts: { stops: 0, routes: 0 },
      counts: { stops: 0, routes: 0 },
      group: 0,
      withServices: 0,
      startedAt: new Date(now).toISOString(),
    };
    return build.stage === "index" ? await indexStep(env, build, now) : await windowStep(env, build, opts.chunk ?? {});
  } catch (err) {
    if (err instanceof SourceChanged) {
      await env.TOKEN_KV.delete(STOPS_BUILD_KEY);
      console.log("stops_index_step", "restart");
      return "restart";
    }
    backoff = true;
    if (err instanceof EmptyDataset) {
      await env.TOKEN_KV.delete(STOPS_BUILD_KEY);
      return "unavailable";
    }
    if (err instanceof ProxyUnavailable) return "unavailable";
    console.error("stops_index_step", "error", err instanceof Error ? err.name : "unknown");
    return "error";
  } finally {
    if (backoff) await env.TOKEN_KV.put(STOPS_LOCK_KEY, "backoff", { expirationTtl: FAIL_BACKOFF_S });
    else await env.TOKEN_KV.delete(STOPS_LOCK_KEY);
  }
}

let inflight: Promise<StepOutcome> | null = null;
let nextCheckAt = 0;
const PROGRESS: ReadonlySet<StepOutcome> = new Set(["stops", "routes", "index", "restart"]);

export function resetStopIndexMemo(): void {
  memo = null;
  inflight = null;
  nextCheckAt = 0;
}

/**
 * Request-path hook: at most one step per isolate at a time, run in waitUntil so the response never waits.
 * Returns the step's promise (tests), or null when nothing was started.
 */
export function maybeRefreshStops(env: Env, ctx: Pick<ExecutionContext, "waitUntil">, now = Date.now()): Promise<StepOutcome> | null {
  if (!env.LTA_PROXY || inflight || now < nextCheckAt) return null;
  const run = refreshStep(env, now)
    .catch((): StepOutcome => "error")
    .then((outcome) => {
      nextCheckAt = outcome === "fresh" ? now + CHECK_FRESH_MS : PROGRESS.has(outcome) ? 0 : now + CHECK_RETRY_MS;
      inflight = null;
      return outcome;
    });
  inflight = run;
  ctx.waitUntil(run);
  return run;
}

// ---------- reading ----------
let memo: { at: number; index: StopLookup | null } | null = null;
/** Isolate memory cache of the index text (a missing index is re-read sooner). */
const MEMO_MS = 3_600_000;
const MEMO_NULL_MS = 300_000;

export async function loadStopIndex(env: Env, now = Date.now()): Promise<StopLookup | null> {
  if (memo && now - memo.at < (memo.index ? MEMO_MS : MEMO_NULL_MS)) return memo.index;
  let text: string | null = null;
  try {
    text = await env.TOKEN_KV.get(STOPS_KEY);
  } catch {
    text = null;
  }
  memo = { at: now, index: textLookup(text) };
  return memo.index;
}

export interface StopOut {
  code: string;
  name: string;
  road?: string;
  services?: string[];
}

export function lookupStops(index: StopLookup | null, codes: string[]): { asOf: string | null; stops: StopOut[] } {
  const stops: StopOut[] = [];
  for (const code of codes) {
    const row = index?.row(code);
    if (!row) continue;
    const out: StopOut = { code, name: row[0] };
    if (row[1]) out.road = row[1];
    if (row[2]?.length) out.services = [...row[2]];
    stops.push(out);
  }
  return { asOf: index?.asOf ?? null, stops };
}

export function parseCodes(raw: string | null): string[] {
  const codes = [...new Set((raw ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (codes.length < 1 || codes.length > MAX_CODES || !codes.every((c) => /^\d{5}$/.test(c))) {
    throw new HttpError(400, "invalid_codes", `Give 1 to ${MAX_CODES} five-digit bus stop codes, separated by commas.`);
  }
  return codes;
}

export interface StopsHealth {
  source: "proxy" | "fixture" | "none";
  /** Seconds since the index was built; null without an index. */
  age: number | null;
  asOf: string | null;
  sourceLastUpdated: string | null;
  count: number;
  building: boolean;
}

/** `/api/health` `stops` (AC 80, 2.0.1). */
export async function stopsHealth(env: Env, now = Date.now()): Promise<StopsHealth> {
  const [m, b] = await Promise.all([kvJson<StopMeta>(env, STOPS_META_KEY), kvJson<Build>(env, STOPS_BUILD_KEY)]);
  const meta = m && m.v === INDEX_VERSION ? m : null;
  return {
    source: env.LTA_PROXY ? "proxy" : "none",
    age: meta ? Math.max(0, Math.round((now - Date.parse(meta.asOf)) / 1000)) : null,
    asOf: meta?.asOf ?? null,
    sourceLastUpdated: meta?.sourceLastUpdated ?? null,
    count: meta?.count ?? 0,
    building: !!b && b.v === INDEX_VERSION,
  };
}

/** GET /api/stops?codes=52009,53009 */
export async function handleStops(url: URL, env: Env, fixture: boolean, ctx?: Pick<ExecutionContext, "waitUntil">): Promise<Response> {
  const codes = parseCodes(url.searchParams.get("codes"));
  if (fixture) {
    const { FIXTURE_STOP_INDEX } = await import("../fixtures/stops");
    return json(lookupStops(recordLookup(FIXTURE_STOP_INDEX), codes), 200, { "Cache-Control": "no-store", "X-Fixture": "1" });
  }
  const index = await loadStopIndex(env);
  if (ctx) maybeRefreshStops(env, ctx);
  // No index yet (first build running, or the proxy unavailable): short cache so the PWA picks it up soon.
  return json(lookupStops(index, codes), 200, { "Cache-Control": `private, max-age=${index ? 86_400 : 300}` });
}

/** 2.0.4: driver card "I am here" fallback radius (metres). */
export const NEAR_STOP_M = 150;

/** 2.0.4: the nearest bus stop within NEAR_STOP_M from the index (fixture index in fixture mode); null when none. */
export async function nearStop(env: Env, lat: number, lng: number, fixture: boolean): Promise<NearStop | null> {
  if (fixture) {
    const { FIXTURE_STOP_INDEX } = await import("../fixtures/stops");
    return recordLookup(FIXTURE_STOP_INDEX).near(lat, lng, NEAR_STOP_M);
  }
  const index = await loadStopIndex(env).catch(() => null);
  return index?.near(lat, lng, NEAR_STOP_M) ?? null;
}
