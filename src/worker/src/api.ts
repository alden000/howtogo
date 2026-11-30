import type { Env } from "./env";
import { cached } from "./cache";
import { inSingapore, parseLatLng, round } from "./geo";
import { HttpError, UpstreamError, json, rawJson } from "./http";
import {
  ALERT_SCENARIOS,
  BUS_SCENARIOS,
  LIFT_SCENARIOS,
  fixtureAlerts,
  fixtureBusArrival,
  fixtureLifts,
  fixtureMode,
  fixtureRevGeocode,
  fixtureRoute,
  fixtureScenario,
  fixtureSearch,
} from "./fixtures";
import { ltaBusArrival, ltaGet, ltaSource } from "./lta";
import { normaliseBusArrival, normaliseLifts, normaliseNearbyBlocks, normaliseRevGeocode, normaliseSearch, normaliseTrainAlerts } from "./normalise";
import { oneMapGet } from "./onemap";
import { nearStop } from "./stops";
import { aiEnabled, aiRewrite } from "./ai";
import { expandAliases, type AliasDisplay } from "@howtogo/shared/alias";
import { collapseTenants, rankPlaces } from "@howtogo/shared/rank-places";
import { fuzzySuggest, type FuzzySuggestion } from "@howtogo/shared/fuzzy";
import type { Place } from "./normalise";
import { withPlate } from "@howtogo/shared/plate";
import { isNoServiceNow, minuteOfDay } from "@howtogo/shared/no-service";

type Ctx = Pick<ExecutionContext, "waitUntil">;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new UpstreamError();
  }
}

function bad(code: string, message: string): never {
  throw new HttpError(400, code, message);
}

const notConfigured = () => new HttpError(503, "not_configured", "This feature is not set up yet.");

/** AC 17 cache lifetimes (seconds). */
export const TTL = { search: 86_400, route: 120, revgeocode: 3_600, bus: 20, alerts: 60, lifts: 300 } as const;

const cacheHeaders = (maxAge: number, hit: boolean) => ({
  "Cache-Control": `private, max-age=${maxAge}`,
  "X-Cache": hit ? "HIT" : "MISS",
});

// ---------- /api/search ----------
/** 1.1: where a search hit came from. */
export type Via = "direct" | "alias" | "ai" | "fuzzy";
type Hit = Place & { via: Via; zh?: string; zhSource?: "station" | "zhdb" | "alias" };
const MAX_RESULTS = 10;
/** 1.1 voice: at most 2 extra speech alternatives (`&alt=`), each searched without AI. */
const MAX_ALTS = 2;
/** Fewer hits than this → try alternatives, then the Claude rewrite. */
const FEW = 2;
/** QA-71: a curated alias hit is the place the short form names; it keeps its lead over a better category. */
const ALIAS_BONUS = 2;
/** 1.2.1: extra points for hits of a dialect alias's lead term (四马路 → the temple above Bencoolen MRT). */
const LEAD_BONUS = 4;
/** 1.3: OneMap rows kept per fuzzy suggestion, so up to 3 suggested places all show in the "Did you mean" list. */
const FUZZY_ROWS = 3;

/** Case, spacing and punctuation ignored ("plaza  singapura" = "Plaza Singapura"). */
const looseName = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

const cleanQuery = (raw: string | null) => (raw ?? "").trim().replace(/\s+/g, " ");

/** One OneMap search, cached 24 h per lower-cased query. 1.2: key v2 so entries cached with the 1.1 casing (QA-68/69) are not served. */
async function oneMapSearch(env: Env, q: string, ctx?: Ctx): Promise<{ results: Place[]; hit: boolean }> {
  const { body, hit } = await cached(
    `search:v2:${q.toLowerCase()}`,
    TTL.search,
    async () => {
      const res = await oneMapGet(
        env,
        `/api/common/elastic/search?searchVal=${encodeURIComponent(q)}&returnGeom=Y&getAddrDetails=Y&pageNum=1`,
        { requireToken: false },
      );
      return JSON.stringify(normaliseSearch(parseJson(await res.text())));
    },
    ctx,
  );
  return { results: (JSON.parse(body) as { results: Place[] }).results, hit };
}

