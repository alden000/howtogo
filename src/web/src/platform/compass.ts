/**
 * Compass heading from device orientation (pure; 1.2.1 compass fix).
 *
 * Why not `360 - alpha`: alpha is only the compass heading while the phone lies flat. Held upright to read
 * the map (beta 40–90°) the Euler angles approach gimbal lock and part of the turn moves into gamma, so raw
 * alpha stops following the phone. Here the full rotation matrix (W3C Device Orientation, ZXY order) is
 * used instead:
 *  - the screen's "up" axis (device Y rotated by screen.orientation.angle) projected onto the ground gives
 *    the heading while the phone is flat or tilted;
 *  - the direction the back of the phone faces (-Z, the spec's `compassHeading(alpha, beta, gamma)`
 *    example) takes over as the phone stands up, where the up axis points at the sky and its projection
 *    vanishes. The blend weight is (up·z)³: 0 flat, 0.35 at 45°, 1 upright — no thresholds, no jumps.
 */

const RAD = Math.PI / 180;

/** Normalises any angle to [0, 360). */
export function norm360(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r === 0 ? 0 : r;
}

/** Signed shortest difference b − a in (−180, 180]. */
export function angleDiff(a: number, b: number): number {
  const d = norm360(b - a);
  return d > 180 ? d - 360 : d;
}

/**
 * Heading (0 = north, clockwise) of the top of the SCREEN, or null when the orientation gives no horizontal
 * direction. `screenAngle` is screen.orientation.angle (0, 90, 180, 270).
 */
export function compassHeading(alpha: number, beta: number, gamma: number, screenAngle = 0): number | null {
  if (![alpha, beta, gamma].every(Number.isFinite)) return null;
  const cZ = Math.cos(alpha * RAD), sZ = Math.sin(alpha * RAD);
  const cX = Math.cos(beta * RAD), sX = Math.sin(beta * RAD);
  const cY = Math.cos(gamma * RAD), sY = Math.sin(gamma * RAD);
  // Columns of R = Rz(alpha)·Rx(beta)·Ry(gamma): device axes in the earth frame (x east, y north, z up).
  const X = [cZ * cY - sZ * sX * sY, sZ * cY + cZ * sX * sY, -cX * sY];
  const Y = [-sZ * cX, cZ * cX, sX];
  const Z = [cZ * sY + sZ * sX * cY, sZ * sY - cZ * sX * cY, cX * cY];
  // Screen "up" in device coordinates for a screen rotated by `screenAngle` (90: the device's right edge is up).
  const sa = Math.sin(norm360(screenAngle) * RAD), ca = Math.cos(norm360(screenAngle) * RAD);
  const U = [sa * X[0]! + ca * Y[0]!, sa * X[1]! + ca * Y[1]!, sa * X[2]! + ca * Y[2]!];
  const w = U[2]! ** 3; // signed: a phone tipped forward (top down) uses +Z, the screen side
  const e = U[0]! - w * Z[0]!;
  const n = U[1]! - w * Z[1]!;
  if (Math.hypot(e, n) < 1e-3) return null;
  return norm360(Math.atan2(e, n) / RAD);
}

export interface CompassFilterOptions {
  /** Low-pass time constant (ms). */
  tauMs?: number;
  /** Changes smaller than this are not published (degrees). */
  deadbandDeg?: number;
  /** Publish rate cap (Hz). */
  maxHz?: number;
}

export interface CompassFilter {
  /** Feeds one raw heading at time `t` (ms). Returns the heading to publish now, or null when nothing changes. */
  push(deg: number, t: number): number | null;
  reset(): void;
}

/**
 * Circular low-pass (exponential average of the unit vector, so 359° and 1° average to 0°, never 180°), a
 * dead-band and a rate cap: a steady hand publishes nothing, a turn publishes at most `maxHz` times a second.
 */
export function createCompassFilter(o: CompassFilterOptions = {}): CompassFilter {
  const tau = o.tauMs ?? 200;
  const dead = o.deadbandDeg ?? 3;
  const minGap = 1000 / (o.maxHz ?? 15);
  let s = 0, c = 0, lastT: number | null = null;
  let published: number | null = null, publishedAt = -Infinity;
  return {
    push(deg, t) {
      if (!Number.isFinite(deg)) return null;
      const x = Math.sin(deg * RAD), y = Math.cos(deg * RAD);
      if (lastT === null) {
        s = x;
        c = y;
      } else {
        const k = 1 - Math.exp(-Math.max(0, t - lastT) / tau);
        s += k * (x - s);
        c += k * (y - c);
      }
      lastT = t;
      if (Math.hypot(s, c) < 1e-6) return null;
      const h = norm360(Math.atan2(s, c) / RAD);
      if (published !== null && (Math.abs(angleDiff(published, h)) < dead || t - publishedAt < minGap)) return null;
      published = h;
      publishedAt = t;
      return h;
    },
    reset() {
      lastT = null;
      published = null;
      publishedAt = -Infinity;
    },
  };
}

/** iOS: webkitCompassAccuracy is ± degrees; negative means not calibrated. */
export const MAX_COMPASS_ACCURACY = 30;
/** No absolute sample for this long → the compass is unreliable (cone hidden). */
export const COMPASS_SILENCE_MS = 2000;
