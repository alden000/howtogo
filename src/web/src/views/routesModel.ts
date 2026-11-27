/**
 * 2.0 Route options view model (M7 D2, AC 27–30, 32–33; STYLE-GUIDE H3 / H3a / H3b). Pure: it runs the engine's
 * `pickRoute` on the plan's options with her preference, wheelchair / lift-friendly and the live disruption /
 * lift data, and returns language-free data the Routes round words and draws:
 *  - H3: ONE route (`best`) with its duration, arrival time, `why` (copy key) and a worded timeline (rows, never a
 *    bare number next to a bus number, audit #8), and the one-sentence "dropped" note (D2.6);
 *  - H3a: the other ≤ 2 (`alternatives`) with a comparative reason (`why` + `delta`) and walk total.
 * Choosing an alternative only sets `plan.selected` (D2.5: the saved preference is not changed).
 */
import type { Itinerary, Leg, Place, RankedItinerary, RoutePreference } from '@howtogo/shared';
import { inferHeading } from '@howtogo/shared/data';
import { pickRoute, type AltWhy, type BestWhy, type DropReason, type PickContext, type PickDelta, type PickPrefs } from '@howtogo/shared/pick-route';
import type { Alerts, Lifts } from '../api/types';

/** One timeline row (H3 / H3a / Trip detail). Walk rows sage, ride rows sky (the UI owns colour). */
export type TimelineRow =
  | { kind: 'walk'; minutes: number; metres: number; /** where the walk ends: a stop / station name, or the destination */ to: string; toDest: boolean }
  | { kind: 'bus'; minutes: number; service: string; stops: number; to: string; headsign?: string }
  | { kind: 'train'; minutes: number; line: string; colorToken: string; stops: number; to: string; toCode?: string; headsign?: string }
  | { kind: 'arrive'; to: string; zh?: string };

export interface RouteCard {
  /** Index into `plan.options` (pass it to 就走这条 / 走这条). */
  index: number;
  minutes: number;
  /** Epoch ms of the arrival ("大约 11:56 到"). */
  arriveAt: number;
  walkMinutes: number;
  walkM: number;
  changes: number;
  fare?: number;
  timeline: TimelineRow[];
  /** First bus service, for the live "下一班 [139]" line (archive §6d.1). */
  firstBus?: string;
}

export interface BestCard extends RouteCard {
  why: BestWhy;
  /** Copy key for the reason under the duration ("走路最少的路" …; "只有这一条好走的路" for `only`). */
  whyKey: `why_${BestWhy}`;
  /** Every option was unusable and this one is kept anyway: one sentence in the card (AC 32). */
  kept?: DropReason[];
}

export interface AltCard extends RouteCard {
  why: AltWhy;
  /** Copy key of the H3a card label (最快 / 换车最少 / 走路最少 / 不用换车). */
  whyKey: `alt_${AltWhy}` | 'alt_no_changes';
  delta: PickDelta;
}

export interface RoutesModel {
  /** `none` = no options (state panel: 再试一次 / 叫车 / 给司机看地址). */
  status: 'ready' | 'none';
  best?: BestCard;
  alternatives: AltCard[];
  /** "看看别的路" shown (hidden when there is only one way). */
  canSeeOthers: boolean;
  /** Options left out (disruption / lift), for "东西线有延误，所以没选它" inside the card (D2.6). */
  dropped: DropReason[];
  /** The preference the pick used (H3b / S-route radio). */
  preference: RoutePreference;
  /** One sentence for screen readers is composed by the UI from `best.timeline` (AC 33). */
}

const mins = (s: number) => Math.max(1, Math.round(s / 60));
const rideStops = (l: Leg) => l.intermediateStops.length + 1;
const stopName = (s: Leg['to']) => s.displayName || s.name;
/**
 * Review M-3: which way the train goes, for the timeline's "往 {towards} 方向" (the sign's English terminus, as on the
 * platform card). OneMap's headsign first, else the engine's heading from the station codes; none for the CCL loop.
 */
function towardsOf(l: Leg): string | undefined {
  if (l.headsign) return l.headsign;
  const h = l.line ? inferHeading(l.line.code, l.from.code, l.to.code, l.startTime) : undefined;
  return h?.kind === 'terminus' ? h.terminus.en : undefined;
}

