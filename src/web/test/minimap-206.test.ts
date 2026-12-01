/**
 * 2.0.6 mini map on walk steps: hide rules, slot height, bearing gate, framing (target framed within ~300 m, else
 * ~z17.25 with an edge arrow), relative-bearing SR text, and the walk-leg z19 offline pre-cache.
 */
import guideSrc from '../src/views/Guide.tsx?raw';
import ctlSrc from '../src/map/miniMapCtl.ts?raw';
import mainSrc from '../src/main.tsx?raw';
import { describe, expect, it } from 'vitest';
import {
  directionIndex,
  gateBearing,
  labelKey,
  MINI_DOT_Y,
  MINI_EDGE,
  MINI_MAX_H,
  MINI_MIN_H,
  MINI_MIN_ZOOM,
  MINI_ZOOM,
  miniFrame,
  miniMapAllowed,
  miniMapHeight,
  miniMapLabel,
  pxPerMetre,
  relativeBearing,
  roundMetres,
} from '../src/map/miniRules';
import { corridorTileZooms, densify, MINI_TILE_ZOOMS, styleForTheme, tripTiles } from '../src/map/onemap';
import { mapMaxZoom } from '../src/map/overview';
import { tileZoomFor } from '../src/map/tiles';

describe('hide rules', () => {
  it('walk and last-walk only', () => {
    expect(miniMapAllowed('walk', 'standard')).toBe(true);
    expect(miniMapAllowed('last-walk', 'standard')).toBe(true);
    for (const k of ['wait-bus', 'wait-train', 'ride-bus', 'ride-train', 'transfer', 'exit', 'get-off-next', 'get-off-now'] as const) expect(miniMapAllowed(k, 'standard'), k).toBe(false);
    expect(miniMapAllowed(undefined, 'standard')).toBe(false);
  });
  it('hidden at text size >= 175 % (the 200 % step); shown at 100/125/150 %', () => {
    expect(miniMapAllowed('walk', 'xxlarge')).toBe(false);
    for (const s of ['small', 'standard', 'large', 'xlarge'] as const) expect(miniMapAllowed('walk', s), s).toBe(true);
  });
  it('slot height: the room above the buttons, max MINI_MAX_H, hidden under MINI_MIN_H', () => {
    expect(miniMapHeight(MINI_MAX_H, 40)).toBe(MINI_MAX_H);
    expect(miniMapHeight(MINI_MAX_H, -20)).toBe(MINI_MAX_H - 20);
    expect(miniMapHeight(MINI_MAX_H, MINI_MIN_H - MINI_MAX_H)).toBe(MINI_MIN_H);
    expect(miniMapHeight(MINI_MAX_H, MINI_MIN_H - MINI_MAX_H - 1)).toBe(0);
    expect(MINI_MAX_H).toBeGreaterThanOrEqual(150);
    expect(MINI_MAX_H).toBeLessThanOrEqual(180);
  });
  it('Guide passes the text size and only walk kinds; a tap opens 看地图', () => {
    expect(guideSrc).toMatch(/miniMapAllowed\(cm\.kind, store\.settings\.value\.textSize\)/);
    expect(guideSrc).toMatch(/onOpen=\{\(\) => router\.openSheet\('map', \{ from: 'guide' \}\)\}/);
    expect(guideSrc).toMatch(/paused=\{ui\.pocket \|\| !!router\.sheet\.value\}/);
  });
});

describe('bearing gate (~8°)', () => {
  it('first value passes; small changes are ignored; wraps at 360', () => {
    expect(gateBearing(null, 10)).toBe(10);
    expect(gateBearing(10, 17)).toBeNull();
    expect(gateBearing(10, 18)).toBe(18);
    expect(gateBearing(356, 3)).toBeNull();
    expect(gateBearing(356, 5)).toBe(5);
    expect(gateBearing(0, -10)).toBe(350);
    expect(gateBearing(0, NaN)).toBeNull();
  });
});

