/**
 * 2.0 sign cards (M7 D1, AC 36–38): "what she will see" at each boarding / alighting point, built only
 * from real data. Every field has a source and a missing rule; a missing field is left out, never guessed.
 *
 * - Bus stop pole: pole name = LTA BusStops `Description` (via `/api/stops`) → else OneMap's stop name
 *   (prettified); code = OneMap's 5-digit stop code; road = LTA `RoadName`; services = LTA BusRoutes for
 *   that code. Without LTA services the card shows only her service, with no "+N" (`poleServices`).
 * - MRT/LRT station: zh + en and codes from the station table (zh left out when unknown; English from
 *   OneMap when the station is not in the table), line chips from the table + line colour tokens.
 * - MRT exit (alighting only — the walk out of a station): the exit OneMap names (stop name / first walk
 *   turn, `parseExit`) → else the nearest exit of a station whose `coordSource` is `lta-exits`, only if it
 *   is ≤ 60 m from the walk leg's first point AND the next-nearest exit is ≥ 30 m farther. Else no exit.
 *
 * Pure, no I/O. Lazy-load it on the route/guidance screens (`@howtogo/shared/signs`), never on Home.
 */
import { haversine } from './geo';
import { lineByCode } from './lines';
import { parseExit } from './onemap';
import { stationForStop } from './data/network';
import type { Station } from './data/types';
import type { Itinerary, Leg, Step } from './types';

/** One stop as `/api/stops` returns it. */
export interface BusStopInfo {
  code: string;
  /** LTA `Description`, the pole text ("Toa Payoh Int"). */
  name: string;
  /** LTA `RoadName`. */
  road?: string;
  /** Services calling here (LTA BusRoutes), distinct, sorted numerically ("8", "139", "410W"). */
  services?: string[];
}

/** `/api/stops` body (src/worker/API.md). Stored in the active trip as `trip.v1.signs`. */
export interface StopsResponse {
  /** ISO date-time the LTA index was built, or null when there is no index. */
  asOf: string | null;
  stops: BusStopInfo[];
}

/** code → info. */
export type BusStopTable = Readonly<Record<string, BusStopInfo>>;

/** `/api/stops` body (or its `stops` array) → lookup table. */
export function stopsTable(r: StopsResponse | readonly BusStopInfo[] | undefined | null): BusStopTable {
  const list = Array.isArray(r) ? r : ((r as StopsResponse | null | undefined)?.stops ?? []);
  const out: Record<string, BusStopInfo> = {};
  for (const s of list) if (s && typeof s.code === 'string' && /^\d{5}$/.test(s.code)) out[s.code] = s;
  return out;
}

export type SignRole = 'board' | 'alight';

export interface BusStopSign {
  kind: 'bus_stop';
  role: SignRole;
  /** Pole name: LTA Description when known, else OneMap's stop name. */
  name: string;
  nameSource: 'lta' | 'onemap';
  /** 5-digit code (the number on the pole); absent when OneMap gave none. */
  code?: string;
  /** LTA RoadName (dropped by the UI in big-text layout). */
  road?: string;
  /** Every service calling here (LTA), sorted numerically; absent without LTA data. */
  services?: string[];
  /** Her bus (lit in saffron). */
  highlight?: string;
}

export interface SignLine {
  code: string;
  /** Design token, e.g. "line-ns" (Creative owns the colours). */
  colorToken: string;
}

export interface StationSign {
  kind: 'station';
  role: SignRole;
  /** English name: station table, else OneMap's stop name. */
  en: string;
  /** Official Chinese name (station table only); absent when unknown. */
  zh?: string;
  /** All codes of the station ("NS17", "CC15"); empty when unknown. */
  codes: string[];
  /** The code of the platform used on this leg, when OneMap gave it. */
  code?: string;
  /** Every line serving the station (colour chips). */
  lines: SignLine[];
  /** The line ridden on this leg. */
  rideLine?: SignLine;
  /** Alighting only: the exit to take, when the D1 rule gives one. */
  exit?: { code: string; source: 'onemap' | 'nearest' };
}

