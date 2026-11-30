/** 2.0.4-rc.2 driver card modes, strict: mode × home set/unset × here address/stop/none (+ finding). */
import { describe, expect, it } from 'vitest';
import type { Place } from '@howtogo/shared';
import { driverCard, FINDING, LEAD, NEAR_STOP, NOT_FOUND, usableHome, type DriverCard, type HereIn } from '../src/views/driverCard';
import { labTaxiLinks, LAB_FROM, LAB_TO } from '../src/views/labTaxi';

const DEST: Place = { name: 'The Beo Crescent', address: '1 Beo Crescent Singapore 169999', postal: '169999', lat: 1.2889, lng: 103.8287 };
const HOME: Place = { name: 'Blk 79 Toa Payoh Lor 4', address: '79 Lorong 4 Toa Payoh Singapore 310079', postal: '310079', lat: 1.3355, lng: 103.8505 };
/** The owner's preview Home: saved from "use where I am" in sample mode, so nobody could name it. */
const HOME_HERE: Place = { name: '我现在的位置', lat: 1.4386, lng: 103.8039 };

const P = { lat: 1.4386, lng: 103.8039 };
const HERE: Record<'address' | 'stop' | 'none', HereIn> = {
  address: { ...P, label: 'Blk 693B', address: '693B Woodlands Avenue 6 Singapore 732693', postal: '732693' },
  stop: { ...P, label: null, stop: { code: '46971', name: 'Blk 693B', road: 'Woodlands Ave 6' } },
  none: { ...P, label: null },
};
const HOMES = { set: HOME, unset: null, placeholder: HOME_HERE } as const;

const text = (c: DriverCard) => (c.kind === 'nohome' ? '' : [c.lead, 'pre' in c ? c.pre : '', c.name, c.addr, 'postal' in c ? c.postal : ''].join(' | '));

describe('driverCard: dest', () => {
  for (const [h, home] of Object.entries(HOMES))
    for (const [w, here] of Object.entries(HERE))
      it(`home ${h}, here ${w} → 请载我到 + the trip destination; switches home + here`, () => {
        const c = driverCard({ mode: 'dest', dest: DEST, home, here, finding: false });
        expect(c).toMatchObject({ kind: 'card', mode: 'dest', lead: '请载我到 · Please take me to', name: 'The Beo Crescent', addr: '1 Beo Crescent, Singapore', postal: '169999' });
        expect(c.switches).toEqual(['home', 'here']);
        expect(text(c)).not.toContain('我现在的位置');
      });
  it('no destination → never dest (home mode instead, no dest switch)', () => {
    const c = driverCard({ mode: 'dest', dest: null, home: HOME, here: HERE.address, finding: false });
    expect(c.mode).toBe('home');
    expect(c.switches).toEqual(['here']);
  });
});

describe('driverCard: home', () => {
  for (const [w, here] of Object.entries(HERE)) {
    it(`home set, here ${w} → 请载我回家 + the saved home address`, () => {
      const c = driverCard({ mode: 'home', dest: DEST, home: HOME, here, finding: false });
      expect(c).toMatchObject({ kind: 'card', mode: 'home', lead: '请载我回家 · Please take me home', name: 'Blk 79 Toa Payoh Lor 4', addr: '79 Lorong 4 Toa Payoh, Singapore', postal: '310079' });
      expect(c.switches).toEqual(['dest', 'here']);
    });
    it(`home unset, here ${w} → the calm no-home state, never the current location`, () => {
      const c = driverCard({ mode: 'home', dest: null, home: null, here, finding: false });
      expect(c).toEqual({ kind: 'nohome', mode: 'home', switches: ['here'] });
    });
    it(`home = "我现在的位置" without an address, here ${w} → no-home state (the owner's preview card)`, () => {
      const c = driverCard({ mode: 'home', dest: DEST, home: HOME_HERE, here, finding: false });
      expect(c).toEqual({ kind: 'nohome', mode: 'home', switches: ['dest', 'here'] });
    });
  }
  it('usableHome: a placeholder name with a real address is kept (named by its street)', () => {
    expect(usableHome({ ...HOME_HERE, address: '693B Woodlands Avenue 6 Singapore 732693' })).not.toBeNull();
    expect(driverCard({ mode: 'home', dest: null, home: { ...HOME_HERE, address: '693B Woodlands Avenue 6 Singapore 732693' }, here: null, finding: false })).toMatchObject({ name: '693B Woodlands Avenue 6', addr: 'Singapore', postal: '732693' });
    expect(usableHome({ name: 'Where I am now', lat: 1, lng: 2 })).toBeNull();
    expect(usableHome(HOME)).toBe(HOME);
  });
});

