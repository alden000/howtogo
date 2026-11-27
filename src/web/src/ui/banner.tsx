/**
 * 2.0 banner (STYLE-GUIDE v2.0 §3.9, `.bnr`; the 1.x `.banner` keeps its name until its screens are rebuilt):
 * ONE sentence, never more. surface, 8 px left rule, r-m, 28 px icon, body text with optional 600 key words,
 * optional single action as a 56 px quiet button inside the banner on its own line, optional ✕ 56 px.
 * Tones: dis (disruption, saffron rule) · upd (update, jade rule) · ok (resume/killed, jade rule) · sample (saffron-soft fill).
 * Lives in flow (never over a map, never sticky). One banner at a time is the screen's job.
 */
import type { UiLang } from '../state/store';
import { v2t } from '../i18n/v20ui';
import { Icon, type IconName } from './icons';

export type BannerTone = 'dis' | 'upd' | 'ok' | 'sample';

export interface BannerProps {
  lang: UiLang;
  tone: BannerTone;
  icon: IconName;
  /** The one sentence. */
  text: string;
  /** Words inside `text` to set in 600 (first occurrence). */
  strong?: string;
  action?: { label: string; onClick: () => void; testid?: string };
  onClose?: () => void;
  testid?: string;
}

/** True when `s` is at most one sentence: no sentence end (。！？.!?) followed by more text. */
export function isOneSentence(s: string): boolean {
  return !/[。！？!?]\s*\S|\.\s+\S/.test(s.trim());
}

function Text({ text, strong }: { text: string; strong?: string }) {
  const i = strong ? text.indexOf(strong) : -1;
  if (!strong || i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <b>{strong}</b>
      {text.slice(i + strong.length)}
    </>
  );
}

export function Banner(p: BannerProps) {
  if (import.meta.env.DEV && !isOneSentence(p.text)) console.warn(`Banner: more than one sentence: "${p.text}" (STYLE-GUIDE §3.9)`);
  return (
    <div class={`bnr ${p.tone}`} role="status" data-testid={p.testid ?? 'banner'}>
      <Icon name={p.icon} />
      <p class="bx">
        <Text text={p.text} strong={p.strong} />
      </p>
      {p.onClose && (
        <button type="button" class="roundb x" aria-label={v2t(p.lang, 'close')} data-testid="banner-close" onClick={p.onClose}>
          <Icon name="close" />
        </button>
      )}
      {p.action && (
        <button type="button" class="bt quiet inline bact" data-testid={p.action.testid} onClick={p.action.onClick}>
          {p.action.label}
        </button>
      )}
    </div>
  );
}
