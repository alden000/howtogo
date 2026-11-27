/**
 * Shared UI pieces built to STYLE-GUIDE §1.4/§5: icon sprite, wordmark, app bar with Back,
 * sheet shell, toast. Markup and class names mirror creative/prototype/index.html.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { signal } from '@preact/signals';
import { useServices, useT } from '../context';
import { log } from '../log';

export { Icon, IconSprite, type IconName } from './icons';
import { Icon, type IconName } from './icons';
import { SheetFrame } from './sheet';

/**
 * Logo B "去 seal" master at small sizes: the favicon geometry (creative/logo/final/favicon.svg, STYLE-GUIDE §0).
 * Hex values are literal on purpose: the seal is the same in both themes.
 */
function SealSvg({ pulse = false, cls }: { pulse?: boolean; cls?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" class={cls}>
      <rect width="512" height="512" rx="96" fill="#9A3412" />
      <g fill="none" stroke="#FBF5EC" stroke-width="64" stroke-linecap="round" stroke-linejoin="round">
        <path d="M256 64V192" />
        <path d="M192 96H320" />
        <path d="M96 192H416" />
        <path d="M256 288L160 416H288" />
      </g>
      <circle cx="384" cy="408" r="48" fill="#FFD23F" class={pulse ? 'seal-dot' : undefined} />
    </svg>
  );
}

export function Seal({ pulse = false }: { pulse?: boolean }) {
  return <SealSvg pulse={pulse} cls="seal" />;
}

/** §6b state panel: icon tile → headline (polite live region) → body → buttons. */
export function StatePanel(props: { id: string; icon: IconName; title: string; body?: string; children?: ComponentChildren; quiet?: boolean }) {
  useStateHook(props.id);
  return (
    <div class="state" data-testid={`state-${props.id}`}>
      <span class="stile" aria-hidden="true">
        <Icon name={props.icon} />
      </span>
      {/* quiet: the screen announces the outcome itself (1.1 H2), so the title is not a second live region. */}
      <p class="t-headline" role={props.quiet ? undefined : 'status'} aria-live={props.quiet ? undefined : 'polite'}>
        {props.title}
      </p>
      {props.body && <p class="sbody">{props.body}</p>}
      {props.children && <div class="opts">{props.children}</div>}
    </div>
  );
}

/** M5 UI-2 L6 (6f.6): the "需要网络 / Needs internet" caption second line on controls that need the network. */
export function NeedsNet() {
  const t = useT();
  return (
    <span class="neednet" data-testid="needs-net">
      <Icon name="wifi-off" />
      {t('need_net')}
    </span>
  );
}

/** Numbered how-to steps (F2/F6): body size, number in a 32px primary-soft disc. */
export function NumSteps({ items }: { items: string[] }) {
  return (
    <ol class="numsteps">
      {items.map((x) => (
        <li>{x}</li>
      ))}
    </ol>
  );
}

/** The wordmark is Home's h1; on pages with their own h1 (About, /setup, sheets) it is plain text (`tag="p"`, AC 13). */
/** `size={72}`: the L2 About seal (6f.2); everywhere else 44 px. */
export function Wordmark({ name, tag = 'h1', size }: { name: string; tag?: 'h1' | 'p'; size?: 72 }) {
  const T = tag;
  return (
    <T class={size ? `wordmark wm${size}` : 'wordmark'}>
      <SealSvg />
      <span>{name}</span>
    </T>
  );
}

/** App bar with the labelled in-app Back button (§6: Back follows the in-app stack). */
export function Bar({ children, onBack }: { children?: ComponentChildren; onBack?: () => void }) {
  const { router } = useServices();
  const t = useT();
  return (
    <header class="bar">
      <button type="button" class="backbtn" data-testid="back" aria-label={t('back')} onClick={() => (onBack ? onBack() : router.back())}>
        <Icon name="back" />
        <span>{t('back')}</span>
      </button>
      <span class="grow" />
      {children}
    </header>
  );
}

/** Help button for bars → H9 Help sheet (M2 subset, OQ4). Behind flag `help` (on from M2). */
export function HelpButton() {
  const { router, flags } = useServices();
  const t = useT();
  if (!flags.has('help')) return null;
  return (
    <button type="button" class="iconbtn" data-testid="bar-help" onClick={() => router.openSheet('help')}>
      <Icon name="help" />
      {t('help')}
    </button>
  );
}

/** Bottom sheet (2.0 §3.11, markup in ui/sheet.tsx SheetFrame): a history entry, so Back, Escape or the scrim closes it. */
export function Sheet(props: { id: string; title: string; close?: boolean; top?: ComponentChildren; children: ComponentChildren }) {
  const { router } = useServices();
  const t = useT();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    // M5 AC 12: focus moves into the sheet and back to its trigger when it closes (same screen only).
    const trigger = document.activeElement as HTMLElement | null;
    const path = router.route.value.path;
    // 2.0 integration: a sheet always opens at its top (H9 opened scrolled: focus scrolled the sheet to the dialog box).
    ref.current?.focus({ preventScroll: true });
    if (ref.current) ref.current.scrollTop = 0;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && router.closeSheet();
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
      if (trigger && trigger !== document.body && router.route.value.path === path)
        setTimeout(() => trigger.isConnected && !document.querySelector('.sheet') && trigger.focus({ preventScroll: true }));
    };
  }, []);
  return (
    <SheetFrame id={props.id} title={props.title} closeLabel={t('close')} onClose={props.close !== false ? () => router.closeSheet() : undefined} onScrim={() => router.closeSheet()} top={props.top} sheetRef={ref}>
      {props.children}
    </SheetFrame>
  );
}

/** Polite live region (`#live`, 6c shared rules): one announcement per moment. */
export const liveText = signal('');
export function announce(text: string) {
  liveText.value = '';
  queueMicrotask(() => (liveText.value = text));
}
export function LiveRegion() {
  return (
    <div id="live" class="sr" aria-live="polite" data-testid="live">
      {liveText.value}
    </div>
  );
}

/** Toast (§5.7): ink card, check icon, role=status, 3.6 s. */
export const toast = signal<{ text: string; id: string; n: number } | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastN = 0;
export function showToast(id: string, text: string, ms = 3600) {
  clearTimeout(toastTimer);
  toast.value = { id, text, n: ++toastN };
  log(`state:toast-${id}`);
  toastTimer = setTimeout(() => (toast.value = null), ms);
}

export function Toast() {
  const v = toast.value;
  if (!v) return null;
  return (
    <div class="toast" role="status" data-testid={`toast-${v.id}`} key={v.n}>
      <Icon name="check" />
      <span>{v.text}</span>
    </div>
  );
}

/** Logs a `state:` test hook line whenever `name` changes (change-only, like screen:). */
export function useStateHook(name: string | null) {
  useEffect(() => {
    if (name) log(`state:${name}`);
  }, [name]);
}
