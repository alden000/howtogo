/** 2.0 engine (M7): sign cards (D1), pickRoute (D2), searchFlow (D3), bilingual plate (D4), QA-83. */
import { describe, expect, it } from 'vitest';
import { itinerary, itineraries } from './helpers';
import { FIXTURES } from './fixtures';
import { buildSteps } from '../src/steps';
import { normalizeOneMapPlan } from '../src/onemap';
import {
  busStopCodes,
  compareService,
  legSigns,
  nearestExit,
  poleServices,
  stepSigns,
  stopsTable,
  type BusStopSign,
  type Sign,
  type StationSign,
} from '../src/signs';
import { pickRoute, routeScore } from '../src/pickRoute';
import { initialSearchState, reduceSearch, roadFromAddress, searchView, type SearchEvent, type SearchResponse, type SearchState } from '../src/searchFlow';
import { plateFor, plateKey, withPlate } from '../src/plate';
import { isHeritageMarker, placeCategoryScore, rankPlaces } from '../src/placeRank';
import { stationByCode, stationForStop } from '../src/data/network';
import { STATIONS } from '../src/data/stations';
import type { Itinerary, Leg } from '../src/types';

// SYNTHETIC /api/stops answer for the fixture trips' stop codes (the Worker test has the LTA page fixtures).
const STOPS = stopsTable({
  asOf: '2026-11-27T19:20:00.000Z',
  stops: [
    { code: '52009', name: 'Toa Payoh Int', road: 'Lor 6 Toa Payoh', services: ['8', '139', '232', '13', '26', '31', '54', '73', '88', '105', '142', '145', '155', '157', '159', '231', '238', '410W'] },
    { code: '50111', name: 'Tan Tock Seng Hosp', road: 'Jln Tan Tock Seng', services: ['21', '139'] },
  ],
});

const withLeg = (it: Itinerary, i: number, patch: (l: Leg) => Leg): Itinerary => ({ ...it, legs: it.legs.map((l, j) => (j === i ? patch(l) : l)) });

/** Toa Payoh → Novena with the walk out starting at Exit A (OneMap starts the walk where the path leaves the station). */
const novenaExitA = (): Itinerary => withLeg(itinerary('toaPayohToTTSH', 1), 2, (l) => ({ ...l, geometry: [{ lat: 1.32112, lng: 103.84442 }, ...l.geometry] }));

