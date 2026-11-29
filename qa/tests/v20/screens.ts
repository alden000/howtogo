/** The 2.0 screen/state matrix used by the scans (contrast, targets, axe, big-text, reduce motion).
 * Each entry boots the app and lands on the screen; `fold` = the testids that must be fully above the fold
 * (the AC 7/17/19/28/34/47/51/57 rules, applied at every text size by AC 74). */
import type { Page } from '@playwright/test';
import { boot20, CONTACTS, need, openHelp, STEP, tid, toGuide, toRoute, typedSearch, voiceSearch, type Boot20 } from './h20';
import { runUntil } from '../m2helpers';

export interface Screen {
  name: string;
  go: (page: Page, o: Boot20) => Promise<void>;
  fold: string[];
  /** Fold rules that only hold at 390×844 (AC 19: 3 rows at 390; 2½ at 360). */
  fold390?: string[];
}
export const SCREENS: Screen[] = [
  { name: 'H1 Home', go: async (p, o) => void (await boot20(p, o), await need(p, 'home-voice')), fold: ['home-voice', 'home-type', 'go-home'] },
  { name: 'H2-voice confirm', go: async (p, o) => (await boot20(p, o), voiceSearch(p)), fold: ['answer-yes'] },
  { name: 'H2-list typed', go: async (p, o) => (await boot20(p, o), typedSearch(p)), fold: ['search-result-0', 'search-result-1'], fold390: ['search-result-2'] },
  { name: 'H3 Route options', go: async (p, o) => (await boot20(p, o), toRoute(p)), fold: ['go-this-way'] },
  { name: 'H5 Guidance walk', go: async (p, o) => (await boot20(p, o), toGuide(p)), fold: ['instr', 'again'] },
  {
    name: 'H12 Arrival',
    go: async (p, o) => {
      await boot20(p, { ...o, path: '/?demo=1&demoMs=100000' });
      await toGuide(p);
      await runUntil(p, 'trip:arrived');
      await need(p, 'arrived');
    },
    fold: ['well-done'],
  },
  { name: 'H9 Help', go: async (p, o) => (await boot20(p, { ...o, contacts: CONTACTS }), openHelp(p)), fold: ['help-call', 'help-driver', 'help-taxi', 'help-where', 'help-more'] },
  {
    name: 'H10 Show the driver',
    go: async (p, o) => {
      await boot20(p, o);
      await openHelp(p);
      await tid(p, 'help-driver').click();
      await need(p, 'driver-card');
    },
    fold: ['driver-postal'],
  },
  { name: 'S Settings', go: async (p, o) => void (await boot20(p, { ...o, path: '/settings' }), await need(p, 'settings')), fold: ['setting-row-me'] },
  { name: 'F1-size first run', go: async (p, o) => {
      await boot20(p, { ...o, fresh: true });
      await (await need(p, 'fr-lang-zh')).click();
      await tid(p, 'fr-next').click();
      await need(p, 'fr-bigger');
      const steps = { 85: -1, 100: 0, 125: 1, 150: 2, 200: 3 }[o.size ?? 100];
      for (let i = 0; i < Math.abs(steps); i++) await tid(p, steps < 0 ? 'fr-smaller' : 'fr-bigger').click();
    }, fold: ['fr-next'] },
];
export { STEP };
