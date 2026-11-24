import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { angleDiff, compassHeading, createCompassFilter, norm360 } from '../src/platform/compass';
import { createWebPlatform } from '../src/platform/web';
import { bearingGate } from '../src/map/follow';

const near = (a: number | null, b: number, tol = 0.5) => {
  expect(a).not.toBeNull();
  expect(Math.abs(angleDiff(a!, b))).toBeLessThanOrEqual(tol);
};

describe('compass heading (1.2.1)', () => {
  it('flat phone: same as 360 − alpha', () => {
    for (const a of [0, 10, 90, 180, 270, 359]) near(compassHeading(a, 0, 0), norm360(360 - a));
  });

  it('tilted towards the user (beta 40–90°): heading is unchanged by the tilt', () => {
    for (const beta of [20, 40, 60, 75, 85, 89, 90]) near(compassHeading(30, beta, 0), 330);
  });

  it('upright with gamma (gimbal lock): the turn hidden in gamma counts — raw alpha would be 30° off', () => {
    near(compassHeading(10, 90, 30), 320);
    expect(Math.abs(angleDiff(norm360(360 - 10), 320))).toBeGreaterThan(25);
  });

  it('same physical orientation, different Euler triples near upright: same heading', () => {
    // A phone at beta ≈ 90 can be reported as (α, 90, γ) or (α + γ, 90, 0).
    near(compassHeading(0, 90, 45), compassHeading(45, 90, 0)!);
  });

  it('tipped forward past flat (top down): still the top of the screen', () => {
    near(compassHeading(30, -60, 0), 330);
  });

  it('screen rotated 90 / 270 / 180: heading of the screen top', () => {
    // Device top points west (alpha 90 → 270); turned left into landscape (angle 90), the screen top points north.
    near(compassHeading(90, 0, 0, 90), 0);
    near(compassHeading(0, 0, 0, 90), 90);
    near(compassHeading(0, 0, 0, 270), 270);
    near(compassHeading(0, 0, 0, 180), 180);
  });

  it('non-finite input → null', () => {
    expect(compassHeading(NaN, 0, 0)).toBeNull();
  });
});

describe('compass filter: circular low-pass, dead-band, rate cap', () => {
  it('wraps 359 → 1 through 0, never through 180', () => {
    const f = createCompassFilter({ maxHz: 1000 });
    expect(f.push(350, 0)).toBe(350);
    let out: number | null = null;
    for (let t = 10; t <= 1000; t += 10) {
      const h = f.push(10, t);
      if (h !== null) expect(Math.abs(angleDiff(h, 0))).toBeLessThanOrEqual(10.01);
      out = h ?? out;
    }
    near(out, 10, 3);
    // every published value stayed near north
    const g = createCompassFilter({ maxHz: 1000, deadbandDeg: 0 });
    g.push(359, 0);
    for (let t = 16; t < 500; t += 16) {
      const h = g.push(1, t);
      if (h !== null) expect(Math.abs(angleDiff(h, 0))).toBeLessThanOrEqual(1.01);
    }
  });

  it('time constant ≈ 200 ms: a 90° step is ~63 % done after 200 ms', () => {
    const f = createCompassFilter({ deadbandDeg: 0, maxHz: 1000 });
    f.push(0, 0);
    let out = 0;
    for (let t = 10; t <= 200; t += 10) out = f.push(90, t) ?? out;
    // vector average: the angle runs ahead of the linear 63 %
    expect(out).toBeGreaterThan(50);
    expect(out).toBeLessThan(80);
  });

  it('dead-band: hand jitter of ±2° publishes nothing', () => {
    const f = createCompassFilter();
    f.push(100, 0);
    let n = 0;
    for (let t = 16, i = 0; t < 3000; t += 16, i++) if (f.push(100 + (i % 2 ? 2 : -2), t) !== null) n++;
    expect(n).toBe(0);
  });

  it('rate cap: a fast turn publishes at most 15 times a second', () => {
    const f = createCompassFilter();
    let n = 0;
    for (let t = 0; t < 1000; t += 5) if (f.push((t / 1000) * 180, t) !== null) n++;
    expect(n).toBeLessThanOrEqual(15);
    expect(n).toBeGreaterThan(5);
  });
});

describe('web heading.watch', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const fire = (type: string, init: Record<string, unknown>) => {
    const e = new Event(type);
    Object.assign(e, init);
    window.dispatchEvent(e);
  };

  it('Android: absolute events are tilt-compensated and smoothed; relative ones ignored; silence → null', async () => {
    (window as unknown as { ondeviceorientationabsolute: null }).ondeviceorientationabsolute = null;
    const got: (number | null)[] = [];
    const stop = await createWebPlatform().heading.watch((d) => got.push(d));
    fire('deviceorientationabsolute', { absolute: true, alpha: 10, beta: 90, gamma: 30 });
    near(got.at(-1)!, 320);
    fire('deviceorientation', { absolute: false, alpha: 200, beta: 0, gamma: 0 });
    expect(got).toHaveLength(1);
    vi.advanceTimersByTime(2600);
    expect(got.at(-1)).toBeNull();
    stop();
    delete (window as unknown as { ondeviceorientationabsolute?: null }).ondeviceorientationabsolute;
  });

  it('iOS: webkitCompassHeading used; inaccurate (> 30°) readings ignored', async () => {
    const got: (number | null)[] = [];
    const stop = await createWebPlatform().heading.watch((d) => got.push(d));
    fire('deviceorientation', { webkitCompassHeading: 123, webkitCompassAccuracy: 10, alpha: 0, beta: 0, gamma: 0 });
    near(got.at(-1)!, 123);
    fire('deviceorientation', { webkitCompassHeading: 300, webkitCompassAccuracy: 45, alpha: 0, beta: 0, gamma: 0 });
    expect(got).toHaveLength(1);
    stop();
  });
});

describe('follow camera bearing gate', () => {
  it('turns only for ≥ 10°, at most every 400 ms', () => {
    expect(bearingGate(0, 5, 1000, 0)).toBe('no');
    expect(bearingGate(355, 3, 1000, 0)).toBe('no'); // 8° across north
    expect(bearingGate(0, 15, 1000, 0)).toBe('now');
    expect(bearingGate(0, 15, 1000, 800)).toBe('later');
    expect(bearingGate(90, null, 1000, 0)).toBe('now'); // unknown → north-up
  });
});
