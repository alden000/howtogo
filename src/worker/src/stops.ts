/**
 * 2.0 stop index (M7 D1, AC 36/44/80): LTA DataMall BusStops + BusRoutes → one compact KV blob, rebuilt
 * once a day by the Cron Trigger (wrangler.toml `[triggers]`, 03:17 / 03:47 / 04:17 SGT), read by
 * `GET /api/stops?codes=…` for the sign cards. A route answer never waits for it: the PWA asks once when a
 * route is chosen and stores the answer with the trip.
 *
 * KV (`TOKEN_KV`):
 *   stops:v1          {asOf, stops: {code: [name, road, services[]]}}   (1 write/day)
 *   stops:v1:meta     {asOf, day, count}                                (1 write/day)
 *   stops:v1:partial  progress when one run's page budget was not enough (free-plan subrequest limit); the
 *                     next scheduled run continues from it (≤ 2 extra writes/day). Expires after 1 day.
 * Without LTA_ACCOUNT_KEY nothing is fetched and the index stays empty ("missing" rules on every card).
 * The LTA_PROXY binding only serves bus arrival (its contract), so it is not used here.
 * Logs carry event names and counts only.
 */
import type { Env } from "./env";
import { LTA_BASE } from "./lta";
import { fetchWithTimeout } from "./onemap";
import { HttpError, json } from "./http";
import { compareService } from "@howtogo/shared/signs";

export const STOPS_KEY = "stops:v1";
export const STOPS_META_KEY = "stops:v1:meta";
export const STOPS_PARTIAL_KEY = "stops:v1:partial";
/** DataMall pages are 500 rows. */
export const LTA_PAGE = 500;
/** LTA pages fetched per scheduled run (free plan: 50 subrequests per invocation incl. KV). */
export const PAGES_PER_RUN = 40;
/** /api/stops: at most this many codes per request. */
export const MAX_CODES = 12;

/** [name, road, services] */
export type StopRow = [string, string, string[]];
export interface StopIndex {
  asOf: string;
  stops: Record<string, StopRow>;
}
export interface StopMeta {
  asOf: string;
  /** Singapore day (YYYY-MM-DD) of the build. */
  day: string;
  count: number;
}
interface BuildProgress {
  day: string;
  stage: "stops" | "routes";
  skip: number;
  stops: Record<string, [string, string]>;
  svc: Record<string, string[]>;
}

export const sgDay = (now: number) => new Date(now + 8 * 3600_000).toISOString().slice(0, 10);

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const CODE = /^\d{5}$/;

/** One DataMall page: `value` rows (array; a single object is accepted, as for the Jan 2026 revisions). */
export function pageRows(body: unknown): Record<string, unknown>[] {
  const v = (body as { value?: unknown } | null)?.value;
  if (Array.isArray(v)) return v.filter((r): r is Record<string, unknown> => !!r && typeof r === "object");
  if (v && typeof v === "object") return [v as Record<string, unknown>];
  return [];
}

export function addStops(into: BuildProgress["stops"], rows: Record<string, unknown>[]): void {
  for (const r of rows) {
    const code = str(r.BusStopCode).padStart(5, "0");
    const name = str(r.Description);
    if (CODE.test(code) && name) into[code] = [name, str(r.RoadName)];
  }
}

export function addRoutes(into: BuildProgress["svc"], rows: Record<string, unknown>[]): void {
  for (const r of rows) {
    const code = str(r.BusStopCode).padStart(5, "0");
    const svc = str(r.ServiceNo).toUpperCase();
    if (!CODE.test(code) || !/^[0-9A-Z]{1,5}$/.test(svc)) continue;
    const list = (into[code] ??= []);
    if (!list.includes(svc)) list.push(svc);
  }
}

export function finishIndex(p: Pick<BuildProgress, "stops" | "svc">, asOf: string): StopIndex {
  const stops: Record<string, StopRow> = {};
  for (const [code, [name, road]] of Object.entries(p.stops)) stops[code] = [name, road, [...(p.svc[code] ?? [])].sort(compareService)];
  return { asOf, stops };
}

export type PageFetcher = (path: string) => Promise<unknown>;

/** DataMall GET with our own key (8 s timeout). Throws on any failure. */
function ltaFetcher(env: Env): PageFetcher {
  return async (path) => {
    const res = await fetchWithTimeout(LTA_BASE + path, { headers: { AccountKey: env.LTA_ACCOUNT_KEY!, Accept: "application/json" } });
    if (!res.ok) {
      console.error("stops_index_upstream", path.split("?")[0], res.status);
      throw new Error("upstream");
    }
    return res.json();
  };
}

export type RefreshOutcome = "fresh" | "no_key" | "built" | "partial" | "error";

/**
 * One scheduled run: continue (or start) today's build within `pagesPerRun` pages; write the blob and meta
 * when both datasets are complete. Safe to call repeatedly (a finished day is a no-op).
 */
