/**
 * 2.0 Routes (STYLE-GUIDE v2.0 H3, H3a, H3b; M7 AC 28–33). H3 shows ONE route (routesModel → pickRoute with her
 * preference, wheelchair / lift-friendly and the live disruption / lift data): duration, "大约 11:56 到 · why", the
 * worded timeline, 就走这条 (starts guidance, trip/startFlow) and the quiet controls. H3a (看看别的路) lists the
 * other ≤ 2 with a comparative label; 走这条 returns to H3 with it as the route (AC 30). The fetch / location /
 * state machine is the 1.x one (F2/F3 states, QA-9/QA-30 rules) unchanged.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { haversine, normalizeOneMapPlan, rankItineraries, summarize, type Itinerary, type Leg, type Place, type RankedItinerary, type RoutePreference } from '@howtogo/shared';
import type { PickContext } from '@howtogo/shared/pick-route';
import { online } from '../api/offline';
import { here, inSingapore, locate } from '../state/location';
import { isApiError } from '../api/errors';
import { useServices, useT, type Services } from '../context';
import { log } from '../log';
import { announce, Seal, Sheet, StatePanel, useStateHook } from '../ui/kit';
import { Icon } from '../ui/icons';
import { TopBar } from '../ui/topbar';
import { Button } from '../ui/button';
import { fillParts, timelineSentence } from '../ui/timeline';
import { BusNo } from '../ui/plate';
import { noteRouteView } from '../pwa/launch';
import { alerts, lifts, refreshAlerts, refreshLifts } from '../transit/live';
import { fareText, lineName } from '../transit/m3';
import { family } from '../state/family';
import { toLang, type UiLang } from '../state/store';
import { goThisWay } from '../trip/startFlow';
import { paths } from '../router/flow';
import { rraw, rt, type RKey } from '../i18n/routes20';
import { routesModel, type AltCard, type RouteCard, type RoutesModel } from './routesModel';
import { fetchSigns, hm, routeLegs } from './b20';
import { RouteTimeline } from '../ui/timeline';
export { hm } from './b20';
import { ArrivalLine } from './transit';
import { shareOnStart } from './share';

/** OQ6: least-walk asks OneMap for ≤ 500 m walks first, widening to 1000 m if nothing is found. */
const WALK_STEPS = [500, 1000];
const FRESH_MS = 60_000;

type Phase = 'idle' | 'loading' | 'need_loc' | 'loc_unavailable' | 'none' | 'late' | 'close' | 'out_dest' | 'out_me' | 'error' | 'busy' | 'offline';

/** F3 `close`: closer than this, offer walking (AC 34). */
export const TOO_CLOSE_M = 200;
const WALK_MPS = 1;
const SLOW_MS = 6000;
export const WALK_ONLY_ID = 'walk-only';
const NEARBY_M = 30;
export const roundM = (m: number) => Math.max(10, Math.round(m / 10) * 10);

/** A one-leg walking itinerary for "Show the walking way" (F3 close). */
export function walkOnly(start: Place, end: Place, now = Date.now()): RankedItinerary {
  const distanceM = Math.round(haversine(start, end));
  const durationS = Math.max(60, Math.round(distanceM / WALK_MPS));
  const stop = (p: Place) => ({ name: p.name, displayName: p.name, lat: p.lat, lng: p.lng });
  const leg: Leg = { mode: 'walk', from: stop(start), to: stop(end), startTime: now, endTime: now + durationS * 1000, durationS, distanceM, geometry: [start, end], intermediateStops: [], turns: [] };
  const itinerary: Itinerary = { id: WALK_ONLY_ID, startTime: now, endTime: leg.endTime, durationS, walkTimeS: durationS, transitTimeS: 0, waitingTimeS: 0, walkDistanceM: distanceM, transfers: 0, legs: [leg] };
  return { itinerary, score: 0, labels: [], summary: summarize(itinerary) };
}


/** H3a 走这条 → H3 shows that option (AC 30) until the plan is fetched again. */
const picked = signal<{ at: number; index: number } | null>(null);