describe('driverCard: here', () => {
  for (const [h, home] of Object.entries(HOMES)) {
    it(`home ${h}, address → 我在这里 + the address`, () => {
      const c = driverCard({ mode: 'here', dest: null, home, here: HERE.address, finding: false });
      expect(c).toMatchObject({ kind: 'card', mode: 'here', via: 'address', lead: '我在这里 · I am here', name: 'Blk 693B', addr: '693B Woodlands Avenue 6, Singapore', postal: '732693', pre: '' });
      expect(c.switches).toEqual(['home']);
    });
    it(`home ${h}, no address → the nearest bus stop: 近巴士站 "Blk 693B" (46971) + road`, () => {
      const c = driverCard({ mode: 'here', dest: DEST, home, here: HERE.stop, finding: false });
      expect(c).toMatchObject({ kind: 'card', mode: 'here', via: 'stop', lead: LEAD.here, pre: NEAR_STOP, name: '“Blk 693B” (46971)', addr: 'Woodlands Ave 6', postal: '' });
      expect(c.switches).toEqual(['dest', 'home']);
    });
    it(`home ${h}, no address and no stop → 找不到地址 with the coordinates small, never as the headline`, () => {
      const c = driverCard({ mode: 'here', dest: null, home, here: HERE.none, finding: false });
      expect(c).toMatchObject({ kind: 'notfound', mode: 'here', name: NOT_FOUND.zh, addr: NOT_FOUND.en, coords: '1.43860, 103.80390' });
      expect(c.kind !== 'nohome' && c.name).not.toMatch(/\d/);
    });
  }
  it('while the address is being looked up → 正在找地址… (even if an older fix is known)', () => {
    const c = driverCard({ mode: 'here', dest: null, home: HOME, here: HERE.address, finding: true });
    expect(c).toMatchObject({ kind: 'finding', mode: 'here', lead: LEAD.here, name: FINDING.zh, addr: FINDING.en });
  });
  it('no fix at all → 找不到地址 without coordinates', () => {
    expect(driverCard({ mode: 'here', dest: null, home: null, here: null, finding: false })).toMatchObject({ kind: 'notfound', coords: '' });
  });
  it('never 请载我到 with 我现在的位置, in any mode', () => {
    for (const mode of ['dest', 'home', 'here'] as const)
      for (const home of Object.values(HOMES))
        for (const here of Object.values(HERE)) {
          const c = driverCard({ mode, dest: mode === 'dest' ? DEST : null, home, here, finding: false });
          expect(text(c)).not.toMatch(/请载我到.*我现在的位置/);
          // The switch row never offers the mode being shown.
          expect(c.switches).not.toContain(c.mode);
        }
  });
});

describe('/lab/taxi sample trip', () => {
  it('Woodlands → TTSH, six numbered links from the shared builder (rc.3)', () => {
    expect(LAB_FROM).toMatchObject({ lat: 1.4386, lng: 103.8039 });
    expect(LAB_TO).toMatchObject({ lat: 1.3214, lng: 103.8459 });
    const l = labTaxiLinks();
    expect(l.map((x) => x.n)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(l[5]?.href).toBe('intent://open?screenType=BOOKING#Intent;scheme=grab;package=com.grabtaxi.passenger;end');
    for (const x of l) {
      expect(x.href).not.toContain('browser_fallback_url');
      expect(x.href).not.toContain('play.google.com');
    }
  });
});
