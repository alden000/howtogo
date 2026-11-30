/**
 * 2.0.4-rc.2 driver card modes, strict (Director ruling "2.0.4 preview phone check"). Pure, no UI.
 * - dest: 请载我到 · Please take me to + the trip destination.
 * - home: 请载我回家 · Please take me home + the saved home address. No home saved (or a Home that is only
 *   "我现在的位置" with no address, saved from a position nobody could name) → the calm `nohome` state with a
 *   set-home action. Never the current location as Home, never 请载我到 + 我现在的位置.
 * - here: 我在这里 · I am here + a real address (revgeocode); else the nearest bus stop (≤ 150 m, from the stop
 *   index: 近巴士站 · Near bus stop, "Blk 693B" (code), road); else 找不到地址 · Address not found with the
 *   coordinates small. While the fix/address is being looked up: 正在找地址….
 * The switch buttons are the other modes of the one shown (dest only when there is a trip destination).
 */
import type { Place } from '@howtogo/shared';
import type { DriverTab } from '../router/flow';
import { postalOf, streetLine } from '../state/address';

export const LEAD: Record<DriverTab, string> = {
  dest: '请载我到 · Please take me to',
  home: '请载我回家 · Please take me home',
  here: '我在这里 · I am here',
};
export const SR_LEAD: Record<DriverTab, { zh: string; en: string }> = {
  dest: { zh: '请载我到', en: 'Please take me to' },
  home: { zh: '请载我回家', en: 'Please take me home' },
  here: { zh: '我在这里', en: 'I am here' },
};
export const NEAR_STOP = '近巴士站 · Near bus stop';
export const FINDING = { zh: '正在找地址…', en: 'Finding the address…' };
export const NOT_FOUND = { zh: '找不到地址', en: 'Address not found' };
/** Names a Home gets when it was saved from "use where I am" and nobody could name the spot (Welcome/Search). */
export const WHERE_NOW_NAMES = ['我现在的位置', 'Where I am now', '我的位置', 'My location'];

export interface HereIn {
  lat: number;
  lng: number;
  label: string | null;
  address?: string;
  postal?: string;
  stop?: { code: string; name: string; road?: string };
}

export interface DriverCardIn {
  mode: DriverTab;
  dest: Place | null;
  home: Place | null | undefined;
  here: HereIn | null;
  /** A fresh fix / address lookup for "here" is running. */
  finding: boolean;
}

export type DriverCard =
  | { kind: 'nohome'; mode: 'home'; switches: DriverTab[] }
  | { kind: 'finding'; mode: 'here'; lead: string; name: string; addr: string; switches: DriverTab[] }
  | { kind: 'notfound'; mode: 'here'; lead: string; name: string; addr: string; coords: string; switches: DriverTab[] }
  | {
      kind: 'card';
      mode: DriverTab;
      /** here + bus stop: which source named the spot. */
      via: 'place' | 'address' | 'stop';
      lead: string;
      /** A small line above the name (近巴士站 · Near bus stop). */
      pre: string;
      name: string;
      addr: string;
      postal: string;
      zh: string;
      switches: DriverTab[];
    };

/** A Home that has a real name or address (not just "where I am now" without an address). */
export function usableHome(home: Place | null | undefined): Place | null {
  if (!home) return null;
  const placeholder = WHERE_NOW_NAMES.includes(home.name.trim()) || !home.name.trim();
  if (placeholder && !streetLine(home.address) && !postalOf(home)) return null;
  return home;
}

/** QA-38: street address in big type, the building as "near" when it is not already in the address. */
export function whereAmILines(p: { name: string; address?: string }): { lines: string[]; near: string | null } {
  const name = p.name.trim();
  const street = (p.address ?? '').replace(/\s*Singapore\s*\d{6}$/i, '').trim();
  if (!street) return { lines: name ? [name] : [], near: null };
  const bare = name && street.toLowerCase().endsWith(` ${name.toLowerCase()}`) ? street.slice(0, -name.length - 1).trim() : street;
  return { lines: [bare], near: name && name.toLowerCase() !== bare.toLowerCase() ? name : null };
}

const switchesFor = (mode: DriverTab, dest: Place | null): DriverTab[] =>
  (['dest', 'home', 'here'] as DriverTab[]).filter((x) => x !== mode && (x !== 'dest' || !!dest));

const placeCard = (mode: DriverTab, p: Place, switches: DriverTab[]): DriverCard => {
  const street = streetLine(p.address);
  // A Home saved as "我现在的位置" is named by its street, never by "where I am now".
  const name = (WHERE_NOW_NAMES.includes(p.name.trim()) ? '' : p.name.trim()) || street;
  const addr = street && street.toLowerCase() !== name.toLowerCase() ? `${street}, Singapore` : 'Singapore';
  return { kind: 'card', mode, via: 'place', lead: LEAD[mode], pre: '', name, addr, postal: postalOf(p) ?? '', zh: p.zh ?? '', switches };
};

export function driverCard({ mode: asked, dest, home, here, finding }: DriverCardIn): DriverCard {
  // dest without a destination cannot be shown: fall back to home (chooseDriverTab never asks for it).
  const mode: DriverTab = asked === 'dest' && !dest ? 'home' : asked;
  const switches = switchesFor(mode, dest);
  if (mode === 'dest') return placeCard('dest', dest!, switches);
  if (mode === 'home') {
    const h = usableHome(home);
    return h ? placeCard('home', h, switches) : { kind: 'nohome', mode: 'home', switches };
  }
  const lead = LEAD.here;
  if (finding) return { kind: 'finding', mode: 'here', lead, name: FINDING.zh, addr: FINDING.en, switches };
  if (here) {
    const label = (here.label ?? '').trim();
    if (label || streetLine(here.address)) {
      const w = whereAmILines({ name: label, ...(here.address ? { address: here.address } : {}) });
      const name = w.near ?? w.lines[0] ?? '';
      const street = w.near ? (w.lines[0] ?? '') : '';
      return {
        kind: 'card',
        mode: 'here',
        via: 'address',
        lead,
        pre: '',
        name,
        addr: street ? `${street}, Singapore` : '',
        postal: postalOf(here) ?? '',
        zh: '',
        switches,
      };
    }
    if (here.stop?.name)
      return {
        kind: 'card',
        mode: 'here',
        via: 'stop',
        lead,
        pre: NEAR_STOP,
        name: `“${here.stop.name}” (${here.stop.code})`,
        addr: here.stop.road ?? '',
        postal: '',
        zh: '',
        switches,
      };
  }
  return {
    kind: 'notfound',
    mode: 'here',
    lead,
    name: NOT_FOUND.zh,
    addr: NOT_FOUND.en,
    coords: here ? `${here.lat.toFixed(5)}, ${here.lng.toFixed(5)}` : '',
    switches,
  };
}
