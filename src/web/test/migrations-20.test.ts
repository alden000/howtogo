/** 2.0 storage schema 2 (M7 AC 62–64): 1.3.0 → 2.0.0 keeps every value; 2.0 data stays readable by 1.3 (newer:true). */
import { describe, expect, it } from 'vitest';
import { buildSteps, createGuidance } from '@howtogo/shared';
import { CURRENT_SCHEMA, MIGRATIONS, runMigrations, SCHEMA_KEY } from '../src/state/migrations';
import { memoryKV } from '../src/state/storage';
import { createStore, type ActiveTrip } from '../src/state/store';
import { createFamily } from '../src/state/family';
import { whatsNewDue } from '../src/pwa/whatsnew';
import { itinerary, placesFor } from './helpers';

/** What a 1.3.0 phone holds (shapes as 1.3.0 writes them), every setting non-default. */
function v13() {
  const it0 = itinerary();
  const trip: ActiveTrip = {
    id: 'trip-13',
    places: placesFor(it0),
    itinerary: it0,
    lang: 'en-SG',
    guidance: { ...createGuidance(buildSteps(it0, 'en-SG'), 0), stepIndex: 3 },
    startedAt: 1_700_000_000_000,
    reroutes: 1,
    share: { id: 'Sh13abcdEFGH', ownerToken: 'owner-13-token', viewPath: '/t/Sh13abcdEFGH', expiresAt: '2026-11-27T12:00:00.000Z', status: 'travelling' },
    phase: 'guiding',
    stepEnteredAt: 1_700_000_100_000,
    stopsLeft: 4,
  };
  const settings = { lang: 'en', textSize: 'small', theme: 'dark', muted: true, preference: 'fewest_transfers', motion: 'on', name: 'Auntie Lin', onboarded: true, haptics: false, batterySaver: 'on', errorCounts: false };
  const places = {
    home: { name: 'Blk 79 Toa Payoh Lor 4', address: '79 Toa Payoh Lor 4 Singapore 310079', postal: '310079', lat: 1.3331, lng: 103.8496 },
    others: [
      { name: 'Tan Tock Seng Hospital', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', label: '诊所', lat: 1.3214, lng: 103.8458 },
      { name: 'Toa Payoh Lorong 8 Market', label: '巴刹', lat: 1.3393, lng: 103.8536 },
      { name: 'Bishan MRT Station', label: '女儿家', lat: 1.3512, lng: 103.8483 },
      { name: 'Toa Payoh Central', label: 'Toa Payoh', lat: 1.3326, lng: 103.8476 },
      { name: 'Ang Mo Kio Polyclinic', label: 'Polyclinic', lat: 1.3741, lng: 103.8457 },
    ],
  };
  const family = [
    { name: '美玲', relation: 'daughter', phone: '+6591234567', callMe: '妈妈', lang: 'zh' },
    { name: 'Zhi Ming', relation: 'son', phone: '+6592345678', lang: 'en' },
    { name: 'Ah Boy', relation: 'grandchild', phone: '+6593456789' },
    { name: 'Mdm Tan', relation: 'neighbour', phone: '+6594567890' },
    { name: 'Lily', relation: 'friend', phone: '+6595678901', callMe: 'Auntie' },
  ];
  const data: Record<string, string> = {
    schema: '1',
    settings: JSON.stringify(settings),
    places: JSON.stringify(places),
    'recents.v2': JSON.stringify([
      { to: { name: 'Tan Tock Seng Hospital', lat: 1.3214, lng: 103.8458 }, date: '2026-11-26', done: true, lines: ['NS'] },
      { to: { name: 'Bishan MRT Station', lat: 1.3512, lng: 103.8483 }, from: { name: 'Blk 79 Toa Payoh Lor 4', lat: 1.3331, lng: 103.8496 }, date: '2026-11-25', done: false },
    ]),
    'trip.v1': JSON.stringify(trip),
    'family.v1': JSON.stringify(family),
    'prefs.m34': JSON.stringify({ myPhone: '+6598765432', sendPhone: false, concession: true, wheelchair: true, liftFriendly: true, dismissed: ['2026-11-20T01:00:00Z'] }),
    'helpshare.v1': JSON.stringify({ id: 'Help1234abcd', ownerToken: 'help-owner', viewPath: '/t/Help1234abcd', expiresAt: '2026-11-27T13:00:00.000Z' }),
    'whatsnew.v1': 'seen',
    'homeNudge.v1': '1',
    'install.v1': JSON.stringify({ views: 4, dismissed: 1 }),
    'notify.asked': '1',
  };
  return { trip, settings, places, family, data };
}

describe('schema 2 migration (AC 62/63)', () => {
  it('1.3.0 → 2.0.0: every key byte-identical, only the schema stamp moves', () => {
    const { data } = v13();
    const kv = memoryKV(data);
    const r = runMigrations(kv);
    expect(r).toEqual({ from: 1, to: CURRENT_SCHEMA, ran: ['v2-additive'], newer: false });
    expect(CURRENT_SCHEMA).toBe(2);
    for (const [k, v] of Object.entries(data)) if (k !== SCHEMA_KEY) expect(kv.data[k], k).toBe(v);
    expect(kv.data[SCHEMA_KEY]).toBe('2');
  });

  it('the 2.0 store reads every 1.3 value: settings (85 % text, fewest changes, lang), places, recents, trip + share, family, prefs', () => {
    const { data, trip, places, family } = v13();
    const kv = memoryKV(data);
    runMigrations(kv);
    const store = createStore(kv, memoryKV());
    expect(store.settings.value).toMatchObject({ lang: 'en', textSize: 'small', preference: 'fewest_transfers', theme: 'dark', muted: true, motion: 'on', name: 'Auntie Lin', haptics: false, batterySaver: 'on', errorCounts: false });
    expect(store.settings.value.whatsNewSeen).toBeUndefined();
    expect(store.places.value).toEqual(places);
    expect(store.places.value.others).toHaveLength(5);
    expect(store.recents.value.map((x) => x.to.name)).toEqual(['Tan Tock Seng Hospital', 'Bishan MRT Station']);
    expect(store.recents.value[0]!.lines).toEqual(['NS']);
    expect(store.trip.value).toMatchObject({ id: trip.id, phase: 'guiding', stopsLeft: 4 });
    expect(store.trip.value!.guidance.stepIndex).toBe(3);
    expect(store.trip.value!.share).toEqual(trip.share);
    const fam = createFamily(kv);
    expect(fam.contacts.value).toEqual(family);
    expect(fam.prefs.value).toMatchObject({ myPhone: '+6598765432', sendPhone: false, concession: true, wheelchair: true, liftFriendly: true });
    // What's new 2.0 is due once (onboarded 1.3 user), but not while the trip runs.
    expect(whatsNewDue({ seen: store.settings.value.whatsNewSeen, onboardedAtBoot: true, tripActive: true })).toBe(false);
    expect(whatsNewDue({ seen: store.settings.value.whatsNewSeen, onboardedAtBoot: true })).toBe(true);
    store.dispose();
  });

  it('fresh 2.0 install: What\'s new is pre-stamped (never on a fresh install), defaults otherwise', () => {
    const kv = memoryKV();
    runMigrations(kv);
    expect(JSON.parse(kv.data['settings']!)).toEqual({ whatsNewSeen: '2.0' });
    const store = createStore(kv, memoryKV());
    expect(store.settings.value).toMatchObject({ lang: 'zh', textSize: 'standard', onboarded: false, whatsNewSeen: '2.0' });
    store.dispose();
  });

  it('repairs a place without a label (Home rows show the label); idempotent; a broken whatsNewSeen is dropped', () => {
    const kv = memoryKV({ schema: '1', settings: JSON.stringify({ onboarded: true, whatsNewSeen: 7 }), places: JSON.stringify({ others: [{ name: 'Clinic at Blk 210', lat: 1, lng: 103 }, { name: 'X', label: '巴刹', lat: 2, lng: 103 }] }) });
    runMigrations(kv);
    expect(JSON.parse(kv.data['places']!).others.map((o: { label: string }) => o.label)).toEqual(['Clinic at Blk 210', '巴刹']);
    expect(JSON.parse(kv.data['settings']!)).toEqual({ onboarded: true });
    const once = { ...kv.data };
    MIGRATIONS.find((m) => m.to === 2)!.run(kv);
    expect(kv.data).toEqual(once);
  });

  it('2.0 → 1.3 rollback: a schema-1 build leaves schema-2 data untouched (newer:true); additive fields survive a 2.0 round trip', () => {
    const { data } = v13();
    const trip = JSON.parse(data['trip.v1']!);
    const v20 = {
      ...data,
      schema: '2',
      settings: JSON.stringify({ ...JSON.parse(data.settings!), searchMode: 'typed', whatsNewSeen: '2.0' }),
      places: JSON.stringify({ ...JSON.parse(data.places!), home: { ...JSON.parse(data.places!).home, zh: '大巴窑' } }),
      'recents.v2': JSON.stringify([{ to: { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', lat: 1.3214, lng: 103.8458 }, date: '2026-11-27' }]),
      'trip.v1': JSON.stringify({ ...trip, signs: { asOf: '2026-11-27T19:20:00.000Z', stops: [{ code: '52009', name: 'Toa Payoh Int', services: ['139'] }] } }),
    };
    // The 1.3 build: migrations up to schema 1 only.
    const old = memoryKV(v20);
    expect(runMigrations(old, MIGRATIONS.filter((m) => m.to <= 1), 1)).toEqual({ from: 2, to: 2, ran: [], newer: true });
    expect(old.data).toEqual(v20);
    // The 2.0 store keeps the new fields (zh on recents too) when it writes back.
    const kv = memoryKV(v20);
    expect(runMigrations(kv).ran).toEqual([]);
    const store = createStore(kv, memoryKV());
    expect(store.settings.value).toMatchObject({ searchMode: 'typed', whatsNewSeen: '2.0' });
    expect(store.places.value.home?.zh).toBe('大巴窑');
    expect(store.recents.value[0]!.to.zh).toBe('陈笃生医院');
    expect(store.trip.value?.signs?.stops[0]?.code).toBe('52009');
    store.addRecent({ name: 'Bishan MRT Station', zh: '碧山', lat: 1.3512, lng: 103.8483 });
    expect(JSON.parse(kv.data['recents.v2']!).map((r: { to: { zh?: string } }) => r.to.zh)).toEqual(['碧山', '陈笃生医院']);
    store.dispose();
  });
});
