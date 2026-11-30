/**
 * 2.0.4 taxi hand-off links (pure; see dev-log 2026-11-30 "Grab and CDG Zig links").
 * - Android: an `intent:` URL naming the package, with `S.browser_fallback_url` = the Play Store page, so a phone
 *   without the app lands on its store page instead of an error.
 * - Grab: one builder (`grabAndroidHref`) for six variants; production uses `GRAB_ANDROID_VARIANT`. rc.3: the owner's
 *   phone opened Grab with 1, 2 and 3 (4 and 5 went to the Play Store); the Director picked 1 'booking-intent'
 *   (Grab picks up at its own GPS, drop-off = trip destination). No destination -> 6 'booking-intent-nodest'.
 *   No Play Store fallback on any Grab link.
 *   Grab publishes no passenger deep link; the booking-screen form is community-reported only.
 * - CDG Zig (Android package `com.codigo.comfort`, checked on the public Play Store listing "CDG Zig – Taxis & Cars"):
 *   a launcher intent, fallback its Play Store page. iOS: its App Store page (it offers Open when installed).
 */
import type { LatLng } from '@howtogo/shared';

export const GRAB_PKG = 'com.grabtaxi.passenger';
export const CDG_PKG = 'com.codigo.comfort';
export const CDG_IOS = 'https://apps.apple.com/sg/app/cdg-zig/id954951647';
export const CDG_WEB = 'https://www.cdgtaxi.com.sg/';
export const GRAB_WEB = 'https://www.grab.com/sg/transport/';

export type TaxiOs = 'android' | 'ios' | 'other';
export const taxiOs = (ua: string): TaxiOs => (/Android/i.test(ua) ? 'android' : /iPhone|iPad|iPod/i.test(ua) ? 'ios' : 'other');

export const playUrl = (pkg: string) => `https://play.google.com/store/apps/details?id=${pkg}`;

/** `intent:#Intent;action=MAIN;category=LAUNCHER;package=…;S.browser_fallback_url=…;end` — opens the app's start screen. */
export const launcherIntent = (pkg: string, fallback = playUrl(pkg)) =>
  `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${pkg};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;

export interface TaxiDest extends LatLng {
  name?: string;
  address?: string;
}

const q = (from: (LatLng & { address?: string }) | null, to: TaxiDest) => {
  const p = new URLSearchParams({ screenType: 'BOOKING', dropOffLatitude: to.lat.toFixed(6), dropOffLongitude: to.lng.toFixed(6) });
  const label = to.address || to.name;
  if (label) p.set('dropOffAddress', label);
  if (from) {
    p.set('pickUpLatitude', from.lat.toFixed(6));
    p.set('pickUpLongitude', from.lng.toFixed(6));
    if (from.address) p.set('pickUpAddress', from.address);
  }
  return p.toString();
};

/** Community-reported Grab booking screen URI (not official): `grab://open?screenType=BOOKING&dropOff…`. */
export const grabBookingUri = (to: TaxiDest, from: (LatLng & { address?: string }) | null = null) => `grab://open?${q(from, to)}`;

/** The same as an Android intent for the Grab package. `fallback`: S.browser_fallback_url (none = stay put). */
export const grabBookingIntent = (to: TaxiDest, from: (LatLng & { address?: string }) | null = null, fallback: string | null = null) =>
  `intent://open?${q(from, to)}#Intent;scheme=grab;package=${GRAB_PKG};${fallback ? `S.browser_fallback_url=${encodeURIComponent(fallback)};` : ''}end`;

/**
 * 2.0.4-rc.2: the five Android Grab link variants the owner tries on /lab/taxi (dev-log 2026-11-30 rc.2). None has a
 * Play Store fallback, so a link that does not resolve stays on our page.
 *  1 booking-intent         intent://open?screenType=BOOKING&dropOff…#Intent;scheme=grab;package=…;end
 *  2 booking-intent-pickup  the same with pickUpLatitude/pickUpLongitude/pickUpAddress
 *  3 booking-scheme         grab://open?screenType=BOOKING&dropOff… (plain scheme href)
 *  4 scheme-intent          intent://#Intent;scheme=grab;package=…;end (scheme only, no screen)
 *  5 launcher               intent:#Intent;action=MAIN;category=LAUNCHER;package=…;end (rc.1 minus the fallback)
 *  6 booking-intent-nodest  intent://open?screenType=BOOKING#Intent;scheme=grab;package=…;end (rc.3, no destination)
 */
export const GRAB_VARIANTS = ['booking-intent', 'booking-intent-pickup', 'booking-scheme', 'scheme-intent', 'launcher', 'booking-intent-nodest'] as const;
export type GrabVariant = (typeof GRAB_VARIANTS)[number];

/** THE switch: which variant "Book with Grab" uses on Android. Set it to the one that opened Grab on the owner's phone. */
export const GRAB_ANDROID_VARIANT: GrabVariant = 'booking-intent'; // owner 2026-11-30: 1, 2, 3 open Grab; 4, 5 open the Play Store

/** One builder for every Android Grab link (production and /lab/taxi). Variants 1–3 need a destination. */
export function grabAndroidHref(v: GrabVariant, to: TaxiDest | null = null, from: (LatLng & { address?: string }) | null = null): string {
  if (to) {
    if (v === 'booking-intent') return grabBookingIntent(to);
    if (v === 'booking-intent-pickup') return grabBookingIntent(to, from);
    if (v === 'booking-scheme') return grabBookingUri(to);
  }
  // No destination (help sheet with no trip), or variant 6: Grab's booking screen with nothing filled in.
  if (v === 'booking-intent-nodest' || (!to && (v === 'booking-intent' || v === 'booking-intent-pickup')))
    return `intent://open?screenType=BOOKING#Intent;scheme=grab;package=${GRAB_PKG};end`;
  if (!to && v === 'booking-scheme') return 'grab://open?screenType=BOOKING';
  if (v === 'scheme-intent') return `intent://#Intent;scheme=grab;package=${GRAB_PKG};end`;
  return `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${GRAB_PKG};end`;
}

/**
 * Where "Book with Grab" goes. `probe` = try it and, if the page is still visible 1.5 s later, say Grab seems
 * missing (the "no Grab" note). Android: GRAB_ANDROID_VARIANT, no Play Store fallback (rc.2), so it probes too.
 */
export function grabLink(os: TaxiOs, o: { to?: TaxiDest | null; from?: LatLng | null } = {}): { href: string; probe: boolean } {
  if (os === 'android') return { href: grabAndroidHref(GRAB_ANDROID_VARIANT, o.to ?? null, o.from ?? null), probe: true };
  if (os === 'ios') return { href: 'grab://', probe: true };
  return { href: GRAB_WEB, probe: false };
}

/** Where "Book with CDG Zig" goes: the app on Android (else Play Store), the App Store page on iOS, the website elsewhere. */
export const cdgLink = (os: TaxiOs): string => (os === 'android' ? launcherIntent(CDG_PKG) : os === 'ios' ? CDG_IOS : CDG_WEB);