export type Sign = BusStopSign | StationSign;

export interface LegSigns {
  board?: Sign;
  alight?: Sign;
}

const BUS_CODE = /^\d{5}$/;

/** Distinct 5-digit codes where she boards or alights a bus (the `codes` for `/api/stops`, ≤ 12). */
export function busStopCodes(its: Itinerary | readonly Itinerary[]): string[] {
  const out = new Set<string>();
  for (const it of Array.isArray(its) ? its : [its as Itinerary])
    for (const l of it.legs) {
      if (l.mode !== 'bus') continue;
      for (const s of [l.from, l.to]) if (s.code && BUS_CODE.test(s.code)) out.add(s.code);
    }
  return [...out].slice(0, 12);
}

/** Numeric-aware service order: 8 < 13 < 139 < 410 < 410W < NR1. */
export function compareService(a: string, b: string): number {
  const na = parseInt(a, 10);
  const nb = parseInt(b, 10);
  if (Number.isNaN(na) !== Number.isNaN(nb)) return Number.isNaN(na) ? 1 : -1;
  if (!Number.isNaN(na) && na !== nb) return na - nb;
  return a < b ? -1 : a > b ? 1 : 0;
}

function busSign(leg: Leg, role: SignRole, stops?: BusStopTable): BusStopSign | undefined {
  const stop = role === 'board' ? leg.from : leg.to;
  const code = stop.code && BUS_CODE.test(stop.code) ? stop.code : undefined;
  const info = code ? stops?.[code] : undefined;
  const ltaName = info?.name?.trim();
  const name = ltaName || stop.displayName?.trim() || stop.name?.trim();
  if (!name) return undefined; // D1: both empty → no pole card
  const sign: BusStopSign = { kind: 'bus_stop', role, name, nameSource: ltaName ? 'lta' : 'onemap' };
  if (code) sign.code = code;
  if (info?.road) sign.road = info.road;
  if (info?.services?.length) sign.services = [...info.services].sort(compareService);
  if (leg.route) sign.highlight = leg.route;
  return sign;
}

/** Services drawn on the pole card (AC 36, OQ4): her bus first, then the others in order, ≤ 6, then "+N". */
export interface PoleServices {
  shown: string[];
  /** The "+N 辆" count (0 = none). Always 0 without LTA data. */
  more: number;
  /** True when `shown` + `more` is LTA's full list; false = only her service is known. */
  complete: boolean;
}

export function poleServices(sign: BusStopSign, max = 6): PoleServices {
  const mine = sign.highlight;
  if (!sign.services?.length) return { shown: mine ? [mine] : [], more: 0, complete: false };
  const rest = sign.services.filter((s) => s !== mine);
  const all = mine && sign.services.includes(mine) ? [mine, ...rest] : sign.services;
  return { shown: all.slice(0, max), more: Math.max(0, all.length - max), complete: true };
}

/** D1 exit inference limits. */
export const EXIT_MAX_M = 60;
export const EXIT_MARGIN_M = 30;

/**
 * The nearest exit to `from` (the walk leg's first point) of a station with LTA exit points, only if it is
 * ≤ 60 m away and the next-nearest is ≥ 30 m farther. `part` picks MRT or LRT exits at combined stations.
 */
export function nearestExit(st: Station, from: { lat: number; lng: number } | undefined, part?: 'MRT' | 'LRT'): string | undefined {
  if (!from || st.coordSource !== 'lta-exits') return undefined;
  const exits = st.exits.filter((e) => !part || !e.part || e.part === part);
  if (!exits.length) return undefined;
  const ds = exits.map((e) => ({ code: e.code, d: haversine(from, e) })).sort((a, b) => a.d - b.d || (a.code < b.code ? -1 : 1));
  const best = ds[0]!;
  if (best.d > EXIT_MAX_M) return undefined;
  if (ds[1] && ds[1].d - best.d < EXIT_MARGIN_M) return undefined;
  return best.code;
}

