/**
 * 2.0.6 mini map on walk steps (Director 2026-12-01): pure rules, no MapLibre. The controller (miniMapCtl.ts, a lazy
 * chunk) and the component (MiniMap.tsx) use these; unit tests cover them.
 *  - when it shows (walk steps only, not at text size >= 175 %, only when there is room above the buttons);
 *  - framing: heading-up, her dot fixed in the lower third; the target framed when within ~300 m, else ~z17.5 with an
 *    edge arrow toward it;
 *  - the bearing gate (changes under ~8° are ignored) and the ~10/s throttle;
 *  - the short screen-reader line ("小地图：车站在你前面偏右 60 米").
 */
import { angleDiff, norm360 } from '../platform/compass';
import { rt } from '../i18n/routes20';
import type { UiLang, TextSize } from '../state/store';
import type { StepKind } from '../ui/stepCard';

/** Card height bounds (CSS px). Below MIN the map is not worth showing (the text and buttons win). */
export const MINI_MAX_H = 176;
export const MINI_MIN_H = 96;
/** Her dot sits at this fraction of the card height (lower third). */
export const MINI_DOT_Y = 0.68;
/** Zooms: the walk view and the widest frame (z16 tiles at 128 px: round(14 + 2)). */
export const MINI_ZOOM = 17.25; // ~17.5 asked; kept under the 2.0.2 camera cap 17.32 (z19 at <= 1.25x)
export const MINI_MIN_ZOOM = 14;
/** The target is framed when it is this close; farther, the edge arrow points to it. */
export const MINI_FRAME_M = 300;
/** Bearing changes smaller than this are ignored (degrees). */
export const MINI_BEARING_GATE = 8;
/** Bearing updates at most this often (ms): ~10 a second. */
export const MINI_BEARING_MS = 100;
/** Inset of the edge arrow and of the framed target from the card edge (CSS px). */
export const MINI_EDGE = 18;

/** Walk steps with a street-level target (bus stop, MRT entrance, destination). Not in-station steps (transfer, exit). */
export const MINI_KINDS: ReadonlySet<StepKind> = new Set<StepKind>(['walk', 'last-walk']);

/** Shown on walk steps, hidden at the largest text size (>= 175 %: the "xxlarge" 200 % step); 看地图 stays. */
export function miniMapAllowed(kind: StepKind | undefined, textSize: TextSize): boolean {
  return !!kind && MINI_KINDS.has(kind) && textSize !== 'xxlarge';
}

/**
 * Height for the map slot. `slack` is the free space between the bottom of the Back/Next (+ Pocket) row and the bottom
 * of the scroll area, measured with the slot at `measuredAt` px. Returns 0 (hidden) when the room is under MINI_MIN_H.
 */
export function miniMapHeight(measuredAt: number, slack: number): number {
  const h = Math.min(MINI_MAX_H, Math.floor(measuredAt + slack));
  return h >= MINI_MIN_H ? h : 0;
}

/** Bearing gate: the new bearing to apply, or null to keep `prev`. */
export function gateBearing(prev: number | null, next: number, gate = MINI_BEARING_GATE): number | null {
  if (!Number.isFinite(next)) return null;
  const n = norm360(next);
  if (prev === null) return n;
  return Math.abs(angleDiff(prev, n)) >= gate ? n : null;
}

/** Target direction relative to where she faces, (−180, 180]; 0 ahead, + right. */
export const relativeBearing = (heading: number, toTarget: number): number => angleDiff(heading, toTarget);

const EARTH_M = 40075016.686;
/** CSS px per metre at camera zoom `z` (MapLibre's 512 px world) and latitude `lat`. */
export const pxPerMetre = (z: number, lat: number): number => (512 * 2 ** z) / (EARTH_M * Math.cos((lat * Math.PI) / 180));

export interface MiniFrameInput {
  /** Card size (CSS px). */
  w: number;
  h: number;
  /** Distance to the step target (m) and its direction ON SCREEN (degrees, 0 = up): relative bearing when heading-up,
   *  the absolute bearing when north-up. */
  distM: number;
  screenAngle: number;
  lat: number;
}

export interface MiniFrame {
  zoom: number;
  /** Top padding that puts the camera centre (her dot) at MINI_DOT_Y of the height. */
  padTop: number;
  /** Her dot on screen. */
  dot: { x: number; y: number };
  /** Edge arrow toward the target when it is off the card (screen angle, position), else null. */
  arrow: { x: number; y: number; angle: number } | null;
}

