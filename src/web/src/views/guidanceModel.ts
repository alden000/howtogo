/**
 * 2.0 Guidance view model (M7 AC 34–45, STYLE-GUIDE H5 step table, BUILD-NOTES §2 `stepKind()`). Pure: maps the
 * active trip (its itinerary, steps and the stored `/api/stops` body `trip.signs`) + the runtime UI to what the
 * full-height step card shows: step kind, "第 n 步，共 m 步", instruction, distance/time, the sign card from the
 * engine (`stepSigns`, never invented: a field the data lacks is absent), pole services (her bus first, ≤ 6,
 * "+N"), the destination plate, the step action, and whether the heading arrow may show (compass reliable).
 * The 1.x helpers (notes, alerts, pocket text, map viewport) stay in `guideModel.ts`.
 */
import type { Itinerary, Place, Step } from '@howtogo/shared';
import { poleServices, stepSigns, stopsTable, type PoleServices, type Sign, type StopsResponse } from '@howtogo/shared/signs';
import { isTrainChange, metresLeft, minutesLeft, walkMinutes } from './guideModel';

/** BUILD-NOTES §2 step kinds (H5 table rows). */
export type StepKind = 'walk' | 'wait-bus' | 'wait-train' | 'ride-bus' | 'ride-train' | 'transfer' | 'exit' | 'last-walk';

const isRail = (m: string | undefined) => m === 'mrt' || m === 'lrt';

export function stepKind(step: Step, legs: Itinerary['legs']): StepKind {
  switch (step.kind) {
    case 'board_bus':
      return 'wait-bus';
    case 'board_train':
      return 'wait-train';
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
  walk: null, 'wait-bus': 'on_board', 'wait-train': 'on_board', 'ride-bus': 'got_off', 'ride-train': 'got_off', transfer: null, exit: null, 'last-walk': null,
};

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
    action: ACTION[kind],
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
