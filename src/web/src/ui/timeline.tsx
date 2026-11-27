/**
 * 2.0 route timeline (STYLE-GUIDE v2.0 §3.6, `.tl`): one row per leg, words never bare numbers (audit #8).
 *   走 4 分钟 · 坐 [139] 号巴士，6 站 · 坐 [NS] 南北线，往 Marina South Pier 方向，3 站 · 在 Newton 换 [DT] 滨海市区线
 * 46 px dot tinted by kind (walk sage, ride sky) with its glyph, 4 px rail. Big-text: short forms (drop the vehicle word).
 * The visible list is aria-hidden; screen readers get one sentence ("走 4 分钟，然后坐 139 号巴士，6 站，然后…").
 * Bus numbers always sit in a .busno, lines always in a line tag.
 */
import type { ComponentChildren } from 'preact';
import type { UiLang } from '../state/store';
import { v2t, type V2Key } from '../i18n/v20ui';
import { Icon, type IconName } from './icons';
import { BusNo, LineTag, type LineRef } from './plate';

export type TimelineLeg =
  | { kind: 'walk'; minutes: number; to?: string }
  | { kind: 'bus'; bus: string; stops: number }
  | { kind: 'train'; line: LineRef; name?: string; towards?: string; stops: number }
  | { kind: 'change'; at: string; line: LineRef; name?: string };

/** Fill a copy template with nodes: "坐 {bus} 号巴士" + {bus: <BusNo/>} → ["坐 ", <BusNo/>, " 号巴士"]. */
export function fillParts(template: string, nodes: Record<string, ComponentChildren>): ComponentChildren[] {
  const out: ComponentChildren[] = [];
  let last = 0;
  for (const m of template.matchAll(/\{(\w+)\}/g)) {
    if (m.index! > last) out.push(template.slice(last, m.index));
    out.push(m[1]! in nodes ? nodes[m[1]!] : m[0]);
    last = m.index! + m[0].length;
  }
  if (last < template.length) out.push(template.slice(last));
  return out;
}

interface LegCopy {
  long: V2Key;
  short?: V2Key;
  params: Record<string, string | number>;
}

function legCopy(l: TimelineLeg): LegCopy {
  switch (l.kind) {
    case 'walk':
      return l.to ? { long: 'tl_walk_to', short: 'tl_walk', params: { m: l.minutes, to: l.to } } : { long: 'tl_walk', params: { m: l.minutes } };
    case 'bus':
      return { long: 'tl_bus', short: 'tl_bus_s', params: { bus: l.bus, s: l.stops } };
    case 'train':
      return { long: l.towards ? 'tl_train' : 'tl_train_nt', short: 'tl_train_s', params: { line: l.line.code, name: l.name ?? '', towards: l.towards ?? '', s: l.stops } };
    case 'change':
      return { long: 'tl_change', short: 'tl_change_s', params: { at: l.at, line: l.line.code, name: l.name ?? '' } };
  }
}

/** Plain text of one leg (long form), used for the SR sentence. */
export function legText(lang: UiLang, l: TimelineLeg): string {
  const c = legCopy(l);
  return v2t(lang, c.long, c.params).replace(/\s{2,}/g, ' ').replace(/\s+([，,])/g, '$1').trim();
}

/** The whole route as one sentence (§3.6 SR). */
export function timelineSentence(lang: UiLang, legs: readonly TimelineLeg[]): string {
  return legs.map((l) => legText(lang, l)).join(v2t(lang, 'tl_then'));
}

function legNodes(l: TimelineLeg): Record<string, ComponentChildren> {
  const nb = (s: string | number) => <b class="nb">{s}</b>;
  switch (l.kind) {
    case 'walk':
      return { m: nb(l.minutes), to: l.to };
    case 'bus':
      return { bus: <BusNo n={l.bus} />, s: nb(l.stops) };
    case 'train':
      return { line: <LineTag line={l.line} />, name: l.name ?? '', towards: <span lang="en">{l.towards}</span>, s: nb(l.stops) };
    case 'change':
      return { at: <span lang="en">{l.at}</span>, line: <LineTag line={l.line} />, name: l.name ?? '' };
  }
}

const glyph = (l: TimelineLeg): IconName => (l.kind === 'bus' ? 'bus' : l.kind === 'train' ? 'train' : 'walk');

export function RouteTimeline({ lang, legs, testid }: { lang: UiLang; legs: readonly TimelineLeg[]; testid?: string }) {
  return (
    <div class="tlwrap" data-testid={testid ?? 'timeline'}>
      <p class="sr">{timelineSentence(lang, legs)}</p>
      <ol class="tl" aria-hidden="true">
        {legs.map((l, i) => {
          const c = legCopy(l);
          const nodes = legNodes(l);
          const ride = l.kind === 'bus' || l.kind === 'train';
          return (
            <li key={i} class={ride ? 'r' : 'w'} data-kind={l.kind}>
              <span class="td">
                <Icon name={glyph(l)} />
              </span>
              <span class="t">
                {c.short ? (
                  <>
                    <span class="not-big">{fillParts(v2t(lang, c.long, {}), nodes)}</span>
                    <span class="only-big">{fillParts(v2t(lang, c.short, {}), nodes)}</span>
                  </>
                ) : (
                  fillParts(v2t(lang, c.long, {}), nodes)
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
