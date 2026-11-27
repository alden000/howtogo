/**
 * 2.0 step card shell (STYLE-GUIDE v2.0 §3.3, `.stepfull`; the 1.x bottom-sheet `.stepcard` keeps its name until
 * the guidance round deletes it). Full height between the top bar and the quiet map row, r-xl, tinted by kind.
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
  onStepNo?: () => void;
  /** Long-form instruction (also the region label unless `instructionSr`). */
  instruction: ComponentChildren;
  /** Big-text short form (§1.3 rule 4); omit when the long form is already short. */
  instructionShort?: ComponentChildren;
  /** Plain-text long form for the region label / SR when `instruction` is not a string. */
  instructionSr?: string;
  /** Distance line ("还有 120 米 · 2 分钟"), hero role; `count` = the ride's big numeral style. */
  distance?: ComponentChildren;
  count?: boolean;
  /** Trip note (max one), sits above the step number. */
  note?: ComponentChildren;
  /** Sign card / arrival chip / stops list. */
  children?: ComponentChildren;
  /** Step action (我上车了 / 我下车了 / 下一步), already a <Button>. */
  action?: ComponentChildren;
  /** Heading disc (CompassArrow) for walk steps. */
  heading?: ComponentChildren;
  onAgain: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onPocket?: () => void;
  testid?: string;
}

export function StepCard(p: StepCardProps) {
  const label = p.instructionSr ?? (typeof p.instruction === 'string' ? p.instruction : undefined);
  const pocket = p.onPocket && pocketKinds.has(p.kind);
  const stepNo = (
    <>
      {v2t(p.lang, 'step_of', { n: p.n, total: p.total })}
      {p.arrive && <span class="x-big">{v2t(p.lang, 'step_arrive', { time: p.arrive })}</span>}
    </>
  );
  return (
    <section class={`stepfull ${stepTint(p.kind)}`} aria-label={label} data-testid={p.testid ?? 'stepfull'} data-kind={p.kind}>
      {p.note}
      {p.onStepNo ? (
        <button type="button" class="stepno" data-testid="stepno" onClick={p.onStepNo}>
          {stepNo}
        </button>
      ) : (
        <p class="stepno">{stepNo}</p>
      )}
      <div class="instrrow">
        <h1 class="instr kp">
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
      {p.distance && <p class={p.count ? 'bignum' : 'far'}>{p.distance}</p>}
      {p.children}
      <span class="spacer" />
      {p.action}
      <button type="button" class="bt again hero" data-testid="again" onClick={p.onAgain}>
        <Icon name="speaker" />
        {v2t(p.lang, 'again')}
      </button>
      {(p.onPrev || p.onNext || pocket) && (
        <div class={pocket ? 'two three' : 'two'}>
          {p.onPrev && (
            <button type="button" class="bt sec" data-testid="prev" onClick={p.onPrev}>
              {v2t(p.lang, 'prev')}
            </button>
          )}
          {p.onNext && (
            <button type="button" class="bt sec" data-testid="next" onClick={p.onNext}>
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
    </section>
  );
}
