/** F1 2.0 fixes (Creative review M-2, M-3, M-4, M-5; QA-85): pure view-model helpers. */
import { describe, expect, it } from 'vitest';
import { buildSteps } from '@howtogo/shared';
import { itinerary } from './helpers';
import { timelineRows } from '../src/views/routesModel';
import { guidanceModel, rideRows, stepKind, stopLabel } from '../src/views/guidanceModel';
import { routeLegs } from '../src/views/b20';
import { timelineSentence } from '../src/ui/timeline';

const RQ = { name: 'One Raffles Quay', zh: '莱佛士码头一号' };

describe('M-2 direct rail→rail change', () => {
  const it2 = itinerary('bishanToRafflesPlace', 1);
  const steps = buildSteps(it2, 'zh-CN');
  it('the second board_train (NS → NE at Dhoby Ghaut, no walk leg) is a transfer card that keeps 我上车了', () => {
    expect(steps.map((s) => stepKind(s, it2.legs))).toEqual(['walk', 'wait-train', 'ride-train', 'transfer', 'ride-train', 'exit']);
    const m = guidanceModel({ itinerary: it2, steps, stepIndex: 3, destination: RQ });
    expect(m.current).toMatchObject({ kind: 'transfer', action: 'on_board' });
  });
  it('the timeline inserts the change row before the second train row', () => {
    const legs = routeLegs(timelineRows(it2, RQ), 'zh');
    expect(legs.map((l) => l.kind)).toEqual(['walk', 'train', 'change', 'train', 'walk']);
    expect(legs[2]).toMatchObject({ kind: 'change', at: 'Dhoby Ghaut', line: { code: 'NE' } });
    expect(timelineSentence('zh', legs)).toContain('在 Dhoby Ghaut 换 NE');
  });
});

describe('AC 41 on-foot change (rail → walk → board)', () => {
  it('the walk change and the boarding after it are 换车 cards that keep 我上车了', () => {
    const legs = [{ mode: 'mrt' }, { mode: 'walk' }, { mode: 'mrt' }] as never;
    expect(stepKind({ kind: 'walk_transfer', legIndex: 1 } as never, legs)).toBe('transfer');
    expect(stepKind({ kind: 'board_train', legIndex: 2 } as never, legs)).toBe('transfer');
    expect(stepKind({ kind: 'board_train', legIndex: 1 } as never, [{ mode: 'walk' }, { mode: 'mrt' }] as never)).toBe('wait-train');
  });
});

describe('M-3 train rows keep 往…方向', () => {
  it('towards comes from the engine heading when OneMap gives no headsign', () => {
    const legs = routeLegs(timelineRows(itinerary('bishanToRafflesPlace', 0), RQ), 'zh');
    const train = legs.find((l) => l.kind === 'train');
    expect(train).toMatchObject({ towards: 'Marina South Pier' });
    // M-9 typesetting puts U+2009 at Han/Latin joins and U+00A0 before units: compare on plain spaces.
    expect(timelineSentence('zh', legs).replace(/[  ]/g, ' ')).toMatch(/往 Marina South Pier 方向，9 站/);
  });
});

describe('M-5 stop display names', () => {
  it('rail: station table "Braddell · 布莱德 NS18", never upper case', () => {
    expect(stopLabel({ name: 'BRADDELL MRT STATION', displayName: 'Braddell', code: 'NS18' }, true)).toBe('Braddell · 布莱德 NS18');
    expect(stopLabel({ name: 'DHOBY GHAUT MRT STATION', displayName: '', code: undefined }, true, undefined, 'NE')).toBe('Dhoby Ghaut · 多美歌 NE6');
  });
  it('bus: LTA description, else the prettified OneMap name', () => {
    const table = { '52009': { code: '52009', name: 'Toa Payoh Int' } };
    expect(stopLabel({ name: 'TOA PAYOH INT', displayName: '', code: '52009' }, false, table)).toBe('Toa Payoh Int');
    expect(stopLabel({ name: 'BLK 190', displayName: '', code: '52071' }, false, table)).toBe('Blk 190');
  });
  it('the ride step stop list never shows a raw upper-case name', () => {
    const it0 = itinerary('bishanToRafflesPlace', 0);
    const ride = buildSteps(it0, 'zh-CN').find((s) => s.kind === 'ride_train')!;
    for (const s of ride.stops ?? []) expect(stopLabel(s, true, undefined, 'NS')).not.toMatch(/^[A-Z ]{6,}$/);
  });
});

describe('M-4 ride stop list rows', () => {
  const names = ['A', 'B', 'C', 'D', 'E', 'F'];
  it('first · passed · now · more · her stop (max 5)', () => {
    expect(rideRows('Start', names, 4)).toEqual([
      { kind: 'first', name: 'Start' },
      { kind: 'passed', n: 2 },
      { kind: 'now', name: 'C', goal: false },
      { kind: 'more', n: 2 },
      { kind: 'goal', name: 'F' },
    ]);
  });
  it('unknown count = nothing passed yet; last stop = now is her stop', () => {
    expect(rideRows('Start', names, null).map((r) => r.kind)).toEqual(['first', 'now', 'more', 'goal']);
    expect(rideRows('Start', names, 1)).toEqual([{ kind: 'first', name: 'Start' }, { kind: 'passed', n: 5 }, { kind: 'now', name: 'F', goal: true }]);
    expect(rideRows('Start', ['X'], 1)).toEqual([{ kind: 'first', name: 'Start' }, { kind: 'now', name: 'X', goal: true }]);
    expect(rideRows('', [], 3)).toEqual([]);
  });
});
