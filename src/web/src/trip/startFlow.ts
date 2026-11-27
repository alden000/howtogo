/**
 * The single Start flow (1.x AC 4/5, 2.0 "就走这条 starts guidance directly", STYLE-GUIDE H3 item 5).
 * Moved out of `views/TripDetail.tsx` so H3 (就走这条), H3a (走这条), Trip detail (开始) and H4j share it.
 *
 * The tap is the user gesture: iOS compass permission, audio unlock and the wake lock all happen inside it
 * (runtime.start). A running (not arrived) trip first asks G6 "End your current trip?" (sheet `end-first`);
 * its 结束并出发 button calls `confirmPendingStart()`.
 */
import type { Itinerary, Journey, Place } from '@howtogo/shared';
import type { Services } from '../context';
import type { Plan } from '../state/store';
import { log } from '../log';
import { goThisWayTarget, SHEETS } from '../router/flow';

export type StartArgs = { it: Itinerary; places: Place[] } | { journey: Journey };

let pending: (() => Promise<void>) | null = null;

/** Starts at once (no G6 check) and opens guidance over the D8 guard. */
export async function startNow(services: Services, s: StartArgs): Promise<void> {
  const { runtime, router, platform } = services;
  void platform.heading.requestPermission().catch(() => false);
  log('ui:start');
  // M6 (6h.10): inside the app the first Start runs A2 → A3 → A6 → C1 → B1 (each only when due) before the trip.
  if (platform.capabilities.native) {
    const { preflight } = await import('../views/m6');
    if (!(await preflight(services))) return log('m6:start-left');
  }
  if ('journey' in s) await runtime.startJourney(s.journey);
  else await runtime.start(s.it, s.places);
  router.enterGuide();
}

/** Start, or ask G6 first while another trip is running. */
export function requestStart(services: Services, s: StartArgs): 'started' | 'end-first' {
  if (goThisWayTarget(services.store.trip.peek()) === 'end-first') {
    pending = () => startNow(services, s);
    services.router.openSheet(SHEETS.endFirst);
    return 'end-first';
  }
  void startNow(services, s);
  return 'started';
}

/** G6 confirmed: run the start that was waiting (the caller ends the old trip first). */
export async function confirmPendingStart(): Promise<void> {
  const run = pending;
  pending = null;
  if (run) await run();
}

export const hasPendingStart = () => pending !== null;

/**
 * The start arguments for option `index` of the plan (default: the selected one): [from, to] where from is the
 * chosen start, the resolved GPS start, or "my location" at the first leg's start.
 */
export function startArgsFromPlan(plan: Plan, myLocationName: string, index = plan.selected): StartArgs | null {
  const it = plan.options[index]?.itinerary;
  if (!it || !plan.to || !it.legs.length) return null;
  const from = plan.start ?? plan.from ?? { name: myLocationName, lat: it.legs[0]!.from.lat, lng: it.legs[0]!.from.lng };
  return { it, places: [from, plan.to] };
}

/**
 * 就走这条 (H3) / 走这条 (H3a): makes option `index` the route (plan.selected; the saved preference is NOT
 * changed, D2.5) and starts guidance directly. Returns what happened ('none' = nothing to start).
 */
export function goThisWay(services: Services, myLocationName: string, index?: number): 'started' | 'end-first' | 'none' {
  const plan = services.store.plan.peek();
  const i = index ?? plan.selected;
  const args = startArgsFromPlan(plan, myLocationName, i);
  if (!args) return 'none';
  if (i !== plan.selected) services.store.setPlan({ selected: i });
  return requestStart(services, args);
}
