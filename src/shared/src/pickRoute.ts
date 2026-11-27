/**
 * 2.0 "one way to go" (M7 D2, AC 27): `pickRoute(options, prefs, context)` picks ONE route and orders
 * the rest, each with a reason key. Pure and deterministic.
 *
 * 1. Drop unusable options while at least one usable option remains: a rail leg on a line with a current
 *    disruption (`context.disruptedLines`, MRT/LRT-relevant `/api/alerts` lines), or — when wheelchair or
 *    lift-friendly is on — a station with lift maintenance (`context.liftsOut`, `/api/lifts` codes) where
 *    the route boards, alights or changes. When every option is unusable, all are kept and the pick says
 *    so (`kept`: the "only option kept even if disrupted" sentence).
 * 2. Score = `scoreItinerary` (elderly weights) for her preference (default least walking); wheelchair on
 *    → +10 min per walk leg > 400 m and per transfer.
 * 3. Tie-break when scores are within 2 min: fewer transfers → less walking → earlier arrival → OneMap order.
 *
 * Lazy-load it with the route screen (`@howtogo/shared/pick-route`).
 */
import { ELDERLY_WEIGHTS, scoreItinerary, summarize } from './rank';
import { normalizeStationCode, stationForStop } from './data/network';
import { lineByCode } from './lines';
import type { Itinerary, OptionSummary, RoutePreference } from './types';

export interface PickPrefs {
  /** Settings 少走路 / 少换车 / 最快. Default "least_walk". */
  preference?: RoutePreference;
  /** Settings 轮椅 / wheelchair. */
  wheelchair?: boolean;
  /** Settings 少走楼梯 / lift-friendly. */
  liftFriendly?: boolean;
}

export interface PickContext {
  /** Disrupted lines from `/api/alerts` (`lines[].line`: "NSL", "EWL", … or 2-letter codes). */
  disruptedLines?: readonly string[];
  /** Station codes with lift maintenance now (`/api/lifts` `lifts[].station`). */
  liftsOut?: readonly string[];
}

/** Reason under the duration (D2.4). */
export type BestWhy = 'only' | 'least_walk' | 'fewest_transfers' | 'fastest' | 'balanced';
/** Reason of an alternative relative to the pick (D2.5). */
export type AltWhy = 'fewer_transfers' | 'less_walk' | 'faster' | 'other';

export interface PickDelta {
  /** Alternative minus pick, rounded like the summary (negative = the alternative is better). */
  minutes: number;
  walkM: number;
  changes: number;
}

export interface DropReason {
  kind: 'disruption' | 'lift';
  /** Disruption: the 2-letter line codes affected on this option. */
  lines?: string[];
  /** Lift: the station codes with lift maintenance on this option. */
  stations?: string[];
}

export interface Pick {
  itinerary: Itinerary;
  /** Index in the input (stable key). */
  index: number;
  score: number;
  summary: OptionSummary;
}

export interface BestPick extends Pick {
  why: BestWhy;
  /** Every option was unusable: this one is kept anyway (say so in one sentence). */
  kept?: DropReason[];
}

export interface AltPick extends Pick {
  why: AltWhy;
  delta: PickDelta;
}

export interface DroppedPick extends Pick {
  reasons: DropReason[];
}

export interface PickResult {
  best?: BestPick;
  /** ≤ 2 other usable options, best first. */
  alternatives: AltPick[];
  /** Options left out for a disruption or lift (Route options says so in one sentence, D2.6). */
  dropped: DroppedPick[];
}

const TIE_MIN = 2;
const WHEELCHAIR_MIN = 10;
const LONG_WALK_M = 400;
const MAX_ALTS = 2;

/** Alert line names → our 2-letter line codes (STL/PTL cover both loops). */
const ALERT_LINES: Record<string, string[]> = {
  NSL: ['NS'], EWL: ['EW', 'CG'], CGL: ['CG'], NEL: ['NE'], CCL: ['CC', 'CE'], DTL: ['DT'], TEL: ['TE'],
  BPL: ['BP'], STL: ['SE', 'SW'], SKL: ['SE', 'SW'], PTL: ['PE', 'PW'], PGL: ['PE', 'PW'],
};

function lineCodes(names: readonly string[] | undefined): Set<string> {
  const out = new Set<string>();
  for (const raw of names ?? []) {
    const n = raw.trim().toUpperCase();
    const mapped = ALERT_LINES[n];
    if (mapped) mapped.forEach((c) => out.add(c));
    else {
      const l = lineByCode(n);
      if (l) out.add(l.code);
    }
  }
  return out;
}

const isRail = (mode: string) => mode === 'mrt' || mode === 'lrt';