describe('D1 sign cards', () => {
  it('AC 36: bus pole from LTA: pole name, code, road, all services sorted, her bus lit; ≤ 6 then +N', () => {
    const it0 = itinerary('toaPayohToTTSH', 0);
    expect(busStopCodes(it0)).toEqual(['52009', '50111']);
    const board = legSigns(it0, STOPS)[1]!.board as BusStopSign;
    expect(board).toMatchObject({ kind: 'bus_stop', role: 'board', code: '52009', name: 'Toa Payoh Int', nameSource: 'lta', road: 'Lor 6 Toa Payoh', highlight: '139' });
    expect(board.services!.slice(0, 4)).toEqual(['8', '13', '26', '31']);
    expect(board.services!.at(-1)).toBe('410W');
    expect(poleServices(board)).toEqual({ shown: ['139', '8', '13', '26', '31', '54'], more: 12, complete: true });
    const alight = legSigns(it0, STOPS)[1]!.alight as BusStopSign;
    expect(poleServices(alight)).toEqual({ shown: ['139', '21'], more: 0, complete: true });
  });

  it('AC 36: no BusRoutes data → OneMap name, code, only her service, no "+N"', () => {
    const s = legSigns(itinerary('toaPayohToTTSH', 0))[1]!.board as BusStopSign;
    expect(s).toMatchObject({ code: '52009', nameSource: 'onemap', highlight: '139' });
    expect(s).not.toHaveProperty('services');
    expect(s).not.toHaveProperty('road');
    expect(poleServices(s)).toEqual({ shown: ['139'], more: 0, complete: false });
  });

  it('AC 36: no code from OneMap → no code box; both names empty → no pole card', () => {
    const base = itinerary('toaPayohToTTSH', 0);
    const noCode = withLeg(base, 1, (l) => ({ ...l, from: { ...l.from, code: undefined } }));
    expect(legSigns(noCode, STOPS)[1]!.board).not.toHaveProperty('code');
    const blank = withLeg(base, 1, (l) => ({ ...l, from: { ...l.from, code: undefined, name: '', displayName: '' } }));
    expect(legSigns(blank)[1]!.board).toBeUndefined();
  });

  it('AC 37: station card: zh + en, codes, line chips, ridden line', () => {
    const s = legSigns(itinerary('bishanToRafflesPlace', 0))[1]!;
    expect(s.board).toMatchObject({ kind: 'station', en: 'Bishan', zh: '碧山', codes: ['NS17', 'CC15'], code: 'NS17', rideLine: { code: 'NS', colorToken: 'line-ns' } });
    expect((s.board as StationSign).lines.map((l) => l.code)).toEqual(['NS', 'CC']);
    expect(s.board).not.toHaveProperty('exit'); // exits only on the walk out
  });

  it('AC 37: inferred exit (Novena A, ≤ 60 m with a ≥ 30 m margin)', () => {
    const s = legSigns(novenaExitA())[1]!.alight as StationSign;
    expect(s).toMatchObject({ en: 'Novena', zh: '诺维娜', exit: { code: 'A', source: 'nearest' } });
    // The synthetic fixture's walk starts at the station centroid, ~115 m from Exit A → no exit.
    expect(legSigns(itinerary('toaPayohToTTSH', 1))[1]!.alight).not.toHaveProperty('exit');
  });

  it('AC 37: named exit wins; a name not in the LTA exit list is ignored', () => {
    const base = novenaExitA();
    const named = (exit: string) => legSigns(withLeg(base, 1, (l) => ({ ...l, to: { ...l.to, exit } })))[1]!.alight as StationSign;
    expect(named('B').exit).toEqual({ code: 'B', source: 'onemap' });
    expect(named('Z').exit).toEqual({ code: 'A', source: 'nearest' });
  });

  it('AC 37: ambiguous (two exits within 30 m) → none; too far → none; wikipedia-sourced station → none', () => {
    // Raffles Place: the walk starts at the station point, with exits A, C, D all within ~20 m of each other.
    const rp = legSigns(itinerary('bishanToRafflesPlace', 0))[1]!.alight as StationSign;
    expect(rp.en).toBe('Raffles Place');
    expect(rp.exit).toBeUndefined();
    const nov = stationByCode('NS20')!;
    expect(nearestExit(nov, { lat: 1.32112, lng: 103.84442 })).toBe('A');
    expect(nearestExit(nov, { lat: 1.3205, lng: 103.84386 })).toBeUndefined(); // centroid: A ~ 85 m away
    expect(nearestExit(nov, { lat: 1.33, lng: 103.86 })).toBeUndefined();
    const wiki = stationByCode('CC18')!;
    expect(wiki.coordSource).toBe('wikipedia');
    expect(nearestExit(wiki, { lat: wiki.lat, lng: wiki.lng })).toBeUndefined();
  });

  it('station not in the table: English from OneMap, no zh, no exit guess', () => {
    const base = itinerary('toaPayohToTTSH', 1);
    const odd = withLeg(base, 1, (l) => ({ ...l, to: { ...l.to, code: undefined, id: undefined, name: 'MYSTERY STN', displayName: 'Mystery Stn' } }));
    const s = legSigns(odd)[1]!.alight as StationSign;
    expect(s).toMatchObject({ en: 'Mystery Stn', codes: [] });
    expect(s).not.toHaveProperty('zh');
    expect(s).not.toHaveProperty('exit');
  });

  it('stepSigns: walk-to → pole, wait → pole, ride → get-off pole, last walk after a train → exit card', () => {
    const it0 = itinerary('toaPayohToTTSH', 0);
    const steps = buildSteps(it0, 'zh-CN');
    const map = stepSigns(steps, it0, STOPS);
    const byKind = Object.fromEntries(steps.map((s) => [s.kind, map[s.id]]));
    expect(byKind.walk_to_stop).toMatchObject({ role: 'board', code: '52009' });
    expect(byKind.board_bus).toMatchObject({ role: 'board', code: '52009' });
    expect(byKind.ride_bus).toMatchObject({ role: 'alight', code: '50111' });
    expect(byKind.walk_to_destination).toBeUndefined();
    const it1 = novenaExitA();
    const steps1 = buildSteps(it1, 'zh-CN');
    const last = steps1.at(-1)!;
    expect(last.kind).toBe('walk_to_destination');
    expect(stepSigns(steps1, it1)[last.id]).toMatchObject({ kind: 'station', en: 'Novena', exit: { code: 'A' } });
  });

  it('services sort numerically; stopsTable ignores bad codes', () => {
    expect(['410W', '13', '8', 'NR1', '162', '410'].sort(compareService)).toEqual(['8', '13', '162', '410', '410W', 'NR1']);
    expect(Object.keys(stopsTable([{ code: '1234', name: 'x' }, { code: '12345', name: 'y' }]))).toEqual(['12345']);
    expect(stopsTable(null)).toEqual({});
  });

  it('AC 38: never invent — every code, service, exit and zh on a card exists in its source', () => {
    const lta = STOPS;
    let cards = 0;
    for (const name of Object.keys(FIXTURES) as (keyof typeof FIXTURES)[]) {
      const plan = normalizeOneMapPlan(FIXTURES[name]);
      if (!plan.ok) throw new Error(name);
      for (const it of plan.itineraries)
        for (const table of [undefined, lta]) {
          legSigns(it, table).forEach((ls, i) => {
            const leg = it.legs[i]!;
            for (const [role, sign] of Object.entries(ls) as [string, Sign][]) {
              cards++;
              const stop = role === 'board' ? leg.from : leg.to;
              if (sign.kind === 'bus_stop') {
                if (sign.code) expect(sign.code).toBe(stop.code);
                const info = sign.code ? table?.[sign.code] : undefined;
                expect([info?.name, stop.displayName, stop.name]).toContain(sign.name);
                if (sign.road) expect(sign.road).toBe(info?.road);
                for (const svc of sign.services ?? []) expect(info?.services).toContain(svc);
                if (sign.highlight) expect(sign.highlight).toBe(leg.route);
                for (const svc of poleServices(sign).shown) expect([leg.route, ...(info?.services ?? [])]).toContain(svc);
              } else {
                const st = stationForStop(stop);
                if (sign.zh) expect(sign.zh).toBe(st?.zh);
                for (const c of sign.codes) expect(st ? st.codes : [stop.code?.toUpperCase()]).toContain(c);
                if (sign.exit?.source === 'nearest') expect(st!.exits.map((e) => e.code)).toContain(sign.exit.code);
                if (sign.exit?.source === 'onemap') expect([stop.exit, it.legs[i + 1]?.from.exit, ...(st?.exits.map((e) => e.code) ?? [])]).toContain(sign.exit.code);
              }
            }
          });
        }
    }
    expect(cards).toBeGreaterThan(10);
    // Every station zh used by cards comes from the table: spot-check the table has no empty names on open stations.
    expect(STATIONS.filter((s) => !s.opens && !s.zh)).toEqual([]);
  });
});

