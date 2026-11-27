/**
 * Guidance sheets (round B): End trip (D8 guard, STYLE-GUIDE H5 "Back → End-trip sheet": 继续行程 primary 80 /
 * 结束行程; a history entry, Back or 继续行程 closes it, the trip never ends without the explicit tap) and G-all 全程
 * (the whole trip: every step, the current one marked 现在, done steps in ink-2, the arrival time).
 */
import { useServices, useT } from '../context';
import { Sheet } from '../ui/kit';
import { Button } from '../ui/button';
import { Icon } from '../ui/icons';
import { rt } from '../i18n/routes20';
import { stepKind } from './guidanceModel';
import { hm } from './b20';
import { RoutePrefsSheet } from './Routes';
import { lazyView } from '../ui/lazy';

const MapSheet = lazyView(() => import('./mapView').then((m) => m.MapSheet), { idle: false });

/** Round B sheets in one lazy chunk: end trip, 全程, route options (H3b), map view (M). */
export function BSheets() {
  const s = useServices().router.sheet.value;
  return s === 'end-trip' ? <EndTripSheet /> : s === 'all-steps' ? <AllStepsSheet /> : s === 'route-prefs' ? <RoutePrefsSheet /> : s === 'map' ? <MapSheet /> : null;
}

export function EndTripSheet() {
  const { router, runtime, store } = useServices();
  const t = useT();
  const lang = store.settings.value.lang;
  return (
    <Sheet id="endtrip" title={t('end_trip_confirm')} close={false}>
      <p class="b-lead">{t('end_lead')}</p>
      {store.trip.value?.share && (
        <p class="b-lead" data-testid="end-share-line">
          {t('sh_stops_too')}
        </p>
      )}
      <div class="b-stack">
        <Button variant="hero" testid="end-trip-no" icon="nav" onClick={() => router.closeSheet()}>
          {rt(lang, 'e_keep')}
        </Button>
        <Button
          variant="sec"
          testid="end-trip-yes"
          icon="close"
          onClick={async () => {
            await runtime.end();
            router.reset('/');
          }}
        >
          {t('end_trip')}
        </Button>
      </div>
    </Sheet>
  );
}

const GLYPH = { walk: 'walk', 'wait-bus': 'bus', 'wait-train': 'train', 'ride-bus': 'bus', 'ride-train': 'train', transfer: 'walk', exit: 'walk', 'last-walk': 'walk' } as const;

/** G-all 全程 (from the step number). */
export function AllStepsSheet() {
  const { store } = useServices();
  const lang = store.settings.value.lang;
  const trip = store.trip.value;
  if (!trip) return null;
  const g = trip.guidance;
  const eta = Date.now() + g.remainingS * 1000;
  return (
    <Sheet id="allsteps" title={rt(lang, 'a_title')}>
      <ol class="tl b-all" data-testid="all-steps" lang={trip.lang}>
        {g.steps.map((st, i) => {
          const k = stepKind(st, trip.itinerary.legs);
          const ride = k.startsWith('ride') || k.startsWith('wait');
          const cur = i === g.stepIndex;
          return (
            <li key={st.id} class={`${ride ? 'r' : 'w'}${cur ? ' b-cur' : ''}${i < g.stepIndex ? ' b-done' : ''}`} aria-current={cur ? 'step' : undefined} data-testid={`all-step-${i}`}>
              <span class="td" aria-hidden="true">
                <Icon name={GLYPH[k]} />
              </span>
              <span class="t">
                {cur && <b class="b-nowtag">{rt(lang, 'a_now')}</b>}
                {st.say ?? st.text}
              </span>
            </li>
          );
        })}
      </ol>
      <p class="b-lead">{rt(lang, 'a_eta', { t: hm(eta, lang) })}</p>
    </Sheet>
  );
}
