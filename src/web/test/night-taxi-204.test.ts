/** 2.0.4 owner night-taxi feedback: driver card destination choice + taxi intent URLs (pure). Fictional fixtures. */
import { describe, expect, it } from 'vitest';
import { destination as offset, type Place } from '@howtogo/shared';
import { chooseDriverTab, NEAR_HOME_M, tripDestination } from '../src/views/driverTarget';
import { CDG_IOS, CDG_PKG, CDG_WEB, cdgLink, GRAB_ANDROID_VARIANT, GRAB_PKG, GRAB_VARIANTS, GRAB_WEB, grabAndroidHref, grabBookingUri, grabLink, launcherIntent, playUrl, taxiOs } from '../src/views/taxiLinks';

const HOME: Place = { name: 'Blk 79 Toa Payoh Lor 4', lat: 1.3355, lng: 103.8505, address: '79 Lorong 4 Toa Payoh Singapore 310079', postal: '310079' };
const BEO: Place = { name: 'The Beo Crescent', lat: 1.2889, lng: 103.8287 };
const at = (p: { lat: number; lng: number }, m: number) => offset(p, 90, m);

describe('chooseDriverTab (2.0.4)', () => {
  it('owner case: at home at night planning to The Beo Crescent → the trip destination, never home', () => {
    expect(chooseDriverTab({ dest: BEO, home: HOME, here: at(HOME, 20) })).toBe('dest');
    expect(chooseDriverTab({ requested: 'dest', dest: BEO, home: HOME, here: at(HOME, 20) })).toBe('dest');
  });
  it('a trip destination wins wherever she is, and with no fix', () => {
    expect(chooseDriverTab({ dest: BEO, home: HOME, here: at(HOME, 5000) })).toBe('dest');
    expect(chooseDriverTab({ dest: BEO, home: HOME, here: null })).toBe('dest');
    expect(chooseDriverTab({ dest: BEO, home: null, here: null })).toBe('dest');
  });
  it('no trip → home (also when at home)', () => {
    expect(chooseDriverTab({ dest: null, home: HOME, here: null })).toBe('home');
    expect(chooseDriverTab({ dest: null, home: HOME, here: at(HOME, 10) })).toBe('home');
    expect(chooseDriverTab({ requested: 'dest', dest: null, home: HOME, here: null })).toBe('home');
    expect(chooseDriverTab({ dest: null, home: null, here: null })).toBe('home');
  });
  it('Take me home (destination is home) → home card, unless she is already near home', () => {
    expect(chooseDriverTab({ dest: HOME, home: HOME, here: at(HOME, 3000) })).toBe('dest');
    expect(chooseDriverTab({ dest: HOME, home: HOME, here: null })).toBe('dest');
    expect(chooseDriverTab({ dest: HOME, home: HOME, here: at(HOME, 100) })).toBe('here');
  });
  it('near-home threshold is ~150 m', () => {
    expect(NEAR_HOME_M).toBe(150);
    expect(chooseDriverTab({ requested: 'home', dest: BEO, home: HOME, here: at(HOME, NEAR_HOME_M - 5) })).toBe('dest');
    expect(chooseDriverTab({ requested: 'home', dest: BEO, home: HOME, here: at(HOME, NEAR_HOME_M + 50) })).toBe('home');
  });
  it('explicit here is kept; explicit home kept away from home', () => {
    expect(chooseDriverTab({ requested: 'here', dest: BEO, home: HOME, here: at(HOME, 10) })).toBe('here');
    expect(chooseDriverTab({ requested: 'home', dest: BEO, home: HOME, here: null })).toBe('home');
    expect(chooseDriverTab({ requested: 'home', dest: null, home: HOME, here: at(HOME, 10) })).toBe('home');
  });
});