// ------------------------------------------------------------------ D2 pickRoute
function mk(id: string, o: { min: number; walk: number; changes: number; walks?: number[]; rail?: string[]; end?: number }): Itinerary {
  const legs: Leg[] = [];
  const stop = (code: string) => ({ name: code, displayName: code, code, lat: 1.3, lng: 103.8 });
  const base = { startTime: 0, endTime: 0, durationS: 0, distanceM: 0, geometry: [{ lat: 1.3, lng: 103.8 }], intermediateStops: [], turns: [] };
  for (const w of o.walks ?? [o.walk]) legs.push({ ...base, mode: 'walk', from: stop('a'), to: stop('b'), distanceM: w });
  for (let i = 0; i <= o.changes; i++) {
    const r = o.rail?.[i];
    if (r) {
      const [a, b] = r.split('>') as [string, string];
      legs.push({ ...base, mode: 'mrt', from: stop(a), to: stop(b), route: a.slice(0, 2), line: { code: a.slice(0, 2), kind: 'mrt', name: { 'zh-CN': '', 'en-SG': '' }, colorToken: `line-${a.slice(0, 2).toLowerCase()}` } });
    } else legs.push({ ...base, mode: 'bus', from: stop(`${id}${i}`), to: stop(`${id}${i}x`), route: `${id}${i}` });
  }
  return { id, startTime: 0, endTime: o.end ?? o.min * 60_000, durationS: o.min * 60, walkTimeS: 0, transitTimeS: 0, waitingTimeS: 0, walkDistanceM: o.walk, transfers: o.changes, legs };
}

