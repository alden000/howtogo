/**
 * Trip detail (看全程, M7 AC 31; STYLE-GUIDE v2.0 "H4 removed for single trips" — every H4 fact stays reachable here)
 * and H4j Today's trip (journeys, §6c.4 restyled: it keeps its map, the only route screen with an inline map).
 * Single: the worded timeline, the live first-bus chip (实时 / 约 honesty), fare line (never under the dock), lift and
 * exit facts, share-before-start and 开始 (80 px). Starting goes through trip/startFlow (G6 end-first when a trip runs).
 */
import { useEffect, useMemo } from 'preact/hooks';
import { buildSteps, type Itinerary, type Journey } from '@howtogo/shared';
import { useServices, useT, type TFn } from '../context';
import { MapPanel } from '../map/MapPanelView';
import { toLang } from '../state/store';
import { useStateHook } from '../ui/kit';
import { Icon } from '../ui/icons';
import { TopBar } from '../ui/topbar';
import { Button } from '../ui/button';
import { Dock } from '../ui/dock';
import { timelineSentence } from '../ui/timeline';
import { dwellLabel } from './viewUtil';
import { ArrivalChip, DisruptionBanner, ExitForTrip, LiftFacts } from './transit';
import { refreshAlerts, refreshLifts } from '../transit/live';
import { fareText } from '../transit/m3';
import { family } from '../state/family';
import { shareOnStart } from './share';
import { EndFirstSheet } from './tripSheets';
import { confirmPendingStart, requestStart, type StartArgs } from '../trip/startFlow';
import { timelineRows } from './routesModel';
import { fetchSigns, hm, routeLegs } from './b20';
import { RouteTimeline } from '../ui/timeline';
import { rt } from '../i18n/routes20';

export type { StartArgs } from '../trip/startFlow';

/** The single Start flow (AC 4/5): trip/startFlow.ts; the sign data is fetched once for the chosen route (AC 44). */
export function useStartTrip() {
  const services = useServices();
  return (s: StartArgs) => {
    if ('it' in s) fetchSigns(services, s.it);
    return requestStart(services, s);
  };
}

export function TripDetail() {
  const { store, router } = useServices();
  const t = useT();
  const plan = store.plan.value;
  const isJourney = router.route.value.query.get('j') === '1' && !!plan.journey?.ok;
  return isJourney ? <JourneyOverview journey={plan.journey!} t={t} /> : <SingleOverview t={t} />;
}

function EndFirst() {
  const { router } = useServices();
  if (router.sheet.value !== 'end-first') return null;
  return <EndFirstSheet onGo={confirmPendingStart} />;
}

function SingleOverview({ t }: { t: TFn }) {
  const { store, router } = useServices();
  const start = useStartTrip();
  const plan = store.plan.value;
  const lang = store.settings.value.lang;
  const option = plan.options[plan.selected];
  const legs = option?.itinerary.legs ?? [];
  const kind = legs.some((l) => l.mode === 'bus') ? 'bus' : legs.some((l) => l.mode !== 'walk') ? 'mrt' : 'walk';
  useStateHook(option ? `trip-${kind}` : 'trip-none');
  useEffect(() => {
    if (!option || !plan.to) router.reset('/');
  }, []);
  if (!option || !plan.to) return null;
  const it = option.itinerary;
  const dest = lang === 'zh' && plan.to.zh ? plan.to.zh : plan.to.name;
  const tl = routeLegs(timelineRows(it, plan.to), lang, dest);
  const onStart = () => {
    const from = plan.start ?? plan.from ?? { name: t('my_location'), lat: it.legs[0]!.from.lat, lng: it.legs[0]!.from.lng };
    return start({ it, places: [from, plan.to!] });
  };
  const mins = Math.max(1, Math.round(it.durationS / 60));
  return (
    <div class="b-scr" data-screen="trip-detail">
      <TopBar lang={lang} onBack={() => router.back()} onHelp={() => router.openSheet('help')} />
      <main class="scroll b-routes" data-testid="trip-detail">
        <h1 class="b-title kp">{rt(lang, 'r_title', { p: dest })}</h1>
        <section class="way" role="group" aria-label={`${rt(lang, 'r_min', { n: mins })}。${timelineSentence(lang, tl)}`}>
          <p class="b-dur" data-testid="trip-summary">
            <span class="nb">{rt(lang, 'r_min', { n: mins })}</span>
          </p>
          <p class="cap b-why">
            <span class="nb">{rt(lang, 'r_about', { t: hm(it.endTime, lang) })}</span>
          </p>
          <RouteTimeline lang={lang} legs={tl} />
        </section>
        <TripFacts it={it} />
        <ExitForTrip itinerary={it} />
        <Button
          variant="quiet"
          testid="share-before"
          icon="share"
          onClick={() => {
            // 1.x AC 8 deviation: sharing needs a running trip on this phone, so Start opens the share sheet on H5.
            shareOnStart.value = true;
            void onStart();
          }}
        >
          {rt(lang, 'r_tell')}
        </Button>
      </main>
      <Dock>
        <Button variant="hero" testid="start-guide" icon="nav" onClick={onStart}>
          {t('start')}
        </Button>
      </Dock>
      <EndFirst />
    </div>
  );
}

