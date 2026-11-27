/**
 * 2.0 Guidance view model (M7 AC 34–45, STYLE-GUIDE H5 step table, BUILD-NOTES §2 `stepKind()`). Pure: maps the
 * active trip (its itinerary, steps and the stored `/api/stops` body `trip.signs`) + the runtime UI to what the
 * full-height step card shows: step kind, "第 n 步，共 m 步", instruction, distance/time, the sign card from the
 * engine (`stepSigns`, never invented: a field the data lacks is absent), pole services (her bus first, ≤ 6,
 * "+N"), the destination plate, the step action, and whether the heading arrow may show (compass reliable).
 * The 1.x helpers (notes, alerts, pocket text, map viewport) stay in `guideModel.ts`.
 */
import { prettyStopName, type Itinerary, type Place, type Step, type Stop } from '@howtogo/shared';
import { stationForStop } from '@howtogo/shared/data';
import { poleServices, stepSigns, stopsTable, type BusStopTable, type PoleServices, type Sign, type StopsResponse } from '@howtogo/shared/signs';
import { isTrainChange, metresLeft, minutesLeft, walkMinutes } from './guideModel';

/** BUILD-NOTES §2 step kinds (H5 table rows). */
export type StepKind = 'walk' | 'wait-bus' | 'wait-train' | 'ride-bus' | 'ride-train' | 'transfer' | 'exit' | 'last-walk';

const isRail = (m: string | undefined) => m === 'mrt' || m === 'lrt';

export function stepKind(step: Step, legs: Itinerary['legs']): StepKind {
  switch (step.kind) {
    case 'board_bus':
      return 'wait-bus';
    case 'board_train':
      // Review M-2: a direct rail→rail change (OneMap gives no walk leg, e.g. NS → NE at Dhoby Ghaut) is the change
      // card, not a second "在月台等". The step keeps its 我上车了 action (it is still the boarding step).
      // AC 41: the same after an on-foot change (rail → walk → board), so no separate wait-train step follows it.
      return isTrainChange(step, legs) ? 'transfer' : 'wait-train';
    case 'ride_bus':
      return 'ride-bus';
    case 'ride_train':
      return 'ride-train';
    case 'walk_transfer':
      return isTrainChange(step, legs) ? 'transfer' : 'walk';
    case 'walk_to_destination':
      return step.legIndex > 0 && isRail(legs[step.legIndex - 1]?.mode) ? 'exit' : 'last-walk';
    default:
      return 'walk';
  }
}

/** The step action button (H5 "Step action" column). */
export type StepAction = 'on_board' | 'got_off' | null;
const ACTION: Record<StepKind, StepAction> = {
  walk: null, 'wait-bus': 'on_board', 'wait-train': 'on_board', 'ride-bus': 'got_off', 'ride-train': 'got_off', transfer: 'on_board', exit: null, 'last-walk': null,
};
// AC 41 (Director ruling): every 换车 card keeps 我上车了 — the walk change too (on_board jumps past the next boarding
// to the ride). `transfer` only comes from a train change (`isTrainChange`).
const actionFor = (step: Step, kind: StepKind): StepAction => (step.kind === 'board_train' ? 'on_board' : ACTION[kind]);

export interface StepCardModel {
  id: string;
  /** 0-based index and "第 {n} 步，共 {of} 步". */
  index: number;
  n: number;
  of: number;
  kind: StepKind;
  /** Long-form headline (spoken once at step start; 再说一遍 repeats it). Short forms are the UI's `_s` keys. */
  instruction: string;
  /** The engine's secondary line (planner register). */
  detail: string;
  /** Walking steps: metres and minutes left on the current step (planned length for other steps). */
  metres: number | null;
  minutes: number | null;
  /** Ride steps: stops left (never counts up; null when unknown). */
  stopsLeft: number | null;
  /** The sign card (absent = the card is not drawn, AC 38). */
  sign?: Sign;
  /** Pole cards: services to draw (her bus first, ≤ 6) and "+N 辆"; `complete:false` = only her bus is known. */
  services?: PoleServices;
  /** Last walk: the destination plate (zh only when stored, D4). */
  destPlate?: { name: string; zh?: string };
  action: StepAction;
  /** Bus number for wait / ride steps ("上车前看清楚：139"). */
  service?: string;
  /** Line code for train steps. */
  line?: string;
}

export interface GuidanceModel {
  current: StepCardModel | null;
  /** Every step of the current segment (G-all 全程), current marked by `index`. */
  steps: StepCardModel[];
  /** H5 "heading" variant: show the 96 px arrow disc (walk kinds, compass reliable, moving, no reduce motion). */
  showHeading: boolean;
  /** Arrow angle relative to the phone, degrees (only when `showHeading`). */
  heading: number | null;
  /** True when sign data came from the stored LTA index (`trip.signs.asOf`), for About / diagnostics. */
  signsAsOf: string | null;
}