describe('tripDestination', () => {
  it('running trip → its last place, anywhere', () => {
    expect(tripDestination({ trip: { places: [HOME, BEO] }, planTo: null, route: 'home' })).toBe(BEO);
  });
  it('plan → its destination on plan screens only (H3/H3a/H4/journey/guide)', () => {
    for (const r of ['routes', 'routes_other', 'trip', 'journey', 'guide']) expect(tripDestination({ trip: null, planTo: BEO, route: r }), r).toBe(BEO);
    for (const r of ['home', 'settings', 'where', 'search']) expect(tripDestination({ trip: null, planTo: BEO, route: r }), r).toBeNull();
  });
  it('no trip, no plan → null', () => {
    expect(tripDestination({ trip: null, planTo: null, route: 'routes' })).toBeNull();
    expect(tripDestination({ trip: { places: [] }, planTo: null, route: 'home' })).toBeNull();
  });
});

describe('taxi links (2.0.4)', () => {
  it('OS from the user agent', () => {
    expect(taxiOs('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe('android');
    expect(taxiOs('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('ios');
    expect(taxiOs('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('other');
  });
  it('launcher intent: MAIN/LAUNCHER, package, Play Store fallback, ends with ;end', () => {
    expect(launcherIntent('com.example.app')).toBe(
      'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.example.app;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.example.app;end',
    );
  });
  it('rc.2 Grab on Android = GRAB_ANDROID_VARIANT (launcher), NO Play Store fallback, probed for the no-Grab note', () => {
    const l = grabLink('android', { to: BEO });
    expect(GRAB_ANDROID_VARIANT).toBe('launcher');
    expect(l).toEqual({ href: 'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.grabtaxi.passenger;end', probe: true });
    expect(l.href).not.toContain('browser_fallback_url');
    expect(l.href).not.toContain('play.google.com');
    expect(l.href).not.toContain('intent://open#');
    expect(grabLink('android', { to: BEO }).href).toBe(grabAndroidHref(GRAB_ANDROID_VARIANT, BEO));
  });
  it('Grab on iOS = grab:// with the not-installed probe; elsewhere the Grab page', () => {
    expect(grabLink('ios')).toEqual({ href: 'grab://', probe: true });
    expect(grabLink('other')).toEqual({ href: GRAB_WEB, probe: false });
  });
  it('the five /lab/taxi variants, exactly (Woodlands → TTSH), none with a fallback', () => {
    const TO = { name: 'Tan Tock Seng Hospital', lat: 1.3214, lng: 103.8459 };
    const FROM = { lat: 1.4386, lng: 103.8039, address: 'Woodlands' };
    const drop = 'screenType=BOOKING&dropOffLatitude=1.321400&dropOffLongitude=103.845900&dropOffAddress=Tan+Tock+Seng+Hospital';
    expect(GRAB_VARIANTS.map((v) => grabAndroidHref(v, TO, FROM))).toEqual([
      `intent://open?${drop}#Intent;scheme=grab;package=com.grabtaxi.passenger;end`,
      `intent://open?${drop}&pickUpLatitude=1.438600&pickUpLongitude=103.803900&pickUpAddress=Woodlands#Intent;scheme=grab;package=com.grabtaxi.passenger;end`,
      `grab://open?${drop}`,
      'intent://#Intent;scheme=grab;package=com.grabtaxi.passenger;end',
      'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.grabtaxi.passenger;end',
    ]);
    // Without a destination the booking variants fall back to the launcher, never an empty booking screen.
    expect(grabAndroidHref('booking-intent', null)).toBe(grabAndroidHref('launcher'));
    const u = new URL(grabBookingUri({ ...BEO, address: '1 Beo Crescent' }, HOME));
    expect(new URLSearchParams(u.search).get('pickUpLatitude')).toBe('1.335500');
  });
  it('CDG Zig: launcher intent for com.codigo.comfort with Play Store fallback (not the website); App Store on iOS', () => {
    expect(CDG_PKG).toBe('com.codigo.comfort');
    const a = cdgLink('android');
    expect(a).toBe(launcherIntent(CDG_PKG));
    expect(a).toContain('S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.codigo.comfort;end');
    expect(a).not.toContain('cdgtaxi');
    expect(cdgLink('ios')).toBe(CDG_IOS);
    expect(cdgLink('other')).toBe(CDG_WEB);
  });
});