export async function refreshStopIndex(
  env: Env,
  now = Date.now(),
  opts: { fetchPage?: PageFetcher; pageSize?: number; pagesPerRun?: number } = {},
): Promise<RefreshOutcome> {
  if (!env.LTA_ACCOUNT_KEY && !opts.fetchPage) return "no_key";
  const day = sgDay(now);
  const meta = await env.TOKEN_KV.get<StopMeta>(STOPS_META_KEY, "json");
  if (meta?.day === day) return "fresh";
  const fetchPage = opts.fetchPage ?? ltaFetcher(env);
  const pageSize = opts.pageSize ?? LTA_PAGE;
  let budget = opts.pagesPerRun ?? PAGES_PER_RUN;
  const saved = await env.TOKEN_KV.get<BuildProgress>(STOPS_PARTIAL_KEY, "json");
  const p: BuildProgress = saved?.day === day ? saved : { day, stage: "stops", skip: 0, stops: {}, svc: {} };
  let failed = false;
  let complete = false;
  try {
    while (budget > 0) {
      const path = `/${p.stage === "stops" ? "BusStops" : "BusRoutes"}?$skip=${p.skip}`;
      const rows = pageRows(await fetchPage(path));
      budget--;
      if (p.stage === "stops") addStops(p.stops, rows);
      else addRoutes(p.svc, rows);
      if (rows.length < pageSize) {
        if (p.stage === "routes") {
          complete = true;
          break;
        }
        p.stage = "routes";
        p.skip = 0;
      } else p.skip += pageSize;
    }
  } catch {
    failed = true;
  }
  if (complete) {
    const index = finishIndex(p, new Date(now).toISOString());
    const count = Object.keys(index.stops).length;
    if (count === 0) return "error"; // never replace a good index with an empty one
    await env.TOKEN_KV.put(STOPS_KEY, JSON.stringify(index));
    await env.TOKEN_KV.put(STOPS_META_KEY, JSON.stringify({ asOf: index.asOf, day, count } satisfies StopMeta));
    await env.TOKEN_KV.delete(STOPS_PARTIAL_KEY);
    memo = { at: now, index };
    console.log("stops_index_built", count);
    return "built";
  }
  await env.TOKEN_KV.put(STOPS_PARTIAL_KEY, JSON.stringify(p), { expirationTtl: 86_400 });
  console.log("stops_index_partial", p.stage, p.skip);
  return failed ? "error" : "partial";
}

// ---------- reading ----------
let memo: { at: number; index: StopIndex | null } | null = null;
/** Isolate memory cache of the parsed blob. */
const MEMO_MS = 3_600_000;

export function resetStopIndexMemo(): void {
  memo = null;
}

export async function loadStopIndex(env: Env, now = Date.now()): Promise<StopIndex | null> {
  if (memo && now - memo.at < MEMO_MS) return memo.index;
  let index: StopIndex | null = null;
  try {
    index = await env.TOKEN_KV.get<StopIndex>(STOPS_KEY, "json");
  } catch {
    index = null;
  }
  memo = { at: now, index };
  return index;
}

export interface StopOut {
  code: string;
  name: string;
  road?: string;
  services?: string[];
}

export function lookupStops(index: StopIndex | null, codes: string[]): { asOf: string | null; stops: StopOut[] } {
  const stops: StopOut[] = [];
  for (const code of codes) {
    const row = index?.stops[code];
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
  if (codes.length < 1 || codes.length > MAX_CODES || !codes.every((c) => CODE.test(c))) {
    throw new HttpError(400, "invalid_codes", `Give 1 to ${MAX_CODES} five-digit bus stop codes, separated by commas.`);
  }
  return codes;
}

/** `/api/health` `stops` (AC 80): build date and stop count, or null. */
export async function stopsHealth(env: Env): Promise<{ asOf: string; count: number } | null> {
  try {
    const m = await env.TOKEN_KV.get<StopMeta>(STOPS_META_KEY, "json");
    return m ? { asOf: m.asOf, count: m.count } : null;
  } catch {
    return null;
  }
}

/** GET /api/stops?codes=52009,53009 */
export async function handleStops(url: URL, env: Env, fixture: boolean): Promise<Response> {
  const codes = parseCodes(url.searchParams.get("codes"));
  if (fixture) {
    const { FIXTURE_STOP_INDEX } = await import("../fixtures/stops");
    return json(lookupStops(FIXTURE_STOP_INDEX, codes), 200, { "Cache-Control": "no-store", "X-Fixture": "1" });
  }
  const index = await loadStopIndex(env);
  // No index yet (no key, or before the first build): short cache so the PWA picks it up the next day.
  return json(lookupStops(index, codes), 200, { "Cache-Control": `private, max-age=${index ? 86_400 : 300}` });
}
