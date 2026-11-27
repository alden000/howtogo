/**
 * 2.0 buttons (STYLE-GUIDE v2.0 §3.12): `.bt` pill, min 56 px, label at the `hero` role capped by --tc.
 * Tones: primary (tea clay) · sec (surface + 2 px line) · quiet (transparent ink) · ink (help pill look) ·
 * jade (call, share) · again (再说一遍: surface + e-1) · danger (995 confirm fill only).
 * `hero` = the one 80 px action of a screen (r-l, hero role). `variant="hero"` is shorthand for hero + primary.
 * Disabled is never greyed below AAA: pass `why` (e.g. 需要网络) and the button gets aria-disabled + a second line.
 * Big-text (§1.3 rule 7): the icon leaves hero buttons (CSS).
 */
import type { ComponentChildren, JSX } from 'preact';
import { Icon, type IconName } from './icons';

export type ButtonTone = 'primary' | 'sec' | 'quiet' | 'ink' | 'jade' | 'again' | 'danger';
export type ButtonVariant = ButtonTone | 'hero';

export interface ButtonProps {
  variant?: ButtonVariant;
  /** 80 px hero size (any tone). `variant="hero"` sets it with the primary tone. */
  hero?: boolean;
  /** Width follows the label instead of filling the row. */
  inline?: boolean;
  icon?: IconName;
  children: ComponentChildren;
  onClick?: (e: JSX.TargetedMouseEvent<HTMLButtonElement>) => void;
  /** Screen-reader label when it must differ from the visible text (e.g. the long form at big-text). */
  ariaLabel?: string;
  /** Why the action is unavailable (second line); sets aria-disabled and ignores clicks. */
  why?: ComponentChildren;
  testid?: string;
  type?: 'button' | 'submit';
  cls?: string;
}

/** Class list for a `.bt` button (exported for links styled as buttons and for tests). */
export function btClass(p: Pick<ButtonProps, 'variant' | 'hero' | 'inline' | 'cls'>): string {
  const tone = p.variant === 'hero' || !p.variant ? 'primary' : p.variant;
  const hero = p.hero || p.variant === 'hero';
  return ['bt', tone, hero && 'hero', p.inline && 'inline', p.cls].filter(Boolean).join(' ');
}

export function Button(p: ButtonProps) {
  const off = p.why != null;
  return (
    <button
      type={p.type ?? 'button'}
      class={btClass(p)}
      data-testid={p.testid}
      aria-label={p.ariaLabel}
      aria-disabled={off ? 'true' : undefined}
      onClick={(e) => {
        if (off) return;
        p.onClick?.(e);
      }}
    >
      {p.icon && <Icon name={p.icon} />}
      {off ? (
        <span class="btl">
          <span>{p.children}</span>
          <span class="why">{p.why}</span>
        </span>
      ) : (
        p.children
      )}
    </button>
  );
}