/** Searches several terms in parallel; a failing extra term is skipped (only the main query may fail the request). */
async function searchTerms(env: Env, terms: string[], ctx?: Ctx): Promise<Place[][]> {
  const settled = await Promise.allSettled(terms.map((t) => oneMapSearch(env, t, ctx)));
  return settled.map((s) => (s.status === "fulfilled" ? s.value.results : []));
}

/**
 * 1.2.1: the whole extra-help request answers within this (the client waits 10 s): Claude ≤ 6 s
 * (AI_CONFIG), then the OneMap re-queries (parallel) get whatever is left.
 */
export const ASSIST_BUDGET = { ms: 9_000 };

/** searchTerms, but a term still running at `deadline` (epoch ms) counts as no hits (it still fills the cache). */
async function searchTermsBy(env: Env, terms: string[], deadline: number, ctx?: Ctx): Promise<Place[][]> {
  const left = Math.max(0, deadline - Date.now());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((res) => (timer = setTimeout(() => res("late"), left)));
  try {
    return await Promise.all(
      terms.map((t) =>
        Promise.race([oneMapSearch(env, t, ctx).then((r) => r.results, () => [] as Place[]), late.then(() => [] as Place[])]),
      ),
    );
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function merge(into: Hit[], seen: Set<string>, places: Place[], via: Via): number {
  let added = 0;
  for (const p of places) {
    const k = `${p.name.toLowerCase()}|${p.postal ?? ""}`;
    if (seen.has(k)) continue;
    seen.add(k);
    into.push({ ...p, via });
    added++;
  }
  return added;
}

/** Alias + direct OneMap results for one query text (no AI). */
async function aliasAndDirect(
  env: Env,
  q: string,
  ctx?: Ctx,
): Promise<{ alias: Place[][]; direct: { results: Place[]; hit: boolean }; exact: boolean; display?: AliasDisplay; area?: true; lead?: true }> {
  const x = expandAliases(q);
  const [direct, alias] = await Promise.all([oneMapSearch(env, q, ctx), searchTerms(env, x.terms, ctx)]);
  return { alias, direct, exact: x.match !== "none", ...(x.display ? { display: x.display } : {}), ...(x.area ? { area: true as const } : {}), ...(x.lead ? { lead: true as const } : {}) };
}

/** `/api/search` body (src/worker/API.md). */
interface SearchBody {
  results: Hit[];
  didYouMean: boolean;
  usedAlternative?: string;
  /** 1.1 UI: the typed text is an alias of ONE place, found by it (the "“KKH” means …" line). */
  alias?: AliasDisplay;
  /** 1.1 UI: the extra help found places for exactly one search term (the "Showing places for …" line). */
  guess?: string;
  /** 1.3: the places the fuzzy layer took the query for (only when they found hits; the hits are `via: "fuzzy"`). */
  suggestions?: { zh?: string; en: string; kind: FuzzySuggestion["kind"] }[];
  /** 1.1 `step=1`: Layer 1 only; true when the extra help (Layer 2) is worth a second, full request. */
  assist?: boolean;
}

/**
 * 1.1 smart search: query → aliases → OneMap (cached) → [voice: other speech alternatives, no AI] →
 * if still < 2 hits (live mode, key set): ONE Claude rewrite of the best query → OneMap per term (≤ 5,
 * parallel, cached) → merged and de-duplicated on name+postal, each hit tagged `via`.
 */
export async function handleSearch(url: URL, env: Env, ctx?: Ctx, ip: string | null = null): Promise<Response> {
  const started = Date.now();
  const q = cleanQuery(url.searchParams.get("q"));
  if (q.length < 1) bad("missing_query", "Please type a place name or postal code.");
  if (q.length > 100) bad("query_too_long", "The search text is too long.");
  if (fixtureMode(env)) return fixtureSearch(q);
  const alts = [...new Set(url.searchParams.getAll("alt").map(cleanQuery))]
    .filter((a) => a.length >= 1 && a.length <= 100 && a.toLowerCase() !== q.toLowerCase())
    .slice(0, MAX_ALTS);

  const results: Hit[] = [];
  const seen = new Set<string>();
  const first = await aliasAndDirect(env, q, ctx);
  let aliasHits = 0;
  for (const r of first.alias) aliasHits += merge(results, seen, r, "alias");
  merge(results, seen, first.direct.results, "direct");

  let usedAlternative: string | undefined;
  for (const alt of alts) {
    if (results.length >= FEW) break;
    try {
      const r = await aliasAndDirect(env, alt, ctx);
      let added = 0;
      for (const a of r.alias) added += merge(results, seen, a, "alias");
      added += merge(results, seen, r.direct.results, "direct");
      if (added && !usedAlternative) usedAlternative = alt;
    } catch {
      /* an alternative is best-effort */
    }
  }

  // 1.1 UI two-step (STYLE-GUIDE 6g.2 build ask): `step=1` answers with Layer 1 only and says whether the
  // extra help is worth a second request, so the client shows "Trying other names…" only while it really runs.
  const layer1Only = url.searchParams.get("step") === "1";
  // 1.2.1: an area alias (大坡, 小坡, 芽笼 …) names several places → "Did you mean:" with the alias hits.
  let didYouMean = !!first.area && aliasHits >= 2;

  // 1.3 fuzzy layer (exact alias → OneMap direct → fuzzy → Claude): only with no exact alias hit and too few
  // results. Same-sound / near-sound / look-alike Chinese, English spelling slips, mixed. Its hits are only ever a
  // "Did you mean" list (never auto-routed), so they never stand in for an exact answer.
  let suggestions: FuzzySuggestion[] = [];
  if (results.length < FEW && !first.exact) {
    for (const text of [q, ...alts]) {
      suggestions = fuzzySuggest(text);
      if (suggestions.length) break;
    }
    if (suggestions.length) {
      const lists = await searchTerms(env, suggestions.map((s) => s.terms[0]!), ctx);
      suggestions = suggestions.filter((_, i) => merge(results, seen, (lists[i] ?? []).slice(0, FUZZY_ROWS), "fuzzy") > 0);
      if (suggestions.length) didYouMean = true;
    }
  }

  let guess: string | undefined;
  let assist = false;
  if (results.length < FEW && suggestions.length) {
    /* the fuzzy suggestions are the answer; Claude only when nothing is close */
  } else if (results.length < FEW && layer1Only) assist = aiEnabled(env);
  else if (results.length < FEW) {
    const ai = await aiRewrite(env, q, ip, ctx);
    if (ai.ok) {
      const terms = ai.terms.filter((t) => t.toLowerCase() !== q.toLowerCase());
      const lists = await searchTermsBy(env, terms, started + ASSIST_BUDGET.ms, ctx);
      const withHits: string[] = [];
      lists.forEach((l, i) => {
        if (merge(results, seen, l, "ai")) withHits.push(terms[i]!);
      });
      didYouMean ||= withHits.length >= 2;
      if (withHits.length === 1) guess = withHits[0];
    }
  }

  // QA-71: stations, interchanges, hospitals, markets and landmarks before tenant/shop entries (stable).
  const lead = new Set(first.lead ? (first.alias[0] ?? []).map((p) => `${p.name.toLowerCase()}|${p.postal ?? ""}`) : []);
  const bonus = (h: Hit) => (h.via === "alias" ? ALIAS_BONUS + (lead.has(`${h.name.toLowerCase()}|${h.postal ?? ""}`) ? LEAD_BONUS : 0) : 0);
  // 1.2.1: a OneMap hit whose name IS the query ("Plaza Singapura") always leads; aliases only add below it.
  const exact = (h: Hit) => h.via === "direct" && looseName(h.name) === looseName(q);
  const ranked = rankPlaces(results, q, bonus);
  // QA-79: tenant rows of one building ("Blood Bank Dhoby Ghaut MRT Station" …) collapse under it.
  const ordered = collapseTenants([...ranked.filter(exact), ...ranked.filter((h) => !exact(h))]);
  // 2.0 D4 bilingual plate: `zh` + `zhSource` from the station table / zh place DB / curated aliases only.
  const body: SearchBody = { results: ordered.slice(0, MAX_RESULTS).map(withPlate), didYouMean };
  if (usedAlternative) body.usedAlternative = usedAlternative;
  if (first.display && aliasHits > 0) body.alias = first.display;
  if (guess) body.guess = guess;
  if (suggestions.length) body.suggestions = suggestions.map((s) => ({ ...(s.display.zh ? { zh: s.display.zh } : {}), en: s.display.en, kind: s.kind }));
  if (layer1Only) body.assist = assist;
  return json(body, 200, cacheHeaders(TTL.search, first.direct.hit));
}

// ---------- /api/route ----------
export interface RouteParams {
  start: { lat: number; lng: number };
  end: { lat: number; lng: number };
  date: string; // MM-DD-YYYY
  time: string; // HH:MM:SS
  mode: "TRANSIT" | "BUS" | "RAIL";
  maxWalkDistance?: number;
  numItineraries: number;
}

/** Current Singapore date/time (UTC+8, no DST) in OneMap's formats. */
export function sgNow(now = Date.now()): { date: string; time: string } {
  const d = new Date(now + 8 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}-${d.getUTCFullYear()}`,
    time: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`,
  };
}

export function parseRouteParams(sp: URLSearchParams, now = Date.now()): RouteParams {
  const start = parseLatLng(sp.get("start"));
  const end = parseLatLng(sp.get("end"));
  if (!start || !end) bad("invalid_coordinates", "Start and end must be given as lat,lng.");
  if (!inSingapore(start.lat, start.lng) || !inSingapore(end.lat, end.lng)) {
    bad("out_of_bounds", "Start and end must both be in Singapore.");
  }
  const def = sgNow(now);
  const date = sp.get("date") ?? def.date;
  const time = sp.get("time") ?? def.time;
  const dm = /^(\d{2})-(\d{2})-(\d{4})$/.exec(date);
  if (!dm || +dm[1]! < 1 || +dm[1]! > 12 || +dm[2]! < 1 || +dm[2]! > 31) bad("invalid_date", "Date must be MM-DD-YYYY.");
  const tm = /^(\d{2}):(\d{2}):(\d{2})$/.exec(time);
  if (!tm || +tm[1]! > 23 || +tm[2]! > 59 || +tm[3]! > 59) bad("invalid_time", "Time must be HH:MM:SS.");
  const mode = (sp.get("mode") ?? "TRANSIT").toUpperCase();
  if (mode !== "TRANSIT" && mode !== "BUS" && mode !== "RAIL") bad("invalid_mode", "Mode must be TRANSIT, BUS or RAIL.");
  let maxWalkDistance: number | undefined;
  const mw = sp.get("maxWalkDistance");
  if (mw !== null && mw !== "") {
    maxWalkDistance = Number(mw);
    if (!Number.isInteger(maxWalkDistance) || maxWalkDistance < 0 || maxWalkDistance > 5000) {
      bad("invalid_max_walk", "maxWalkDistance must be a whole number of metres from 0 to 5000.");
    }
  }
  const ni = sp.get("numItineraries");
  const numItineraries = ni === null || ni === "" ? 3 : Number(ni);
  if (!Number.isInteger(numItineraries) || numItineraries < 1 || numItineraries > 5) {
    bad("invalid_num_itineraries", "numItineraries must be 1 to 5.");
  }
  return { start, end, date, time, mode, maxWalkDistance, numItineraries };
}

/** Cache key: coords rounded to 4 dp (~11 m) and time truncated to the minute. */
export function routeCacheKey(p: RouteParams): string {
  return [
    "route:v1",
    `${round(p.start.lat, 4)},${round(p.start.lng, 4)}`,
    `${round(p.end.lat, 4)},${round(p.end.lng, 4)}`,
    p.date,
    p.time.slice(0, 5),
    p.mode,
    p.maxWalkDistance ?? "",
    p.numItineraries,
  ].join("|");
}

export function oneMapRoutePath(p: RouteParams): string {
  const qs = new URLSearchParams({
    start: `${p.start.lat},${p.start.lng}`,
    end: `${p.end.lat},${p.end.lng}`,
    routeType: "pt",
    date: p.date,
    time: p.time,
    mode: p.mode,
    numItineraries: String(p.numItineraries),
  });
  if (p.maxWalkDistance !== undefined) qs.set("maxWalkDistance", String(p.maxWalkDistance));
  return `/api/public/routingsvc/route?${qs.toString()}`;
}

export async function handleRoute(url: URL, env: Env, ctx?: Ctx): Promise<Response> {
  const p = parseRouteParams(url.searchParams);
  if (fixtureMode(env)) return fixtureRoute(p);
  let got: { body: string; hit: boolean };
  try {
    got = await cached(
      routeCacheKey(p),
      TTL.route,
      async () => {
        const res = await oneMapGet(env, oneMapRoutePath(p), { requireToken: true });
        return res.text(); // raw OneMap JSON, passed through unchanged
      },
      ctx,
    );
  } catch (err) {
    throw noServiceOr(err, p);
  }
  return rawJson(got.body, 200, cacheHeaders(TTL.route, got.hit));
}

/**
 * 2.0.3: OneMap answers a non-2xx for a time when no trains or buses run (02:30 SGT; the same route at 10:00
 * is 200), indistinguishable by status from an outage. In the night window (requested SGT time 00:30–05:30)
 * such an answer becomes `404 no_service_now`; timeouts and daytime errors stay `502 upstream_unavailable`.
 */
export function noServiceOr(err: unknown, p: Pick<RouteParams, "time">): unknown {
  if (err instanceof UpstreamError && isNoServiceNow({ minute: minuteOfDay(p.time), failure: err.kind })) {
    return new HttpError(404, "no_service_now", "No trains or buses run at this time. Try again after 5:30 am, or take a taxi.");
  }
  return err;
}

// ---------- /api/revgeocode ----------
export async function handleRevGeocode(url: URL, env: Env, ctx?: Ctx): Promise<Response> {
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!url.searchParams.get("lat") || !url.searchParams.get("lng") || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    bad("invalid_coordinates", "lat and lng are required.");
  }
  if (!inSingapore(lat, lng)) bad("out_of_bounds", "The location must be in Singapore.");
  // QA-72/73 "Which block?": `blocks=1` lists the addressable blocks within ~150 m (nearest first).
  if (url.searchParams.get("blocks") === "1") return nearbyBlocks(env, lat, lng, ctx);
  if (fixtureMode(env)) return fixtureRevGeocode(lat, lng, await nearStop(env, lat, lng, true));
  // AC 17: keyed on coordinates rounded to 5 dp (~1 m).
  const loc = `${round(lat, 5)},${round(lng, 5)}`;
  const { body, hit } = await cached(
    `revgeo:v2:${loc}`,
    TTL.revgeocode,
    async () => {
      const res = await oneMapGet(env, `/api/public/revgeocode?location=${loc}&buffer=50&addressType=All`, {
        requireToken: true,
      });
      return JSON.stringify(normaliseRevGeocode(parseJson(await res.text())));
    },
    ctx,
  );
  const value = JSON.parse(body) as ReturnType<typeof normaliseRevGeocode>;
  if (!value) {
    // 2.0.4 driver card "I am here": no address → the nearest bus stop (≤ 150 m) from the stop index, else 404.
    const stop = await nearStop(env, lat, lng, false);
    if (stop) return json({ name: "", address: "", postal: "", stop }, 200, cacheHeaders(300, hit));
    throw new HttpError(404, "not_found", "No address was found near this spot.");
  }
  return json(value, 200, cacheHeaders(TTL.revgeocode, hit));
}

