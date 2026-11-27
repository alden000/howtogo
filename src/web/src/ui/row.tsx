/**
 * 2.0 list row (STYLE-GUIDE v2.0 §3.12 `.row`; class `.lrow` while the 1.x `.row` still exists): 80 px tappable row,
 * surface, r-l, e-1: 52 px disc · name (hero role) · optional sub (caption, dropped at big-text) · chevron.
 * Place rows put a <PlacePlate variant="row"> in `name`. Used by Home (常去的地方, 回家) and Settings.
 */
import type { ComponentChildren } from 'preact';
import { Icon, type IconName } from './icons';

export type DiscTone = 'primary' | 'jade' | 'sun' | 'sky' | 'quiet';

/** Place discs reuse the soft pairs (§1.1): home primary-soft, clinic jade-soft, market saffron-soft, family ride. */
export function Disc({ icon, tone = 'primary', big = false }: { icon: IconName; tone?: DiscTone; big?: boolean }) {
  return (
    <span class={`disc ${tone}${big ? ' big' : ''}`} aria-hidden="true">
      <Icon name={icon} />
    </span>
  );
}

export interface RowProps {
  icon?: IconName;
  tone?: DiscTone;
  name: ComponentChildren;
  sub?: ComponentChildren;
  chevron?: boolean;
  onClick?: () => void;
  onContextMenu?: (e: MouseEvent) => void;
  ariaLabel?: string;
  testid?: string;
}

export function Row(p: RowProps) {
  return (
    <button type="button" class="lrow" data-testid={p.testid} aria-label={p.ariaLabel} onClick={p.onClick} onContextMenu={p.onContextMenu}>
      {p.icon && <Disc icon={p.icon} tone={p.tone} />}
      <span class="nm">
        <span class="n">{p.name}</span>
        {p.sub && <span class="sub x-big">{p.sub}</span>}
      </span>
      {p.chevron !== false && <Icon name="chev" cls="chev" />}
    </button>
  );
}
