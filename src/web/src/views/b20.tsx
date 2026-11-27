/**
 * Round B helpers for Routes / Trip detail / Guidance (2.0 integration: the local sign card, step card and timeline
 * were folded into ui/signCard, ui/stepCard and ui/timeline):
 *  - `hm`: clock time for "大约 11:56 到".
 *  - `signProps`: engine sign → SignCard props (never invents).
 *  - `routeLegs`: routesModel timeline rows → RouteTimeline legs (words, never bare numbers).
 *  - `fetchSigns`: `/api/stops` once when a route is chosen, saved in `trip.v1.signs` (M7 AC 44).
 * LAZY ONLY (pulls @howtogo/shared/signs).
 */
import { busStopCodes, type BusStopSign, type StationSign } from '@howtogo/shared/signs';
import type { Itinerary } from '@howtogo/shared';
import type { Services } from '../context';
import type { UiLang } from '../state/store';
import type { NamedLine, SignCardProps } from '../ui/signCard';
import type { TimelineLeg } from '../ui/timeline';
import type { TimelineRow } from './routesModel';
import { lineName } from '../transit/m3';
import { toLang } from '../state/store';
import { log } from '../log';

/** "11:56" (zh: 24 h, "大约 15:20 到") / "11:56 am" (en). */
export function hm(ms: number, lang: UiLang): string {
  return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-SG', { hour: 'numeric', minute: '2-digit', hour12: lang === 'en', timeZone: 'Asia/Singapore' }).format(ms);
}

// ------------------------------------------------------------------ sign card props

/** Engine sign → card props for a step (never invents: the engine's sign is the only source). */
export function signProps(
  lang: UiLang,
  sign: BusStopSign | StationSign | undefined,
  o: { change?: NamedLine | undefined; towards?: string | undefined } = {},
): SignCardProps | null {
  if (!sign) return null;
  if (sign.kind === 'bus_stop') return { kind: 'pole', lang, sign };
  if (sign.role === 'alight' && sign.exit) return { kind: 'exit', lang, sign };
  const rl = sign.rideLine;
  if (o.change && rl) return { kind: 'change', lang, from: o.change, to: { ...rl, name: lineName(rl.code, toLang(lang)) }, ...(o.towards ? { towards: o.towards } : {}) };
  if (!rl) return null;
  return { kind: 'platform', lang, sign, lineName: lineName(rl.code, toLang(lang)), ...(o.towards ? { towards: o.towards } : {}) };
}

// ------------------------------------------------------------------ timeline

/**
 * routesModel rows → RouteTimeline legs. Only the last walk names where it ends ("走 1 分钟到医院").
 * Review M-2: a train row straight after a train row (a change inside the gates, no walk leg) gets the change row
 * first: "在 Dhoby Ghaut 换 [NE] 东北线".
 */
export function routeLegs(rows: readonly TimelineRow[], lang: UiLang, destName?: string): TimelineLeg[] {
  const out: TimelineLeg[] = [];
  let prev: TimelineRow | undefined;
  for (const r of rows) {
    if (r.kind === 'train' && prev?.kind === 'train') {
      const name = lineName(r.line, toLang(lang));
      out.push({ kind: 'change', at: prev.to, line: { code: r.line, colorToken: r.colorToken }, ...(name !== r.line ? { name } : {}) });
    }
    prev = r;
    if (r.kind === 'walk') out.push(r.toDest && destName ? { kind: 'walk', minutes: r.minutes, to: destName } : { kind: 'walk', minutes: r.minutes });
    else if (r.kind === 'bus') out.push({ kind: 'bus', bus: r.service, stops: r.stops });
    else if (r.kind === 'train') {
      const name = lineName(r.line, toLang(lang));
      out.push({ kind: 'train', line: { code: r.line, colorToken: r.colorToken }, ...(name !== r.line ? { name } : {}), ...(r.headsign ? { towards: r.headsign } : {}), stops: r.stops });
    }
  }
  return out;
}

// ------------------------------------------------------------------ /api/stops (AC 44)

/**
 * Fetch the stop index rows for the chosen route once and keep them in `trip.v1.signs` (the trip may start a moment
 * later than the reply, or before it: whichever is last writes). Offline or failing → no rows; the cards fall back to
 * OneMap's names and codes (never invented).
 */
export function fetchSigns(s: Pick<Services, 'api' | 'store'>, it: Itinerary): void {
  const codes = busStopCodes(it);
  if (!codes.length || !s.api.stops) return;
  void s.api
    .stops(codes)
    .then((body) => {
      if (!body || !Array.isArray(body.stops)) return;
      const signs = { asOf: body.asOf ?? null, stops: body.stops };
      const put = () => {
        const tr = s.store.trip.peek();
        if (!tr || tr.itinerary.id !== it.id) return false;
        s.store.patchTrip((t) => ({ ...t, signs }));
        return true;
      };
      if (put()) return;
      let n = 0;
      const id = setInterval(() => {
        if (put() || ++n > 40) clearInterval(id);
      }, 250);
    })
    .catch(() => log('signs:none'));
}
