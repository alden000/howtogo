/**
 * 2.0.6 mini map in the walk step card (Director 2026-12-01). Heading-up ("compass mode"): the map turns with the
 * smoothed compass (runtime.heading, 1.2.1 filter), changes under ~8° ignored, ~10 updates a second at most, no easing
 * with reduce motion / battery saver. Her dot is fixed in the lower third, pointing up; the current walk leg is drawn
 * to the step target with its marker; framed when the target is within ~300 m, else ~z17.25 with an edge arrow.
 * No compass: north-up with the heading cone (GPS course), as on 看地图.
 * Not interactive: a tap opens 看地图. The SR label is short and changes only with the direction bucket or the rounded
 * distance, at most every 5 s. Rendering pauses in Pocket mode, with a sheet open, with the tab hidden or the card off
 * screen. The slot takes only the room above Back/Next; under MINI_MIN_H it is hidden.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { effect } from '@preact/signals';
import { bearing, haversine, powerPolicy, type LatLng } from '@howtogo/shared';
import { useServices } from '../context';
import { isDark } from './MapPanel';
import { mapHeading } from '../views/guideModel';
import type { UiLang } from '../state/store';
import { gateBearing, labelKey, MINI_BEARING_MS, MINI_MAX_H, miniFrame, miniMapHeight, miniMapLabel, type MiniTarget } from './miniRules';
import type { MiniCtl, MiniView } from './miniMapCtl';

let ctlMod: typeof import('./miniMapCtl') | null = null;
/** Guidance left (arrival, trip ended): free the one MapLibre instance. */
export const releaseMiniMap = () => ctlMod?.releaseMiniMap();

export interface MiniMapProps {
  lang: UiLang;
  /** Walk leg to draw and its end (the step target). */
  geometry: LatLng[];
  target: LatLng;
  targetKind: MiniTarget;
  /** Pocket view or a sheet over guidance. */
  paused: boolean;
  onOpen: () => void;
}

const LABEL_MIN_MS = 5000;

