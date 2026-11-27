/**
 * 2.0 route timeline (STYLE-GUIDE v2.0 §3.6, `.tl`): one row per leg, words never bare numbers (audit #8).
 *   走 4 分钟 · 坐 [139] 号巴士，6 站 · 坐 [NS] 南北线，往 Marina South Pier 方向，3 站 · 在 Newton 换 [DT] 滨海市区线
 * 46 px dot tinted by kind (walk sage, ride sky) with its glyph, 4 px rail. Big-text: the long-only words hide (.x-big).
 * The visible list is aria-hidden; screen readers get one sentence ("走 4 分钟，然后坐 139 号巴士，6 站，然后…").
 * Bus numbers always sit in a .busno, lines always in a line tag.
 */
import type { ComponentChildren } from 'preact';
import type { UiLang } from '../state/store';
import { v2t, type V2Key } from '../i18n/v20ui';
import { Icon, type IconName } from './icons';
import { BusNo, LineTag, type LineRef } from './plate';
import { NBSP, needsThin, THIN, typeset, UNIT_AFTER } from './text';

export type TimelineLeg =
  | { kind: 'walk'; minutes: number; to?: string }
  | { kind: 'bus'; bus: string; stops: number }
  | { kind: 'train'; line: LineRef; name?: string; towards?: string; stops: number }
  | { kind: 'change'; at: string; line: LineRef; name?: string };

/**
 * Fill a copy template with nodes: "坐 {bus} 号巴士" + {bus: <BusNo/>} → ["坐 ", <BusNo/>, " 号巴士"].
 * Typesetting (M-9, ui/text.ts): a node followed by its unit (" 站", " 分钟", " stops") is wrapped with the unit in
 * one `.nb`; a string param that meets Chinese gets a thin space ("到{to}" → "到 Raffles Place").
 */
export function fillParts(template: string, nodes: Record<string, ComponentChildren>): ComponentChildren[] {
  const out: ComponentChildren[] = [];
  let pending: { node: ComponentChildren } | null = null;
  const pushText = (raw: string) => {
    let t = typeset(raw);
    if (pending) {
      const u = UNIT_AFTER.exec(t);
      if (u) {
        out.push(
          <span class="nb">
            {pending.node}
            {NBSP + u[0].slice(1)}
          </span>,
        );
        t = t.slice(u[0].length);
      } else out.push(pending.node);
      pending = null;
    }
    const prev = out[out.length - 1];
    if (t && typeof prev === 'string' && needsThin(prev, t)) t = THIN + t;
    if (t) out.push(t);
  };
  const flush = () => {
    if (pending) out.push(pending.node);
    pending = null;
  };
  let last = 0;
  for (const m of template.matchAll(/\{(\w+)\}/g)) {
    if (m.index! > last) pushText(template.slice(last, m.index));
    const v = m[1]! in nodes ? nodes[m[1]!] : m[0];
    flush();
    if (typeof v === 'string' || typeof v === 'number') pushText(String(v));
    else pending = { node: v };
    last = m.index! + m[0].length;
  }
  if (last < template.length) pushText(template.slice(last));
  flush();
  return out;
}

function legCopy(l: TimelineLeg): { key: V2Key; params: Record<string, string | number> } {
  switch (l.kind) {
    case 'walk':
      return l.to ? { key: 'tl_walk_to', params: { m: l.minutes, to: l.to } } : { key: 'tl_walk', params: { m: l.minutes } };
    case 'bus':
      return { key: 'tl_bus', params: { bus: l.bus, s: l.stops } };
    case 'train':
      return { key: l.towards ? 'tl_train' : 'tl_train_nt', params: { line: l.line.code, name: l.name ?? '', towards: l.towards ?? '', s: l.stops } };
    case 'change':
      return { key: 'tl_change', params: { at: l.at, line: l.line.code, name: l.name ?? '' } };
  }
}

/** Plain text of one leg (long form: the [[…]] marks dropped), used for the SR sentence. */
export function legText(lang: UiLang, l: TimelineLeg): string {
  const c = legCopy(l);
  return v2t(lang, c.key, c.params).replace(/\[\[|\]\]/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([，,])/g, '$1').trim();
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

/**
 * One drawing per row: the words only the long form has sit in `.x-big` (hidden at big-text), so each bus number and
 * line tag exists once (`.busno` is unique per row). 2.0 integration: round B's local variant folded in.
 */
export function RouteTimeline({ lang, legs, testid }: { lang: UiLang; legs: readonly TimelineLeg[]; testid?: string }) {
  return (
    <div class="tlwrap" data-testid={testid ?? 'timeline'}>
      <p class="sr">{timelineSentence(lang, legs)}</p>
      <ol class="tl" aria-hidden="true">
        {legs.map((l, i) => {
          const nodes = legNodes(l);
          const ride = l.kind === 'bus' || l.kind === 'train';
          return (
            <li key={i} class={ride ? 'r' : 'w'} data-kind={l.kind}>
              <span class="td">
                <Icon name={glyph(l)} />
              </span>
              <span class="t">
                {v2t(lang, legCopy(l).key, {})
                  .split(/\[\[(.*?)\]\]/)
                  .map((seg, k) => (k % 2 ? <span class="x-big">{fillParts(seg, nodes)}</span> : fillParts(seg, nodes)))}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
