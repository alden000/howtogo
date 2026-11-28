/**
 * Lazy map panel (moved out of MapPanel.tsx so main.tsx's `isDark` import no longer pulls the component into Home). Importing this component costs nothing: the map module and
 * MapLibre load only when it mounts. The map is aria-hidden; steps are the text alternative.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { LatLng, Step } from '@howtogo/shared';
import { useServices, useT } from '../context';
import type { MapController } from './map';
import { Icon } from '../ui/kit';
import { isDark } from './MapPanel';

export interface MapPanelProps {
  steps: Step[];
  /** Live puck (guide); omit for a static route overview. */
  puck?: { pos: LatLng; acc?: number; heading?: number | null } | null;
  /** Changes when the guidance step changes → follow-me resumes. */
  stepIndex?: number;
  /** Route overview: static my-location dot + accuracy circle and a recentre button (AC 39). */
  me?: { pos: LatLng; acc?: number } | null;
  /** Route overview: 56 px "Bigger map" toggle (AC 41). */
  toggle?: boolean;
  /** 2.0.1: more elements over the map (the M view's top band) that the overview fit keeps the route clear of. */
  overlays?: () => (Element | null)[];
}


export function MapPanel({ steps, puck, stepIndex, me, toggle, overlays }: MapPanelProps) {
  const { store } = useServices();
  const t = useT();
  const el = useRef<HTMLDivElement>(null);
  const attrib = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLElement>(null);
  const [big, setBig] = useState(false);
  const [ctl, setCtl] = useState<MapController | null>(null);
  const [failed, setFailed] = useState(false);
  const dark = isDark(store.settings.value.theme);

  useEffect(() => {
    let c: MapController | null = null;
    let dead = false;
    const reduced = document.documentElement.classList.contains('rm'); // OS setting or H13 override (main.tsx)
    // 2.0.2: created at its target camera (no zoom-12 start): the whole route; her dot (我在哪 without a trip); the
    // live puck at the follow zoom.
    const initial = puck ? { at: puck.pos, zoom: 17 } : steps.length > 0 ? { fit: steps } : me ? { at: me.pos, zoom: 16 } : undefined;
    import('./map')
      .then((m) => m.createMapController(el.current!, {
          dark,
          reducedMotion: reduced,
          attributionHost: attrib.current!,
          // Hotfix 1.0.1: the overview keeps the route clear of the attribution and the locate button.
          overlays: () => [attrib.current, ...(box.current ? [...box.current.querySelectorAll('.mapbtn')] : []), ...(overlays?.() ?? [])],
          ...(initial ? { initial } : {}),
        }),)
      .then((m) => {
        if (dead) return m.destroy();
        c = m;
        setCtl(m);
      })
      .catch(() => setFailed(true));
    return () => {
      dead = true;
      c?.destroy();
    };
  }, []);

  useEffect(() => {
    if (!ctl) return;
    ctl.setRoute(steps);
    if (!puck) ctl.fitRoute({ animate: false }); // on load and on every itinerary change: the whole trip, no camera move
  }, [ctl, steps]);
  useEffect(() => ctl?.setTheme(dark), [ctl, dark]);
  useEffect(() => {
    if (ctl && puck) ctl.setPuck(puck);
  }, [ctl, puck?.pos.lat, puck?.pos.lng, puck?.heading]);
  useEffect(() => {
    if (ctl && stepIndex !== undefined) ctl.stepChanged();
  }, [ctl, stepIndex]);
  useEffect(() => {
    if (!ctl || !me || puck) return;
    ctl.showMe(me);
    // 2.0.1: no route to fit (我在哪 without a trip) → the camera goes to her dot instead of staying on all of Singapore.
    if (steps.length === 0) ctl.centerOnMe();
  }, [ctl, me?.pos.lat, me?.pos.lng, me?.acc]);
  useEffect(() => ctl?.overlaysChanged(), [ctl, !!me]);
  useEffect(() => {
    if (!ctl) return;
    ctl.resize();
    if (!puck) ctl.fitRoute();
  }, [big]);

  return (
    <>
      <section ref={box} class={`mapbox${big ? ' big' : ''}`} data-testid="map-box">
        <div ref={el} data-testid="map" aria-hidden="true" style={{ position: 'absolute', inset: 0 }} />
        <div ref={attrib} class="attribhost" data-testid="map-credit" />
        {failed && <p class="t-caption" style={{ position: 'absolute', inset: 'auto var(--s-4) var(--s-4)' }}>{t('error_generic')}</p>}
        {ctl && puck && ctl.follow.value === 'free' && (
          <button type="button" class="iconbtn" style={{ position: 'absolute', top: 'var(--s-3)', right: 'var(--s-3)' }} data-testid="map-recentre" onClick={() => ctl.recentre()}>
            {t('recentre')}
          </button>
        )}
        {ctl && puck && (
          <button type="button" class="iconbtn" style={{ position: 'absolute', top: 'var(--s-3)', left: 'var(--s-3)' }} data-testid="map-overview" onClick={() => ctl.fitRoute()}>
            {t('overview')}
          </button>
        )}
        {ctl && me && !puck && (
          <button type="button" class="iconbtn sq mapbtn" data-testid="map-recentre" aria-label={t('recentre')} title={t('recentre')} onClick={() => ctl.centerOnMe()}>
            <Icon name="loc" />
          </button>
        )}
      </section>
      {toggle && (
        <div class="maptoggle">
          <button type="button" class="btn btn-secondary small" data-testid="toggle-map" aria-pressed={big} onClick={() => setBig((b) => !b)}>
            <Icon name="search" />
            {t(big ? 'map_smaller' : 'map_bigger')}
          </button>
        </div>
      )}
    </>
  );
}
