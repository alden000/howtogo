/** 2.0 foundation: tokens, fonts and the shared ui/ components (STYLE-GUIDE v2.0 §1–§3, M7 AC 2/3/36–38). */
import { h, render, type VNode } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BusStopSign, StationSign } from '@howtogo/shared/signs';
import { Button, btClass } from '../src/ui/button';
import { TopBar } from '../src/ui/topbar';
import { Dock } from '../src/ui/dock';
import { Row } from '../src/ui/row';
import { PlacePlate, plateLines, plateSr, lineColor } from '../src/ui/plate';
import { SignCard, signCardSr } from '../src/ui/signCard';
import { StepCard, stepTint } from '../src/ui/stepCard';
import { RouteTimeline, timelineSentence, fillParts, type TimelineLeg } from '../src/ui/timeline';
import { AnswerCard, answerHint } from '../src/ui/answerCard';
import { HelpButton, HelpButtons } from '../src/ui/helpButtons';
import { SheetFrame } from '../src/ui/sheet';
import { Banner, isOneSentence } from '../src/ui/banner';
import { CompassArrow, arrowAngle } from '../src/ui/compass';

// Vitest stubs CSS imports (even ?raw), so read the files from disk. Node types are not in the web tsconfig.
// @ts-expect-error node:fs has no types here
import { readFileSync, readdirSync } from 'node:fs';
// Paths are relative to the web package (vitest's cwd).
const read = (p: string): string => (readFileSync as (f: string, enc: string) => string)('src/' + p, 'utf8');
const fontBytes = (name: string): number => (readFileSync as (f: string) => { length: number })('src/fonts/' + name).length;
const cssFiles = () => [...(readdirSync as (d: string) => string[])('src/styles').filter((f) => f.endsWith('.css')).map((f) => 'styles/' + f), 'viewer/viewer.css'];
let host: HTMLElement;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
/** Typesetting (ui/text.ts) puts U+00A0 between a number and its unit; compare with plain spaces. */
const plain = (s: string) => s.replace(/ /g, ' ');
function mount(v: VNode<any>): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  render(v, host);
  return host;
}
afterEach(() => {
  if (host) {
    render(null, host);
    host.remove();
  }
});
const $ = (sel: string) => host.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...host.querySelectorAll<HTMLElement>(sel)];

