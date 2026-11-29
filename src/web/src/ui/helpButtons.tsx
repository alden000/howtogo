/**
 * 2.0 help buttons (STYLE-GUIDE v2.0 §3.7, `.hb`): rows in the help sheet, r-l, hero role, left-aligned,
 * 52 px icon disc (hidden at big-text).
 *   call   jade fill, 96 px, phone icon — the first one, always
 *   plain  surface + e-1, 80 px
 *   more   quiet 56 px text button with chevron (更多帮忙 ›)
 *   e995   outlined danger 2 px, danger text, transparent, 56 px — last, never filled
 */
import type { ComponentChildren } from 'preact';
import { Icon, type IconName } from './icons';

export type HelpKind = 'call' | 'plain' | 'more' | 'e995';

export interface HelpButtonProps {
  kind: HelpKind;
  label: ComponentChildren;
  icon?: IconName;
  /** Full SR label (e.g. "打给美玲，女儿，一按就打"). */
  ariaLabel?: string;
  onClick: () => void;
  testid?: string;
  /** A row that opens content under itself (2.0.4 叫车): aria-expanded. */
  expanded?: boolean;
}

export function HelpButton(p: HelpButtonProps) {
  const icon = p.icon ?? (p.kind === 'call' ? 'phone' : undefined);
  return (
    <button type="button" class={p.kind === 'e995' ? 'hb e995' : `hb ${p.kind}`} aria-label={p.ariaLabel} aria-expanded={p.expanded} data-testid={p.testid} onClick={p.onClick}>
      {icon && p.kind !== 'more' && p.kind !== 'e995' && (
        <span class="ic" aria-hidden="true">
          <Icon name={icon} />
        </span>
      )}
      <span class="hbl">{p.label}</span>
      {p.kind === 'more' && <Icon name="chev" />}
    </button>
  );
}

/** Vertical stack with the §3.7 spacing (≥ 8 px between targets). */
export function HelpButtons({ children }: { children: ComponentChildren }) {
  return <div class="hblist">{children}</div>;
}