describe('framing', () => {
  const base = { w: 328, h: 176, lat: 1.33 };
  it('her dot in the lower third; the camera centre is the dot', () => {
    const f = miniFrame({ ...base, distM: 1000, screenAngle: 0 });
    expect(f.dot).toEqual({ x: 164, y: Math.round(176 * MINI_DOT_Y) });
    expect(f.dot.y / base.h).toBeGreaterThan(2 / 3 - 0.01);
    expect((f.padTop + base.h) / 2).toBe(f.dot.y);
  });
  it('far target (> 300 m): ~z17.25 (under the 2.0.2 cap) and an edge arrow toward it', () => {
    expect(MINI_ZOOM).toBeLessThanOrEqual(mapMaxZoom());
    expect(MINI_ZOOM).toBeGreaterThanOrEqual(17);
    const ahead = miniFrame({ ...base, distM: 800, screenAngle: 0 });
    expect(ahead.zoom).toBe(MINI_ZOOM);
    expect(ahead.arrow).toMatchObject({ x: 164, y: MINI_EDGE, angle: 0 });
    const right = miniFrame({ ...base, distM: 800, screenAngle: 90 });
    expect(right.arrow).toMatchObject({ x: base.w - MINI_EDGE, angle: 90 });
    expect(right.arrow!.y).toBeCloseTo(right.dot.y, 5);
    const behind = miniFrame({ ...base, distM: 800, screenAngle: 180 });
    expect(behind.arrow!.y).toBeCloseTo(base.h - MINI_EDGE, 5);
  });
  it('near target (<= 300 m): framed inside the card, no arrow, never below z14 (z16 tiles)', () => {
    for (const a of [0, 30, 90, 135, 180, 270]) {
      for (const d of [20, 80, 150, 300]) {
        const f = miniFrame({ ...base, distM: d, screenAngle: a });
        expect(f.zoom).toBeGreaterThanOrEqual(MINI_MIN_ZOOM);
        expect(f.zoom).toBeLessThanOrEqual(MINI_ZOOM);
        expect(tileZoomFor(f.zoom)).toBeGreaterThanOrEqual(16);
        if (f.zoom > MINI_MIN_ZOOM) {
          expect(f.arrow, `${a}° ${d} m`).toBeNull();
          const r = (a * Math.PI) / 180;
          const px = d * pxPerMetre(f.zoom, base.lat);
          const x = f.dot.x + Math.sin(r) * px, y = f.dot.y - Math.cos(r) * px;
          expect(x).toBeGreaterThanOrEqual(MINI_EDGE - 0.5);
          expect(x).toBeLessThanOrEqual(base.w - MINI_EDGE + 0.5);
          expect(y).toBeGreaterThanOrEqual(MINI_EDGE - 0.5);
          expect(y).toBeLessThanOrEqual(base.h - MINI_EDGE + 0.5);
        }
      }
    }
  });
  it('a close target ahead stays at the walk zoom; zoom moves in 0.25 steps', () => {
    expect(miniFrame({ ...base, distM: 20, screenAngle: 0 }).zoom).toBe(MINI_ZOOM);
    const z = miniFrame({ ...base, distM: 250, screenAngle: 180 }).zoom;
    expect(z * 4).toBe(Math.round(z * 4));
    expect(z).toBeLessThan(MINI_ZOOM);
  });
});

/** typeset() keeps a number and its unit together with no-break spaces; compare as plain spaces. */
const plain = (s: string) => s.replace(/[   ]/g, ' ');

