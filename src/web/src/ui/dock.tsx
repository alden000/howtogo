/**
 * 2.0 dock (STYLE-GUIDE v2.0 §3.11): the sticky bottom area for a screen's hero when content can scroll past it.
 * It is a flex child of `.screen` (never position:fixed), so it always sits inside the visible viewport:
 * body/.stage use `height: var(--app-h)` (1.2.2 fix, ui/viewport.ts). Put the scrolling content in `.scroll`
 * (flex:1; min-height:0) above it. The dock pads by max(s-4, safe-area + s-4) at the bottom.
 */
import type { ComponentChildren } from 'preact';

export function Dock({ children, testid, stack = false }: { children: ComponentChildren; testid?: string; stack?: boolean }) {
  return (
    <div class={stack ? 'dock stack' : 'dock'} data-testid={testid}>
      {children}
    </div>
  );
}
