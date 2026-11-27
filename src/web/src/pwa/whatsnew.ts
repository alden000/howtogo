/**
 * L3 What's new. 2.0 (M7 AC 64, STYLE-GUIDE L3): the What's new 2.0 sheet once after the first 2.0 launch,
 * never during a trip, never on the first run of a fresh install. The flag is `settings.whatsNewSeen = "2.0"`
 * (schema 2, additive; the migration stamps it on a fresh install). The 1.0 flag `whatsnew.v1` is left as it is
 * (a 1.3 build after a rollback still reads it). Eager and tiny: main.tsx decides at boot, toasts.ts skips the
 * "updated" toast for it, and the lazy launch chunk opens the sheet on H1.
 */
import { signal } from '@preact/signals';
import { log } from '../log';

/** The What's new generation this build shows. */
export const WHATSNEW_VERSION = '2.0';

/**
 * Due once: the device already used the app before this launch (onboarded at boot: not a fresh install / first
 * run), the 2.0 sheet was not shown yet, and no trip is running (it waits for a launch without a trip).
 */
export function whatsNewDue(o: { seen: string | undefined; onboardedAtBoot: boolean; tripActive?: boolean }): boolean {
  return o.onboardedAtBoot && o.seen !== WHATSNEW_VERSION && !o.tripActive;
}

/** True while What's new waits for H1 (Home opens the sheet when no sheet is open). */
export const whatsNew = signal(false);

let markSeen: () => void = () => {};

export function initWhatsNew(opts: {
  seen: string | undefined;
  onboarded: boolean;
  tripActive?: boolean;
  /** Persists `settings.whatsNewSeen = "2.0"` (through the store, so its settings effect keeps it). */
  setSeen: (v: string) => void;
  force?: boolean;
}): void {
  markSeen = () => opts.setSeen(WHATSNEW_VERSION);
  if (opts.force) return void (whatsNew.value = true);
  // A fresh install (first run still to come) never sees it: stamp the flag now.
  if (!opts.onboarded && opts.seen !== WHATSNEW_VERSION) markSeen();
  whatsNew.value = whatsNewDue({ seen: opts.seen, onboardedAtBoot: opts.onboarded, tripActive: !!opts.tripActive });
}

/** The sheet opened (知道了 / Back = Got it): never again on this device. */
export function whatsNewShown(): void {
  markSeen();
  whatsNew.value = false;
  log('whatsnew:shown');
}