describe('relative-bearing text', () => {
  it('relativeBearing and the 8 buckets', () => {
    expect(relativeBearing(350, 20)).toBe(30);
    expect(relativeBearing(20, 350)).toBe(-30);
    expect([0, 22, 23, 60, 90, 135, 180, -135, -90, -60, -23].map(directionIndex)).toEqual([0, 0, 1, 1, 2, 3, 4, 5, 6, 7, 7]);
  });
  it('zh: 小地图：车站在你前面偏右 60 米', () => {
    expect(plain(miniMapLabel('zh', 'stop', 61, 100, 50))).toBe('小地图：车站在你前面偏右 60 米');
    expect(plain(miniMapLabel('zh', 'station', 140, 0, 0))).toBe('小地图：地铁站在你前面 140 米');
    expect(plain(miniMapLabel('zh', 'dest', 90, 180, 0))).toBe('小地图：目的地在你后面 90 米');
    expect(plain(miniMapLabel('zh', 'stop', 40, 270, 0))).toBe('小地图：车站在你左边 40 米');
    expect(plain(miniMapLabel('zh', 'stop', 8, 270, 0))).toBe('小地图：车站就在旁边');
  });
  it('en, and north-up (no compass) uses compass words', () => {
    expect(plain(miniMapLabel('en', 'stop', 61, 100, 50))).toBe('Small map: the bus stop is ahead, a little to the right, 60 m');
    expect(plain(miniMapLabel('en', 'dest', 420, 45, null))).toBe('Small map: the destination is to the north-east, 400 m');
    expect(plain(miniMapLabel('zh', 'stop', 61, 90, null))).toBe('小地图：车站在你东边 60 米');
  });
  it('label key changes only with the bucket or rounded distance (updates rarely)', () => {
    expect(labelKey(61, 100, 50)).toBe(labelKey(64, 104, 52));
    expect(labelKey(61, 100, 50)).not.toBe(labelKey(76, 100, 50));
    expect(labelKey(61, 100, 50)).not.toBe(labelKey(61, 100, 90));
    expect(roundMetres(3)).toBe(10);
    expect(roundMetres(333)).toBe(350);
  });
});

describe('one instance, created at its target camera, not interactive', () => {
  it('controller: singleton, constructed at the view, interactive false', () => {
    expect(ctlSrc).toMatch(/let instance: Promise<MiniCtl> \| null = null/);
    expect(ctlSrc).toMatch(/if \(instance\) return instance\.then/);
    expect(ctlSrc).toMatch(/interactive: false/);
    expect(ctlSrc).toMatch(/center: \[v\.center\.lng, v\.center\.lat\],\s*zoom: capZoom\(v\.zoom\),\s*bearing: v\.bearing/);
  });
  it('Guide releases it when guidance ends; the controller is a lazy import', () => {
    expect(guideSrc).toMatch(/useEffect\(\(\) => \(\) => releaseMiniMap\(\), \[\]\)/);
    expect(guideSrc).not.toMatch(/miniMapCtl/);
  });
});

describe('offline pre-cache: z19 along walk legs', () => {
  const walk = { mode: 'walk', geometry: [{ lat: 1.3321, lng: 103.8471 }, { lat: 1.3341, lng: 103.8491 }] };
  const bus = { mode: 'bus', geometry: [{ lat: 1.3341, lng: 103.8491 }, { lat: 1.3441, lng: 103.8591 }] };
  it('densify keeps points <= 40 m apart', () => {
    const d = densify(walk.geometry);
    expect(d.length).toBeGreaterThan(7);
    expect(d[0]).toEqual(walk.geometry[0]);
    expect(d[d.length - 1]).toEqual(walk.geometry[1]);
  });
  it('tripTiles = corridor z16–18 + z19 on walk legs only', () => {
    expect(MINI_TILE_ZOOMS).toEqual([19]);
    const urls = tripTiles([walk, bus], styleForTheme(false));
    const z = (u: string) => Number(/\/(\d+)\/\d+\/\d+\.png$/.exec(u)![1]);
    const levels = new Set(urls.map(z));
    expect([...levels].sort()).toEqual([...corridorTileZooms(), 19].sort());
    const z19 = urls.filter((u) => z(u) === 19);
    const onlyCorridor = tripTiles([bus], styleForTheme(false));
    expect(onlyCorridor.some((u) => z(u) === 19)).toBe(false);
    expect(z19.length).toBeGreaterThan(9);
    expect(mainSrc).toMatch(/tripTiles\(tr\.guidance\.steps/);
  });
});