describe('D2 pickRoute', () => {
  const fast = mk('f', { min: 25, walk: 700, changes: 1 });
  const easy = mk('e', { min: 32, walk: 150, changes: 0 });
  const mid = mk('m', { min: 28, walk: 400, changes: 1 });

  it('AC 27: least walking (default) with reason keys and deltas for the others', () => {
    const r = pickRoute([fast, easy, mid]);
    expect(r.best).toMatchObject({ index: 1, why: 'least_walk' });
    expect(r.alternatives.map((a) => [a.itinerary.id, a.why])).toEqual([['m', 'faster'], ['f', 'faster']]);
    expect(r.alternatives[0]!.delta).toEqual({ minutes: -4, walkM: 250, changes: 1 });
    expect(r.dropped).toEqual([]);
  });

  it('AC 27: fastest and fewest-changes preferences; only option', () => {
    const slow = mk('e', { min: 45, walk: 150, changes: 0 });
    const f = pickRoute([slow, fast], { preference: 'fastest' });
    expect(f.best).toMatchObject({ itinerary: { id: 'f' }, why: 'fastest' });
    expect(f.alternatives.find((a) => a.itinerary.id === 'e')!.why).toBe('fewer_transfers');
    expect(pickRoute([fast, easy], { preference: 'fewest_transfers' }).best!.why).toBe('fewest_transfers');
    expect(pickRoute([fast]).best!.why).toBe('only');
    expect(pickRoute([])).toEqual({ alternatives: [], dropped: [] });
  });

  it('AC 27: disruption drop (alert names → line codes), with the reason', () => {
    const ns = mk('n', { min: 20, walk: 100, changes: 0, rail: ['NS17>NS19'] });
    const r = pickRoute([ns, mid], {}, { disruptedLines: ['NSL'] });
    expect(r.best!.itinerary.id).toBe('m');
    expect(r.best!.why).toBe('only');
    expect(r.dropped).toMatchObject([{ index: 0, reasons: [{ kind: 'disruption', lines: ['NS'] }] }]);
  });

  it('AC 27: only option kept even if disrupted (say it in one sentence)', () => {
    const ns = mk('n', { min: 20, walk: 100, changes: 0, rail: ['NS17>NS19'] });
    const r = pickRoute([ns], {}, { disruptedLines: ['NSL'] });
    expect(r.best).toMatchObject({ itinerary: { id: 'n' }, kept: [{ kind: 'disruption', lines: ['NS'] }] });
    expect(r.dropped).toEqual([]);
  });

  it('AC 27: lift maintenance drops an option only with wheelchair / lift-friendly on', () => {
    const viaBishan = mk('b', { min: 24, walk: 200, changes: 0, rail: ['NS17>NS19'] });
    const viaBus = mk('u', { min: 30, walk: 250, changes: 0 });
    expect(pickRoute([viaBishan, viaBus], {}, { liftsOut: ['CC15'] }).best!.itinerary.id).toBe('b');
    const r = pickRoute([viaBishan, viaBus], { liftFriendly: true }, { liftsOut: ['CC15'] });
    expect(r.best!.itinerary.id).toBe('u');
    expect(r.dropped[0]!.reasons).toEqual([{ kind: 'lift', stations: ['CC15'] }]);
    expect(pickRoute([viaBishan, viaBus], { wheelchair: true }, { liftsOut: ['NS17'] }).best!.itinerary.id).toBe('u');
  });

  it('AC 27: wheelchair adds 10 min per long walk leg and per transfer', () => {
    const it = mk('w', { min: 30, walk: 900, changes: 1, walks: [500, 400] });
    expect(routeScore(it, { wheelchair: true }) - routeScore(it)).toBe(20);
  });

  it('AC 27: tie-break within 2 min → fewer transfers → less walking → earlier arrival → OneMap order', () => {
    const a = mk('a', { min: 30, walk: 300, changes: 1 });
    const b = mk('b', { min: 30, walk: 300, changes: 0 });
    expect(routeScore(b) - routeScore(a)).toBeLessThan(0); // b is better anyway; check a closer pair
    const c = mk('c', { min: 31, walk: 300, changes: 0 }); // +1 min, fewer changes than a
    const near = pickRoute([a, c], { preference: 'fastest' });
    expect(Math.abs(routeScore(a, { preference: 'fastest' }) - routeScore(c, { preference: 'fastest' }))).toBeLessThanOrEqual(2);
    expect(near.best!.itinerary.id).toBe('c');
    const d = mk('d', { min: 30, walk: 300, changes: 0, end: 2_000_000 });
    const e = mk('e', { min: 30, walk: 300, changes: 0, end: 1_000_000 });
    expect(pickRoute([d, e]).best!.itinerary.id).toBe('e');
    const x = mk('x', { min: 30, walk: 300, changes: 0 });
    expect(pickRoute([x, { ...x, id: 'y' }]).best!.itinerary.id).toBe('x');
    expect(pickRoute([fast, easy, mid])).toEqual(pickRoute([fast, easy, mid]));
  });

  it('fixture itineraries: one pick plus one alternative', () => {
    const r = pickRoute(itineraries('toaPayohToTTSH'));
    expect(r.best!.summary.minutes).toBeGreaterThan(0);
    expect(r.alternatives).toHaveLength(1);
  });
});

