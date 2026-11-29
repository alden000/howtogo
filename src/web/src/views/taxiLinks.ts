/**
 * 2.0.4 taxi hand-off links (pure; see dev-log 2026-11-30 "Grab and CDG Zig links").
 * - Android: an `intent:` URL naming the package, with `S.browser_fallback_url` = the Play Store page, so a phone
 *   without the app lands on its store page instead of an error.
 * - Grab: a plain launcher intent (MAIN/LAUNCHER). 2.0.3 used `intent://open#Intent;scheme=grab;…` (grab://open with
 *   no query), which made Grab flash and close. Grab publishes no passenger deep link; the booking-screen form
 *   (`grab://open?screenType=BOOKING&dropOff…`) is community-reported only, so it is built here but off
 *   (`GRAB_PREFILL`) until the owner has tried it on a phone.
 * - CDG Zig (Android package `com.codigo.comfort`, checked on the public Play Store listing "CDG Zig – Taxis & Cars"):
 *   a launcher intent, fallback its Play Store page. iOS: its App Store page (it offers Open when installed).
 */
import type { LatLng } from '@howtogo/shared';

export const GRAB_PKG = 'com.grabtaxi.passenger';
export const CDG_PKG = 'com.codigo.comfort';
export const CDG_IOS = 'https://apps.apple.com/sg/app/cdg-zig/id954951647';
export const CDG_WEB = 'https://www.cdgtaxi.com.sg/';
export const GRAB_WEB = 'https://www.grab.com/sg/transport/';
/** Off until a device test confirms Grab opens its booking screen from it (dev-log). */
export const GRAB_PREFILL = false;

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

const q = (from: LatLng | null, to: TaxiDest) => {
  const p = new URLSearchParams({ screenType: 'BOOKING', dropOffLatitude: to.lat.toFixed(6), dropOffLongitude: to.lng.toFixed(6) });
  const label = to.address || to.name;
  if (label) p.set('dropOffAddress', label);
  if (from) {
    p.set('pickUpLatitude', from.lat.toFixed(6));
    p.set('pickUpLongitude', from.lng.toFixed(6));
  }
  return p.toString();
};

/** Community-reported Grab booking screen URI (not official): `grab://open?screenType=BOOKING&dropOff…`. */
export const grabBookingUri = (to: TaxiDest, from: LatLng | null = null) => `grab://open?${q(from, to)}`;

/** The same, as an Android intent for the Grab package, falling back to its Play Store page. */
export const grabBookingIntent = (to: TaxiDest, from: LatLng | null = null) =>
  `intent://open?${q(from, to)}#Intent;scheme=grab;package=${GRAB_PKG};S.browser_fallback_url=${encodeURIComponent(playUrl(GRAB_PKG))};end`;

/**
 * Where "Book with Grab" goes. `probe` = try the scheme and, if the page is still visible 1.5 s later, say Grab
 * seems missing (iOS: Safari offers no fallback).
 */
export function grabLink(os: TaxiOs, o: { to?: TaxiDest | null; from?: LatLng | null; prefill?: boolean } = {}): { href: string; probe: boolean } {
  const prefill = (o.prefill ?? GRAB_PREFILL) && !!o.to;
  if (os === 'android') return { href: prefill ? grabBookingIntent(o.to!, o.from ?? null) : launcherIntent(GRAB_PKG), probe: false };
  if (os === 'ios') return { href: prefill ? grabBookingUri(o.to!, o.from ?? null) : 'grab://', probe: true };
  return { href: GRAB_WEB, probe: false };
}

/** Where "Book with CDG Zig" goes: the app on Android (else Play Store), the App Store page on iOS, the website elsewhere. */
export const cdgLink = (os: TaxiOs): string => (os === 'android' ? launcherIntent(CDG_PKG) : os === 'ios' ? CDG_IOS : CDG_WEB);