const BLOCKS_BUFFER_M = 150;

async function nearbyBlocks(env: Env, lat: number, lng: number, ctx?: Ctx): Promise<Response> {
  // QA-59: fixture mode never names a real position → no blocks (the app then offers the postal-code entry).
  if (fixtureMode(env)) return json({ blocks: [], sample: true }, 200, cacheHeaders(TTL.revgeocode, false));
  const loc = `${round(lat, 5)},${round(lng, 5)}`;
  const { body, hit } = await cached(
    `blocks:v1:${loc}`,
    TTL.revgeocode,
    async () => {
      const res = await oneMapGet(env, `/api/public/revgeocode?location=${loc}&buffer=${BLOCKS_BUFFER_M}&addressType=All`, {
        requireToken: true,
      });
      return JSON.stringify({ blocks: normaliseNearbyBlocks(parseJson(await res.text())) });
    },
    ctx,
  );
  return rawJson(body, 200, cacheHeaders(TTL.revgeocode, hit));
}

// ---------- /api/bus-arrival ----------
export async function handleBusArrival(url: URL, env: Env, ctx?: Ctx): Promise<Response> {
  const stop = url.searchParams.get("stop") ?? "";
  if (!/^\d{5}$/.test(stop)) bad("invalid_stop", "The bus stop number must have 5 digits.");
  const service = url.searchParams.get("service") ?? undefined;
  if (service !== undefined && !/^[0-9A-Za-z]{1,5}$/.test(service)) bad("invalid_service", "The bus number is not valid.");
  if (fixtureMode(env)) return fixtureBusArrival(stop, service, Date.now(), fixtureScenario(url, BUS_SCENARIOS, "live"));
  const { body, storedAt, hit } = await cached(
    `bus:v1:${stop}`,
    TTL.bus,
    () => ltaBusArrival(env, stop),
    ctx,
  );
  const data = parseJson(body);
  // Via the proxy Worker the data may be up to ~20 s older than our fetch (its edge cache): report
  // its PolledAt as fetchedAt so the PWA's age/stale rules (e.g. > 60 s old) see the true age.
  const polledAt = Date.parse(String((data as { PolledAt?: unknown } | null)?.PolledAt ?? ""));
  const fetchedAt = Number.isFinite(polledAt) ? Math.min(polledAt, storedAt) : storedAt;
  const value = normaliseBusArrival(data, { stop, now: Date.now(), fetchedAt, service });
  return json(value, 200, cacheHeaders(TTL.bus, hit));
}

