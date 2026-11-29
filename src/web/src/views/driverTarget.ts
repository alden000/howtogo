/**
 * 2.0.4 (owner night-taxi feedback): which card "Show the driver" (H10) opens. Pure, no UI.
 * - A trip or a plan with a destination is active → the trip destination (`dest`).
 * - Home only from Take me home (the destination IS home) or when there is no trip/plan.
 * - Never Home as the destination while she is at or near Home (≤ NEAR_HOME_M) and a trip/plan exists:
 *   then the trip destination; if the trip destination is itself Home, "where I am".
 * - An explicit `here` request (Where am I) is always kept; an explicit `home` request (a button that says
 *   "home address") is kept unless she is near home.
 */
import { haversine, type LatLng, type Place } from '@howtogo/shared';
import type { DriverTab } from '../router/flow';

export const NEAR_HOME_M = 150;

/** Routes where the plan's destination counts as an active trip/plan (H3, H3a, H4, journey, guidance). */
export const PLAN_ROUTES: readonly string[] = ['routes', 'routes_other', 'trip', 'journey', 'guide'];

/** The trip destination: the running trip's last place, else the plan's `to` while a plan screen is showing. */
export function tripDestination(o: { trip: { places: Place[] } | null; planTo: Place | null; route: string }): Place | null {
  const last = o.trip?.places[o.trip.places.length - 1];
  if (last) return last;
  return PLAN_ROUTES.includes(o.route) ? o.planTo : null;
}

export interface DriverChoiceIn {
  /** What the caller asked for; `undefined`/`dest` = "decide for me". */
  requested?: DriverTab | undefined;
  dest: LatLng | null;
  home: LatLng | null;
  here: LatLng | null;
  nearM?: number;
}

const near = (a: LatLng | null, b: LatLng | null, m: number) => !!a && !!b && haversine(a, b) <= m;

export function chooseDriverTab({ requested, dest, home, here, nearM = NEAR_HOME_M }: DriverChoiceIn): DriverTab {
  if (requested === 'here') return 'here';
  if (!dest) return 'home';
  // "Show the driver your home address" (Where am I, no fix) names home on its button: kept, unless she is at home.
  if (requested === 'home' && !near(here, home, nearM)) return 'home';
  const destIsHome = near(dest, home, nearM);
  if (!destIsHome) return 'dest';
  // Take me home: the destination is home. Shown, unless she is already there.
  return near(here, home, nearM) ? 'here' : 'dest';
}
