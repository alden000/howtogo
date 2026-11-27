/** Map theme helper (main.tsx, GuideMap). The panel component lives in MapPanelView.tsx (lazy chunks only). */
export function isDark(theme: 'auto' | 'light' | 'dark'): boolean {
  if (theme !== 'auto') return theme === 'dark';
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}