export function MiniMap(p: MiniMapProps) {
  const { store, runtime } = useServices();
  const slot = useRef<HTMLButtonElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const dotEl = useRef<HTMLSpanElement>(null);
  const arrowEl = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);
  const ctl = useRef<MiniCtl | null>(null);
  const dark = isDark(store.settings.value.theme);
  const props = useRef(p);
  props.current = p;

  // ---- room: the slot gets what is left above the Back/Next row, max MINI_MAX_H, else hidden.
  const measure = () => {
    const el = slot.current;
    const sc = el?.closest<HTMLElement>('.b-gscroll');
    const card = el?.closest<HTMLElement>('.stepfull');
    // Director brief: 再说一遍 / 上一步 / 下一步 stay above the fold; 放口袋 and the 看地图 / 家人 row may scroll.
    const row = card?.querySelector<HTMLElement>('[data-testid=next]') ?? card?.querySelector<HTMLElement>('[data-testid=again]');
    if (!el || !sc || !row) return;
    // With the map the card uses the big-text sign (boarding bus only, no road line) and a tighter gap (.has-mm).
    card!.classList.add('has-mm');
    el.style.height = `${MINI_MAX_H}px`;
    el.style.display = '';
    const top = sc.getBoundingClientRect().top;
    const rowBottom = row.getBoundingClientRect().bottom - top + sc.scrollTop;
    const h = miniMapHeight(MINI_MAX_H, sc.clientHeight - rowBottom - 8);
    el.style.height = `${h}px`;
    if (h === 0) {
      el.style.display = 'none';
      card!.classList.remove('has-mm');
    }
    el.dataset.h = String(h);
    state.shown = h > 0;
    setShown(h > 0);
    if (h > 0) state.dirty = true;
  };
  useLayoutEffect(measure);
  useEffect(() => {
    const card = slot.current?.closest('.stepfull');
    return () => card?.classList.remove('has-mm');
  }, []);
  useEffect(() => {
    const el = slot.current;
    const sc = el?.closest('.b-gscroll');
    const card = el?.closest('.stepfull');
    if (!sc || !card || typeof ResizeObserver !== 'function') return;
    let last = '';
    const ro = new ResizeObserver(() => {
      const k = `${sc.clientWidth}x${sc.clientHeight}:${card.clientHeight}:${el!.dataset.h}`;
      if (k === last) return;
      last = k;
      measure();
      kick();
    });
    ro.observe(sc);
    ro.observe(card);
    return () => ro.disconnect();
  }, []);

  // ---- camera state (outside Preact: compass samples never re-render the card)
  const stateRef = useRef({ bearing: null as number | null, view: null as MiniView | null, lastAt: -Infinity, timer: 0 as unknown as ReturnType<typeof setTimeout> | 0, labelKey: '', labelAt: -Infinity, dirty: true, hidden: false, offscreen: false, shown: false });
  const state = stateRef.current;
  const pausedNow = () => props.current.paused || state.hidden || state.offscreen || !state.shown;

  /** Computes the view from her position, the compass and the target; applies it (throttled, gated). */
  const apply = (create: boolean) => {
    const el = slot.current;
    if (!el) return null;
    const g = store.trip.peek()?.guidance;
    const { geometry, target, targetKind, lang } = props.current;
    const pos: LatLng = g?.snapped ?? g?.fix ?? geometry[0] ?? target;
    const compass = runtime.heading.peek();
    const headingUp = compass != null;
    const gated = gateBearing(state.bearing, headingUp ? compass : 0);
    if (gated !== null) state.bearing = gated;
    const b = state.bearing ?? 0;
    const toT = bearing(pos, target);
    const dist = haversine(pos, target);
    const w = el.clientWidth || 300;
    const h = el.clientHeight || MINI_MAX_H;
    const fr = miniFrame({ w, h, distM: dist, screenAngle: toT - b, lat: pos.lat });
    const view: MiniView = { center: pos, zoom: fr.zoom, bearing: b, padTop: fr.padTop };
    // overlays: her dot (arrow up when heading-up; dot + cone by GPS course when north-up) and the edge arrow
    const cone = headingUp ? null : mapHeading(null, g?.fix, 'walk');
    el.dataset.mode = headingUp ? 'heading-up' : 'north-up';
    el.dataset.bearing = String(Math.round(b));
    el.dataset.zoom = fr.zoom.toFixed(2);
    if (dotEl.current) {
      dotEl.current.style.left = `${fr.dot.x}px`;
      dotEl.current.style.top = `${fr.dot.y}px`;
      dotEl.current.className = `mm-me${headingUp ? ' up' : cone != null ? ' cone' : ''}`;
      dotEl.current.style.setProperty('--cone', `${cone ?? 0}deg`);
    }
    if (arrowEl.current) {
      arrowEl.current.hidden = !fr.arrow;
      el.dataset.arrow = fr.arrow ? String(fr.arrow.angle) : '';
      if (fr.arrow) {
        arrowEl.current.style.left = `${fr.arrow.x}px`;
        arrowEl.current.style.top = `${fr.arrow.y}px`;
        const svg = arrowEl.current.firstElementChild as SVGElement | null;
        if (svg) svg.style.transform = `rotate(${fr.arrow.angle}deg)`;
      }
    }
    // SR label: only when the bucket / rounded distance changes, at most every 5 s
    const k = labelKey(dist, toT, headingUp ? b : null);
    const now = performance.now();
    if (k !== state.labelKey && (now - state.labelAt > LABEL_MIN_MS || !state.labelKey)) {
      state.labelKey = k;
      state.labelAt = now;
      el.setAttribute('aria-label', miniMapLabel(lang, targetKind, dist, toT, headingUp ? b : null));
    }
    if (create) return view;
    const c = ctl.current;
    const v0 = state.view;
    if (c && (!v0 || v0.bearing !== view.bearing || v0.zoom !== view.zoom || v0.padTop !== view.padTop || v0.center.lat !== pos.lat || v0.center.lng !== pos.lng)) {
      const reduced = document.documentElement.classList.contains('rm') || !powerPolicy(runtime.power.peek().saver).mapAnimations;
      // reduce motion: step-rotate (instant jumps of >= 8°); else a short linear ease
      c.setView(view, !reduced && !!v0);
      state.view = view;
    }
    return view;
  };

  /** Throttled update: at most one every MINI_BEARING_MS; nothing while paused (resumed → one update). */
  const kick = () => {
    if (pausedNow()) {
      state.dirty = true;
      return;
    }
    const now = performance.now();
    const wait = MINI_BEARING_MS - (now - state.lastAt);
    if (wait > 0) {
      if (!state.timer) state.timer = setTimeout(() => ((state.timer = 0), kick()), wait);
      return;
    }
    state.lastAt = now;
    state.dirty = false;
    apply(false);
  };

  // create (or re-attach) the one instance once the slot has room
  useEffect(() => {
    if (!shown || !host.current) return;
    let dead = false;
    const view = apply(true);
    if (!view) return;
    void import('./miniMapCtl')
      .then((m) => {
        ctlMod = m;
        return m.miniMap(host.current!, { dark, view });
      })
      .then((c) => {
        if (dead) return c.detach();
        ctl.current = c;
        state.view = null;
        c.setTheme(dark);
        c.setLeg({ geometry: props.current.geometry, target: props.current.target, kind: props.current.targetKind });
        kick();
      })
      .catch(() => {});
    return () => {
      dead = true;
      if (state.timer) clearTimeout(state.timer);
      state.timer = 0;
      ctl.current?.detach();
      ctl.current = null;
    };
  }, [shown]);

  useEffect(() => {
    ctl.current?.setLeg({ geometry: p.geometry, target: p.target, kind: p.targetKind });
    state.labelKey = '';
    kick();
  }, [p.geometry, p.target.lat, p.target.lng]);
  useEffect(() => ctl.current?.setTheme(dark), [dark]);
  useEffect(() => {
    if (!p.paused && state.dirty) kick();
  }, [p.paused]);

  // compass + position: straight to the controller (throttled), no Preact render
  useEffect(
    () =>
      effect(() => {
        void runtime.heading.value;
        void store.trip.value?.guidance.fix;
        kick();
      }),
    [],
  );

  // tab hidden / card off screen → paused
  useEffect(() => {
    const vis = () => {
      state.hidden = document.visibilityState === 'hidden';
      if (!state.hidden) kick();
    };
    document.addEventListener('visibilitychange', vis);
    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === 'function' && slot.current) {
      io = new IntersectionObserver((es) => {
        state.offscreen = !es.some((e) => e.isIntersecting);
        if (!state.offscreen) kick();
      });
      io.observe(slot.current);
    }
    return () => {
      document.removeEventListener('visibilitychange', vis);
      io?.disconnect();
    };
  }, []);

  return (
    <button type="button" ref={slot} class="minimap" data-testid="minimap" onClick={() => p.onOpen()}>
      <div ref={host} class="mm-host" aria-hidden="true" />
      <span ref={dotEl} class="mm-me" aria-hidden="true" />
      <span ref={arrowEl} class="mm-edge" aria-hidden="true" hidden>
        <svg viewBox="0 0 24 24">
          <path d="M12 3l7 12h-14z" />
        </svg>
      </span>
    </button>
  );
}
