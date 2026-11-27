/**
 * 2.0 place plate (STYLE-GUIDE v2.0 §3.1, `.pl`): how we write every place name.
 *   zh UI: line 1 = zh name (alias / zh-place DB), line 2 = English as printed (lang="en").
 *          No zh name → the English name moves up to line 1 and line 2 is omitted (never translated, D22).
 *   en UI: line 1 = English, line 2 = zh (lang="zh-CN", ink-2) when known.
 * Code boxes, only what we have, in this order: area (dropped at big-text) · postal · stop code · station codes (line tags).
 * Screen readers get one sentence; codes are read digit by digit.
 * Also: <BusNo> (ink block, §1.1) and <LineTag> (10 px stripe + code, §1.1).
 */
import type { UiLang } from '../state/store';
import { spaced, v2t } from '../i18n/v20ui';

export type PlateVariant = 'row' | 'answer' | 'title' | 'sun';

/** A line chip: `colorToken` is the design token name from the engine (e.g. "line-ns"). */
export interface LineRef {
  code: string;
  colorToken: string;
}

export interface PlaceView {
  zh?: string;
  en: string;
  /** OneMap planning area / estate, as printed (uppercase). */
  area?: string;
  /** 6-digit postal code. */
  postal?: string;
  /** 5-digit bus stop code. */
  stopCode?: string;
  /** Station codes as line tags ("NS20"). */
  stations?: LineRef[];
}

export interface PlacePlateProps extends PlaceView {
  lang: UiLang;
  variant?: PlateVariant;
  /** Wrapping element; `h1` for screen titles. */
  tag?: 'div' | 'span' | 'h1' | 'h2';
  /** false = no code boxes (the caller says area/postal in a sentence instead, e.g. the answer card hint). */
  codes?: boolean;
  testid?: string;
}

const clean = (s: string | undefined) => (s && s.trim() ? s.trim() : undefined);

/** The two visible lines, per the D22 rule (exported for tests and for screens that need the text). */
export function plateLines(lang: UiLang, p: Pick<PlaceView, 'zh' | 'en'>): { main: string; mainLang: 'zh-CN' | 'en'; second?: string; secondLang?: 'zh-CN' | 'en' } {
  const zh = clean(p.zh);
  const en = clean(p.en) ?? '';
  if (lang === 'en') return zh && zh !== en ? { main: en, mainLang: 'en', second: zh, secondLang: 'zh-CN' } : { main: en, mainLang: 'en' };
  return zh ? { main: zh, mainLang: 'zh-CN', second: en && en !== zh ? en : undefined, secondLang: 'en' } : { main: en, mainLang: 'en' };
}

/** One screen-reader sentence: "陈笃生医院，Tan Tock Seng Hospital，NOVENA，邮区 3 0 8 4 3 3". */
export function plateSr(lang: UiLang, p: PlaceView): string {
  const l = plateLines(lang, p);
  const sep = lang === 'zh' ? '，' : ', ';
  const parts = [l.main, l.second, clean(p.area)];
  const postal = clean(p.postal);
  if (postal) parts.push(v2t(lang, 'plate_postal', { d: spaced(postal) }));
  const stop = clean(p.stopCode);
  if (stop) parts.push(v2t(lang, 'plate_stop', { d: spaced(stop) }));
  for (const s of p.stations ?? []) parts.push(s.code);
  return parts.filter(Boolean).join(sep);
}

export function hasCodes(p: PlaceView): boolean {
  return !!(clean(p.area) || clean(p.postal) || clean(p.stopCode) || p.stations?.length);
}

export function PlacePlate(p: PlacePlateProps) {
  const v = p.variant ?? 'row';
  const l = plateLines(p.lang, p);
  const T = p.tag ?? 'div';
  const codes = p.codes !== false && v !== 'title' && v !== 'sun' && hasCodes(p);
  return (
    <T class={`pl ${v === 'row' ? 'pl-row' : v === 'answer' ? 'pl-answer' : v}`} data-testid={p.testid}>
      <span class="sr">{plateSr(p.lang, p)}</span>
      <span class="z kp" lang={l.mainLang} aria-hidden="true">
        {l.main}
      </span>
      {l.second && (
        <span class="e" lang={l.secondLang} aria-hidden="true">
          {l.second}
        </span>
      )}
      {codes && (
        <span class="codes" aria-hidden="true">
          {clean(p.area) && <span class="code area">{clean(p.area)}</span>}
          {clean(p.postal) && <span class="code">{clean(p.postal)}</span>}
          {clean(p.stopCode) && <span class="code">{clean(p.stopCode)}</span>}
          {(p.stations ?? []).map((s) => (
            <LineTag key={s.code} line={s} />
          ))}
        </span>
      )}
    </T>
  );
}

/** Bus number badge (`.busno`): c-ink block, c-ink-inv number, 600. */
export function BusNo({ n }: { n: string }) {
  return <span class="busno">{n}</span>;
}

/** Token name → CSS colour; anything but a `line-*` token falls back to c-line (never a raw value). */
export const lineColor = (token: string) => (/^line-[a-z]+$/.test(token) ? `var(--${token})` : 'var(--c-line)');

/** Line tag (`.lt`): 10 px official colour stripe + code in ink on surface; never colour-only. `lit` = saffron halo (sign cards). */
export function LineTag({ line, lit = false }: { line: LineRef; lit?: boolean }) {
  return (
    <span class={lit ? 'lt lit' : 'lt'}>
      <i style={{ background: lineColor(line.colorToken) }} />
      <span>{line.code}</span>
    </span>
  );
}