// ------------------------------------------------------------ D3 searchFlow
const R = (name: string, extra: Partial<{ zh: string; via: 'fuzzy' | 'direct'; address: string }> = {}) => ({ name, lat: 1.3, lng: 103.8, postal: '308433', ...extra });
const run = (events: SearchEvent[], s: SearchState = initialSearchState()) => events.reduce(reduceSearch, s);
const answer = (s: SearchState, body: SearchResponse, step?: 1 | 2) => reduceSearch(s, { type: 'response', seq: s.seq, body, ...(step ? { step } : {}) });
const five: SearchResponse = {
  results: [R('Tan Tock Seng Hospital', { zh: '陈笃生医院', address: '11 Jalan Tan Tock Seng Singapore 308433' }), R('TTSH Clinic'), R('Novena MRT Station', { zh: '诺维娜' }), R('Novena Square'), R('Novena Church')],
  didYouMean: false,
};

describe('D3 searchFlow', () => {
  it('AC 16: listening, voice error (no speech) and denied → typing with the mic off', () => {
    let s = run([{ type: 'listen' }]);
    expect(searchView(s).prompt).toBe('listening');
    expect(searchView(reduceSearch(s, { type: 'voice_error', kind: 'no_speech' }))).toMatchObject({ prompt: 'voice_error', voiceError: 'no_speech', micAvailable: true });
    s = reduceSearch(s, { type: 'voice_error', kind: 'denied' });
    expect(searchView(s)).toMatchObject({ prompt: 'typing', mode: 'typed', micAvailable: false });
    expect(reduceSearch(s, { type: 'listen' }).phase).toBe('typing');
  });

  it('AC 17: voice confirm: heard text, one candidate, plate fields, "还有 N 个"', () => {
    let s = run([{ type: 'listen' }, { type: 'heard', text: '陈笃生' }]);
    expect(searchView(s).prompt).toBe('searching');
    s = answer(s, five);
    const v = searchView(s);
    expect(v).toMatchObject({ prompt: 'is_this_it', layout: 'confirm', heard: '陈笃生', position: 1, total: 5, others: 4, canBack: false });
    expect(v.candidate).toEqual({ index: 0, zh: '陈笃生医院', en: 'Tan Tock Seng Hospital', road: 'Jalan Tan Tock Seng', postal: '308433', lat: 1.3, lng: 103.8 });
  });

  it('AC 18: after the 3rd "不是" the list of all (≤ 10) with 说别的 / 打字; back stays inside confirm', () => {
    let s = answer(run([{ type: 'heard', text: 'novena' }]), five);
    s = run([{ type: 'no' }, { type: 'no' }], s);
    expect(searchView(s)).toMatchObject({ layout: 'confirm', position: 3, canBack: true });
    expect(searchView(reduceSearch(s, { type: 'back' })).position).toBe(2);
    s = reduceSearch(s, { type: 'no' });
    const v = searchView(s);
    expect(v).toMatchObject({ layout: 'list', offerRetry: true, more: 0 });
    expect(v.rows).toHaveLength(5);
    expect(reduceSearch(s, { type: 'back' })).toBe(s); // list → the UI leaves
  });

  it('AC 18: fewer than 3 candidates → the list after the last; "还有 N 个" → list', () => {
    let s = answer(run([{ type: 'heard', text: 'x' }]), { results: [R('A'), R('B')], didYouMean: false });
    s = run([{ type: 'no' }], s);
    expect(searchView(s).position).toBe(2);
    expect(searchView(reduceSearch(s, { type: 'no' })).layout).toBe('list');
    const one = answer(run([{ type: 'heard', text: 'x' }]), { results: [R('Only')], didYouMean: false });
    expect(searchView(one)).toMatchObject({ prompt: 'is_this_it', layout: 'confirm', others: 0 }); // single exact voice hit still asks once
    expect(searchView(reduceSearch(answer(run([{ type: 'heard', text: 'x' }]), five), { type: 'show_list' })).layout).toBe('list');
  });

  it('AC 19: typed list: 3 rows, 再看 N 个 reveals ≤ 10', () => {
    const many: SearchResponse = { results: Array.from({ length: 12 }, (_, i) => R(`Place ${i}`)), didYouMean: false };
    let s = answer(run([{ type: 'type' }, { type: 'submit', text: 'place' }]), many);
    let v = searchView(s);
    expect(v).toMatchObject({ prompt: 'pick_one', layout: 'list', more: 7, offerRetry: false, total: 10 });
    expect(v.rows.map((r) => r.en)).toEqual(['Place 0', 'Place 1', 'Place 2']);
    expect(v.heard).toBeUndefined();
    s = reduceSearch(s, { type: 'more' });
    v = searchView(s);
    expect(v.rows).toHaveLength(10);
    expect(v.more).toBe(0);
  });

  it('AC 20: did-you-mean (fuzzy) titles the confirm card and the list; never auto-chosen', () => {
    const fuzzy: SearchResponse = { results: [R('Tan Tock Seng Hospital', { via: 'fuzzy', zh: '陈笃生医院' })], didYouMean: true, suggestions: [{ zh: '陈笃生医院', en: 'Tan Tock Seng Hospital', kind: 'same_sound' }] };
    const voice = searchView(answer(run([{ type: 'heard', text: '陈笃生医园' }]), fuzzy));
    expect(voice).toMatchObject({ prompt: 'did_you_mean', layout: 'confirm', didYouMean: true });
    expect(voice.candidate!.zh).toBe('陈笃生医院');
    expect(searchView(answer(run([{ type: 'submit', text: 'tan tok seng' }]), fuzzy))).toMatchObject({ prompt: 'did_you_mean', layout: 'list' });
    const alt = searchView(answer(run([{ type: 'heard', text: 'a' }]), { ...five, usedAlternative: '陈笃生医院', alias: { en: 'y' }, guess: 'g' }));
    expect(alt).toMatchObject({ heard: '陈笃生医院', alias: { en: 'y' }, guess: 'g' });
  });

  it('AC 21: no result', () => {
    expect(searchView(answer(run([{ type: 'heard', text: 'zzz' }]), { results: [], didYouMean: false }))).toMatchObject({ prompt: 'none', layout: 'none' });
  });

  it('AC 22: assist wait, then the full answer; a failed assist keeps layer 1', () => {
    let s = run([{ type: 'heard', text: 'the big hospital' }]);
    const seq = s.seq;
    s = answer(s, { results: [R('Big Hospital Rd')], didYouMean: false, assist: true }, 1);
    expect(searchView(s)).toMatchObject({ phase: 'assist', prompt: 'assist', total: 1 });
    expect(searchView(reduceSearch(s, { type: 'response', seq, body: five }))).toMatchObject({ phase: 'results', total: 5 });
    expect(searchView(reduceSearch(s, { type: 'failed', seq, offline: false }))).toMatchObject({ phase: 'results', total: 1 });
    expect(answer(run([{ type: 'submit', text: 'x' }]), { ...five, assist: false }, 1).phase).toBe('results');
  });

  it('AC 23: offline, errors and stale answers', () => {
    let s = run([{ type: 'heard', text: 'zzz' }]);
    expect(searchView(reduceSearch(s, { type: 'failed', seq: s.seq, offline: false })).prompt).toBe('error');
    expect(searchView(reduceSearch(s, { type: 'failed', seq: s.seq, offline: true }))).toMatchObject({ prompt: 'offline', offline: true });
    const old = s.seq;
    s = reduceSearch(s, { type: 'heard', text: 'ttsh' });
    expect(reduceSearch(s, { type: 'response', seq: old, body: five })).toBe(s);
    expect(reduceSearch(s, { type: 'offline' }).phase).toBe('offline');
    expect(searchView(run([{ type: 'offline' }, { type: 'submit', text: 'a' }])).prompt).toBe('offline');
    expect(searchView(run([{ type: 'offline' }, { type: 'listen' }])).prompt).toBe('offline');
    let shown = reduceSearch(answer(s, five), { type: 'offline' });
    expect(searchView(shown)).toMatchObject({ prompt: 'is_this_it', offline: true });
    shown = reduceSearch(shown, { type: 'online' });
    expect(shown.offline).toBe(false);
    expect(searchView(reduceSearch(shown, { type: 'reset' })).prompt).toBe('ask');
    expect(searchView(reduceSearch(shown, { type: 'heard', text: '  ' })).prompt).toBe('ask');
  });

  it('road hint: road only, never the full address', () => {
    expect(roadFromAddress('17 Bishan Place Bishan MRT Station Singapore 579842', 'Bishan MRT Station')).toBe('Bishan Place');
    expect(roadFromAddress('Blk 190 Lorong 6 Toa Payoh Singapore 310190')).toBe('Lorong 6 Toa Payoh');
    expect(roadFromAddress('Singapore 308433')).toBeUndefined();
    expect(roadFromAddress(undefined)).toBeUndefined();
  });
});

