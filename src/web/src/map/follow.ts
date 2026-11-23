/**
 * Follow-me camera mode (pure). Rules:
 *  - any user gesture on the map (drag, pinch, rotate) pauses follow-me and exposes "recentre";
 *  - follow-me resumes ONLY via the recentre control or a guidance step change — never on a timer.
 */
import type { LatLng } from '@howtogo/shared';

export type FollowMode = 'follow' | 'free';
export type FollowEvent = { type: 'user_gesture' } | { type: 'recentre' } | { type: 'step_changed' } | { type: 'overview' };

export function followReducer(mode: FollowMode, ev: FollowEvent): FollowMode {
  switch (ev.type) {
    case 'user_gesture':
    case 'overview':
      return 'free';
    case 'recentre':
    case 'step_changed':
      return 'follow';
  }
}

export interface Camera {
  center: [number, number];
  bearing: number;
  pitch: number;
  zoom: number;
}

export const FOLLOW_ZOOM = 17;
export const FOLLOW_PITCH = 30;

/** Camera for follow-me: centred on the snapped position, heading-up, modest pitch. */
export function followCamera(pos: LatLng, heading: number | null | undefined, zoom = FOLLOW_ZOOM, pitch = FOLLOW_PITCH): Camera {
  const bearing = typeof heading === 'number' && Number.isFinite(heading) ? ((heading % 360) + 360) % 360 : 0;
  return { center: [pos.lng, pos.lat], bearing, pitch, zoom };
}

/** Heading-up camera: turn only for a real change, at most this often, with a short linear turn (1.2.1). */
export const BEARING_MIN_DEG = 10;
export const BEARING_MIN_GAP_MS = 400;
export const BEARING_TURN_MS = 250;

/**
 * Should the follow camera turn from `cam` to `target` (degrees; null target = north-up) at time `now`, given its
 * last turn at `lastAt`? 'now', 'later' (a turn is due once the gap has passed) or 'no' (sub-threshold: the
 * direction cone shows the change, the camera keeps still — no animation is restarted).
 */
export function bearingGate(cam: number, target: number | null, now: number, lastAt: number, minDeg = BEARING_MIN_DEG, minGapMs = BEARING_MIN_GAP_MS): 'now' | 'later' | 'no' {
  const t = target ?? 0;
  const d = Math.abs(((((t - cam) % 360) + 540) % 360) - 180);
  if (d < minDeg) return 'no';
  return now - lastAt >= minGapMs ? 'now' : 'later';
}

/** Bounds [[w,s],[e,n]] of a set of points, or null. */
export function boundsOf(points: LatLng[]): [[number, number], [number, number]] | null {
  if (points.length === 0) return null;
  let w = Infinity,
    s = Infinity,
    e = -Infinity,
    n = -Infinity;
  for (const p of points) {
    w = Math.min(w, p.lng);
    e = Math.max(e, p.lng);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  return [
    [w, s],
    [e, n],
  ];
}