/** Legs → timeline rows, then the arrival row with the destination plate (zh when stored, D4). */
export function timelineRows(it: Itinerary, dest: Pick<Place, 'name' | 'zh'>): TimelineRow[] {
  const rows: TimelineRow[] = it.legs.map((l, i): TimelineRow => {
    const last = i === it.legs.length - 1;
    if (l.mode === 'walk') return { kind: 'walk', minutes: mins(l.durationS), metres: Math.round(l.distanceM), to: last ? dest.name : stopName(l.to), toDest: last };
    if (l.mode === 'bus') return { kind: 'bus', minutes: mins(l.durationS), service: l.route ?? '', stops: rideStops(l), to: stopName(l.to), ...(l.headsign ? { headsign: l.headsign } : {}) };
    const towards = towardsOf(l);
    return {
      kind: 'train',
      minutes: mins(l.durationS),
      line: l.line?.code ?? l.route ?? '',
      colorToken: l.line?.colorToken ?? 'route-train',
      stops: rideStops(l),
      to: stopName(l.to),
      ...(l.to.code ? { toCode: l.to.code } : {}),
      ...(towards ? { headsign: towards } : {}),
    };
  });
  rows.push({ kind: 'arrive', to: dest.name, ...(dest.zh ? { zh: dest.zh } : {}) });
  return rows;
}

function card(index: number, it: Itinerary, dest: Pick<Place, 'name' | 'zh'>, summary: { minutes: number; walkM: number; changes: number; fare?: number }): RouteCard {
  const bus = it.legs.find((l) => l.mode === 'bus' && l.route);
  return {
    index,
    minutes: summary.minutes,
    arriveAt: it.endTime,
    walkMinutes: mins(it.walkTimeS),
    walkM: summary.walkM,
    changes: summary.changes,
    ...(summary.fare !== undefined ? { fare: summary.fare } : {}),
    timeline: timelineRows(it, dest),
    ...(bus?.route ? { firstBus: bus.route } : {}),
  };
}

/** Settings + M3/M4 prefs → pick prefs. */
export function pickPrefsFrom(settings: { preference: RoutePreference }, prefs: { wheelchair: boolean; liftFriendly: boolean }): PickPrefs {
  return { preference: settings.preference, wheelchair: prefs.wheelchair, liftFriendly: prefs.liftFriendly };
}

/** `/api/alerts` + `/api/lifts` → pick context (only a disrupted status drops options; 1.2.2 rail-only rule). */
export function pickContextFrom(alerts: Alerts | null | undefined, lifts: Lifts | null | undefined): PickContext {
  const ctx: PickContext = {};
  if (alerts?.status === 'disrupted' && alerts.lines.length) ctx.disruptedLines = alerts.lines.map((l) => l.line);
  if (lifts?.lifts.length) ctx.liftsOut = [...new Set(lifts.lifts.map((l) => l.station))];
  return ctx;
}

export function routesModel(options: readonly (RankedItinerary | Itinerary)[], dest: Pick<Place, 'name' | 'zh'>, prefs: PickPrefs = {}, ctx: PickContext = {}): RoutesModel {
  const its = options.map((o) => ('itinerary' in o ? o.itinerary : o));
  const preference = prefs.preference ?? 'least_walk';
  const r = pickRoute(its, prefs, ctx);
  if (!r.best) return { status: 'none', alternatives: [], canSeeOthers: false, dropped: [], preference };
  const b = r.best;
  const best: BestCard = { ...card(b.index, b.itinerary, dest, b.summary), why: b.why, whyKey: `why_${b.why}`, ...(b.kept ? { kept: b.kept } : {}) };
  const alternatives = r.alternatives.map(
    (a): AltCard => ({ ...card(a.index, a.itinerary, dest, a.summary), why: a.why, whyKey: a.summary.changes === 0 && a.why === 'fewer_transfers' ? 'alt_no_changes' : `alt_${a.why}`, delta: a.delta }),
  );
  return { status: 'ready', best, alternatives, canSeeOthers: alternatives.length > 0, dropped: r.dropped.flatMap((d) => d.reasons), preference };
}