// ---------- /api/alerts ----------
export async function handleAlerts(url: URL, env: Env, ctx?: Ctx): Promise<Response> {
  if (fixtureMode(env)) return fixtureAlerts(fixtureScenario(url, ALERT_SCENARIOS, "normal"));
  // The proxy Worker does not serve TrainServiceAlerts: without our own key this stays "not configured".
  if (ltaSource(env) !== "key") throw notConfigured();
  const { body, hit } = await cached(
    "alerts:v2",
    TTL.alerts,
    async () => JSON.stringify(normaliseTrainAlerts(parseJson(await ltaGet(env, "/TrainServiceAlerts")))),
    ctx,
  );
  return rawJson(body, 200, cacheHeaders(TTL.alerts, hit));
}

// ---------- /api/lifts (M3 AC 30) ----------
export async function handleLifts(url: URL, env: Env, ctx?: Ctx): Promise<Response> {
  if (fixtureMode(env)) return fixtureLifts(fixtureScenario(url, LIFT_SCENARIOS, "outage"));
  // Nor FacilitiesMaintenance: same "not configured" state, never faked.
  if (ltaSource(env) !== "key") throw notConfigured();
  const { body, storedAt, hit } = await cached(
    "lifts:v1",
    TTL.lifts,
    async () => JSON.stringify(normaliseLifts(parseJson(await ltaGet(env, "/v2/FacilitiesMaintenance")))),
    ctx,
  );
  const value = JSON.parse(body) as ReturnType<typeof normaliseLifts>;
  return json({ fetchedAt: new Date(storedAt).toISOString(), ...value }, 200, cacheHeaders(TTL.lifts, hit));
}