/** Live alerts / lifts → pick context: any listed line that is not "normal" drops rail options on it. */
function pickContext(): PickContext {
  const a = alerts.value;
  const l = lifts.value;
  const ctx: PickContext = {};
  if (a && a.status !== 'normal' && Array.isArray(a.lines) && a.lines.length) ctx.disruptedLines = a.lines.map((x) => x.line);
  if (l?.lifts?.length) ctx.liftsOut = [...new Set(l.lifts.map((x) => x.station))];
  return ctx;
}

/** routesModel for the current plan (re-picks on preference / prefs / alerts / lifts). */
function useModel(): RoutesModel {
  const { store } = useServices();
  const plan = store.plan.value;
  const pref = store.settings.value.preference;
  const prefs = family.prefs.value;
  const ctx = pickContext();
  return useMemo(
    () => routesModel(plan.options, { name: plan.to?.name ?? '', ...(plan.to?.zh ? { zh: plan.to.zh } : {}) }, { preference: pref, wheelchair: prefs.wheelchair, liftFriendly: prefs.liftFriendly }, ctx),
    [plan.options, plan.to?.name, pref, prefs.wheelchair, prefs.liftFriendly, JSON.stringify(ctx)],
  );
}

/** The card H3 shows: the pick, or the H3a choice for this fetch. */
function shownCard(m: RoutesModel, fetchedAt: number | undefined): { card: RouteCard; chosen: boolean } | null {
  const p = picked.value;
  if (p && p.at === (fetchedAt ?? 0)) {
    const alt = m.alternatives.find((a) => a.index === p.index);
    if (alt) return { card: alt, chosen: true };
  }
  return m.best ? { card: m.best, chosen: false } : null;
}

const destName = (to: Place | null | undefined, lang: UiLang) => (to ? (lang === 'zh' && to.zh ? to.zh : to.name) : '');

/** Line code (NSL / NS) → its name in the UI language. */
const lname = (code: string, lang: UiLang) => lineName(code.length === 3 ? code.slice(0, 2) : code, toLang(lang));

function dropSentence(m: RoutesModel, lang: UiLang): string | null {
  const kept = m.best?.kept;
  const reasons = kept?.length ? kept : m.dropped;
  if (!reasons.length) return null;
  const r = reasons.find((x) => x.kind === 'disruption') ?? reasons[0]!;
  if (r.kind === 'disruption') {
    const line = (r.lines ?? []).map((c) => lname(c, lang)).join(lang === 'zh' ? '、' : ', ');
    return rt(lang, kept?.length ? 'r_kept_dis' : 'r_drop_dis', { line });
  }
  return rt(lang, 'r_drop_lift', { st: (r.stations ?? []).join(lang === 'zh' ? '、' : ', ') });
}

/** Start option `index` (H3 就走这条): fetch the sign data once, then guidance (or G6 end-first). */
function startRoute(s: Services, index: number, myLocation: string) {
  const it = s.store.plan.peek().options[index]?.itinerary;
  if (it) fetchSigns(s, it);
  return goThisWay(s, myLocation, index);
}

/** `/routes` (H3) and `/routes/other` (H3a) share one lazy chunk. */
export function Routes() {
  return useServices().router.route.value.name === 'routes_other' ? <OtherWays /> : <BestWay />;
}

