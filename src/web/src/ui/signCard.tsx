/**
 * 2.0 sign cards (STYLE-GUIDE v2.0 §3.2, M7 AC 36–38): "what she will see", drawn from data, never a photo or a livery.
 * Consumes the engine's sign view models (`@howtogo/shared/signs`: BusStopSign, StationSign, poleServices).
 * Every field is optional in the data and is simply left out when missing; when the card's key field is missing
 * the component renders nothing (the instruction stands alone). Colours are fixed (--sg-*), they do not theme.
 *
 *   pole      bus stop:   pole + ink plate: bus icon, stop name as printed, stop code, ≤ 6 services then "+N" (her bus lit)
 *   platform  board train: ink plate: line tag, "往 X 方向" (X lit), station en · zh code
 *   exit      MRT exit:   saffron box with the exit code + paper line "Exit B · {text}"
 *   change    interchange: [NS] → [CC] (to-line lit), "Circle Line · towards X"
 *   dest      destination: saffron place plate (plate--sun)
 *
 * LAZY ONLY: imports @howtogo/shared/signs (route/guidance chunks). Never import this from Home.
 */
import type { ComponentChildren } from 'preact';
import { poleServices, type BusStopSign, type StationSign } from '@howtogo/shared/signs';
import type { UiLang } from '../state/store';
import { spaced, v2t } from '../i18n/v20ui';
import { Icon } from './icons';
import { LineTag, PlacePlate, plateLines, type LineRef } from './plate';

/** A line with its display name (from the engine's line table, e.g. lineByCode(code).name). */
export interface NamedLine extends LineRef {
  name?: string;
}

export type SignCardProps =
  | { kind: 'pole'; lang: UiLang; sign: BusStopSign; lead?: boolean }
  | { kind: 'platform'; lang: UiLang; sign: StationSign; towards?: string; lineName?: string; lead?: boolean }
  | { kind: 'exit'; lang: UiLang; sign: StationSign; text?: string; lead?: boolean }
  | { kind: 'change'; lang: UiLang; from: NamedLine; to: NamedLine; towards?: string; lead?: boolean }
  | { kind: 'dest'; lang: UiLang; zh?: string; en: string; lead?: boolean };

const t = (s: string | undefined) => (s && s.trim() ? s.trim() : undefined);

/** True when the card has the data it needs (otherwise SignCard renders nothing). */
export function signCardHasData(p: SignCardProps): boolean {
  switch (p.kind) {
    case 'pole':
      return !!t(p.sign.name);
    case 'platform':
      return !!p.sign.rideLine && !!t(p.sign.en);
    case 'exit':
      return !!t(p.sign.exit?.code);
    case 'change':
      return !!t(p.from.code) && !!t(p.to.code);
    case 'dest':
      return !!t(p.en) || !!t(p.zh);
  }
}

/** The one SR sentence (§3.2): "牌子上写着：Toa Payoh Int，车站编号 5 2 0 0 9，你坐 139 号". */
export function signCardSr(p: SignCardProps): string {
  const { lang } = p;
  const sep = lang === 'zh' ? '，' : ', ';
  const parts: (string | undefined)[] = [];
  switch (p.kind) {
    case 'pole': {
      parts.push(t(p.sign.name));
      if (t(p.sign.code)) parts.push(v2t(lang, 'sign_stop', { code: spaced(p.sign.code!) }));
      if (t(p.sign.highlight)) parts.push(v2t(lang, 'sign_mybus', { n: p.sign.highlight! }));
      break;
    }
    case 'platform': {
      parts.push(p.lineName ?? p.sign.rideLine?.code);
      if (t(p.towards)) parts.push(v2t(lang, 'sign_towards', { x: p.towards!.trim() }));
      parts.push([t(p.sign.en), t(p.sign.zh), t(p.sign.code)].filter(Boolean).join(' '));
      break;
    }
    case 'exit':
      parts.push(v2t(lang, 'sign_exit_sr', { x: p.sign.exit!.code }), t(p.text));
      break;
    case 'change':
      parts.push(v2t(lang, 'sign_change_sr', { from: p.from.name ?? p.from.code, to: p.to.name ?? p.to.code }));
      if (t(p.towards)) parts.push(v2t(lang, 'sign_towards', { x: p.towards!.trim() }));
      break;
    case 'dest': {
      const l = plateLines(lang, { zh: p.zh, en: p.en });
      parts.push(v2t(lang, 'sign_dest_sr', { name: [l.main, l.second].filter(Boolean).join(sep) }));
      return parts.join('');
    }
  }
  return v2t(lang, 'sign_says', { text: parts.filter(Boolean).join(sep) });
}

/** "你会看到这个牌子：" (short form at big-text). */
export function SignLead({ lang }: { lang: UiLang }) {
  return (
    <p class="see">
      <span class="not-big">{v2t(lang, 'see')}</span>
      <span class="only-big" aria-hidden="true">
        {v2t(lang, 'see_s')}
      </span>
    </p>
  );
}

