/**
 * 1.2.2 (owner bug, S2): on a Samsung Android phone with the app installed (standalone, no browser bar) and large
 * text, Home's bottom dock was cropped below the screen: `100dvh` was taller than the area actually visible.
 * We measure the visible height and publish it as `--app-h` (px) on <html>; body and .stage use
 * `height: var(--app-h, 100dvh)`, so every screen's dock / bottom sheet sits inside the real visible area.
 *
 * Visible height = the smallest trustworthy measurement of: layout viewport (innerHeight), the visual viewport
 * (not while pinch-zoomed: its height then shrinks with the zoom, not with the screen) and, in standalone mode only,
 * screen.availHeight (the screen minus the system bars; a viewport taller than that runs under the nav bar).
 */

interface Win {
  innerHeight: number;
  visualViewport?: { height: number; scale: number; addEventListener(t: 'resize', f: () => void): void } | null;
  screen?: { availHeight?: number };
  matchMedia?: (q: string) => { matches: boolean };
}

export function visibleHeight(win: Win): number | null {
  const cands: number[] = [];
  if (win.innerHeight > 0) cands.push(win.innerHeight);
  const vv = win.visualViewport;
  if (vv && vv.height > 0 && Math.abs(vv.scale - 1) < 0.01) cands.push(vv.height);
  const standalone = !!win.matchMedia?.('(display-mode: standalone)').matches;
  const avail = win.screen?.availHeight ?? 0;
  if (standalone && avail > 0) cands.push(avail);
  if (!cands.length) return null;
  return Math.floor(Math.min(...cands));
}

/** Keeps `--app-h` current (visual-viewport resize, window resize, rotation). Returns the setter for tests. */
export function installViewportHeight(win: Window = window, root: HTMLElement = document.documentElement): () => void {
  let last = '';
  const set = () => {
    const h = visibleHeight(win);
    const v = h ? `${h}px` : '';
    if (v === last) return;
    last = v;
    if (v) root.style.setProperty('--app-h', v);
    else root.style.removeProperty('--app-h');
  };
  set();
  win.visualViewport?.addEventListener('resize', set);
  win.addEventListener('resize', set);
  win.addEventListener('orientationchange', set);
  return set;
}
