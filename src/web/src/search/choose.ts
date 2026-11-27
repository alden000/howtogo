/**
 * What a chosen place does in each H2 mode (1.x `Search.tsx` pick, ported so the 2.0 screens share it):
 *  - to: destination → plan → H3 (replacing Search, so Back from H3 returns to the caller; a recent trip is
 *    recorded when the trip starts, M3 AC 35);
 *  - from: plan start → back to H3;
 *  - home: waits for the "对，就是这里" confirm card (pendingHome) → back;
 *  - add: G2 multi-stop list (≤ 5) → back;
 *  - place: My places; no block/postal → "哪一座？" first (QA-72, pendingPlace); `replace` = the place menu's
 *    换地址 (keeps the label, QA-78) → back.
 */
import { MAX_JOURNEY_STOPS, type Place } from '@howtogo/shared';
import type { Store } from '../state/store';
import type { SearchMode } from '../router/flow';
import { addPlace } from '../state/places';
import { hasPostal, pendingPlace } from '../state/address';
import { pendingHome } from '../state/pendingHome';

export type ChoiceOutcome =
  | { next: 'routes' }
  | { next: 'back'; toast?: 'place-saved' | 'place-changed' | 'stop-added'; stops?: number };

export function applySearchChoice(store: Store, mode: SearchMode, p: Place, opts: { replace?: number } = {}): ChoiceOutcome {
  switch (mode) {
    case 'add': {
      const cur = store.plan.peek();
      const base = cur.stops ?? (cur.to ? [cur.to] : []);
      const stops = base.length >= MAX_JOURNEY_STOPS ? base : [...base, p];
      store.setPlan({ stops, journey: undefined });
      return { next: 'back', toast: 'stop-added', stops: stops.length };
    }
    case 'home':
      pendingHome.value = p;
      return { next: 'back' };
    case 'place': {
      const places = store.places.peek();
      const i = opts.replace;
      if (i !== undefined && places.others[i]) {
        store.places.value = { ...places, others: places.others.map((o, k) => (k === i ? { ...p, label: o.label } : o)) };
        return { next: 'back', toast: 'place-changed' };
      }
      if (!hasPostal(p)) {
        pendingPlace.value = p;
        return { next: 'back' };
      }
      store.places.value = addPlace(places, p);
      return { next: 'back', toast: 'place-saved' };
    }
    case 'from':
      store.setPlan({ from: p, options: [] });
      return { next: 'back' };
    case 'to':
    default:
      store.setPlan({ to: p, options: [], stops: undefined, journey: undefined });
      return { next: 'routes' };
  }
}

/** Route query → H2 mode (1.x params: `mode=home|add|place`, `field=from`). */
export function searchModeOf(q: URLSearchParams): SearchMode {
  const m = q.get('mode');
  if (m === 'home' || m === 'add' || m === 'place') return m;
  return q.get('field') === 'from' ? 'from' : 'to';
}