function BestWay() {
  const services = useServices();
  const { store, router, api, platform } = services;
  const t = useT();
  const plan = store.plan.value;
  const settings = store.settings.value;
  const lang = settings.lang;
  const me = here.value;
  const walkOnlyPlan = plan.options[0]?.itinerary.id === WALK_ONLY_ID;
  const [phase, setPhase] = useState<Phase>(plan.options.length && !walkOnlyPlan ? 'idle' : 'loading');
  const [attempt, setAttempt] = useState(0);
  const [slow, setSlow] = useState(false);
  const [closeM, setCloseM] = useState(0);
  useEffect(() => {
    if (!plan.to) router.reset('/');
  }, []);
  useEffect(() => {
    void refreshAlerts(api);
    refreshLifts(api);
  }, [attempt]);

  useEffect(() => {
    if (!plan.to) return;
    const samePref = (plan.pref ?? 'least_walk') === settings.preference;
    if (plan.options.length && !walkOnlyPlan && plan.fetchedAt && Date.now() - plan.fetchedAt < FRESH_MS && attempt === 0 && samePref) return;
    let cancelled = false;
    (async () => {
      setPhase('loading');
      if (!inSingapore(plan.to!)) return setPhase('out_dest');
      let start: Place;
      if (plan.from) start = plan.from;
      else {
        if (!me) {
          const perm = await platform.location.permission().catch(() => 'prompt' as PermissionState);
          if (cancelled) return;
          if (perm !== 'granted') {
            setPhase('need_loc');
            if (!router.sheet.value) router.openSheet(perm === 'denied' ? 'loc-denied' : 'loc-explain');
            return;
          }
          const r = await locate(platform, api);
          if (cancelled) return;
          if (r !== 'ok') return setPhase(r === 'denied' ? 'need_loc' : 'loc_unavailable');
          return;
        }
        start = { name: me.label ?? t('my_location'), lat: me.lat, lng: me.lng };
      }
      if (!inSingapore(start)) return setPhase('out_me');
      const d = haversine(start, plan.to!);
      if (d < TOO_CLOSE_M) {
        store.setPlan({ start });
        setCloseM(Math.round(d));
        return setPhase('close');
      }
      try {
        const pref = settings.preference;
        for (const walk of pref === 'least_walk' ? WALK_STEPS : [undefined]) {
          const body = await api.route({ start, end: plan.to!, departAt: Date.now(), numItineraries: 3, ...(walk ? { maxWalkDistance: walk } : {}) });
          const res = normalizeOneMapPlan(body);
          if (res.ok && res.itineraries.length) {
            const options = rankItineraries(res.itineraries, pref).slice(0, 3);
            if (cancelled) return;
            log(`route:n=${options.length} pref=${pref}`);
            store.setPlan({ options, selected: 0, start, fetchedAt: Date.now(), pref });
            setPhase('idle');
            return;
          }
        }
        if (!cancelled) setPhase('none');
      } catch (e) {
        if (cancelled) return;
        if (isApiError(e) && e.kind === 'offline') setPhase('offline');
        else if (isApiError(e) && e.status === 429) setPhase('busy');
        // 2.0.3: the Worker's night answer (00:30–05:30 SGT) is not an outage: calm copy + taxi / driver card.
        else if (isApiError(e) && e.code === 'no_service_now') setPhase('late');
        else setPhase('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [plan.to?.lat, plan.to?.lng, plan.from?.lat, plan.from?.lng, me?.lat, me?.lng, settings.preference, attempt]);

  useEffect(() => {
    setSlow(false);
    if (phase !== 'loading') return;
    const id = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(id);
  }, [phase]);
  useEffect(() => {
    if (phase === 'offline' && online.value) setAttempt((a) => a + 1);
  }, [online.value]);
  useEffect(() => {
    if (phase === 'idle' && plan.options.length && !walkOnlyPlan) noteRouteView(plan.fetchedAt ?? 0);
  }, [phase, plan.fetchedAt]);

  const m = useModel();
  const ready = phase === 'idle' && m.status === 'ready' && !walkOnlyPlan;
  const shown = ready ? shownCard(m, plan.fetchedAt) : null;
  useStateHook(ready ? `routes-${m.canSeeOthers ? 'some' : 'one'}` : phase === 'loading' || phase === 'need_loc' ? `routes-${phase}` : phase === 'idle' && m.status === 'none' ? 'routes-none' : null);
  const off = !online.value;
  const retry = () => setAttempt((a) => a + 1);
  // F8 Swap (AC 22 as amended): the destination becomes the start and vice versa; "my location" swaps as the resolved start.
  const swapFrom: Place | null = plan.from ?? plan.start ?? (me ? { name: me.label ?? t('my_location'), lat: me.lat, lng: me.lng } : null);
  const swap = () => {
    if (!swapFrom || !plan.to) return;
    log('swap');
    picked.value = null;
    store.setPlan({ from: plan.to, to: swapFrom, options: [], selected: 0, fetchedAt: 0 });
    setAttempt((a) => a + 1);
  };
  const from = plan.from ?? null;

  const title = (
    <>
      <h1 class="b-title kp" data-testid="routes-title">
        {rt(lang, 'r_title', { p: destName(plan.to, lang) })}
      </h1>
      {lang === 'zh' && plan.to?.zh && plan.to.zh !== plan.to.name && (
        <p class="cap x-big b-sub" lang="en">
          {plan.to.name}
        </p>
      )}
      {/* M-7 (H3 item 3): the from line sits between the title and the card; it is the card's context. */}
      <button
        type="button"
        class="bt quiet inline b-from"
        data-testid="routes-from"
        aria-label={rt(lang, 'r_from_sr', { p: from?.name ?? t('my_location') })}
        onClick={() => router.navigate('/search?field=from')}
      >
        <Icon name="loc" />
        <span class="kp">{from ? rt(lang, 'r_from', { p: from.name }) : rt(lang, 'r_from_here')}</span>
      </button>
    </>
  );

  const retryBtn = <Button variant="primary" testid="routes-retry" icon="refresh" onClick={retry}>{rt(lang, 'r_retry')}</Button>;
  const otherPlace = (
    <Button variant="sec" testid="routes-other-place" onClick={() => router.navigate('/search')}>
      {t('choose_other')}
    </Button>
  );

  return (
    <div class="b-scr" data-screen="H3">
      <TopBar lang={lang} onBack={() => router.back()} onHelp={() => router.openSheet('help')} />
      <main class="scroll b-routes">
        {title}
        {(phase === 'loading' || phase === 'need_loc') && (
          <div aria-busy="true" aria-label={t('r_finding_sr')} data-testid="routes-loading" class="b-loading">
            <div class="b-loadline">
              <Seal pulse />
              <p role="status">
                {t('routes_loading')}
                {slow && <span class="cap b-block">{t('r_loading_more')}</span>}
              </p>
            </div>
            <div class="skel b-skel" aria-hidden="true" />
          </div>
        )}
        {phase === 'loc_unavailable' && (
          <StatePanel id="routes-loc-unavailable" icon="loc" title={t('loc_unavail')}>
            {retryBtn}
            <Button variant="sec" testid="routes-type-start" onClick={() => router.navigate('/search?field=from')}>{t('type_place')}</Button>
          </StatePanel>
        )}
        {(phase === 'none' || (phase === 'idle' && m.status === 'none' && !walkOnlyPlan)) && (
          <StatePanel id="routes-none" icon="route" title={rt(lang, 'r_none')}>
            {retryBtn}
            <Button variant="sec" testid="routes-taxi" icon="car" onClick={() => router.openSheet('help')}>{rt(lang, 'r_taxi')}</Button>
            <Button variant="sec" testid="routes-driver" onClick={() => router.openSheet('driver', { tab: 'dest' })}>{rt(lang, 'r_driver')}</Button>
          </StatePanel>
        )}
        {phase === 'late' && (
          <StatePanel id="routes-late" icon="clock" title={rt(lang, 'r_late_t')} body={rt(lang, 'r_late_b')}>
            <Button variant="sec" testid="routes-taxi" icon="car" onClick={() => router.openSheet('help')}>{rt(lang, 'r_taxi')}</Button>
            <Button variant="sec" testid="routes-driver" onClick={() => router.openSheet('driver', { tab: 'dest' })}>{rt(lang, 'r_driver')}</Button>
          </StatePanel>
        )}
        {phase === 'close' && (
          <StatePanel id="routes-close" icon="walk" title={t('r_close_t')} body={closeM < NEARBY_M ? t('r_close_here') : t('r_close_b', { m: roundM(closeM), min: Math.max(1, Math.round(closeM / WALK_MPS / 60)) })}>
            <Button
              variant="primary"
              testid="routes-show-walk"
              onClick={() => {
                const start = store.plan.peek().start;
                if (!start || !plan.to) return;
                store.setPlan({ options: [walkOnly(start, plan.to)], selected: 0, fetchedAt: Date.now() });
                router.navigate('/trip');
              }}
            >
              {t('show_walk')}
            </Button>
            {otherPlace}
          </StatePanel>
        )}
        {phase === 'out_dest' && (
          <StatePanel id="routes-outside" icon="loc" title={t('r_out_dest_t')} body={t('r_out_dest_b')}>
            {otherPlace}
          </StatePanel>
        )}
        {phase === 'out_me' && (
          <StatePanel id="routes-outside-me" icon="loc" title={t('r_out_me_t')} body={t('r_out_me_b')}>
            <Button variant="sec" testid="routes-type-start" onClick={() => router.navigate('/search?field=from')}>{t('type_start')}</Button>
          </StatePanel>
        )}
        {phase === 'error' && (
          <StatePanel id="routes-error" icon="refresh" title={t('r_err_t')} body={t('r_err_b')}>
            {retryBtn}
            {otherPlace}
          </StatePanel>
        )}
        {phase === 'busy' && (
          <StatePanel id="routes-busy" icon="clock" title={t('busy_t')} body={t('busy_b')}>
            {retryBtn}
          </StatePanel>
        )}
        {phase === 'offline' && (
          <StatePanel id="routes-offline" icon="wifi-off" title={t('off_t')} body={t('r_off_b')}>
            {retryBtn}
          </StatePanel>
        )}
        {shown && (
          <>
            {/* M-7: no 看全程 row (G-all opens from the step number in guidance). After 走这条 on H3a the why is the
                alternative's own reason, never 你选的路. */}
            <WayCard
              lang={lang}
              card={shown.card}
              why={shown.chosen ? altWhy(shown.card as AltCard, lang) : rt(lang, m.best!.whyKey as RKey)}
              drop={shown.chosen ? null : dropSentence(m, lang)}
              dest={destName(plan.to, lang)}
            />
            <Button
              variant="hero"
              testid="go-this-way"
              icon="nav"
              ariaLabel={rt(lang, 'r_go_sr', { n: shown.card.minutes, t: hm(shown.card.arriveAt, lang) })}
              why={off ? t('need_net') : undefined}
              onClick={() => startRoute(services, shown.card.index, t('my_location'))}
            >
              {rt(lang, 'r_go')}
            </Button>
            {m.canSeeOthers && (
              <Button variant="sec" testid="routes-other" onClick={() => router.navigate(paths.otherWays())}>
                {rt(lang, 'r_other')}
              </Button>
            )}
            <div class="b-quiet" role="group">
              <Button
                variant="quiet"
                inline
                testid="routes-tell-family"
                icon="share"
                why={off ? t('need_net') : undefined}
                onClick={() => {
                  // 1.x AC 8 deviation kept: sharing needs a running trip, so this starts it and opens P1 on H5.
                  shareOnStart.value = true;
                  startRoute(services, shown.card.index, t('my_location'));
                }}
              >
                {rt(lang, 'r_tell')}
              </Button>
              <Button variant="quiet" inline testid="routes-map" icon="map" onClick={() => (store.setPlan({ selected: shown.card.index }), router.openSheet('map', { from: 'routes' }))}>
                {rt(lang, 'r_map')}
              </Button>
              <Button variant="quiet" inline testid="route-prefs" icon="sliders" onClick={() => router.openSheet('route-prefs')}>
                {rt(lang, 'r_prefs')}
              </Button>
              <Button
                variant="quiet"
                inline
                testid="add-stop"
                icon="plus"
                onClick={() => {
                  if (!plan.stops?.length && plan.to) store.setPlan({ stops: [plan.to], journey: undefined });
                  router.navigate('/journey');
                }}
              >
                {rt(lang, 'r_add')}
              </Button>
              <Button variant="quiet" inline testid="routes-swap" icon="route" onClick={swap}>
                {rt(lang, 'r_swap')}
              </Button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

/** The `.way` card (H3; compact on H3a). Duration + timeline read as one sentence (AC 33). */
function WayCard(p: { lang: UiLang; card: RouteCard; why?: string; label?: string; drop?: string | null; dest: string; testid?: string; children?: ComponentChildren; compact?: boolean }) {
  const { lang, card } = p;
  const legs = routeLegs(card.timeline, lang, p.dest);
  const dur = rt(lang, 'r_min', { n: card.minutes });
  const bus = card.firstBus;
  const it = useServices().store.plan.value.options[card.index]?.itinerary;
  const firstLeg = it?.legs.find((l) => l.mode === 'bus' && l.route);
  return (
    <section class={`way${p.compact ? ' b-compact' : ''}`} data-testid={p.testid ?? 'route-card'} role="group" aria-label={`${p.label ? `${p.label}，` : ''}${dur}。${timelineSentence(lang, legs)}`}>
      {p.label && <p class="b-label">{p.label}</p>}
      <p class="b-dur" data-testid="route-duration">
        <span class="nb">{dur}</span>
      </p>
      <p class="cap b-why" data-testid="route-why">
        <span class="nb">{rt(lang, 'r_about', { t: hm(card.arriveAt, lang) })}</span>
        {p.why && <span class="x-big"> · {p.why}</span>}
      </p>
      <RouteTimeline lang={lang} legs={legs} />
      {p.drop && (
        <p class="b-drop" data-testid="drop-note">
          <Icon name="train-off" />
          <span>{p.drop}</span>
        </p>
      )}
      {typeof card.fare === 'number' && card.fare > 0 && (
        /* Parity 16 (STYLE-GUIDE H3 §4): quiet fare caption when the itinerary has one; never invented; dropped at big-text. */
        <p class="cap x-big b-fare" data-testid="route-fare">
          {rt(lang, family.prefs.value.concession ? 'r_fare_conc' : 'r_fare', { f: fareText(card.fare).slice(1) })}
        </p>
      )}
      {!p.compact && bus && firstLeg && (
        <p class="cap x-big b-fact">
          {/* M-7: 下一班 [139]：4 分钟 · 实时 (badge, qualifier; icon gap s-2 via .arr-h3). */}
          <ArrivalLine
            stop={firstLeg.from.code}
            svc={bus}
            render={(state, n) => fillParts(rraw(lang, state === 'live' ? 'r_next' : 'r_next_est'), { svc: <BusNo n={bus} />, n: <span class="nb">{n}</span> })}
          />
        </p>
      )}
      {p.children}
    </section>
  );
}

const ALT_KEY: Record<AltCard['whyKey'], RKey> = {
  alt_faster: 'alt_faster',
  alt_fewer_transfers: 'alt_fewer_transfers',
  alt_less_walk: 'alt_less_walk',
  alt_no_changes: 'alt_no_changes',
  alt_other: 'alt_longer',
};

/** M-8: an H3a card label from the set only; with no comparative reason, the duration difference (多 6 分钟). */
export function altLabel(a: AltCard, bestMinutes: number | undefined, lang: UiLang): string {
  return rt(lang, ALT_KEY[a.whyKey], { n: Math.max(1, a.minutes - (bestMinutes ?? a.minutes)) });
}

/** M-7: H3's {why} after 走这条 on H3a is the alternative's own reason (最快的路 / 换车最少的路 / 走路最少的路). */
const ALT_WHY: Record<AltCard['whyKey'], RKey | null> = {
  alt_faster: 'why_fastest',
  alt_fewer_transfers: 'why_fewest_transfers',
  alt_no_changes: 'why_fewest_transfers',
  alt_less_walk: 'why_least_walk',
  alt_other: null,
};
export function altWhy(a: AltCard, lang: UiLang): string | undefined {
  const k = ALT_WHY[a.whyKey];
  return k ? rt(lang, k) : undefined;
}

/** H3a Other ways (看看别的路): ≤ 2 other options + the preference control + access line. */
export function OtherWays() {
  const { store, router } = useServices();
  const lang = store.settings.value.lang;
  const plan = store.plan.value;
  const prefs = family.prefs.value;
  const m = useModel();
  useEffect(() => {
    if (!plan.to || !plan.options.length) router.reset('/');
  }, []);
  useStateHook(`routes-other-${m.alternatives.length}`);
  const pick = (a: AltCard) => {
    picked.value = { at: plan.fetchedAt ?? 0, index: a.index };
    store.setPlan({ selected: a.index });
    log(`routes:other ${a.index}`);
    router.back();
  };
  return (
    <div class="b-scr" data-screen="H3a">
      <TopBar lang={lang} onBack={() => router.back()} onHelp={() => router.openSheet('help')} />
      <main class="scroll b-routes" data-testid="other-routes">
        <h1 class="b-title">{rt(lang, 'o_title')}</h1>
        {m.alternatives.length === 0 && <p class="b-lead">{rt(lang, 'o_none')}</p>}
        {m.alternatives.map((a, i) => {
          const label = altLabel(a, m.best?.minutes, lang);
          return (
            <WayCard key={a.index} lang={lang} card={a} label={label} dest={destName(plan.to, lang)} testid={`other-route-${i}`} compact>
              <p class="cap x-big">{rt(lang, 'o_walk_total', { n: a.walkMinutes })}</p>
              <Button variant="sec" testid={`other-go-${i}`} ariaLabel={rt(lang, 'o_go_sr', { why: label, n: a.minutes })} onClick={() => pick(a)}>
                {rt(lang, 'o_go')}
              </Button>
            </WayCard>
          );
        })}
        {/* M-8: one quiet 路线选项 button opens the H3b sheet (no inline option list). */}
        <Button variant="quiet" testid="route-prefs" icon="sliders" onClick={() => router.openSheet('route-prefs')}>
          {rt(lang, 'r_prefs')}
        </Button>
        <p class="cap b-access" data-testid="access-line">
          <Icon name={prefs.wheelchair ? 'wheelchair' : 'info'} />
          <span>{rt(lang, prefs.wheelchair ? 'acc_wc' : prefs.liftFriendly ? 'acc_lift' : 'acc_off')}</span>
        </p>
      </main>
    </div>
  );
}

const PREFS: RoutePreference[] = ['least_walk', 'fewest_transfers', 'fastest'];

/** H3b / H3a preference radios (same setting as S-route). A pick re-picks at once and is announced. */
function PrefRadios({ onPicked }: { onPicked?: () => void }) {
  const { store } = useServices();
  const lang = store.settings.value.lang;
  const cur = store.settings.value.preference;
  return (
    <div class="b-prefs">
      <h2 class="b-h2" id="b-pref-t">
        {rt(lang, 'p_title')}
      </h2>
      <div role="radiogroup" aria-labelledby="b-pref-t" class="b-radios">
        {PREFS.map((p) => {
          const label = rt(lang, `pref_${p}` as RKey);
          return (
            <button
              type="button"
              role="radio"
              aria-checked={cur === p}
              class={`b-radio${cur === p ? ' on' : ''}`}
              data-testid={`pref-${p}`}
              onClick={() => {
                if (cur !== p) store.updateSettings({ preference: p });
                announce(rt(lang, 'p_now', { label }));
                onPicked?.();
              }}
            >
              <span class="b-rmark" aria-hidden="true">
                {cur === p && <Icon name="check" />}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <p class="cap">{rt(lang, 'p_cap')}</p>
    </div>
  );
}

/** H3b Route options (sheet). */
export function RoutePrefsSheet() {
  const { store, router } = useServices();
  const lang = store.settings.value.lang;
  return (
    <Sheet id="route-prefs" title={rt(lang, 'r_prefs')}>
      <PrefRadios onPicked={() => router.closeSheet()} />
    </Sheet>
  );
}