describe('tokens + fonts (STYLE-GUIDE v2.0 §1, AC 2/3)', () => {
  const tokens = read('styles/tokens.css');
  it('light and dark values are the §1.1 table', () => {
    for (const v of ['--c-canvas:#F6F2EA', '--c-primary:#7C3A26', '--c-walk:#E3ECE4', '--c-ride:#E2E9F1', '--c-on-saffron-soft:#3B2F00', '--c-danger:#931216', '--c-ink-inv:#F6F2EA'])
      expect(tokens).toContain(v);
    const dark = tokens.slice(tokens.indexOf(':root[data-theme="dark"]'), tokens.indexOf('@media (prefers-color-scheme:dark)'));
    for (const v of ['--c-canvas:#161412', '--c-primary:#F0A585', '--c-jade:#86CDB7', '--c-walk:#1D2822', '--c-ride:#1C2430', '--c-danger:#FF9C93', '--c-on-danger:#23201B']) expect(dark).toContain(v);
    const auto = tokens.slice(tokens.indexOf('@media (prefers-color-scheme:dark)'));
    for (const v of ['--c-canvas:#161412', '--c-primary:#F0A585']) expect(auto).toContain(v);
  });
  it('new tokens exist: --tc, radii, targets, sign colours', () => {
    for (const v of ['--tc:min(var(--ts),1.4)', '--r-xs:6px', '--r-sign:16px', '--r-xl:40px', '--tap-hero:80px', '--tap-call:96px', '--sg-ink:#23201B', '--sg-sun:#FFD23F']) expect(tokens).toContain(v);
    expect(tokens).toMatch(/--font:"Lexend",/);
    expect(read('styles/app.css')).toContain('html{font-size:calc(22px * var(--ts))');
    expect(tokens).toContain(':root[data-text-size="small"]{--ts:.85}');
  });
  it('no font weight above 600 in any app CSS (AC 3), no Atkinson anywhere', () => {
    const css = cssFiles().map(read).join('\n');
    expect(css).not.toMatch(/font-weight:\s*[789]00/);
    expect(css).not.toMatch(/font:[^;}]*\b[789]00\b/);
    expect(css).not.toMatch(/Atkinson/);
    const fonts = read('styles/fonts.css');
    expect(fonts.match(/font-family: 'Lexend'/g)).toHaveLength(2);
    expect(fonts).toContain('font-display: swap');
    const html = read('../index.html');
    expect(html.match(/rel="preload"[^>]*as="font"/g)).toHaveLength(1);
    expect(html).toContain('lexend-latin-600-normal.woff2');
  });
  it('Lexend files are within the AC 2 budget (≤ 20 KB each, ≤ 40 KB total)', () => {
    const a = fontBytes('lexend-latin-400-normal.woff2');
    const b = fontBytes('lexend-latin-600-normal.woff2');
    expect(a).toBeLessThanOrEqual(20 * 1024);
    expect(b).toBeLessThanOrEqual(20 * 1024);
    expect(a + b).toBeLessThanOrEqual(40 * 1024);
  });
  it('big-text rules key on xlarge/xxlarge only (85 % keeps the 100 % layout)', () => {
    const ui = read('styles/ui.css');
    expect(ui).toContain(':root:is([data-text-size="xlarge"],[data-text-size="xxlarge"]) .x-big{display:none}');
    expect(ui).toContain('.only-big{display:none}');
    expect(ui).not.toMatch(/data-text-size="(small|large)"/);
  });
});

