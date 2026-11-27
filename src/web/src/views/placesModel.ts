/**
 * 2.0 My places UX (QA-78, M7 AC 10/14, STYLE-GUIDE H1 "Long-press a place row" + S-places + S-more 记录).
 * Pure models the Home / Settings rounds render:
 *  - `placeMenu(places, target)`: the long-press (or "改 / Edit" button) sheet — 改名字 / 换地址 / 删掉这个地方 /
 *    不用了; the 回家 row: 换地址 / 删掉家. Every action names where it goes (the same S-places sheets, principle 3);
 *  - `createLongPress()`: 500 ms press-and-hold → `tick` + menu, a short tap → the row's normal action;
 *  - `clearRecentsModel(recents)`: the "清除最近去过的地方" confirm, with the "常去的地方不会删除" line flag.
 */
import type { Place } from '@howtogo/shared';
import type { RecentTrip, SavedPlaces } from '../state/store';
import { paths, SHEETS } from '../router/flow';

/** Which row was long-pressed: Home, or My places index `i` (into `SavedPlaces.others`). */
export type PlaceTarget = { kind: 'home' } | { kind: 'place'; i: number };

export type PlaceMenuActionId = 'rename' | 'change' | 'remove' | 'remove_home' | 'cancel';

export interface PlaceMenuAction {
  id: PlaceMenuActionId;
  /** Copy key (zh/en strings owned by the Home round: 改名字 / 换地址 / 删掉这个地方 / 删掉家 / 不用了). */
  key: `pm_${PlaceMenuActionId}`;
  /** Icon for the 56 px secondary button. */
  icon?: 'edit' | 'search' | 'trash';
  /** What it opens: a sheet (replacing the menu in the same history entry) or a path (H2 in place mode). */
  go: { sheet: string; data?: unknown } | { path: string } | { close: true };
}

export interface PlaceMenuModel {
  target: PlaceTarget;
  /** The title plate: label (诊所) as the large line, the place name under it; Home → 家 + address. */
  title: { label: string | null; name: string; zh?: string };
  actions: PlaceMenuAction[];
}

/** The menu for a row; null when the target no longer exists (removed meanwhile). */
export function placeMenu(places: SavedPlaces, target: PlaceTarget): PlaceMenuModel | null {
  if (target.kind === 'home') {
    const h = places.home;
    if (!h) return null;
    return {
      target,
      title: { label: null, name: h.name, ...(h.zh ? { zh: h.zh } : {}) },
      actions: [
        { id: 'change', key: 'pm_change', icon: 'search', go: { path: paths.search({ mode: 'home' }) } },
        { id: 'remove_home', key: 'pm_remove_home', icon: 'trash', go: { sheet: 'home' } },
        { id: 'cancel', key: 'pm_cancel', go: { close: true } },
      ],
    };
  }
  const p = places.others[target.i];
  if (!p) return null;
  return {
    target,
    title: { label: p.label, name: p.name, ...(p.zh ? { zh: p.zh } : {}) },
    actions: [
      { id: 'rename', key: 'pm_rename', icon: 'edit', go: { sheet: SHEETS.placeRename, data: { i: target.i } } },
      { id: 'change', key: 'pm_change', icon: 'search', go: { path: paths.search({ mode: 'place', replace: target.i }) } },
      { id: 'remove', key: 'pm_remove', icon: 'trash', go: { sheet: SHEETS.placeRemove, data: { i: target.i } } },
      { id: 'cancel', key: 'pm_cancel', go: { close: true } },
    ],
  };
}

/** The Home row / place row tap target: H3 to that place. */
export const placeOf = (places: SavedPlaces, target: PlaceTarget): Place | undefined => (target.kind === 'home' ? places.home : places.others[target.i]);

/** STYLE-GUIDE H1: 500 ms → `tick` → place menu. */
export const LONG_PRESS_MS = 500;
/** Moving the finger this far cancels the press (scrolling the list). */
export const LONG_PRESS_SLOP_PX = 10;

export interface LongPress {
  down(x: number, y: number): void;
  move(x: number, y: number): void;
  /** Pointer up: returns 'tap' (do the row's normal action), 'long' (the menu already opened) or 'none'. */
  up(): 'tap' | 'long' | 'none';
  cancel(): void;
}

/**
 * Press-and-hold detector, framework-free (pointer handlers call it). `onLong` fires once at 500 ms (the UI plays
 * `tick` and opens the menu); the following up() then returns 'long' so the row's tap action is skipped.
 */
export function createLongPress(onLong: () => void, timers: { set: (fn: () => void, ms: number) => unknown; clear: (h: unknown) => void } = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
}): LongPress {
  let h: unknown = null;
  let start: { x: number; y: number } | null = null;
  let fired = false;
  const stop = () => {
    if (h !== null) timers.clear(h);
    h = null;
  };
  return {
    down(x, y) {
      stop();
      fired = false;
      start = { x, y };
      h = timers.set(() => {
        h = null;
        fired = true;
        onLong();
      }, LONG_PRESS_MS);
    },
    move(x, y) {
      if (start && Math.hypot(x - start.x, y - start.y) > LONG_PRESS_SLOP_PX) {
        stop();
        start = null;
      }
    },
    up() {
      const was = start;
      stop();
      start = null;
      if (fired) return (fired = false), 'long';
      return was ? 'tap' : 'none';
    },
    cancel() {
      stop();
      start = null;
      fired = false;
    },
  };
}

export interface ClearRecentsModel {
  /** Nothing to clear → row value 没有记录 / Nothing to clear, `aria-disabled`. */
  disabled: boolean;
  count: number;
  /** Copy keys: title 要清除最近去过的地方吗？, body (now includes "常去的地方不会删除。"), buttons. */
  titleKey: 'clear_q';
  bodyKey: 'clear_b';
  /** QA-78: the confirm says saved places are kept ("常去的地方不会删除 / Your saved places stay"). */
  keepsPlaces: true;
  /** Primary 80 = keep them (不用了); 清除 is secondary (STYLE-GUIDE S-more). */
  primary: 'keep';
}

export function clearRecentsModel(recents: readonly RecentTrip[]): ClearRecentsModel {
  return { disabled: recents.length === 0, count: recents.length, titleKey: 'clear_q', bodyKey: 'clear_b', keepsPlaces: true, primary: 'keep' };
}