// ---------------------------------------------------------------- D4 plate + QA-83
describe('D4 bilingual plate', () => {
  it('AC 24: station → 碧山 (station); zh DB medium row → 陈笃生医院 (zhdb); code box ignored', () => {
    expect(plateFor('Bishan MRT Station')).toEqual({ zh: '碧山', zhSource: 'station' });
    expect(plateFor('Bishan MRT Station (NS17 / CC15)')).toEqual({ zh: '碧山', zhSource: 'station' });
    expect(plateFor('Damai LRT Station')).toEqual({ zh: '达迈', zhSource: 'station' });
    expect(plateFor('Tan Tock Seng Hospital')).toEqual({ zh: '陈笃生医院', zhSource: 'zhdb' });
    expect(plateFor('TAN TOCK SENG HOSPITAL')!.zh).toBe('陈笃生医院');
    expect(plateFor('Bishan Community Club')).toEqual({ zh: '碧山民众俱乐部', zhSource: 'zhdb' });
    expect(plateKey("KK Women's and Children's Hospital")).toBe('kkwomensandchildrenshospital');
  });

  it('AC 24: curated alias zh when the DB has none', () => {
    // NCID is curated (国家传染病中心); assert the source is a real table, never guessed.
    const p = plateFor('National Centre for Infectious Diseases');
    expect(p?.zh).toBe('国家传染病中心');
    expect(['zhdb', 'alias']).toContain(p?.zhSource);
  });

  it('AC 24: low-confidence row, no match, tenants, heritage markers, nicknames → no zh', () => {
    expect(plateFor('HarbourFront Bus Interchange')).toBeUndefined(); // only in zh-place-names-low.json
    expect(plateFor('Some Unknown Building')).toBeUndefined();
    expect(plateFor('7-Eleven Tan Tock Seng Hospital')).toBeUndefined();
    expect(plateFor('H.S. of Tan Tock Seng Hospital (Historic Site)')).toBeUndefined();
    expect(plateFor('11 Jalan Tan Tock Seng')).toBeUndefined();
    expect(plateFor('Kwan Im Thong Hood Cho Temple')?.zh).not.toBe('四马路');
    expect(plateFor('')).toBeUndefined();
  });

  it('withPlate adds zh + zhSource, keeps an existing zh, leaves others untouched', () => {
    expect(withPlate({ name: 'Bishan MRT Station', postal: '579842' })).toEqual({ name: 'Bishan MRT Station', postal: '579842', zh: '碧山', zhSource: 'station' });
    expect(withPlate({ name: 'Bishan MRT Station', zh: 'x' }).zh).toBe('x');
    const p = { name: 'Nowhere' };
    expect(withPlate(p)).toBe(p);
  });
});

