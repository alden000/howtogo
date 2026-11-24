import { describe, expect, it } from 'vitest';
import { ALL_LINE_CODES } from '../src/lines';
import { isRailText, RAIL_CODE_PREFIXES, railMessages } from '../src/railAlert';

describe('isRailText (1.2.2 train-banner rule)', () => {
  it('bus-only notices are not rail', () => {
    expect(isRailText('…Bus services 170 and 170X have been diverted…')).toBe(false);
    expect(isRailText('Bus service NR1 will not run tonight')).toBe(false);
    expect(isRailText('Road closure along Downtown East; buses diverted')).toBe(false);
    expect(isRailText('')).toBe(false);
    expect(isRailText('   ')).toBe(false);
    expect(isRailText(null)).toBe(false);
  });
  it('MRT/LRT messages are rail (codes, line codes, names, words, zh)', () => {
    expect(isRailText('0730hrs: CCL - Please add 10 minutes of train travel time')).toBe(true);
    expect(isRailText('No service between NS1 and NS4')).toBe(true);
    expect(isRailText('Free bus between EW21 and EW23')).toBe(true);
    expect(isRailText('Downtown Line: minor delay')).toBe(true);
    expect(isRailText('Bukit Panjang LRT: services resumed')).toBe(true);
    expect(isRailText('MRT services are running normally')).toBe(true);
    expect(isRailText('地铁服务延误')).toBe(true);
  });
  it('covers every line code of the catalogue', () => {
    for (const c of ALL_LINE_CODES) expect(RAIL_CODE_PREFIXES as readonly string[]).toContain(c);
  });
  it('railMessages keeps only rail messages', () => {
    const m = [{ text: 'Bus services 170 and 170X have been diverted' }, { text: 'TEL: trains delayed' }];
    expect(railMessages(m)).toEqual([m[1]]);
    expect(railMessages(undefined)).toEqual([]);
  });
});