describe('Button', () => {
  it('variants map to classes; hero = hero + primary', () => {
    expect(btClass({ variant: 'hero' })).toBe('bt primary hero');
    expect(btClass({ variant: 'sec', inline: true })).toBe('bt sec inline');
    expect(btClass({ variant: 'again', hero: true })).toBe('bt again hero');
    expect(btClass({})).toBe('bt primary');
  });
  it('`why` makes it aria-disabled with a second line and swallows clicks', () => {
    const fn = vi.fn();
    mount(h(Button, { variant: 'primary', why: '需要网络', onClick: fn, testid: 'b', children: '找地方' }));
    const b = $('[data-testid=b]')!;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.querySelector('.why')!.textContent).toBe('需要网络');
    b.click();
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('TopBar', () => {
  it('with Back: Back left, Help right', () => {
    mount(h(TopBar, { lang: 'zh', onBack: () => {}, onHelp: () => {} }));
    const kids = [...$('.topbar')!.querySelectorAll('button')];
    expect(kids.map((b) => b.dataset.testid)).toEqual(['back', 'bar-help']);
    expect(kids[0]!.textContent).toBe('返回');
  });
  it('without Back (guidance): Help left, extras, End right', () => {
    mount(h(TopBar, { lang: 'en', onHelp: () => {}, onEnd: () => {} }, h('button', { 'data-testid': 'mute' })));
    expect($$('.topbar button').map((b) => b.dataset.testid)).toEqual(['bar-help', 'mute', 'end']);
    expect($('[data-testid=end]')!.textContent).toBe('End');
  });
});

describe('Dock / Row', () => {
  it('Dock is a .dock flex child (1.2.2 visible-viewport layout)', () => {
    mount(h(Dock, { testid: 'd', children: h('button', null, 'x') }));
    expect($('[data-testid=d]')!.className).toBe('dock');
    expect(read('styles/app.css')).toMatch(/\.dock\{flex:none;/);
  });
  it('Row: disc, name, sub hidden at big-text, chevron', () => {
    mount(h(Row, { icon: 'home', name: '回家', sub: 'Blk 79', testid: 'r' }));
    expect($('.lrow .disc')).not.toBeNull();
    expect($('.lrow .sub')!.classList.contains('x-big')).toBe(true);
    expect($('.lrow .chev')).not.toBeNull();
  });
});

describe('PlacePlate (§3.1, D22)', () => {
  it('zh UI: zh then sign English; no zh → English only on line 1 (never translated)', () => {
    expect(plateLines('zh', { zh: '陈笃生医院', en: 'Tan Tock Seng Hospital' })).toMatchObject({ main: '陈笃生医院', second: 'Tan Tock Seng Hospital' });
    expect(plateLines('zh', { en: 'Blk 79' })).toEqual({ main: 'Blk 79', mainLang: 'en' });
    expect(plateLines('en', { zh: '陈笃生医院', en: 'Tan Tock Seng Hospital' })).toMatchObject({ main: 'Tan Tock Seng Hospital', second: '陈笃生医院', secondLang: 'zh-CN' });
  });
  it('codes in order area · postal · stop; area is droppable; one SR sentence with spaced digits', () => {
    mount(h(PlacePlate, { lang: 'zh', zh: '陈笃生医院', en: 'Tan Tock Seng Hospital', area: 'NOVENA', postal: '308433' }));
    expect($$('.code').map((c) => c.textContent)).toEqual(['NOVENA', '308433']);
    expect($('.code.area')).not.toBeNull();
    expect($('.e')!.getAttribute('lang')).toBe('en');
    expect($('.sr')!.textContent).toBe('陈笃生医院，Tan Tock Seng Hospital，NOVENA，邮区 3 0 8 4 3 3');
    expect(plateSr('en', { en: 'Toa Payoh Int', stopCode: '52009' })).toBe('Toa Payoh Int, stop 5 2 0 0 9');
  });
  it('no zh: no second line; title/sun variants have no code boxes', () => {
    mount(h(PlacePlate, { lang: 'zh', en: 'Blk 79', postal: '310079', variant: 'sun' }));
    expect($('.e')).toBeNull();
    expect($('.codes')).toBeNull();
    expect($('.pl')!.className).toBe('pl sun');
  });
  it('line colours: only line-* tokens, never raw values', () => {
    expect(lineColor('line-ns')).toBe('var(--line-ns)');
    expect(lineColor('red;background:url(x)')).toBe('var(--c-line)');
  });
});

const poleFull: BusStopSign = { kind: 'bus_stop', role: 'board', name: 'Toa Payoh Int', nameSource: 'lta', code: '52009', services: ['8', '26', '31', '73', '139', '145', '232', '238', '410W'], highlight: '139' };
const poleOwn: BusStopSign = { kind: 'bus_stop', role: 'board', name: 'Blk 79', nameSource: 'onemap', highlight: '139' };
const NS = { code: 'NS', colorToken: 'line-ns' };
const st = (x: Partial<StationSign>): StationSign => ({ kind: 'station', role: 'board', en: 'Novena', codes: ['NS20'], lines: [NS], ...x });

describe('SignCard (§3.2, AC 36–38)', () => {
  it('pole: her bus first and lit, ≤ 6 services then "+N"', () => {
    mount(h(SignCard, { kind: 'pole', lang: 'zh', sign: poleFull }));
    const chips = $$('.svc span');
    expect(chips.map((c) => c.textContent)).toEqual(['139', '8', '26', '31', '73', '145', '+3 辆']);
    expect(chips[0]!.className).toBe('me');
    expect(chips.slice(1).every((c) => c.classList.contains('x-big'))).toBe(true);
    expect($('[data-testid=signcard]')!.getAttribute('role')).toBe('img');
    expect($('[data-testid=signcard]')!.dataset.kind).toBe('pole');
    expect($('.see')!.textContent).toContain('你会看到这个牌子：');
  });
  it('pole without LTA data: only her service, no "+N", no invented code', () => {
    mount(h(SignCard, { kind: 'pole', lang: 'zh', sign: poleOwn }));
    expect($$('.svc span').map((c) => c.textContent)).toEqual(['139']);
    expect($('.sc')).toBeNull();
    expect(plain($('[data-testid=signcard]')!.getAttribute('aria-label')!)).toBe('牌子上写着：Blk 79，你坐 139 号');
  });
  it('SR sentence for the full pole', () => {
    expect(plain(signCardSr({ kind: 'pole', lang: 'zh', sign: poleFull }))).toBe('牌子上写着：Toa Payoh Int，车站编号 5 2 0 0 9，你坐 139 号');
    expect(signCardSr({ kind: 'pole', lang: 'en', sign: poleFull })).toBe('The sign says: Toa Payoh Int, stop 5 2 0 0 9, your bus is 139');
  });
  it('missing key data → no card at all (exit without exit, platform without ride line, empty pole)', () => {
    mount(h('div', null, h(SignCard, { kind: 'exit', lang: 'zh', sign: st({ role: 'alight' }) }), h(SignCard, { kind: 'platform', lang: 'zh', sign: st({}) }), h(SignCard, { kind: 'pole', lang: 'zh', sign: { ...poleOwn, name: ' ' } })));
    expect(host.textContent).toBe('');
  });
  it('platform: towards lit only when given; station en · zh code', () => {
    mount(h(SignCard, { kind: 'platform', lang: 'zh', sign: st({ zh: '诺维娜', code: 'NS20', rideLine: NS }), towards: 'HarbourFront' }));
    expect($('.tw')!.textContent).toBe('往 HarbourFront 方向');
    expect($('.tw u')!.textContent).toBe('HarbourFront');
    expect($('.sc')!.textContent).toBe('Novena · 诺维娜 NS20');
    render(null, host);
    render(h(SignCard, { kind: 'platform', lang: 'zh', sign: st({ rideLine: NS }) }), host);
    expect($('.tw')).toBeNull();
    expect($('.sc')!.textContent).toBe('Novena');
  });
  it('exit, change and dest', () => {
    mount(h('div', null, h(SignCard, { kind: 'exit', lang: 'zh', sign: st({ role: 'alight', exit: { code: 'B', source: 'onemap' } }) }), h(SignCard, { kind: 'change', lang: 'zh', from: { ...NS, name: '南北线' }, to: { code: 'CC', colorToken: 'line-cc', name: '环线' }, towards: 'HarbourFront' }), h(SignCard, { kind: 'dest', lang: 'zh', zh: '陈笃生医院', en: 'Tan Tock Seng Hospital', lead: false })));
    const cards = $$('[data-testid=signcard]');
    expect(cards.map((c) => c.dataset.kind)).toEqual(['exit', 'change', 'dest']);
    expect(cards[0]!.querySelector('.exitbox')!.textContent).toBe('B');
    expect(cards[0]!.getAttribute('aria-label')).toBe('牌子上写着：出口 B');
    expect(cards[1]!.querySelector('.lt.lit')!.textContent).toBe('CC');
    expect(cards[1]!.getAttribute('aria-label')).toBe('牌子上写着：南北线换环线，往 HarbourFront 方向');
    expect(cards[2]!.querySelector('.pl.sun')).not.toBeNull();
    expect($$('.see')).toHaveLength(2);
  });
});

describe('StepCard (§3.3)', () => {
  it('tints by kind', () => {
    expect(stepTint('walk')).toBe('k-walk');
    expect(stepTint('transfer')).toBe('k-walk');
    expect(stepTint('last-walk')).toBe('k-walk');
    expect(stepTint('wait-train')).toBe('k-wait');
    expect(stepTint('ride-bus')).toBe('k-ride');
    expect(stepTint('get-off-next')).toBe('k-sun');
    expect(stepTint('get-off-now')).toBe('k-now');
  });
  it('order: step no → instruction → distance → body → action → 再说一遍 → prev/next/pocket; region labelled', () => {
    const again = vi.fn();
    mount(
      h(StepCard, { lang: 'zh', kind: 'walk', n: 1, total: 4, arrive: '11:56', instruction: '走到这个巴士站', instructionShort: '走到巴士站', distance: '还有 120 米', onAgain: again, onPrev: () => {}, onNext: () => {}, onPocket: () => {} }, h('div', { class: 'body' })),
    );
    const card = $('[data-testid=stepcard]')!;
    expect(card.className).toBe('stepfull k-walk');
    expect(card.getAttribute('aria-label')).toBe('走到这个巴士站');
    const order = [...card.children].map((c) => c.className || c.tagName);
    expect(order).toEqual(['stepno', 'instrrow', 'far', 'body', 'spacer', 'bt again hero', 'two three']);
    expect(plain($('.stepno')!.textContent!)).toBe('第 1 步，共 4 步 · 11:56 到');
    expect($('.stepno')!.tagName).toBe('P');
    expect($('.stepno .x-big')!.textContent).toBe(' · 11:56 到');
    expect($('.instr .only-big')!.textContent).toBe('走到巴士站');
    expect($$('.two button').map((b) => b.dataset.testid)).toEqual(['prev', 'next', 'pocket']);
    $('[data-testid=again]')!.click();
    expect(again).toHaveBeenCalledOnce();
  });
  it('no pocket on wait steps; count style for rides', () => {
    mount(h(StepCard, { lang: 'en', kind: 'wait-bus', n: 2, total: 4, instruction: 'Wait here', onAgain: () => {}, onNext: () => {}, onPocket: () => {} }));
    expect($('[data-testid=pocket]')).toBeNull();
    render(h(StepCard, { lang: 'en', kind: 'ride-bus', n: 3, total: 4, instruction: 'Just sit back', distance: '4 stops to go', count: true, onAgain: () => {} }), host);
    expect($('.bignum')!.textContent).toBe('4 stops to go');
    expect($('.two')).toBeNull();
  });
});

describe('RouteTimeline (§3.6)', () => {
  const legs: TimelineLeg[] = [
    { kind: 'walk', minutes: 4 },
    { kind: 'bus', bus: '139', stops: 6 },
    { kind: 'train', line: NS, name: '南北线', towards: 'Marina South Pier', stops: 3 },
    { kind: 'change', at: 'Newton', line: { code: 'DT', colorToken: 'line-dt' }, name: '滨海市区线' },
    { kind: 'walk', minutes: 1, to: '医院' },
  ];
  it('words, never bare numbers; one SR sentence', () => {
    expect(plain(timelineSentence('zh', legs))).toBe('走 4 分钟，然后坐 139 号巴士，6 站，然后坐 NS 南北线，往 Marina South Pier 方向，3 站，然后在 Newton 换 DT 滨海市区线，然后走 1 分钟到医院');
    mount(h(RouteTimeline, { lang: 'zh', legs }));
    expect($('.tl')!.getAttribute('aria-hidden')).toBe('true');
    expect($$('.tl li').map((l) => l.className)).toEqual(['w', 'r', 'r', 'w', 'w']);
    const bus = $$('.tl li')[1]!;
    expect(bus.querySelector('.busno')!.textContent).toBe('139');
    expect(bus.querySelectorAll('.busno')).toHaveLength(1);
    expect(plain(bus.querySelector('.t')!.textContent!)).toBe('坐 139 号巴士，6 站');
    // M-9: the number and its unit sit in one .nb (never "6 / 站").
    expect([...bus.querySelectorAll('.t > .nb')].map((n) => n.textContent)).toEqual(['6 站']);
    expect(bus.querySelector('.x-big')!.textContent).toBe(' 号巴士');
    expect($$('.tl li')[2]!.querySelector('.lt')!.textContent).toBe('NS');
  });
  it('fillParts keeps unknown placeholders', () => {
    expect(fillParts('a {x} b {y}', { x: 'X' })).toEqual(['a ', 'X', ' b ', '{y}']);
  });
});

describe('AnswerCard (§3.5)', () => {
  it('hint only when the plate has no code boxes', () => {
    expect(answerHint('zh', { en: 'X', area: 'NOVENA', postal: '308433' })).toBeUndefined();
    expect(answerHint('zh', { en: 'X', road: 'Toa Payoh Central', postal: '310079' })).toBeUndefined(); // postal is a code box
    expect(answerHint('zh', { en: 'X', road: 'Toa Payoh Central' })).toBeUndefined();
    expect(answerHint('zh', { en: 'X', road: 'Toa Payoh Central', postal: '310079' }, false)).toBe('在 Toa Payoh Central，邮区 310079');
    expect(answerHint('zh', { en: 'X', area: 'NOVENA', road: 'R', postal: '308433' }, false)).toBe('在 NOVENA，邮区 308433');
  });
  it('card, yes (hero), no, count line', () => {
    const yes = vi.fn();
    mount(h(AnswerCard, { lang: 'zh', place: { zh: '陈笃生医院', en: 'Tan Tock Seng Hospital', postal: '308433' }, onYes: yes, onNo: () => {}, more: 2, labelledBy: 't' }));
    expect($('.answer')!.getAttribute('role')).toBe('group');
    expect($('.answer .pl.pl-answer')).not.toBeNull();
    expect($('[data-testid=answer-yes]')!.className).toBe('bt primary hero');
    expect(plain($('[data-testid=answer-more]')!.textContent!)).toBe('还有 2 个差不多的地方');
    $('[data-testid=answer-yes]')!.click();
    expect(yes).toHaveBeenCalled();
  });
});

describe('HelpButtons, Sheet, Banner, Compass', () => {
  it('help buttons: call (phone disc), plain, more (chevron), e995 (no disc)', () => {
    mount(h(HelpButtons, null, h(HelpButton, { kind: 'call', label: '打给美玲', onClick: () => {} }), h(HelpButton, { kind: 'plain', icon: 'car', label: '给司机看', onClick: () => {} }), h(HelpButton, { kind: 'more', label: '更多帮忙', onClick: () => {} }), h(HelpButton, { kind: 'e995', label: '995', onClick: () => {} })));
    expect($$('.hb').map((b) => b.className)).toEqual(['hb call', 'hb plain', 'hb more', 'hb e995']);
    expect($('.hb.call .ic')).not.toBeNull();
    expect($('.hb.e995 .ic')).toBeNull();
  });
  it('sheet frame: labelled dialog; ✕ only with onClose', () => {
    mount(h(SheetFrame, { id: 's', title: '帮忙', closeLabel: '关上', children: 'x' }));
    expect($('[role=dialog]')!.getAttribute('aria-labelledby')).toBe('s-title');
    expect($('[data-testid=sheet-close]')).toBeNull();
  });
  it('banner: one sentence rule, strong words', () => {
    expect(isOneSentence('南北线有延误，我们帮你避开了。')).toBe(true);
    expect(isOneSentence('有延误。请等一下。')).toBe(false);
    expect(isOneSentence('Delayed. Please wait.')).toBe(false);
    expect(isOneSentence('Bus 139 is 4 min away.')).toBe(true);
    mount(h(Banner, { lang: 'zh', tone: 'dis', icon: 'info', text: '南北线有延误，我们帮你避开了。', strong: '南北线有延误' }));
    expect($('.bnr')!.className).toBe('bnr dis');
    expect($('.bnr b')!.textContent).toBe('南北线有延误');
  });
  it('compass: hidden when unreliable or unknown; angle = bearing − heading', () => {
    expect(arrowAngle({ heading: 20, bearing: 65, reliable: true })).toBe(45);
    expect(arrowAngle({ heading: 350, bearing: 10, reliable: true })).toBe(20);
    expect(arrowAngle({ heading: 20, bearing: 65, reliable: false })).toBeNull();
    expect(arrowAngle({ heading: null, bearing: 65, reliable: true })).toBeNull();
    mount(h(CompassArrow, { lang: 'zh', heading: 20, bearing: 65, reliable: false }));
    expect(host.innerHTML).toBe('');
  });
});