function stationSign(it: Itinerary, i: number, role: SignRole): StationSign | undefined {
  const leg = it.legs[i]!;
  const stop = role === 'board' ? leg.from : leg.to;
  const st = stationForStop(stop);
  const en = st?.en ?? (stop.displayName || stop.name || '').trim();
  if (!en) return undefined;
  const lines: SignLine[] = [];
  for (const c of st?.lines ?? (leg.line ? [leg.line.code] : [])) {
    const l = lineByCode(c);
    if (l && !lines.some((x) => x.code === l.code)) lines.push({ code: l.code, colorToken: l.colorToken });
  }
  const upper = stop.code?.toUpperCase();
  const codes = st ? [...st.codes] : upper && /^[A-Z]{2}\d{1,2}[A-Z]?$/.test(upper) ? [upper] : [];
  const sign: StationSign = { kind: 'station', role, en, codes, lines };
  if (st?.zh) sign.zh = st.zh;
  if (upper && codes.includes(upper)) sign.code = upper;
  if (leg.line) sign.rideLine = { code: leg.line.code, colorToken: leg.line.colorToken };
  if (role === 'alight') {
    const next = it.legs[i + 1];
    const walk = next?.mode === 'walk' ? next : undefined;
    const named = stop.exit ?? (walk ? parseExit(walk.turns[0]?.streetName) ?? walk.from.exit : undefined);
    // OneMap's exit is used unless our LTA exit list for the station exists and does not have it.
    if (named && (!st || st.exits.length === 0 || st.exits.some((e) => e.code === named))) sign.exit = { code: named, source: 'onemap' };
    else if (st && walk) {
      const part = st.exits.some((e) => e.part) ? (leg.mode === 'lrt' ? 'LRT' : 'MRT') : undefined;
      const near = nearestExit(st, walk.geometry[0], part);
      if (near) sign.exit = { code: near, source: 'nearest' };
    }
  }
  return sign;
}

/** Board / alight signs per leg (index = leg index; walk legs get `{}`). */
export function legSigns(it: Itinerary, stops?: BusStopTable): LegSigns[] {
  return it.legs.map((leg, i) => {
    if (leg.mode === 'walk') return {};
    const out: LegSigns = {};
    const board = leg.mode === 'bus' ? busSign(leg, 'board', stops) : stationSign(it, i, 'board');
    const alight = leg.mode === 'bus' ? busSign(leg, 'alight', stops) : stationSign(it, i, 'alight');
    if (board) out.board = board;
    if (alight) out.alight = alight;
    return out;
  });
}

/**
 * The sign per step id (steps without one are absent):
 * - walk_to_stop / walk_transfer → the stop or station walked to (next ride's board sign);
 * - board_bus / board_train (wait) → the boarding sign;
 * - ride_bus / ride_train → the alighting sign (get-off pole; for trains, with the exit);
 * - walk_to_destination right after a train → that station's alighting sign (the exit card).
 */
export function stepSigns(steps: readonly Step[], it: Itinerary, stops?: BusStopTable): Record<string, Sign> {
  const per = legSigns(it, stops);
  const out: Record<string, Sign> = {};
  for (const s of steps) {
    const i = s.legIndex;
    let sign: Sign | undefined;
    if (s.kind === 'walk_to_stop' || s.kind === 'walk_transfer') {
      const next = it.legs.findIndex((l, j) => j > i && l.mode !== 'walk');
      sign = next >= 0 ? per[next]?.board : undefined;
    } else if (s.kind === 'board_bus' || s.kind === 'board_train') sign = per[i]?.board;
    else if (s.kind === 'ride_bus' || s.kind === 'ride_train') sign = per[i]?.alight;
    else if (s.kind === 'walk_to_destination' && i > 0) {
      const prev = per[i - 1]?.alight;
      if (prev?.kind === 'station') sign = prev;
    }
    if (sign) out[s.id] = sign;
  }
  return out;
}
