/**
 * Round B local parts (docs/process/2.0-ui-contract.md §1 "build a local variant … prefixed with your round letter"):
 *  - `BSign`: the sign card with the QA testids inside (sign-name, sign-code, sign-service + data-lit, sign-more,
 *    sign-road, sign-line, sign-exit) and the pole road line. Same `.signcard` classes as ui/signCard.tsx (whose
 *    drawing has no testids and no road); the SR sentence and the missing-data rule come from ui/signCard.tsx.
 *  - `BStepCard`: the full-height step card with the SELECTORS testids (stepcard, step-no, instr, step-distance)
 *    and a disabled-aware 上一步 / 下一步. Same `.stepfull` classes and order as ui/stepCard.tsx.
 *  - `routeLegs`: routesModel timeline rows → RouteTimeline legs (words, never bare numbers).
 *  - `fetchSigns`: `/api/stops` once when a route is chosen, saved in `trip.v1.signs` (M7 AC 44).
 * Both components are flagged for the integration round (fold the testids/road into ui/).
 * LAZY ONLY (pulls @howtogo/shared/signs).
 */
import type { ComponentChildren } from 'preact';
import { busStopCodes, poleServices, type BusStopSign, type StationSign } from '@howtogo/shared/signs';
import type { Itinerary } from '@howtogo/shared';
import type { Services } from '../context';
import type { UiLang } from '../state/store';
import { v2t } from '../i18n/v20ui';
import { Icon } from '../ui/icons';
import { BusNo, LineTag, PlacePlate, type LineRef } from '../ui/plate';
import { SignLead, signCardHasData, signCardSr, type NamedLine, type SignCardProps } from '../ui/signCard';
import { stepTint, pocketKinds, type StepKind } from '../ui/stepCard';
import { fillParts, timelineSentence, type TimelineLeg } from '../ui/timeline';
import { rraw, type RKey } from '../i18n/routes20';
import type { TimelineRow } from './routesModel';
import { lineName } from '../transit/m3';
import { toLang } from '../state/store';
import { log } from '../log';

/** "11:56" (zh: 24 h, "大约 15:20 到") / "11:56 am" (en). */
export function hm(ms: number, lang: UiLang): string {
  return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-SG', { hour: 'numeric', minute: '2-digit', hour12: lang === 'en', timeZone: 'Asia/Singapore' }).format(ms);
}

// ------------------------------------------------------------------ sign card

const clean = (s: string | undefined) => (s && s.trim() ? s.trim() : undefined);

function Tw({ lang, x }: { lang: UiLang; x: string }) {
  const [a, b] = v2t(lang, 'sign_towards', { x: '\u0000' }).split('\u0000');
  return (
    <>
      {a}
      <u lang="en">{x}</u>
      {b}
    </>
  );
}

const Line = ({ line, lit }: { line: LineRef; lit?: boolean }) => (
  <span data-testid="sign-line" class="b-sl">
    <LineTag line={line} lit={lit} />
  </span>
);

