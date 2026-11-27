/**
 * QA-88: helpers for the regression checks ported from the retired 1.x suite (qa/tests/m2…m5) to the 2.0 UI.
 * The 1.x hooks (`window.__howtogoLog`, `__howtogo.platform.fake`) and the recording stubs (speech, vibrate,
 * wake lock, Notification, visibility) are unchanged; only the screens and their selectors changed.
 * Privacy (owner rules): fixtures only, no personal email, no owner domains/URLs/IPs/hostnames.
 */
import { expect, type Page } from '@playwright/test';
import { boot20, need, STEP, tid, toGuide, type Boot20 } from './h20';
import { stubs, type StubOpts, type W } from '../m2helpers';

export { STEP, tid, need };
export type { W };

/** Demo platform (mock API + the shared simulator, paused at 100 s per fix) with the 1.x recording stubs. */
export async function demo(page: Page, o: Boot20 & StubOpts = {}) {
  await stubs(page, { wakeLockOk: o.wakeLockOk, voices: o.voices === 'none' ? 'none' : o.voices === 'en' ? 'en' : 'both' });
  await boot20(page, { clock: false, ...o, voices: 'real', path: o.path ?? '/?demo=1&demoMs=100000' });
  await page.waitForFunction(() => '__howtogo' in window);
}

/** Home → typed search → 就走这条 → guidance (the 2.0 replacement of the 1.x `startTo`). */
export async function start(page: Page, q = 'tan tock') {
  await toGuide(page, q);
}

/** "第 n 步" number of the current step card (replaces the 1.x `guide[data-step]`). */
export const stepNo = async (page: Page) => (await tid(page, 'step-no').first().innerText()).match(/\d+/)?.[0] ?? '';

/** Step the simulator until the current guidance step has `kind` (n-th occurrence), via the change-only `step:i` hook. */
export async function toKind(page: Page, kind: string, nth = 0) {
  const idx = await page.evaluate(
    ([k, n]) => {
      const steps = (window as unknown as W).__howtogo.store.trip.value.guidance.steps as { kind: string }[];
      return steps.map((s, i) => (s.kind === k ? i : -1)).filter((i) => i >= 0)[n as number] ?? -1;
    },
    [kind, nth] as const,
  );
  expect(idx, `step kind ${kind}`).toBeGreaterThanOrEqual(0);
  const ok = await page.evaluate(async (i) => {
    const w = window as unknown as W;
    const f = w.__howtogo.platform.fake;
    const hit = () => w.__howtogoLog.some((x) => x === `step:${i}` || x.startsWith(`step:${i} `));
    for (let j = 0; j < 4000; j++) {
      if (hit()) return true;
      if (!f.step()) break;
      if (j % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    await new Promise((r) => setTimeout(r, 30));
    return hit();
  }, idx);
  expect(ok, `reached step ${idx} (${kind})`).toBe(true);
}
