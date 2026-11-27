// @vitest-environment jsdom
/** Shared sign card / timeline with the round B testids (folded into ui/ at integration), views/b20.tsx helpers and the tolerant bus-arrival read (api/client.ts). */
import { h, render, type VNode } from 'preact';
import { afterEach, describe, expect, it } from 'vitest';
import type { BusStopSign, StationSign } from '@howtogo/shared/signs';
import { routeLegs, signProps } from '../src/views/b20';
import { SignCard as BSign } from '../src/ui/signCard';
import { RouteTimeline as BTimeline } from '../src/ui/timeline';
import { normalizeArrival } from '../src/transit/m3';
import type { BusArrival } from '../src/api/types';

const roots: HTMLElement[] = [];
function mount(v: VNode<any>): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  render(v, el);
  roots.push(el);
  return el;
}
afterEach(() => roots.splice(0).forEach((r) => (render(null, r), r.remove())));

const pole = (o: Partial<BusStopSign> = {}): BusStopSign => ({ kind: 'bus_stop', role: 'board', name: 'Toa Payoh Int', nameSource: 'lta', code: '52009', road: 'Lor 6 Toa Payoh', services: ['8', '13', '26', '57', '88', '139', '142', '143', '157'], highlight: '139', ...o });

describe('BSign (testids, road, never invent)', () => {
  it('pole: name, code, ≤ 6 services with hers lit first, +N, road', () => {
    const el = mount(h(BSign, { kind: 'pole', lang: 'zh', sign: pole() }));
    const q = (id: string) => [...el.querySelectorAll(`[data-testid=${id}]`)];
    expect(q('sign-name')[0]!.textContent).toBe('Toa Payoh Int');
    expect(q('sign-code')[0]!.textContent).toBe('52009');
    expect(q('sign-service').map((e) => e.textContent)).toEqual(['139', '8', '13', '26', '57', '88']);
    expect(q('sign-service')[0]!.getAttribute('data-lit')).toBe('1');
    expect(q('sign-more')[0]!.textContent).toBe('+3 辆');
    expect(q('sign-road')[0]!.textContent).toBe('Lor 6 Toa Payoh');
    expect(el.querySelector('[data-testid=signcard]')!.getAttribute('role')).toBe('img');
  });
  it('pole without LTA data: only her bus, no +N, no road; no name → nothing', () => {
    const el = mount(h(BSign, { kind: 'pole', lang: 'zh', sign: pole({ services: undefined, road: undefined, nameSource: 'onemap' }) }));
    expect(el.querySelectorAll('[data-testid=sign-service]').length).toBe(1);
    expect(el.querySelector('[data-testid=sign-more]')).toBeNull();
    expect(el.querySelector('[data-testid=sign-road]')).toBeNull();
    expect(mount(h(BSign, { kind: 'pole', lang: 'zh', sign: pole({ name: ' ' }) })).innerHTML).toBe('');
  });
  it('station: platform card with line chips; an exit card only with exit data', () => {
    const st: StationSign = { kind: 'station', role: 'alight', en: 'Novena', zh: '诺维娜', codes: ['NS20'], code: 'NS20', lines: [{ code: 'NS', colorToken: 'line-ns' }], rideLine: { code: 'NS', colorToken: 'line-ns' } };
    expect(signProps('zh', st)!.kind).toBe('platform');
    expect(signProps('zh', { ...st, exit: { code: 'B', source: 'onemap' } })!.kind).toBe('exit');
    expect(signProps('zh', undefined)).toBeNull();
    const el = mount(h(BSign, signProps('zh', st)! as never));
    expect(el.querySelector('[data-testid=sign-line]')!.textContent).toContain('NS');
    expect(el.querySelector('[data-testid=sign-exit]')).toBeNull();
  });
});

describe('BTimeline', () => {
  it('draws each bus number once; long words are .x-big; SR gets one sentence', () => {
    const legs = routeLegs(
      [
        { kind: 'walk', minutes: 4, metres: 300, to: 'Toa Payoh Int', toDest: false },
        { kind: 'bus', minutes: 8, service: '139', stops: 4, to: 'TTSH' },
        { kind: 'walk', minutes: 1, metres: 60, to: 'TTSH', toDest: true },
        { kind: 'arrive', to: 'TTSH' },
      ],
      'zh',
      '陈笃生医院',
    );
    expect(legs).toHaveLength(3);
    const el = mount(h(BTimeline, { lang: 'zh', legs }));
    expect(el.querySelectorAll('.busno').length).toBe(1);
    expect(el.querySelector('.tl')!.textContent).toContain('号巴士');
    expect(el.querySelector('.x-big')!.textContent).toContain('号巴士');
    expect(el.querySelector('.sr')!.textContent!.replace(/ /g, ' ')).toMatch(/走 4 分钟.*坐 139 号巴士，4 站.*走 1 分钟到陈笃生医院/);
  });
});

describe('normalizeArrival', () => {
  it('keeps the Worker shape; reads a compact {mins, live} as one arrival', () => {
    const w = { stop: '52009', fetchedAt: '2026-11-18T02:15:00Z', services: [{ no: '139', operator: 'SBST', next: [{ etaMin: 4, monitored: true }] }] } as unknown as BusArrival;
    expect(normalizeArrival(w)).toEqual(w);
    const c = normalizeArrival({ services: [{ no: '139', next: { mins: 4, live: true } }] } as unknown as BusArrival);
    expect(c.services[0]!.next).toEqual([{ etaMin: 4, monitored: true }]);
    expect(typeof c.fetchedAt).toBe('string');
  });
});
