/** 2.0.3: night "no service at this time" vs a real outage (pure decision). */
import { describe, expect, it } from 'vitest';
import { NO_SERVICE_FROM_MIN, NO_SERVICE_TO_MIN, inNoServiceWindow, isNoServiceNow, minuteOfDay, sgMinuteOfDay } from '../src/noService';

describe('minuteOfDay (OneMap HH:MM:SS)', () => {
  it.each([
    ['00:00:00', 0],
    ['02:30:00', 150],
    ['05:29:59', 329],
    ['10:00', 600],
    ['23:59:59', 1439],
  ])('%s → %i', (t, m) => expect(minuteOfDay(t)).toBe(m));
  it.each(['', '24:00:00', '12:60:00', 'noon', '2:3'])('%j → NaN', (t) => expect(minuteOfDay(t)).toBeNaN());
});

describe('sgMinuteOfDay (UTC+8, no DST)', () => {
  it('02:30 SGT is 18:30 UTC the day before', () => {
    expect(sgMinuteOfDay(Date.UTC(2026, 10, 28, 18, 30))).toBe(150);
  });
  it('10:00 SGT is 02:00 UTC', () => {
    expect(sgMinuteOfDay(Date.UTC(2026, 10, 29, 2, 0))).toBe(600);
  });
});

describe('night window 00:30–05:30 SGT', () => {
  it('bounds: 00:30 in, 05:30 out', () => {
    expect(NO_SERVICE_FROM_MIN).toBe(30);
    expect(NO_SERVICE_TO_MIN).toBe(330);
    expect(inNoServiceWindow(29)).toBe(false);
    expect(inNoServiceWindow(30)).toBe(true);
    expect(inNoServiceWindow(150)).toBe(true);
    expect(inNoServiceWindow(329)).toBe(true);
    expect(inNoServiceWindow(330)).toBe(false);
    expect(inNoServiceWindow(NaN)).toBe(false);
  });
});

describe('isNoServiceNow', () => {
  it('owner case: 02:30 + an upstream error answer (4xx or 5xx) → no service now', () => {
    expect(isNoServiceNow({ minute: minuteOfDay('02:30:00'), failure: '5xx' })).toBe(true);
    expect(isNoServiceNow({ minute: minuteOfDay('02:30:00'), failure: '4xx' })).toBe(true);
  });
  it('the same error at 10:00 is a real outage', () => {
    expect(isNoServiceNow({ minute: minuteOfDay('10:00:00'), failure: '5xx' })).toBe(false);
    expect(isNoServiceNow({ minute: minuteOfDay('10:00:00'), failure: '4xx' })).toBe(false);
  });
  it('a timeout / network failure is always an outage, even at night', () => {
    expect(isNoServiceNow({ minute: 150, failure: 'timeout' })).toBe(false);
  });
  it('just before / after the window: outage', () => {
    expect(isNoServiceNow({ minute: minuteOfDay('00:29:00'), failure: '5xx' })).toBe(false);
    expect(isNoServiceNow({ minute: minuteOfDay('05:30:00'), failure: '5xx' })).toBe(false);
    expect(isNoServiceNow({ minute: minuteOfDay('05:29:00'), failure: '5xx' })).toBe(true);
  });
  it('an unreadable time never claims "no service"', () => {
    expect(isNoServiceNow({ minute: minuteOfDay('bad'), failure: '5xx' })).toBe(false);
  });
});
