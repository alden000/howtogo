/**
 * 2.0.3: "no trains or buses at this time" vs a real outage.
 *
 * At night OneMap's pt router answers a request for a time when nothing runs with a non-2xx status (seen at
 * 02:30 SGT for RAIL and TRANSIT; the same route at 10:00 answers 200). The Worker never sees a usable body
 * for it, so the status alone cannot tell night from an outage. The signal is therefore the REQUESTED
 * Singapore time of day (the route's own date/time, which defaults to now) inside the night window, plus an
 * upstream error that is an answer (4xx/5xx), not a timeout or network failure (those stay an outage).
 *
 * Pure: no clock, no I/O.
 */

/** Night window in minutes after Singapore midnight: 00:30 (last trains) up to 05:30 (first trains), end exclusive. */
export const NO_SERVICE_FROM_MIN = 30;
export const NO_SERVICE_TO_MIN = 5 * 60 + 30;

/** How the upstream call failed (same classes as the Worker's server stats). */
export type UpstreamFailure = '4xx' | '5xx' | 'timeout';

/** Minutes after midnight for OneMap's `HH:MM:SS` (or `HH:MM`) time; NaN when it is not a time. */
export function minuteOfDay(time: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time.trim());
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return NaN;
  return h * 60 + min;
}

/** Singapore (UTC+8, no DST) minutes after midnight for an epoch time in ms. */
export function sgMinuteOfDay(epochMs: number): number {
  const d = new Date(epochMs + 8 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** True when `minute` (after Singapore midnight) is in the night window. */
export function inNoServiceWindow(minute: number): boolean {
  return Number.isFinite(minute) && minute >= NO_SERVICE_FROM_MIN && minute < NO_SERVICE_TO_MIN;
}

/**
 * The decision: is this failed route request "no service at this time" (calm copy, taxi / driver card)
 * rather than "the transport service is not responding"?
 */
export function isNoServiceNow(p: { minute: number; failure: UpstreamFailure }): boolean {
  return p.failure !== 'timeout' && inNoServiceWindow(p.minute);
}
