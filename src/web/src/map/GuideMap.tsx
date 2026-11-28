/**
 * H5 follow-me map (STYLE-GUIDE §6c.0, AC 13–18). The runtime owns the follow mode
 * (`runtime.ui.follow`): a gesture calls `onGesture` (→ free), Follow / step change
 * re-engage it; nothing here is timer-based. The map stays aria-hidden: the step card
 * is the accessible source of truth.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { effect } from '@preact/signals';
import { powerPolicy, type LatLng, type Step } from '@howtogo/shared';
import { useServices } from '../context';
import { isDark } from './MapPanel';
import type { MapController, PuckInput } from './map';
import type { FollowMode } from './follow';
import { mapHeading, type StepGroup } from '../views/guideModel';

export interface GuideMapProps {
  steps: Step[];
  /** Position only; the heading comes from runtime.heading (compass) + `course`, see below. */
  puck: (Omit<PuckInput, 'heading'> & { pos: LatLng }) | null;
  /** GPS course over ground and speed (latest fix), for mapHeading. */
  course?: { heading?: number; speed?: number } | undefined;
  group: StepGroup;
  stepIndex: number;
  mode: FollowMode;
  /** Increments on each "See whole trip" tap. */
  overview: number;
  padding: { top: number; bottom: number };
  zoom: number;
  /** Pocket view: no camera work at all. */
  paused: boolean;
  onGesture: () => void;
}

export function GuideMap(p: GuideMapProps) {
  const { store, runtime } = useServices();
  const el = useRef<HTMLDivElement>(null);
  const attrib = useRef<HTMLDivElement>(null);
  const [ctl, setCtl] = useState<MapController | null>(null);
  const dark = isDark(store.settings.value.theme);
  const gesture = useRef(p.onGesture);
  gesture.current = p.onGesture;

  useEffect(() => {
    let c: MapController | null = null;
    let dead = false;
    const reduced = document.documentElement.classList.contains('rm');
    // 2.0.2: created at the follow camera (her dot, or the current step's start before a fix) so no coarse tiles show first.
    const at = p.puck?.pos ?? p.steps[p.stepIndex]?.start ?? p.steps[0]?.start;
    const initial = at ? { at, zoom: p.zoom, padding: p.padding } : undefined;
    import('./map')
      .then((m) =>
        m.createMapController(el.current!, {
          dark,
          reducedMotion: reduced,
          animations: () => powerPolicy(runtime.power.peek().saver).mapAnimations,
          attributionHost: attrib.current!,
          onGesture: () => gesture.current(),
          ...(initial ? { initial } : {}),
        }),
      )
      .then((m) => {
        if (dead) return m.destroy();
        c = m;
        setCtl(m);
      })
      .catch(() => {});
    return () => {
      dead = true;
      c?.destroy();
    };
  }, []);

  useEffect(() => ctl?.setRoute(p.steps), [ctl, p.steps]);
  useEffect(() => ctl?.setTheme(dark), [ctl, dark]);
  useEffect(() => {
    if (!ctl || p.paused) return;
    ctl.resize();
    ctl.setPadding(p.padding);
  }, [ctl, p.padding.top, p.padding.bottom, p.paused]);
  useEffect(() => {
    if (ctl && !p.paused) ctl.setFollowZoom(p.zoom);
  }, [ctl, p.zoom, p.paused]);
  // The cone's direction (AC 14): compass vs GPS course by step group and speed; none while the puck is stale.
  // 2.0.2: the map itself stays north-up.
  const headingIn = useRef({ course: p.course, group: p.group, stale: !!p.puck?.stale });
  headingIn.current = { course: p.course, group: p.group, stale: !!p.puck?.stale };
  const headingNow = (compass: number | null) => (headingIn.current.stale ? null : mapHeading(compass, headingIn.current.course, headingIn.current.group));
  useEffect(() => {
    if (ctl && p.puck && !p.paused) ctl.setPuck({ ...p.puck, heading: headingNow(runtime.heading.peek()) });
  }, [ctl, p.puck?.pos.lat, p.puck?.pos.lng, p.puck?.stale, p.puck?.acc, p.course?.heading, p.course?.speed, p.group, p.paused]);
  // 1.2.1: every smoothed compass sample goes straight to the map controller (cone only, the camera stays north-up);
  // the Guide view does not re-render for it.
  const pausedRef = useRef(p.paused);
  pausedRef.current = p.paused;
  useEffect(() => {
    if (!ctl) return;
    return effect(() => {
      const compass = runtime.heading.value;
      if (!pausedRef.current) ctl.setHeading(headingNow(compass));
    });
  }, [ctl]);
  useEffect(() => {
    if (!ctl || p.paused) return;
    if (p.mode === 'follow') ctl.setFollow('follow');
    else ctl.setFollow('free');
  }, [ctl, p.mode, p.stepIndex, p.paused]);
  useEffect(() => {
    if (ctl && p.overview > 0) ctl.fitRoute({ margin: 48 });
  }, [ctl, p.overview]);

  return (
    <>
      <div ref={el} class="mapcanvas" data-testid="map" aria-hidden="true" />
      <div ref={attrib} class="attribhost" data-testid="map-credit" />
    </>
  );
}
