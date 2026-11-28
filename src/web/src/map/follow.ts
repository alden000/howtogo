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

/**
 * Camera for follow-me: centred on the snapped position, north-up and flat. 2.0.2 (owner decision): heading-up turned
 * OneMap's raster labels upside down when walking south, and the tilt blurred the far half; her direction is shown
 * by the cone on the dot instead.
 */
export function followCamera(pos: LatLng, zoom = FOLLOW_ZOOM): Camera {
  return { center: [pos.lng, pos.lat], bearing: 0, pitch: 0, zoom };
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