/** First-bus chip (compact, 实时 / 约 / 按时间表), fare line, lift facts, disruption (6d). Plain icon + text lines. */
function TripFacts({ it }: { it: Itinerary }) {
  const { api, store } = useServices();
  const lang = store.settings.value.lang;
  useEffect(() => {
    void refreshAlerts(api);
    refreshLifts(api);
  }, []);
  const bus = it.legs.find((l) => l.mode === 'bus' && l.route);
  const fare = typeof it.fare === 'number' && it.fare > 0 ? fareText(it.fare).slice(1) : null;
  return (
    <div class="b-facts" data-testid="h4-extras">
      <DisruptionBanner where="h4" itinerary={it} />
      {bus && <ArrivalChip stop={bus.from.code} svc={bus.route!} active compact />}
      {fare && (
        <p class="b-fact" data-testid="fare">
          <Icon name="card" />
          <span>{rt(lang, family.prefs.value.concession ? 'r_fare_conc' : 'r_fare', { f: fare })}</span>
        </p>
      )}
      <p class="b-fact">
        <LiftFacts itinerary={it} detail />
      </p>
    </div>
  );
}

/** H4j Today's trip (6c.4): one block per segment, dwell rows between, final arrival estimate, map card kept. */
function JourneyOverview({ journey, t }: { journey: Journey; t: TFn }) {
  const { store, router } = useServices();
  const start = useStartTrip();
  const lang = store.settings.value.lang;
  const n = journey.places.length - 1;
  useStateHook(`trip-journey-${n}`);
  const steps = useMemo(
    () => journey.segments.flatMap((s) => (s.itinerary ? buildSteps(s.itinerary, toLang(lang), { destinationName: s.to.name }) : [])),
    [journey.startTime, lang],
  );
  return (
    <div class="b-scr" data-screen="H4j">
      <TopBar lang={lang} onBack={() => router.back()} onHelp={() => router.openSheet('help')} />
      <main class="scroll b-routes">
        <h1 class="b-title">{t('hj_title')}</h1>
        <p class="cap" data-testid="trip-summary">
          {t('hj_line', { n, t: journey.endTime ? hm(journey.endTime, lang) : '—' })}
        </p>
        <MapPanel steps={steps} toggle />
        <div data-testid="journey-timeline">
          {journey.segments.map((s, k) => (
            <>
              {k > 0 && s.dwellS > 0 && (
                <p class="b-fact">
                  <Icon name="clock" />
                  <span>{t('hj_stay', { p: s.from.name, d: dwellLabel(Math.round(s.dwellS / 60), t) })}</span>
                </p>
              )}
              <div class="way b-compact" data-testid={`segment-${k}`}>
                <p class="b-label">{t('hj_part', { k: k + 1, p: s.to.name })}</p>
                {s.arriveAt && <p class="cap">{t('hj_about', { t: hm(s.arriveAt, lang) })}</p>}
                {s.itinerary && <RouteTimeline lang={lang} legs={routeLegs(timelineRows(s.itinerary, s.to), lang)} />}
              </div>
            </>
          ))}
          <p class="cap">{t('hj_note')}</p>
        </div>
      </main>
      <Dock stack>
        <Button variant="hero" testid="start-guide" icon="nav" onClick={() => start({ journey })}>
          {t('start')}
        </Button>
        <Button variant="quiet" testid="journey-change" onClick={() => router.back()}>
          {t('hj_change')}
        </Button>
      </Dock>
      <EndFirst />
    </div>
  );
}
