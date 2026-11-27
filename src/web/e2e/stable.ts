/**
 * Deterministic guidance screens (QA-87, test code only): a fixed voice list and a pinned clock.
 *
 * Why: the web speech adapter (`platform/web.ts` `voices()`) waits for `voiceschanged` or 1.5 s when the
 * browser has no voices (the Docker image has none), so the H5 "no Chinese voice" trip note lands in or out
 * of a screenshot by timing. And the step cards print "HH:MM 到" from the wall clock. Both made B's
 * H5 / G1 / G-all baselines differ by host and time of day.
 *
 * Shared by the Developer e2e suite (src/web/e2e) and the QA 2.0 suite (qa/tests/v20/h20.ts imports it).
 * Call before `page.goto`.
 */
import type { Page } from '@playwright/test';

/** The clock every guidance baseline uses: a Wednesday morning in Singapore (same as the QA suites). */
export const FIXED_CLOCK = new Date('2026-11-18T10:15:00+08:00');

export type VoiceSet = 'zh+en' | 'en' | 'none';

/**
 * Replace `speechSynthesis` voices: `zh+en` (default) = one zh-CN and one en-SG voice, so no trip note;
 * `none` = an empty list (the no-voice note, after the adapter's 1.5 s wait); `en` = English only.
 * `speak` is recorded in `window.__spoken` and ends after 5 ms (no engine needed, none on a CI host).
 */
export async function stubVoices(page: Page, set: VoiceSet = 'zh+en') {
  await page.addInitScript((s) => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const V = (lang: string) => ({ lang, name: `qa-${lang}`, default: false, localService: true, voiceURI: `qa-${lang}` }) as SpeechSynthesisVoice;
    const list = s === 'none' ? [] : s === 'en' ? [V('en-SG')] : [V('zh-CN'), V('en-SG')];
    // The adapter assigns `u.voice = pick(lang)`; a plain object would throw on the real setter.
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { configurable: true, get: () => null, set: () => {} });
    const w = window as unknown as { __spoken: { text: string; lang: string }[] };
    w.__spoken = [];
    synth.getVoices = () => list;
    synth.speak = (u: SpeechSynthesisUtterance) => {
      w.__spoken.push({ text: u.text, lang: u.lang });
      setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 5);
    };
    synth.cancel = () => {};
  }, set);
}

/** Pin `Date.now()` / `new Date()` (timers still run, so the demo simulator and animations work). */
export const pinClock = (page: Page, at: Date = FIXED_CLOCK) => page.clock.setFixedTime(at);

/** Both, for guidance baselines. */
export async function stableGuidance(page: Page, o: { voices?: VoiceSet; at?: Date } = {}) {
  await stubVoices(page, o.voices);
  await pinClock(page, o.at);
}
