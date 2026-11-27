// 2.0 fix round M-9 (STYLE-GUIDE v2.0 §1.2 rules 2–3): shared typesetting helpers.
import { describe, expect, it } from 'vitest';
import { fillText, needsThin, typeset } from '../src/ui/text';
import { fillParts } from '../src/ui/timeline';

describe('typeset (ui/text.ts)', () => {
  it('number + unit never split: U+00A0 before zh and en units', () => {
    expect(typeset('最多可以存 6 个地方')).toBe('最多可以存 6\u00a0个地方');
    expect(typeset('坐 139 号巴士，4 站')).toBe('坐 139\u00a0号巴士，4\u00a0站');
    expect(typeset('Walk 14 min, 3 stops')).toBe('Walk 14\u00a0min, 3\u00a0stops');
    expect(typeset('Bus 139 marks')).toBe('Bus 139 marks');
  });
  it('thin space where Chinese meets a Latin word, both ways', () => {
    expect(typeset('走 14 分钟到Raffles Place')).toBe('走 14\u00a0分钟到\u2009Raffles Place');
    expect(typeset('Toa Payoh站')).toBe('Toa Payoh\u2009站');
    expect(typeset('到 Raffles')).toBe('到 Raffles');
    expect(typeset(typeset('到Raffles 4 站'))).toBe(typeset('到Raffles 4 站'));
  });
  it('fillText fills, then typesets', () => {
    expect(fillText('走 {m} 分钟到{to}', { m: 14, to: 'Raffles Place' })).toBe('走 14\u00a0分钟到\u2009Raffles Place');
    expect(needsThin('到', 'Raffles')).toBe(true);
    expect(needsThin('to ', 'Raffles')).toBe(false);
  });
  it('fillParts wraps a number node with its unit in one .nb', () => {
    const node = { type: 'b', props: { children: 4 } } as never;
    const out = fillParts('坐 {s} 站', { s: node }) as any[];
    expect(out[0]).toBe('坐 ');
    expect(out[1].props.class).toBe('nb');
    expect(out).toHaveLength(2);
    expect(fillParts('到{to}', { to: 'Newton' })).toEqual(['到', '\u2009Newton']);
  });
});