/** Sign card + lead line, testids inside. `inv` = drawn inverted (H6 "outside the window"). Nothing without data. */
export function BSign(p: SignCardProps & { inv?: boolean; leadText?: string }) {
  if (!signCardHasData(p)) return null;
  const sr = signCardSr(p);
  const frame = (kind: string, body: ComponentChildren, pole = true) => (
    <div class={`signcard ${kind}${p.inv ? ' b-inv' : ''}`} role="img" aria-label={sr} data-testid="signcard" data-kind={kind}>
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
          {clean(s.code) && (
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
          {clean(s.road) && (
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
            {clean(p.lineName) && <span class="x-big">{p.lineName}</span>}
          </span>
          {clean(p.towards) && (
            <span class="tw">
              <Tw lang={p.lang} x={p.towards!.trim()} />
            </span>
          )}
          <span class="sc">
            <span lang="en" data-testid="sign-en">
              {s.en.trim()}
            </span>
            {clean(s.zh) && (
              <>
                {' · '}
                <span lang="zh-CN" data-testid="sign-zh">
                  {s.zh}
                </span>
              </>
            )}
            {clean(s.code) && <> {s.code}</>}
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
              {clean(p.text) && <> · {p.text!.trim()}</>}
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
          {(clean(p.to.name) || clean(p.towards)) && (
            <span class="tw">
              {clean(p.to.name)}
              {clean(p.to.name) && clean(p.towards) && ' · '}
              {clean(p.towards) && <Tw lang={p.lang} x={p.towards!.trim()} />}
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

/** Engine sign → card props for a step (never invents: the engine's sign is the only source). */
export function signProps(
  lang: UiLang,
  sign: BusStopSign | StationSign | undefined,
  o: { change?: NamedLine | undefined; towards?: string | undefined } = {},
): SignCardProps | null {
  if (!sign) return null;
  if (sign.kind === 'bus_stop') return { kind: 'pole', lang, sign };
  if (sign.role === 'alight' && sign.exit) return { kind: 'exit', lang, sign };
  const rl = sign.rideLine;
  if (o.change && rl) return { kind: 'change', lang, from: o.change, to: { ...rl, name: lineName(rl.code, toLang(lang)) }, ...(o.towards ? { towards: o.towards } : {}) };
  if (!rl) return null;
  return { kind: 'platform', lang, sign, lineName: lineName(rl.code, toLang(lang)), ...(o.towards ? { towards: o.towards } : {}) };
}

// ------------------------------------------------------------------ step card

export interface BStepCardProps {
  lang: UiLang;
  kind: StepKind;
  n: number;
  total: number;
  arrive?: string;
  /** "换车 · " before the step number (T6). */
  prefix?: string;
  onStepNo?: () => void;
  stepNoSr?: string;
  instruction: ComponentChildren;
  instructionShort?: ComponentChildren;
  instructionSr: string;
  instrLang?: string;
  distance?: ComponentChildren;
  count?: boolean;
  note?: ComponentChildren;
  /** Notes that must not push the step down (the screen-awake note, M34 review #1c). */
  noteBottom?: ComponentChildren;
  children?: ComponentChildren;
  action?: ComponentChildren;
  heading?: ComponentChildren;
  onAgain: () => void;
  onPrev: () => void;
  onNext: () => void;
  prevOff?: boolean;
  nextOff?: boolean;
  onLast?: () => void;
  onPocket?: () => void;
}

export function BStepCard(p: BStepCardProps) {
  const pocket = p.onPocket && pocketKinds.has(p.kind);
  return (
    <section class={`stepfull ${stepTint(p.kind)}`} aria-label={p.instructionSr} data-testid="stepcard" data-kind={p.kind}>
      {p.note}
      <button type="button" class="stepno" data-testid="step-no" aria-label={p.stepNoSr} onClick={p.onStepNo}>
        <span>
          {p.prefix && <span class="x-big">{p.prefix}</span>}
          {v2t(p.lang, 'step_of', { n: p.n, total: p.total })}
          {p.arrive && <span class="x-big">{v2t(p.lang, 'step_arrive', { time: p.arrive })}</span>}
        </span>
        <Icon name="chev" />
      </button>
      <div class="instrrow">
        <h1 class="instr kp" data-testid="instr" tabIndex={-1} lang={p.instrLang} aria-live="polite">
          {p.instructionShort ? (
            <>
              <span class="not-big">{p.instruction}</span>
              <span class="only-big" aria-hidden="true">
                {p.instructionShort}
              </span>
            </>
          ) : (
            p.instruction
          )}
        </h1>
        {p.heading}
      </div>
      {p.distance && (
        <p class={p.count ? 'bignum' : 'far'} data-testid="step-distance">
          {p.distance}
        </p>
      )}
      {p.children}
      <span class="spacer" />
      {p.action}
      <button type="button" class="bt again hero" data-testid="again" onClick={p.onAgain}>
        <Icon name="speaker" />
        {v2t(p.lang, 'again')}
      </button>
      <div class={pocket ? 'two three' : 'two'}>
        <button type="button" class="bt sec" data-testid="prev" aria-disabled={p.prevOff ? 'true' : undefined} onClick={() => !p.prevOff && p.onPrev()}>
          {v2t(p.lang, 'prev')}
        </button>
        {/* The last step keeps 下一步 tappable (it only says so): arriving is the runtime's call, never this button. */}
        <button type="button" class="bt sec" data-testid="next" onClick={() => (p.nextOff ? p.onLast?.() : p.onNext())}>
          {v2t(p.lang, 'next')}
        </button>
        {pocket && (
          <button type="button" class="bt quiet" data-testid="pocket" onClick={p.onPocket}>
            <Icon name="moon" />
            {v2t(p.lang, 'pocket')}
          </button>
        )}
      </div>
      {p.noteBottom}
    </section>
  );
}

// ------------------------------------------------------------------ timeline

/** routesModel rows → RouteTimeline legs. Only the last walk names where it ends ("走 1 分钟到医院"). */
export function routeLegs(rows: readonly TimelineRow[], lang: UiLang, destName?: string): TimelineLeg[] {
  const out: TimelineLeg[] = [];
  for (const r of rows) {
    if (r.kind === 'walk') out.push(r.toDest && destName ? { kind: 'walk', minutes: r.minutes, to: destName } : { kind: 'walk', minutes: r.minutes });
    else if (r.kind === 'bus') out.push({ kind: 'bus', bus: r.service, stops: r.stops });
    else if (r.kind === 'train') {
      const name = lineName(r.line, toLang(lang));
      out.push({ kind: 'train', line: { code: r.line, colorToken: r.colorToken }, ...(name !== r.line ? { name } : {}), ...(r.headsign ? { towards: r.headsign } : {}), stops: r.stops });
    }
  }
  return out;
}

/**
 * Local timeline (same `.tl` markup as ui/timeline.tsx): ONE drawing per row, the words that only the long form has
 * wrapped in `.x-big`, so each bus number / line tag exists once (the shared component draws both forms). SR: the
 * shared one-sentence form.
 */
export function BTimeline({ lang, legs, testid }: { lang: UiLang; legs: readonly TimelineLeg[]; testid?: string }) {
  const b = (x: string | number) => <b class="nb">{x}</b>;
  const row = (l: TimelineLeg) => {
    let key: RKey;
    let nodes: Record<string, ComponentChildren>;
    if (l.kind === 'walk') [key, nodes] = [l.to ? 't_walk_to' : 't_walk', { m: b(l.minutes), to: l.to }];
    else if (l.kind === 'bus') [key, nodes] = ['t_bus', { bus: <BusNo n={l.bus} />, s: b(l.stops) }];
    else if (l.kind === 'train') [key, nodes] = [l.towards ? 't_train' : 't_train_nt', { line: <LineTag line={l.line} />, name: l.name ?? '', towards: <span lang="en">{l.towards}</span>, s: b(l.stops) }];
    else return null;
    return rraw(lang, key)
      .split(/\[\[(.*?)\]\]/)
      .map((seg, i) => (i % 2 ? <span class="x-big">{fillParts(seg, nodes)}</span> : fillParts(seg, nodes)));
  };
  return (
    <div class="tlwrap" data-testid={testid ?? 'timeline'}>
      <p class="sr">{timelineSentence(lang, legs)}</p>
      <ol class="tl" aria-hidden="true">
        {legs.map((l, i) => (
          <li key={i} class={l.kind === 'bus' || l.kind === 'train' ? 'r' : 'w'} data-kind={l.kind}>
            <span class="td">
              <Icon name={l.kind === 'bus' ? 'bus' : l.kind === 'train' ? 'train' : 'walk'} />
            </span>
            <span class="t">{row(l)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ------------------------------------------------------------------ /api/stops (AC 44)

/**
 * Fetch the stop index rows for the chosen route once and keep them in `trip.v1.signs` (the trip may start a moment
 * later than the reply, or before it: whichever is last writes). Offline or failing → no rows; the cards fall back to
 * OneMap's names and codes (never invented).
 */
export function fetchSigns(s: Pick<Services, 'api' | 'store'>, it: Itinerary): void {
  const codes = busStopCodes(it);
  if (!codes.length || !s.api.stops) return;
  void s.api
    .stops(codes)
    .then((body) => {
      if (!body || !Array.isArray(body.stops)) return;
      const signs = { asOf: body.asOf ?? null, stops: body.stops };
      const put = () => {
        const tr = s.store.trip.peek();
        if (!tr || tr.itinerary.id !== it.id) return false;
        s.store.patchTrip((t) => ({ ...t, signs }));
        return true;
      };
      if (put()) return;
      let n = 0;
      const id = setInterval(() => {
        if (put() || ++n > 40) clearInterval(id);
      }, 250);
    })
    .catch(() => log('signs:none'));
}