function Towards({ lang, x }: { lang: UiLang; x: string }) {
  const [a, b] = v2t(lang, 'sign_towards', { x: '\u0000' }).split('\u0000');
  return (
    <>
      {a}
      <u lang="en">{x}</u>
      {b}
    </>
  );
}

/** A line chip on a sign (`sign-line`, one per chip). */
const Line = ({ line, lit }: { line: LineRef; lit?: boolean }) => (
  <span data-testid="sign-line" class="sl">
    <LineTag line={line} lit={lit} />
  </span>
);

export type SignCardViewProps = SignCardProps & {
  /** Drawn for H6 "outside the window" (class `inv`). */
  inv?: boolean;
  /** Lead line text instead of 你会看到这个牌子： (e.g. 窗外会看到这个牌子). */
  leadText?: string;
};

/**
 * Sign card with its lead line and the QA testids inside (sign-name, sign-code, sign-service + data-lit, sign-more,
 * sign-road, sign-exit, sign-en, sign-zh, sign-line). Renders nothing when the data is missing (AC 38: never invent).
 * 2.0 integration: one implementation (round B's local variant folded in).
 */
export function SignCard(p: SignCardViewProps) {
  if (!signCardHasData(p)) return null;
  const sr = signCardSr(p);
  const frame = (kind: string, body: ComponentChildren, pole = true) => (
    <div class={`signcard ${kind}${p.inv ? ' inv' : ''}`} role="img" aria-label={sr} data-testid="signcard" data-kind={kind}>
      {pole && <span class="pole" />}
      {body}
    </div>
  );
  let card: ComponentChildren;
  switch (p.kind) {
    case 'pole': {
      const s = p.sign;
      const svc = poleServices(s, 6);
      card = frame(
        'pole',
        <div class="plate">
          <span class="sn" lang="en">
            <Icon name="bus" />
            <span data-testid="sign-name">{s.name.trim()}</span>
          </span>
          {t(s.code) && (
            <span class="sc" data-testid="sign-code">
              {s.code}
            </span>
          )}
          {svc.shown.length > 0 && (
            <span class="svc">
              {svc.shown.map((n) => (
                <span key={n} class={n === s.highlight ? 'me' : 'x-big'} data-testid="sign-service" data-lit={n === s.highlight ? '1' : undefined}>
                  {n}
                </span>
              ))}
              {svc.more > 0 && (
                <span class="more x-big" data-testid="sign-more">
                  {v2t(p.lang, 'sign_more', { n: svc.more })}
                </span>
              )}
            </span>
          )}
          {t(s.road) && (
            <span class="sc x-big" lang="en" data-testid="sign-road">
              {s.road!.trim()}
            </span>
          )}
        </div>,
      );
      break;
    }
    case 'platform': {
      const s = p.sign;
      card = frame(
        'platform',
        <div class="plate">
          <span class="chg">
            <Line line={s.rideLine!} />
            {t(p.lineName) && <span class="x-big">{p.lineName}</span>}
          </span>
          {t(p.towards) && (
            <span class="tw">
              <Towards lang={p.lang} x={p.towards!.trim()} />
            </span>
          )}
          <span class="sc">
            <span lang="en" data-testid="sign-en">
              {s.en.trim()}
            </span>
            {t(s.zh) && (
              <>
                {' · '}
                <span lang="zh-CN" data-testid="sign-zh">
                  {s.zh}
                </span>
              </>
            )}
            {t(s.code) && <> {s.code}</>}
          </span>
        </div>,
      );
      break;
    }
    case 'exit': {
      const code = p.sign.exit!.code.trim();
      card = frame(
        'exit',
        <>
          <span class="exitbox" lang="en" data-testid="sign-exit">
            {code}
          </span>
          <div class="plate">
            <span class="sn" lang="en">
              {v2t(p.lang, 'sign_exit', { x: code })}
              {t(p.text) && <> · {p.text!.trim()}</>}
            </span>
          </div>
        </>,
        false,
      );
      break;
    }
    case 'change':
      card = frame(
        'change',
        <div class="plate">
          <span class="chg">
            <Line line={p.from} /> <span aria-hidden="true">→</span> <Line line={p.to} lit />
          </span>
          {(t(p.to.name) || t(p.towards)) && (
            <span class="tw">
              {t(p.to.name)}
              {t(p.to.name) && t(p.towards) && ' · '}
              {t(p.towards) && <Towards lang={p.lang} x={p.towards!.trim()} />}
            </span>
          )}
        </div>,
      );
      break;
    case 'dest':
      card = (
        <div class="signcard dest" role="img" aria-label={sr} data-testid="signcard" data-kind="dest">
          <PlacePlate lang={p.lang} zh={p.zh} en={p.en} variant="sun" tag="span" />
        </div>
      );
      break;
  }
  return (
    <>
      {p.lead !== false && (p.leadText ? <p class="see">{p.leadText}</p> : <SignLead lang={p.lang} />)}
      {card}
    </>
  );
}
