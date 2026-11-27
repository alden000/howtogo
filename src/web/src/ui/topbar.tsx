/**
 * 2.0 top bar (STYLE-GUIDE v2.0 §3.12, frames §4.0). Two layouts, chosen by whether there is a Back:
 *  - with Back (Search, Routes, Settings, sheets-as-screens): [返回] ……… [extras] [帮忙]
 *  - without Back (Guidance, H6, H12): [帮忙] ……… [extras] [结束]
 * Chrome uses --tc (never more than 140 %). Props only (no services): the screen passes the handlers.
 */
import type { ComponentChildren } from 'preact';
import type { UiLang } from '../state/store';
import { v2t } from '../i18n/v20ui';
import { Icon } from './icons';

export interface TopBarProps {
  lang: UiLang;
  /** Back (left). Omit on screens without Back (guidance): Help then sits left. */
  onBack?: () => void;
  /** Help pill (帮忙). Omit to hide (e.g. the help sheet itself). */
  onHelp?: () => void;
  /** End (结束), right; only used without Back. */
  onEnd?: () => void;
  /** Extra right-side controls (e.g. the mute round button), placed before Help/End. */
  children?: ComponentChildren;
  /** Visible Back text override (default 返回 / Back). */
  backLabel?: string;
}

export function BackButton({ lang, onBack, label }: { lang: UiLang; onBack: () => void; label?: string }) {
  return (
    <button type="button" class="bt sec inline backpill" data-testid="back" onClick={onBack}>
      <Icon name="back" />
      <span>{label ?? v2t(lang, 'back')}</span>
    </button>
  );
}

export function HelpPill({ lang, onHelp, icon = false }: { lang: UiLang; onHelp: () => void; icon?: boolean }) {
  return (
    <button type="button" class="helpbtn" data-testid="bar-help" onClick={onHelp}>
      {icon && <Icon name="help" />}
      {v2t(lang, 'help')}
    </button>
  );
}

export function EndButton({ lang, onEnd }: { lang: UiLang; onEnd: () => void }) {
  return (
    <button type="button" class="endbtn" data-testid="end" onClick={onEnd}>
      {v2t(lang, 'end')}
    </button>
  );
}

export function TopBar(p: TopBarProps) {
  const back = !!p.onBack;
  return (
    <header class="topbar">
      {back ? <BackButton lang={p.lang} onBack={p.onBack!} label={p.backLabel} /> : p.onHelp && <HelpPill lang={p.lang} onHelp={p.onHelp} icon />}
      <span class="r">
        {p.children}
        {back && p.onHelp && <HelpPill lang={p.lang} onHelp={p.onHelp} />}
        {!back && p.onEnd && <EndButton lang={p.lang} onEnd={p.onEnd} />}
      </span>
    </header>
  );
}

/** 56 px round icon button for bars (mute, clear, mic). Always labelled. */
export function RoundButton({ icon, label, onClick, testid }: { icon: Parameters<typeof Icon>[0]['name']; label: string; onClick: () => void; testid?: string }) {
  return (
    <button type="button" class="roundb" aria-label={label} data-testid={testid} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}