/** Zoom steps of 0.25 so small heading changes do not re-zoom (and re-request tiles) all the time. */
const q = (z: number) => Math.floor(z * 4) / 4;

/**
 * Framing (pure). Her dot at (w/2, MINI_DOT_Y·h). Within MINI_FRAME_M the zoom is the deepest (≤ MINI_ZOOM) that keeps
 * the target MINI_EDGE inside the card in its screen direction, not below MINI_MIN_ZOOM. Farther: MINI_ZOOM. If the
 * target is still off the card, an edge arrow on the ray from the dot toward it.
 */
export function miniFrame(i: MiniFrameInput): MiniFrame {
  const dot = { x: i.w / 2, y: Math.round(i.h * MINI_DOT_Y) };
  const padTop = Math.max(0, 2 * dot.y - i.h);
  const a = (norm360(i.screenAngle) * Math.PI) / 180;
  const ux = Math.sin(a), uy = -Math.cos(a); // screen y grows downward
  const room = (u: number, lo: number, hi: number) => (u > 1e-6 ? hi / u : u < -1e-6 ? lo / -u : Infinity);
  // Pixels available along the ray before the inset edge.
  const reach = Math.min(room(ux, dot.x - MINI_EDGE, i.w - MINI_EDGE - dot.x), room(uy, dot.y - MINI_EDGE, i.h - MINI_EDGE - dot.y));
  let zoom = MINI_ZOOM;
  if (i.distM > 0 && i.distM <= MINI_FRAME_M && Number.isFinite(reach) && reach > 0) {
    const zFit = Math.log2((reach / i.distM) * (EARTH_M * Math.cos((i.lat * Math.PI) / 180)) / 512);
    zoom = Math.max(MINI_MIN_ZOOM, Math.min(MINI_ZOOM, q(zFit)));
  }
  const px = i.distM * pxPerMetre(zoom, i.lat);
  // arrow only when the target is past the card edge itself (a marker in the inset band stays visible)
  const arrow = px > reach + MINI_EDGE && Number.isFinite(reach) ? { x: dot.x + ux * reach, y: dot.y + uy * reach, angle: Math.round(norm360(i.screenAngle)) } : null;
  return { zoom, padTop, dot, arrow };
}

export type MiniTarget = 'stop' | 'station' | 'dest';

const REL_KEYS = ['mm_ahead', 'mm_ahead_r', 'mm_right', 'mm_behind_r', 'mm_behind', 'mm_behind_l', 'mm_left', 'mm_ahead_l'] as const;
const ABS_KEYS = ['mm_n', 'mm_ne', 'mm_e', 'mm_se', 'mm_s', 'mm_sw', 'mm_w', 'mm_nw'] as const;

/**
 * Relative direction bucket: ahead within ±22.5°, then a little right/left, right/left, behind-right/left, behind.
 * Index into REL_KEYS (clockwise from ahead).
 */
export function directionIndex(angle: number): number {
  return Math.round(norm360(angle) / 45) % 8;
}

/** Distance spoken: nearest 10 m (nearest 50 m past 300 m). */
export const roundMetres = (m: number): number => (m > 300 ? Math.round(m / 50) * 50 : Math.max(10, Math.round(m / 10) * 10));

/**
 * The short SR line. `heading` null → north-up: compass words (北边 / to the north).
 * "小地图：车站在你前面偏右 60 米" / "Small map: the bus stop is ahead, a little to the right, 60 m".
 */
export function miniMapLabel(lang: UiLang, target: MiniTarget, distM: number, toTarget: number, heading: number | null): string {
  const t = rt(lang, target === 'stop' ? 'mm_t_stop' : target === 'station' ? 'mm_t_station' : 'mm_t_dest');
  if (distM < 15) return rt(lang, 'mm_near', { t });
  const d = heading === null ? rt(lang, ABS_KEYS[directionIndex(toTarget)]!) : rt(lang, REL_KEYS[directionIndex(relativeBearing(heading, toTarget))]!);
  return rt(lang, 'mm_label', { t, d, m: roundMetres(distM) });
}

/** Label key: the label only changes when the direction bucket or the rounded distance changes ("update rarely"). */
export function labelKey(distM: number, toTarget: number, heading: number | null): string {
  if (distM < 15) return 'near';
  return `${heading === null ? 'a' : 'r'}${directionIndex(heading === null ? toTarget : relativeBearing(heading, toTarget))}:${roundMetres(distM)}`;
}
