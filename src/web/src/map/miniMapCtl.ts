/**
 * 2.0.6 mini map controller (lazy chunk, loaded only on a walk step in guidance). ONE MapLibre instance for the whole
 * trip: its canvas node moves between step cards (attach/detach) instead of a new map per step. Not interactive.
 * Created at its target camera (2.0.2 rule: no zoom-12 start, so no coarse tiles first). Pausing = no camera or data
 * updates while paused; MapLibre draws nothing when nothing changes.
 */
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import type { LatLng } from '@howtogo/shared';
import { log } from '../log';
import { baseStyle, cssColor, loadMapLibre } from './map';
import { ONEMAP_BOUNDS, ONEMAP_TILE_URL, styleForTheme } from './onemap';
import { capZoom, MAP_MIN_ZOOM, mapMaxZoom } from './overview';
import type { MiniTarget } from './miniRules';

export interface MiniView {
  center: LatLng;
  zoom: number;
  bearing: number;
  padTop: number;
}

export interface MiniLeg {
  geometry: LatLng[];
  target: LatLng;
  kind: MiniTarget;
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export interface MiniCtl {
  map: MlMap;
  node: HTMLDivElement;
  attach(host: HTMLElement): void;
  detach(): void;
  setView(v: MiniView, animate: boolean): void;
  setLeg(leg: MiniLeg): void;
  setTheme(dark: boolean): void;
  destroy(): void;
}

let instance: Promise<MiniCtl> | null = null;
let created = 0;

/** The trip's mini map (created on first use, inside `host`, at `view`). */
export function miniMap(host: HTMLElement, o: { dark: boolean; view: MiniView }): Promise<MiniCtl> {
  if (instance) return instance.then((c) => (c.attach(host), c));
  instance = create(host, o).catch((e) => {
    instance = null;
    throw e;
  });
  return instance;
}

/** Trip over / guidance left: free the WebGL context. */
export function releaseMiniMap(): void {
  const p = instance;
  instance = null;
  void p?.then((c) => c.destroy()).catch(() => {});
}

async function create(host: HTMLElement, o: { dark: boolean; view: MiniView }): Promise<MiniCtl> {
  const ml = await loadMapLibre();
  const node = host.ownerDocument.createElement('div');
  node.className = 'mm-canvas';
  host.appendChild(node);
  const v = o.view;
  let dark = o.dark;
  const map: MlMap = new ml.Map({
    container: node,
    style: baseStyle(dark),
    center: [v.center.lng, v.center.lat],
    zoom: capZoom(v.zoom),
    bearing: v.bearing,
    pitch: 0,
    minZoom: MAP_MIN_ZOOM,
    maxZoom: mapMaxZoom(),
    maxBounds: [
      [ONEMAP_BOUNDS[0], ONEMAP_BOUNDS[1]],
      [ONEMAP_BOUNDS[2], ONEMAP_BOUNDS[3]],
    ],
    attributionControl: false,
    interactive: false,
    fadeDuration: 0,
  });
  // before the first frame: her dot (the camera centre) in the lower third
  map.jumpTo({ center: [v.center.lng, v.center.lat], zoom: capZoom(v.zoom), bearing: v.bearing, padding: { top: v.padTop, bottom: 0, left: 0, right: 0 } });
  map.getCanvas().setAttribute('tabindex', '-1');
  created++;
  log(`minimap:create n=${created}`);
  await new Promise<void>((r) => (map.loaded() ? r() : map.once('load', () => r())));
  let leg: MiniLeg | null = null;
  let views = 0;
  map.addSource('leg', { type: 'geojson', data: EMPTY });
  map.addSource('target', { type: 'geojson', data: EMPTY });
  const paintLeg = () => {
    if (!map.getLayer('leg-case')) {
      map.addLayer({ id: 'leg-case', type: 'line', source: 'leg', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cssColor(node, 'route-case'), 'line-width': 11 } });
      map.addLayer({ id: 'leg', type: 'line', source: 'leg', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': cssColor(node, 'route-walk'), 'line-width': 6 } });
      map.addLayer({ id: 'target', type: 'circle', source: 'target', paint: { 'circle-radius': 9, 'circle-color': ['get', 'fill'], 'circle-stroke-width': 3, 'circle-stroke-color': ['get', 'ring'] } });
    } else {
      map.setPaintProperty('leg-case', 'line-color', cssColor(node, 'route-case'));
      map.setPaintProperty('leg', 'line-color', cssColor(node, 'route-walk'));
    }
  };
  paintLeg();
  // e2e hook (no coordinates logged): camera and what is drawn.
  const hook = { map, leg: () => (leg ? leg.geometry.length : 0), target: () => (leg ? leg.kind : null), views: () => views, created: () => created };
  const ctl: MiniCtl = {
    map,
    node,
    attach(h) {
      if (node.parentElement !== h) h.appendChild(node);
      (h as unknown as { __howtogoMini?: unknown }).__howtogoMini = hook;
      map.resize();
    },
    detach() {
      map.stop();
      node.remove();
    },
    setView(nv, animate) {
      const cam = { center: [nv.center.lng, nv.center.lat] as [number, number], zoom: capZoom(nv.zoom), bearing: nv.bearing, padding: { top: nv.padTop, bottom: 0, left: 0, right: 0 } };
      views++;
      if (animate) map.easeTo({ ...cam, duration: 250, easing: (t) => t });
      else map.jumpTo(cam);
    },
    setLeg(l) {
      leg = l;
      const line: GeoJSON.FeatureCollection = l.geometry.length >= 2
        ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l.geometry.map((p) => [p.lng, p.lat]) } }] }
        : EMPTY;
      const k = l.kind === 'dest' ? 'dest' : 'stop';
      (map.getSource('leg') as GeoJSONSource).setData(line);
      (map.getSource('target') as GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: { fill: cssColor(node, `${k}-fill`), ring: cssColor(node, `${k}-ring`) }, geometry: { type: 'Point', coordinates: [l.target.lng, l.target.lat] } }],
      });
      log(`minimap:leg ${l.kind} pts=${l.geometry.length}`);
    },
    setTheme(d) {
      if (d === dark) return;
      dark = d;
      (map.getSource('onemap') as unknown as { setTiles?: (t: string[]) => void } | undefined)?.setTiles?.([ONEMAP_TILE_URL(styleForTheme(d))]);
      paintLeg();
      if (leg) ctl.setLeg(leg);
    },
    destroy() {
      map.remove();
      node.remove();
      log('minimap:destroy');
    },
  };
  ctl.attach(host);
  log('minimap:ready');
  return ctl;
}