function dropReasons(it: Itinerary, prefs: PickPrefs, disrupted: Set<string>, liftsOut: Set<string>): DropReason[] {
  const reasons: DropReason[] = [];
  const lines = new Set<string>();
  const stations = new Set<string>();
  for (const l of it.legs) {
    if (!isRail(l.mode)) continue;
    const code = l.line?.code;
    if (code && disrupted.has(code)) lines.add(code);
    for (const s of [l.from, l.to]) {
      const st = stationForStop(s);
      const codes = st ? st.codes : s.code ? [s.code.toUpperCase()] : [];
      for (const c of codes) if (liftsOut.has(c)) stations.add(c);
    }
  }
  if (lines.size) reasons.push({ kind: 'disruption', lines: [...lines].sort() });
  if ((prefs.wheelchair || prefs.liftFriendly) && stations.size) reasons.push({ kind: 'lift', stations: [...stations].sort() });
  return reasons;
}

/** D2.2 score (lower is better). */
export function routeScore(it: Itinerary, prefs: PickPrefs = {}): number {
  let s = scoreItinerary(it, prefs.preference ?? 'least_walk', ELDERLY_WEIGHTS);
  if (prefs.wheelchair) {
    for (const l of it.legs) if (l.mode === 'walk' && l.distanceM > LONG_WALK_M) s += WHEELCHAIR_MIN;
    s += it.transfers * WHEELCHAIR_MIN;
  }
  return Math.round(s * 100) / 100;
}

/** D2.3: fewer transfers → less walking → earlier arrival → OneMap order. */
function tieBreak(a: Pick, b: Pick): number {
  return (
    a.itinerary.transfers - b.itinerary.transfers ||
    a.itinerary.walkDistanceM - b.itinerary.walkDistanceM ||
    a.itinerary.endTime - b.itinerary.endTime ||
    a.index - b.index
  );
}

/** Repeatedly take, among options within 2 min of the lowest remaining score, the tie-break winner. */
function order(picks: Pick[]): Pick[] {
  const rest = [...picks];
  const out: Pick[] = [];
  while (rest.length) {
    const min = Math.min(...rest.map((p) => p.score));
    const near = rest.filter((p) => p.score - min <= TIE_MIN + 1e-9).sort(tieBreak);
    const take = near[0]!;
    out.push(take);
    rest.splice(rest.indexOf(take), 1);
  }
  return out;
}

const METRIC: Record<RoutePreference, (it: Itinerary) => number> = {
  least_walk: (it) => it.walkDistanceM,
  fewest_transfers: (it) => it.transfers,
  fastest: (it) => it.durationS,
};

/** Alternative reasons need a real difference ("faster by 20 s" is not one). */
const ALT_MIN_S = 120;
const ALT_MIN_WALK_M = 100;

export function pickRoute(options: readonly Itinerary[], prefs: PickPrefs = {}, context: PickContext = {}): PickResult {
  const pref = prefs.preference ?? 'least_walk';
  const disrupted = lineCodes(context.disruptedLines);
  const liftsOut = new Set((context.liftsOut ?? []).map((c) => normalizeStationCode(c) ?? c.toUpperCase()));
  const all = options.map((itinerary, index) => ({
    pick: { itinerary, index, score: routeScore(itinerary, prefs), summary: summarize(itinerary) } as Pick,
    reasons: dropReasons(itinerary, prefs, disrupted, liftsOut),
  }));
  const usable = all.filter((x) => x.reasons.length === 0);
  const keptAll = usable.length === 0 && all.length > 0;
  const pool = keptAll ? all : usable;
  const dropped: DroppedPick[] = keptAll ? [] : all.filter((x) => x.reasons.length > 0).map((x) => ({ ...x.pick, reasons: x.reasons }));

  const ranked = order(pool.map((x) => x.pick));
  const head = ranked[0];
  if (!head) return { alternatives: [], dropped };
  const others = ranked.slice(1);

  let why: BestWhy;
  if (ranked.length === 1) why = 'only';
  else {
    const isMin = (k: RoutePreference) => others.every((p) => METRIC[k](p.itinerary) >= METRIC[k](head.itinerary));
    why = isMin(pref) ? pref : ((['least_walk', 'fewest_transfers', 'fastest'] as const).find(isMin) ?? 'balanced');
  }
  const best: BestPick = { ...head, why };
  if (keptAll) best.kept = all.find((x) => x.pick === head)!.reasons;

  const alternatives: AltPick[] = others.slice(0, MAX_ALTS).map((p) => {
    const a = p.itinerary;
    const b = head.itinerary;
    let altWhy: AltWhy = 'other';
    if (a.transfers < b.transfers) altWhy = 'fewer_transfers';
    else if (a.walkDistanceM <= b.walkDistanceM - ALT_MIN_WALK_M) altWhy = 'less_walk';
    else if (a.durationS <= b.durationS - ALT_MIN_S) altWhy = 'faster';
    return {
      ...p,
      why: altWhy,
      delta: { minutes: p.summary.minutes - best.summary.minutes, walkM: p.summary.walkM - best.summary.walkM, changes: a.transfers - b.transfers },
    };
  });
  return { best, alternatives, dropped };
}

/** Alias kept for the engine brief's name. */
export const pickBest = pickRoute;
