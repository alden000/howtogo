/**
 * 2.0 step card shell (STYLE-GUIDE v2.0 §3.3, `.stepfull`, testid `stepcard`). Full height between the top bar and the quiet map row, r-xl, tinted by kind.
 * Order, top to bottom: trip note → step number (tap → all steps) → instruction (long; short at big-text) →
 * distance / count line → body (sign card, arrival chip or stops list) → spacer → step action → 再说一遍 (hero) →
 * 上一步 / 下一步 (+ 放口袋 on walk/ride). The screen supplies the content; the shell owns order, tint and sizes.
 * SR: region labelled by the long instruction.
 */
import type { ComponentChildren } from 'preact';
import type { UiLang } from '../state/store';
import { v2t } from '../i18n/v20ui';
import { Icon } from './icons';

export type StepKind =
  | 'walk'
  | 'wait-bus'
  | 'wait-train'
  | 'ride-bus'
  | 'ride-train'
  | 'transfer'
  | 'exit'
  | 'last-walk'
  | 'get-off-next'
  | 'get-off-now';

/** Kind → tint class (§3.3 table): sage walk, primary-soft wait, sky ride, saffron get-off-next, ink takeover get-off-now. */
export function stepTint(kind: StepKind): 'k-walk' | 'k-wait' | 'k-ride' | 'k-sun' | 'k-now' {
  if (kind === 'wait-bus' || kind === 'wait-train') return 'k-wait';
  if (kind === 'ride-bus' || kind === 'ride-train') return 'k-ride';
  if (kind === 'get-off-next') return 'k-sun';
  if (kind === 'get-off-now') return 'k-now';
  return 'k-walk';
}

/** 放口袋 joins on walk and ride steps (§3.3 item 8). */
export const pocketKinds: ReadonlySet<StepKind> = new Set(['walk', 'ride-bus', 'ride-train', 'exit', 'last-walk', 'transfer']);

export interface StepCardProps {
  lang: UiLang;
  kind: StepKind;
  /** 1-based step number and total. */
  n: number;
  total: number;
  /** "11:56" — shown as " · 11:56 到" at 100 %, dropped at big-text. */
  arrive?: string;
  /** "换车 · " before the step number (T6), dropped at big-text. */
  prefix?: string;
  /** Tap on the step number → all steps (`step-no`). */
  onStepNo?: () => void;
  stepNoSr?: string;
  /** Long-form instruction (also the region label unless `instructionSr`). */
  instruction: ComponentChildren;
  /** Big-text short form (§1.3 rule 4); omit when the long form is already short. */
  instructionShort?: ComponentChildren;
  /** Plain-text long form for the region label / SR when `instruction` is not a string. */
  instructionSr?: string;
  instrLang?: string;
  /** Distance line ("还有 120 米 · 2 分钟", `step-distance`); `count` = the ride's big numeral style. */
  distance?: ComponentChildren;
  count?: boolean;
  /** Trip note (max one), sits above the step number. */
  note?: ComponentChildren;
  /** Notes that must not push the step down (the screen-awake note, M34 review #1c), after the buttons. */
  noteBottom?: ComponentChildren;
  /** Sign card / arrival chip / stops list. */
  children?: ComponentChildren;
  /** 2.0.6: the mini map (walk steps), in the room between the body and 再说一遍. */
  map?: ComponentChildren;
  /** Step action (我上车了 / 我下车了), already a <Button>. */
  action?: ComponentChildren;
  /** Heading disc (CompassArrow) for walk steps. */
  heading?: ComponentChildren;
  onAgain: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  /** aria-disabled 上一步 (first step). */
  prevOff?: boolean;
  /** Last step: 下一步 stays tappable and calls `onLast` (it only says so; arriving is the runtime's call). */
  nextOff?: boolean;
  onLast?: () => void;
  onPocket?: () => void;
  testid?: string;
}

/**
 * The full-height step card with the SELECTORS testids (`stepcard` + data-kind, `step-no`, `instr`, `step-distance`,
 * `again`, `prev`, `next`, `pocket`). 2.0 integration: one implementation (round B's local variant folded in).
 */
export function StepCard(p: StepCardProps) {
  const label = p.instructionSr ?? (typeof p.instruction === 'string' ? p.instruction : undefined);
  const pocket = p.onPocket && pocketKinds.has(p.kind);
  const stepNo = (
    <span>
      {p.prefix && <span class="x-big">{p.prefix}</span>}
      {v2t(p.lang, 'step_of', { n: p.n, total: p.total })}
      {p.arrive && <span class="x-big">{v2t(p.lang, 'step_arrive', { time: p.arrive })}</span>}
    </span>
  );
  return (
    <section class={`stepfull ${stepTint(p.kind)}`} aria-label={label} data-testid={p.testid ?? 'stepcard'} data-kind={p.kind}>
      {p.note}
      {p.onStepNo ? (
        <button type="button" class="stepno" data-testid="step-no" aria-label={p.stepNoSr} onClick={p.onStepNo}>
          {stepNo}
          <Icon name="chev" />
        </button>
      ) : (
        <p class="stepno" data-testid="step-no">
          {stepNo}
        </p>
      )}
      <div class="instrrow">
        <h1 class="instr kp" data-testid="instr" tabIndex={-1} lang={p.instrLang}>
          {p.instructionShort ? (
            <>
              <span class="not-big">{p.instruction}</span>
              <span class="only-big" aria-hidden="true">
                {p.instructionShort}
              </span>
            </>
          ) : (
            p.instruction
          )}
        </h1>
        {p.heading}
      </div>
      {p.distance && (
        <p class={p.count ? 'bignum' : 'far'} data-testid="step-distance">
          {p.distance}
        </p>
      )}
      {p.children}
      {p.map}
      <span class="spacer" />
      {p.action}
      <button type="button" class="bt again hero" data-testid="again" onClick={p.onAgain}>
        <Icon name="speaker" />
        {v2t(p.lang, 'again')}
      </button>
      {(p.onPrev || p.onNext || pocket) && (
        <div class={pocket ? 'two three' : 'two'}>
          {p.onPrev && (
            <button type="button" class="bt sec" data-testid="prev" aria-disabled={p.prevOff ? 'true' : undefined} onClick={() => !p.prevOff && p.onPrev?.()}>
              {v2t(p.lang, 'prev')}
            </button>
          )}
          {p.onNext && (
            <button type="button" class="bt sec" data-testid="next" onClick={() => (p.nextOff ? p.onLast?.() : p.onNext?.())}>
              {v2t(p.lang, 'next')}
            </button>
          )}
          {pocket && (
            <button type="button" class="bt quiet" data-testid="pocket" onClick={p.onPocket}>
              <Icon name="moon" />
              {v2t(p.lang, 'pocket')}
            </button>
          )}
        </div>
      )}
      {p.noteBottom}
    </section>
  );
}
