/**
 * 2.0 sheet frame (STYLE-GUIDE v2.0 §3.11): bottom sheet on the scrim, c-canvas, r-xl top corners, padding s-5,
 * max height 92 %, scrolls inside; title (`title` role) + ✕ (56 px, 关上 / Close) in a bar.
 * Markup only (props, no services). The app's <Sheet> in ui/kit.tsx wraps this with the router (every sheet is a
 * history entry; Back / scrim / Escape close the topmost) and the focus rules (M5 AC 12). Screens use kit <Sheet>.
 */
import type { ComponentChildren, Ref } from 'preact';
import { Icon } from './icons';

export interface SheetFrameProps {
  id: string;
  title: ComponentChildren;
  /** Close button label (关上 / Close); omit `onClose` to hide the ✕. */
  closeLabel: string;
  onClose?: () => void;
  /** Scrim tap; defaults to onClose. */
  onScrim?: () => void;
  /** Content above the title bar (e.g. a hero picture). */
  top?: ComponentChildren;
  children: ComponentChildren;
  sheetRef?: Ref<HTMLElement>;
  /** Render in flow (gallery / tests) instead of over the stage. */
  inline?: boolean;
}

export function SheetFrame(p: SheetFrameProps) {
  const titleId = `${p.id}-title`;
  return (
    <div class={p.inline ? 'sheetwrap inline' : 'sheetwrap'}>
      <div class="scrim" aria-hidden="true" onClick={p.onScrim ?? p.onClose} />
      <section ref={p.sheetRef} class="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} data-testid={`sheet-${p.id}`}>
        {p.top}
        <div class="sheethead">
          <h2 id={titleId}>{p.title}</h2>
          {p.onClose && (
            <button type="button" class="iconbtn" data-testid="sheet-close" aria-label={p.closeLabel} onClick={p.onClose}>
              <Icon name="close" />
            </button>
          )}
        </div>
        {p.children}
      </section>
    </div>
  );
}
