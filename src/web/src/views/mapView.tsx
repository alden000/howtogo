/**
 * M Map view (STYLE-GUIDE v2.0 M, M7 AC 39): full screen, on demand (sheet `map`, a history entry; Back or 关上地图
 * returns). From guidance: the follow-me map (GuideMap: north-up since 2.0.2, the 1.2.1 compass path drives the cone, puck, route) with
 * "去 {destination}" and the current instruction in a top band, the OneMap credit bottom-left and 跟着我 ⇄ 看全程
 * bottom-right. From H3 (and from 我在哪 during a trip): the fitted north-up overview of the route (MapPanel, 1.0.1
 * overview fit, the top band counted as an overlay so no part of the route hides under it). Get-off alerts and
 * arrival close it.
 * 2.0.1 (owner bug: the band read only "去", no route line or dot): the destination comes from the plan's place,
 * its last stop, or the active trip — never an empty "去"; 我在哪 without a trip shows "你在这里" and centres on
 * her dot; with neither a route nor a fix it is a plain map titled 地图.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { buildSteps, type Place } from '@howtogo/shared';
import { useServices } from '../context';
import { GuideMap } from '../map/GuideMap';
import { MapPanel } from '../map/MapPanelView';
import { here } from '../state/location';
import { toLang, type ActiveTrip, type Plan, type UiLang } from '../state/store';
import { Icon } from '../ui/icons';
import { rt } from '../i18n/routes20';
import { c20 } from '../i18n/other20';
import { stepGroup, followZoom, STALE_PUCK_MS } from './guideModel';

/** The place plate as the band writes it: the Chinese name in Chinese when we have one, else the English. */
const plateName = (p: Place | null | undefined, lang: UiLang) => (p ? (lang === 'zh' && p.zh ? p.zh : p.name) : '');
/** Where the active trip (its current segment) goes. */
export const tripDest = (trip: ActiveTrip) => trip.places[(trip.journey?.segment ?? 0) + 1] ?? trip.places[trip.places.length - 1];
/** Where the planned route goes: the destination, or the last stop of a multi-stop plan. */
export const planDest = (plan: Plan) => plan.to ?? plan.stops?.[plan.stops.length - 1] ?? null;

export function MapSheet() {
  const { router, store } = useServices();
  const data = (router.sheetData.value ?? {}) as { from?: 'guide' | 'routes' | 'where' };
  const lang = store.settings.value.lang;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && router.closeSheet();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const close = (
    <button type="button" class="bt sec inline b-mapclose" data-testid="map-close" onClick={() => router.closeSheet()}>
      <Icon name="close" />
      {rt(lang, 'm_close')}
    </button>
  );
  const trip = store.trip.value;
  return (
    <div class="b-map" data-testid="map-view" data-screen="M" role="dialog" aria-modal="true" aria-label={rt(lang, 'm_title')}>
      {data.from === 'guide' && trip ? <GuideMapView close={close} /> : <OverviewMap close={close} from={data.from} />}
    </div>
  );
}

function GuideMapView({ close }: { close: ComponentChildren }) {
  const { store, router, runtime } = useServices();
  const lang = store.settings.value.lang;
  const trip = store.trip.value!;
  const ui = runtime.ui.value;
  const g = trip.guidance;
  const step = g.steps[g.stepIndex];
  const group = stepGroup(step);
  const band = useRef<HTMLDivElement>(null);
  const [bandH, setBandH] = useState(140);
  // The get-off alerts, arrival and off-route break through: the map closes.
  useEffect(() => {
    if (trip.alert || ui.phase !== 'guiding' || ui.reroute === 'searching') router.closeSheet();
  }, [!!trip.alert, ui.phase, ui.reroute]);
  // The follow camera keeps the puck below the band (its height changes with the text size and the line count).
  useEffect(() => {
    const el = band.current;
    if (!el || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => setBandH(Math.round(el.getBoundingClientRect().bottom) + 24));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fix = g.fix;
  const pos = g.snapped ?? fix;
  const stale = !!fix && ui.gpsWeak && Date.now() - fix.t > STALE_PUCK_MS;
  const puck = pos ? { pos, acc: fix?.acc ?? 0, stale } : null;
  const following = ui.follow === 'follow';
  const [overviewN, setOverviewN] = useState(0);
  const dest = plateName(tripDest(trip), lang);
  return (
    <>
      <div class="b-mapcanvas" aria-hidden="true">
        <GuideMap
          steps={g.steps}
          puck={puck}
          course={fix}
          group={group}
          stepIndex={g.stepIndex}
          mode={ui.follow}
          overview={overviewN}
          padding={{ top: bandH, bottom: 96 }}
          zoom={followZoom(group)}
          paused={false}
          onGesture={() => runtime.mapGesture()}
        />
      </div>
      <div class="b-mapband" ref={band}>
        <div class="b-mapwhat">
          {dest && (
            <p class="b-mapdest kp" data-testid="map-dest">
              {rt(lang, 'r_title', { p: dest })}
            </p>
          )}
          <p class="b-mapinstr kp" lang={trip.lang}>
            {step?.say ?? step?.text ?? ''}
          </p>
        </div>
        {close}
      </div>
      <button
        type="button"
        class="bt sec inline b-mapfollow"
        data-testid="map-follow"
        onClick={() => {
          if (following) {
            runtime.overview();
            setOverviewN((n) => n + 1);
          } else runtime.recentre();
        }}
      >
        <Icon name={following ? 'route' : 'nav'} />
        {rt(lang, following ? 'm_whole' : 'm_follow')}
      </button>
    </>
  );
}

function OverviewMap({ close, from }: { close: ComponentChildren; from?: 'guide' | 'routes' | 'where' }) {
  const { store } = useServices();
  const lang = store.settings.value.lang;
  const plan = store.plan.value;
  const trip = store.trip.value;
  const option = plan.options[plan.selected];
  // H3 shows the chosen plan; anywhere else (我在哪, a guidance map restored without its data) the active trip wins.
  const useTrip = !!trip && (from !== 'routes' || !option);
  const planPlace = planDest(plan);
  const steps = useMemo(
    () =>
      useTrip
        ? trip!.guidance.steps
        : option
          ? buildSteps(option.itinerary, toLang(lang), planPlace?.name ? { destinationName: planPlace.name } : {})
          : [],
    [useTrip, useTrip ? trip!.guidance.steps : option?.itinerary.id, lang],
  );
  const dest = plateName(useTrip ? tripDest(trip!) : option ? planPlace : null, lang);
  const g = useTrip ? trip!.guidance : null;
  const fix = g ? (g.snapped ?? g.fix) : here.value;
  const acc = g ? g.fix?.acc : here.value?.acc;
  const me = fix ? { pos: { lat: fix.lat, lng: fix.lng }, ...(acc !== undefined ? { acc } : {}) } : null;
  const title = dest ? rt(lang, 'r_title', { p: dest }) : me ? c20(lang, 'w_title') : rt(lang, 'm_title');
  const band = useRef<HTMLDivElement>(null);
  return (
    <>
      <div class="b-mapcanvas b-overview">
        <MapPanel steps={steps} me={me} overlays={() => [band.current]} />
      </div>
      <div class="b-mapband" ref={band}>
        <p class="b-mapinstr kp" data-testid="map-dest">
          {title}
        </p>
        {close}
      </div>
    </>
  );
}