describe('QA-83 heritage markers', () => {
  it('AC 25: "H.S. of …" / "(Historic Site)" rank below every non-marker result (−3)', () => {
    expect(isHeritageMarker('H.S. of Tan Tock Seng Hospital (Historic Site)')).toBe(true);
    expect(isHeritageMarker('HS of Old Ford Factory')).toBe(true);
    expect(isHeritageMarker('Former Ford Factory (Historic Site)')).toBe(true);
    expect(isHeritageMarker('Historic Site of Fort Canning')).toBe(true);
    expect(isHeritageMarker('Tan Tock Seng Hospital')).toBe(false);
    expect(isHeritageMarker('HSBC Building')).toBe(false);
    expect(placeCategoryScore({ name: 'H.S. of Tan Tock Seng Hospital (Historic Site)' })).toBe(-3);
    const ranked = rankPlaces(
      [{ name: 'H.S. of Tan Tock Seng Hospital (Historic Site)' }, { name: '7-Eleven Novena' }, { name: 'Tan Tock Seng Hospital' }],
      'tan tock seng',
    );
    expect(ranked.map((p) => p.name)).toEqual(['Tan Tock Seng Hospital', '7-Eleven Novena', 'H.S. of Tan Tock Seng Hospital (Historic Site)']);
  });
});