export interface GuidanceInput {
  itinerary: Itinerary;
  steps: readonly Step[];
  stepIndex: number;
  /** `trip.v1.signs` (the `/api/stops` body saved when the route was chosen; AC 44). */
  signs?: StopsResponse | null | undefined;
  destination: Pick<Place, 'name' | 'zh'>;
  /** `GuidanceState.distanceToNextActionM` of the current step. */
  distanceToNextActionM?: number;
  /** Runtime ride countdown floor. */
  stopsLeft?: number | null;
  /** Compass: reliability flag from `platform/compass` (absolute samples, accuracy) and the heading from `mapHeading`. */
  compassReliable?: boolean;
  heading?: number | null;
  reduceMotion?: boolean;
  /** She is standing still (no heading from course either): arrow hidden. */
  still?: boolean;
}

const WALK_KINDS = new Set<StepKind>(['walk', 'transfer', 'exit', 'last-walk']);

function cardFor(step: Step, i: number, n: number, kind: StepKind, sign: Sign | undefined, inp: GuidanceInput, current: boolean): StepCardModel {
  const walking = WALK_KINDS.has(kind);
  const metres = walking ? (current && inp.distanceToNextActionM !== undefined ? metresLeft({ distanceToNextActionM: inp.distanceToNextActionM }) : Math.round(step.lengthM)) : null;
  const m: StepCardModel = {
    id: step.id,
    index: i,
    n: i + 1,
    of: n,
    kind,
    instruction: step.say ?? step.text,
    detail: step.detail,
    metres,
    minutes: walking ? (current && metres !== null ? walkMinutes(metres) : minutesLeft(step.durationS)) : null,
    stopsLeft: kind.startsWith('ride') ? (current && inp.stopsLeft != null ? inp.stopsLeft : step.stopCount || null) : null,
    action: actionFor(step, kind),
  };
  if (sign) {
    m.sign = sign;
    if (sign.kind === 'bus_stop') m.services = poleServices(sign);
  }
  if (kind === 'last-walk') m.destPlate = { name: inp.destination.name, ...(inp.destination.zh ? { zh: inp.destination.zh } : {}) };
  if (step.route && step.mode === 'bus') m.service = step.route;
  if (step.line?.code) m.line = step.line.code;
  return m;
}

export function guidanceModel(inp: GuidanceInput): GuidanceModel {
  const table = stopsTable(inp.signs ?? null);
  const signs = stepSigns(inp.steps, inp.itinerary, table);
  const n = inp.steps.length;
  const steps = inp.steps.map((s, i) => cardFor(s, i, n, stepKind(s, inp.itinerary.legs), signs[s.id], inp, i === inp.stepIndex));
  const current = steps[inp.stepIndex] ?? null;
  const showHeading = !!current && WALK_KINDS.has(current.kind) && !!inp.compassReliable && !inp.reduceMotion && !inp.still && inp.heading != null;
  return { current, steps, showHeading, heading: showHeading ? inp.heading! : null, signsAsOf: inp.signs?.asOf ?? null };
}

// ------------------------------------------------------------------ ride: stop names and the stop list (M-4, M-5)

/**
 * Display name of a stop on a ride (review M-5, STYLE-GUIDE §1.2 rule 4 / T7), never OneMap's raw upper case:
 *  - rail: the station table, "Braddell · 布莱德 NS18" (same parts as the platform sign card: en · zh code);
 *  - bus: the LTA BusStops description from `trip.signs` ("Blk 190"), else OneMap's prettified name.
 */
export function stopLabel(stop: Pick<Stop, 'name' | 'displayName' | 'code' | 'id'>, rail: boolean, table?: BusStopTable, lineCode?: string): string {
  if (rail) {
    const st = stationForStop(stop);
    if (st) {
      const up = stop.code?.toUpperCase();
      const code = up && st.codes.includes(up) ? up : ((lineCode && st.codes.find((c) => c.startsWith(lineCode))) ?? st.codes[0]);
      return [st.en, st.zh ? `· ${st.zh}` : '', code ?? ''].filter(Boolean).join(' ');
    }
  } else {
    const lta = stop.code ? table?.[stop.code]?.name?.trim() : undefined;
    if (lta) return lta;
  }
  return prettyStopName(stop.displayName || stop.name || '');
}

/** One row of the ride stop list (H5 ride ★, max 5 rows). */
export type RideRow =
  | { kind: 'first'; name: string }
  | { kind: 'passed'; n: number }
  | { kind: 'now'; name: string; goal: boolean }
  | { kind: 'more'; n: number }
  | { kind: 'goal'; name: string };

/**
 * The vertical stop list (review M-4, prototype `ride-light-100`): the stop she got on at, "经过 {n} 站", "现在：{next}",
 * "还有 {n} 站", her stop (saffron dot). `stopsLeft` counts her stop; unknown = the whole ride is still ahead.
 */
export function rideRows(boardName: string, stopNames: readonly string[], stopsLeft: number | null | undefined): RideRow[] {
  const n = stopNames.length;
  if (!n) return [];
  const left = Math.min(n, Math.max(1, stopsLeft ?? n));
  const passed = n - left;
  const rows: RideRow[] = [];
  if (boardName) rows.push({ kind: 'first', name: boardName });
  if (passed > 0) rows.push({ kind: 'passed', n: passed });
  rows.push({ kind: 'now', name: stopNames[passed]!, goal: left === 1 });
  if (left > 2) rows.push({ kind: 'more', n: left - 2 });
  if (left > 1) rows.push({ kind: 'goal', name: stopNames[n - 1]! });
  return rows;
}
