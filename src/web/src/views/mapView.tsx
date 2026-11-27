/**
 * M Map view (STYLE-GUIDE v2.0 M, M7 AC 39): full screen, on demand (sheet `map`, a history entry; Back or 关上地图
 * returns). From guidance: the follow-me map (GuideMap: heading-up with the 1.2.1 compass path, puck, route) with
 * the current instruction in a top band, the OneMap credit bottom-left and 跟着我 ⇄ 看全程 bottom-right. From H3: the
 * fitted north-up overview of the chosen route (MapPanel, 1.0.1 overview fit). Get-off alerts and arrival close it.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { buildSteps } from '@howtogo/shared';
import { useServices } from '../context';
import { GuideMap } from '../map/GuideMap';
import { MapPanel } from '../map/MapPanelView';
import { here } from '../state/location';
import { toLang } from '../state/store';
import { Icon } from '../ui/icons';
import { rt } from '../i18n/routes20';
import { stepGroup, followZoom, STALE_PUCK_MS } from './guideModel';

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
  return (
    <div class="b-map" data-testid="map-view" data-screen="M" role="dialog" aria-modal="true" aria-label={rt(lang, 'm_title')}>
      {data.from === 'guide' && store.trip.value ? <GuideMapView close={close} /> : <OverviewMap close={close} />}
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
  // The get-off alerts, arrival and off-route break through: the map closes.
  useEffect(() => {
    if (trip.alert || ui.phase !== 'guiding' || ui.reroute === 'searching') router.closeSheet();
  }, [!!trip.alert, ui.phase, ui.reroute]);
  const fix = g.fix;
  const pos = g.snapped ?? fix;
  const stale = !!fix && ui.gpsWeak && Date.now() - fix.t > STALE_PUCK_MS;
  const puck = pos ? { pos, acc: fix?.acc ?? 0, stale } : null;
  const following = ui.follow === 'follow';
  const [overviewN, setOverviewN] = useState(0);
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
          padding={{ top: 140, bottom: 96 }}
          zoom={followZoom(group)}
          paused={false}
          onGesture={() => runtime.mapGesture()}
        />
      </div>
      <div class="b-mapband">
        <p class="b-mapinstr kp" lang={trip.lang}>
          {step?.say ?? step?.text ?? ''}
        </p>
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

function OverviewMap({ close }: { close: ComponentChildren }) {
  const { store } = useServices();
  const lang = store.settings.value.lang;
  const plan = store.plan.value;
  const me = here.value;
  const option = plan.options[plan.selected];
  const steps = useMemo(
    () => (option ? buildSteps(option.itinerary, toLang(lang), plan.to?.name ? { destinationName: plan.to.name } : {}) : []),
    [option?.itinerary.id, lang],
  );
  return (
    <>
      <div class="b-mapcanvas b-overview">
        <MapPanel steps={steps} me={me ? { pos: me, ...(me.acc !== undefined ? { acc: me.acc } : {}) } : null} />
      </div>
      <div class="b-mapband">
        <p class="b-mapinstr kp">{rt(lang, 'r_title', { p: plan.to ? (lang === 'zh' && plan.to.zh ? plan.to.zh : plan.to.name) : '' })}</p>
        {close}
      </div>
    </>
  );
}
