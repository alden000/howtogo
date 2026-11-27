/** 2.0 view models: Route options (D2, AC 27–30), Guidance step card + sign cards (AC 34–44), My places (QA-78). */
import { describe, expect, it } from 'vitest';
import { buildSteps, type Itinerary } from '@howtogo/shared';
import { FIXTURES } from '@howtogo/shared/fixtures';
import { itinerary } from './helpers';
import { pickContextFrom, pickPrefsFrom, routesModel, timelineRows } from '../src/views/routesModel';
import { guidanceModel, stepKind } from '../src/views/guidanceModel';
import { clearRecentsModel, createLongPress, LONG_PRESS_MS, placeMenu } from '../src/views/placesModel';
import type { SavedPlaces } from '../src/state/store';

const all = (name: keyof typeof FIXTURES): Itinerary[] => [0, 1, 2].map((i) => { try { return itinerary(name, i); } catch { return null; } }).filter((x): x is Itinerary => !!x);
const TTSH = { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院' };
const STOPS = {
  asOf: '2026-11-27T19:20:00.000Z',
  stops: [
    { code: '52009', name: 'Toa Payoh Int', road: 'Lor 6 Toa Payoh', services: ['8', '139', '232', '13', '26', '31', '54', '73', '88', '105'] },
    { code: '50111', name: 'Tan Tock Seng Hosp', road: 'Jln Tan Tock Seng', services: ['21', '139'] },
  ],
};

describe('routesModel (D2, AC 27–30)', () => {
  it('one best route with a why key, a worded timeline and ≤ 2 alternatives', () => {
    const opts = all('toaPayohToTTSH');
    expect(opts.length).toBeGreaterThan(1);
    const m = routesModel(opts, TTSH, { preference: 'least_walk' });
    expect(m.status).toBe('ready');
    expect(m.best?.whyKey).toMatch(/^why_/);
    expect(m.alternatives.length).toBe(Math.min(2, opts.length - 1));
    expect(m.canSeeOthers).toBe(true);
    for (const a of m.alternatives) expect(a.whyKey).toMatch(/^alt_/);
    const rows = m.best!.timeline;
    expect(rows.at(-1)).toEqual({ kind: 'arrive', to: 'Tan Tock Seng Hospital', zh: '陈笃生医院' });
    // Never a bare number next to a bus number: a bus row always carries its stop count.
    for (const r of rows) if (r.kind === 'bus') expect(r.stops).toBeGreaterThan(0);
    expect(new Set([m.best!.index, ...m.alternatives.map((a) => a.index)]).size).toBe(1 + m.alternatives.length);
  });

  it('only one option → why_only, no "看看别的路"; none → status none', () => {
    const one = routesModel([itinerary('toaPayohToTTSH', 0)], TTSH);
    expect(one).toMatchObject({ status: 'ready', canSeeOthers: false, alternatives: [] });
    expect(one.best?.whyKey).toBe('why_only');
    expect(routesModel([], TTSH).status).toBe('none');
  });

  it('a disrupted line drops the option and says so (D2.6)', () => {
    const opts = all('toaPayohToTTSH');
    const rail = opts.find((it) => it.legs.some((l) => l.mode === 'mrt'));
    expect(rail).toBeDefined();
    if (!rail) return;
    const line = rail.legs.find((l) => l.mode === 'mrt')!.line!.code;
    const m = routesModel(opts, TTSH, {}, { disruptedLines: [line] });
    expect(m.best!.timeline.some((r) => r.kind === 'train' && r.line === line)).toBe(false);
    expect(m.dropped.some((d) => d.kind === 'disruption')).toBe(true);
  });

  it('prefs and context come from settings, M3 prefs, alerts and lifts', () => {
    expect(pickPrefsFrom({ preference: 'fastest' }, { wheelchair: true, liftFriendly: false })).toEqual({ preference: 'fastest', wheelchair: true, liftFriendly: false });
    expect(pickContextFrom({ status: 'normal', lines: [], messages: [] }, null)).toEqual({});
    expect(
      pickContextFrom(
        { status: 'disrupted', lines: [{ line: 'NSL', direction: '', stations: ['NS17'], freePublicBus: [], freeShuttle: [] }], messages: [] },
        { fetchedAt: '', lifts: [{ line: 'NS', station: 'NS17', stationName: 'Bishan', liftId: null, desc: '' }] },
      ),
    ).toEqual({ disruptedLines: ['NSL'], liftsOut: ['NS17'] });
  });

  it('timeline rows: walk / bus / train / arrive', () => {
    const rows = timelineRows(itinerary('toaPayohToTTSH', 0), { name: 'TTSH' });
    expect(rows[0]!.kind).toBe('walk');
    expect(rows.some((r) => r.kind === 'bus')).toBe(true);
    expect(rows.at(-1)).toEqual({ kind: 'arrive', to: 'TTSH' });
  });
});

describe('guidanceModel (AC 34–44)', () => {
  it('step kinds, "第 n 步，共 m 步", pole card from the stored stops (her bus first), dest plate on the last walk', () => {
    const it0 = itinerary('toaPayohToTTSH', 0);
    const steps = buildSteps(it0, 'zh-CN', { destinationName: TTSH.name });
    const kinds = steps.map((s) => stepKind(s, it0.legs));
    expect(kinds[0]).toBe('walk');
    expect(kinds).toContain('wait-bus');
    expect(kinds).toContain('ride-bus');
    expect(kinds.at(-1)).toBe('last-walk');
    const wait = kinds.indexOf('wait-bus');
    const g = guidanceModel({ itinerary: it0, steps, stepIndex: wait, signs: STOPS, destination: TTSH });
    expect(g.current).toMatchObject({ n: wait + 1, of: steps.length, kind: 'wait-bus', action: 'on_board', service: '139' });
    expect(g.current!.sign).toMatchObject({ kind: 'bus_stop', name: 'Toa Payoh Int', code: '52009' });
    expect(g.current!.services!.shown[0]).toBe('139');
    expect(g.current!.services!.shown.length).toBeLessThanOrEqual(6);
    expect(g.signsAsOf).toBe(STOPS.asOf);
    expect(g.steps.at(-1)!.destPlate).toEqual({ name: TTSH.name, zh: TTSH.zh });
    expect(g.steps[kinds.indexOf('ride-bus')]!.action).toBe('got_off');
  });

  it('offline / no LTA index: only her service, never "+N" (missing rules)', () => {
    const it0 = itinerary('toaPayohToTTSH', 0);
    const steps = buildSteps(it0, 'zh-CN');
    const wait = steps.findIndex((s) => s.kind === 'board_bus');
    const g = guidanceModel({ itinerary: it0, steps, stepIndex: wait, signs: null, destination: TTSH });
    expect(g.current!.services).toEqual({ shown: ['139'], more: 0, complete: false });
  });

  it('walk distance from the live guidance; heading only when the compass is reliable and she moves', () => {
    const it0 = itinerary('toaPayohToTTSH', 0);
    const steps = buildSteps(it0, 'zh-CN');
    const base = { itinerary: it0, steps, stepIndex: 0, destination: TTSH, distanceToNextActionM: 123 };
    const g = guidanceModel({ ...base, compassReliable: true, heading: 40 });
    expect(g.current!.metres).toBe(120);
    expect(g.current!.minutes).toBeGreaterThan(0);
    expect(g).toMatchObject({ showHeading: true, heading: 40 });
    expect(guidanceModel({ ...base, compassReliable: false, heading: 40 }).showHeading).toBe(false);
    expect(guidanceModel({ ...base, compassReliable: true, heading: 40, reduceMotion: true }).showHeading).toBe(false);
    expect(guidanceModel({ ...base, compassReliable: true, heading: null }).showHeading).toBe(false);
    const wait = steps.findIndex((s) => s.kind === 'board_bus');
    expect(guidanceModel({ ...base, stepIndex: wait, compassReliable: true, heading: 40 }).showHeading).toBe(false);
  });

  it('a train trip: wait-train / ride-train and the station sign', () => {
    const it1 = all('bishanToRafflesPlace').find((it) => it.legs.some((l) => l.mode === 'mrt'));
    expect(it1).toBeDefined();
    if (!it1) return;
    const steps = buildSteps(it1, 'zh-CN');
    const kinds = steps.map((s) => stepKind(s, it1.legs));
    expect(kinds).toContain('wait-train');
    expect(kinds).toContain('ride-train');
    const g = guidanceModel({ itinerary: it1, steps, stepIndex: kinds.indexOf('wait-train'), destination: { name: 'Raffles Place' } });
    expect(g.current!.sign?.kind).toBe('station');
    expect(g.current!.services).toBeUndefined();
  });
});

describe('My places UX (QA-78)', () => {
  const places: SavedPlaces = { home: { name: 'Blk 79 Toa Payoh Lor 4', lat: 1.33, lng: 103.85 }, others: [{ name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', label: '诊所', lat: 1.32, lng: 103.84 }] };
  it('place menu: 改名字 / 换地址 / 删掉 / 不用了, each going to the S-places sheets or H2 place mode', () => {
    const m = placeMenu(places, { kind: 'place', i: 0 })!;
    expect(m.title).toEqual({ label: '诊所', name: 'Tan Tock Seng Hospital', zh: '陈笃生医院' });
    expect(m.actions.map((a) => a.id)).toEqual(['rename', 'change', 'remove', 'cancel']);
    expect(m.actions[0]!.go).toEqual({ sheet: 'place-rename', data: { i: 0 } });
    expect(m.actions[1]!.go).toEqual({ path: '/search?mode=place&replace=0' });
    expect(m.actions[2]!.go).toEqual({ sheet: 'place-remove', data: { i: 0 } });
    expect(placeMenu(places, { kind: 'place', i: 3 })).toBeNull();
  });
  it('the 回家 row: 换地址 / 删掉家', () => {
    expect(placeMenu(places, { kind: 'home' })!.actions.map((a) => a.id)).toEqual(['change', 'remove_home', 'cancel']);
    expect(placeMenu({ others: [] }, { kind: 'home' })).toBeNull();
  });
  it('long-press: 500 ms opens the menu and swallows the tap; a short press is a tap; moving cancels', () => {
    let q: (() => void) | null = null;
    const timers = { set: (fn: () => void) => ((q = fn), 1), clear: () => void (q = null) };
    let opened = 0;
    const lp = createLongPress(() => opened++, timers);
    lp.down(0, 0);
    expect(lp.up()).toBe('tap');
    lp.down(0, 0);
    q!();
    expect(opened).toBe(1);
    expect(lp.up()).toBe('long');
    lp.down(0, 0);
    lp.move(30, 0);
    expect(q).toBeNull();
    expect(lp.up()).toBe('none');
    expect(LONG_PRESS_MS).toBe(500);
  });
  it('clear recents confirm keeps saved places (copy flag) and is disabled with nothing to clear', () => {
    expect(clearRecentsModel([])).toMatchObject({ disabled: true, keepsPlaces: true, bodyKey: 'clear_b', primary: 'keep' });
    expect(clearRecentsModel([{ to: places.home!, date: '2026-11-27' }]).disabled).toBe(false);
  });
});
