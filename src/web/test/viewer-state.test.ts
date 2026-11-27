import { describe, expect, it } from 'vitest';
import { copy, stepLine, timeText } from '../src/viewer/copy';
import { renderParts } from '../src/viewer/render';
import {
  applyShare, backoffMs, deriveView, endShare, initialMemory, pickLang, stepKindOf, terminalFromHttp, VIEW_KINDS,
  type Memory, type ShareWire,
} from '../src/viewer/state';
import { puckFeatures } from '../src/viewer/viewerMap';

const T0 = Date.parse('2026-11-17T02:20:00Z');
const share = (over: Partial<ShareWire> = {}): ShareWire => ({
  destName: '陈笃生医院', lang: 'zh', senderName: '妈妈', senderPhone: '+6591234567', status: 'travelling',
  lat: 1.335, lng: 103.849, acc: 12, heading: null, etaISO: '2026-11-17T02:39:00Z', stepText: '在 139 号巴士上，还有 3 站',
  updatedAt: '2026-11-17T02:20:00Z', positionAt: '2026-11-17T02:20:00Z', helpAt: null, expiresAt: '2026-11-17T06:00:00Z',
  ...over,
});
const fold = (...states: Partial<ShareWire>[]) => states.reduce<Memory>((m, s) => applyShare(m, share(s), T0), initialMemory());
const kind = (m: Memory, now = T0) => deriveView(m, now).kind;

describe('viewer state mapping (STYLE-GUIDE §6e.2, M4 AC 21)', () => {
  it('covers the 16 states', () => expect(VIEW_KINDS).toHaveLength(16));

  it('loading before the first answer; waiting before the first PUT', () => {
    expect(kind(initialMemory())).toBe('loading');
    expect(kind(fold({ status: 'waiting', lat: null, lng: null, acc: null, etaISO: null, stepText: null }))).toBe('waiting');
    expect(deriveView(fold({ status: 'waiting', lat: null, lng: null }), T0).pos).toBeNull();
  });

  it('travelling splits by the stepText into walk / wait / bus / train', () => {
    expect(kind(fold({ stepText: '正在走路去 Blk 79 巴士站' }))).toBe('walk');
    expect(kind(fold({ stepText: '在 Blk 79 巴士站 等 139 号巴士' }))).toBe('wait');
    expect(kind(fold({ stepText: 'On bus 139, 3 stops to go' }))).toBe('bus');
    expect(kind(fold({ stepText: '在地铁上，往 滨海南码头 方向，还有 1 站' }))).toBe('train');
    expect(kind(fold({ stepText: null }))).toBe('walk');
    expect(stepKindOf('Waiting for the train at Bishan')).toBe('wait');
    expect(stepKindOf('Somewhere nice')).toBeNull();
  });

  it('structured step wins over the text guess (review ruling)', () => {
    expect(kind(fold({ stepText: 'Walk to the stop and wait', step: { k: 'bus', svc: '139', stops: 3 } }))).toBe('bus');
  });

  it('renders the §6e.2 templates in the viewer language from step', () => {
    expect(stepLine({ k: 'walk', place: 'Blk 79' }, 'zh')).toBe('正在走路去 Blk 79');
    expect(stepLine({ k: 'wait', svc: '139', stop: 'Opp Blk 215' }, 'en')).toBe('Waiting at Opp Blk 215 for bus 139');
    expect(stepLine({ k: 'wait', station: 'NS17' }, 'zh')).toBe('在 碧山 等地铁');
    expect(stepLine({ k: 'wait', station: 'NS17' }, 'en')).toBe('Waiting for the train at Bishan');
    expect(stepLine({ k: 'bus', svc: '139', stops: 3 }, 'zh')).toBe('在 139 号巴士上，还有 3 站');
    expect(stepLine({ k: 'bus', svc: '139', stops: 1 }, 'en')).toBe('On bus 139, 1 stop to go');
    expect(stepLine({ k: 'train', towards: 'NS28', stops: 4 }, 'zh')).toBe('在地铁上，往 滨海南码头 方向，还有 4 站');
    expect(stepLine({ k: 'train', towards: 'NS28', stops: 4 }, 'en')).toBe('On the train towards Marina South Pier, 4 stops to go');
    expect(stepLine({ k: 'train', stops: 4 }, 'en')).toBeNull();
    expect(stepLine(null, 'en')).toBeNull();
  });

  it('2.0 V: sentence from the structured step, stop list (now + destination), lang-tagged stepText fallback; terminal footer', () => {
    const v = deriveView(fold({ stepText: 'Somewhere nice' }), T0 + 1000);
    const p = renderParts(v, 'zh', null);
    expect(p.status).toContain('Somewhere nice');
    expect(p.status).toContain('data-testid="viewer-stops"');
    const v2 = deriveView(fold({ stepText: '在 139 号巴士上', step: { k: 'bus', svc: '139', stops: 2 } }), T0 + 1000);
    const en = renderParts(v2, 'en', null).status;
    expect(en).toContain('is on <span class="nb">bus <span class="busno">139</span></span>, 2 stops to go');
    expect(en).toContain('Now: On bus 139, 2 stops to go');
    expect(renderParts(v2, 'zh', null).status).toContain('在 <span class="nb"><span class="busno">139</span> 号巴士</span>上，还有 2 站');
    const ended = deriveView({ ...fold({}), terminal: 'expired' }, T0);
    const pe = renderParts(ended, 'zh', null);
    expect(pe.foot).not.toContain('30 分钟');
    expect(pe.status).toContain('这个链接<wbr>已经过期了');
  });

  it('help, then help cleared for 5 min, then plain travelling', () => {
    const m = fold({}, { status: 'help', helpAt: '2026-11-17T02:20:00Z' });
    expect(kind(m)).toBe('help');
    const c = applyShare(m, share({ status: 'travelling', updatedAt: new Date(T0 + 60_000).toISOString() }), T0 + 60_000);
    expect(kind(c, T0 + 61_000)).toBe('helpcleared');
    expect(kind(applyShare(c, share({ updatedAt: new Date(T0 + 6 * 60_000).toISOString() }), T0 + 6 * 60_000), T0 + 6 * 60_000 + 1000)).toBe('bus');
  });

  it('no signal: paused, or travelling with updatedAt older than 2 min (puck grey, ETA kept)', () => {
    expect(kind(fold({ status: 'paused' }))).toBe('nosignal');
    const m = fold({});
    expect(kind(m, T0 + 119_000)).toBe('bus');
    const v = deriveView(m, T0 + 5 * 60_000);
    expect(v.kind).toBe('nosignal');
    expect(v.greyPuck).toBe(true);
    expect(v.lastSeenMin).toBe(5);
    expect(v.etaAt).not.toBeNull();
  });

  it('arrived → sharing stops 30 min later; ended after arrival → endedArrived', () => {
    const m = fold({}, { status: 'arrived', etaISO: null, updatedAt: '2026-11-17T02:38:00Z' });
    const v = deriveView(m, T0);
    expect(v.kind).toBe('arrived');
    expect(v.arrivedAt).toBe(Date.parse('2026-11-17T02:38:00Z'));
    expect(v.stopsAt).toBe(Date.parse('2026-11-17T03:08:00Z'));
    const e = applyShare(m, share({ status: 'ended', lat: null, lng: null, senderPhone: null }), T0);
    expect(kind(e)).toBe('endedArrived');
    expect(deriveView(e, T0).pos).toBeNull();
  });

  it('Creative m34-fix-b M2: ended while help shows or just after it was cleared → endedOk', () => {
    const help = fold({}, { status: 'help', helpAt: '2026-11-17T02:20:00Z' });
    // "我没事了" on a help-only share: PUT travelling, then DELETE (410 share_ended).
    const ok = applyShare(help, share({ status: 'travelling' }), T0 + 1000);
    const e1 = endShare(ok, 'ended', T0 + 2000);
    expect(kind(e1, T0 + 10 * 60_000)).toBe('endedOk');
    const p = renderParts(deriveView(e1, T0 + 3000), 'zh', null);
    expect(p.status).toContain('妈妈说自己没事了。分享结束了。');
    expect(p.status).toContain('想再联系妈妈，可以打电话。');
    expect(p.title).toBe('妈妈没事了');
    expect(deriveView(e1, T0).pos).toBeNull();
    expect(deriveView(e1, T0).phone).toBe('+6591234567');
    expect(renderParts(deriveView(e1, T0), 'en', null).title).toBe('妈妈 is okay');
    // The PUT failed: help → ended directly.
    expect(kind(applyShare(help, share({ status: 'ended' }), T0))).toBe('endedOk');
    // Plain stop (no help) and a stop long after help cleared stay "ended".
    expect(kind(endShare(fold({}), 'ended', T0))).toBe('ended');
    expect(kind(endShare(ok, 'ended', T0 + 6 * 60_000))).toBe('ended');
    expect(kind(endShare(help, 'expired', T0))).toBe('expired');
  });

  it('Creative m34-fix-b L5: the 51st viewer note says the page still updates', () => {
    const v = deriveView({ ...fold({}), full: true }, T0);
    expect(renderParts(v, 'zh', null).note).toContain('这一页还会自己更新，只是慢一点。');
  });

  it('ended by the sender keeps a phone known from earlier, but no map', () => {
    const m = applyShare(fold({}), share({ status: 'ended', lat: null, lng: null, senderPhone: null }), T0);
    const v = deriveView(m, T0);
    expect(v.kind).toBe('ended');
    expect(v.phone).toBe('+6591234567');
    expect(v.pos).toBeNull();
  });

  it('HTTP 404 → invalid, 410 → ended / expired', () => {
    expect(terminalFromHttp(404, 'share_not_found')).toBe('invalid');
    expect(terminalFromHttp(410, 'share_ended')).toBe('ended');
    expect(terminalFromHttp(410, 'share_expired')).toBe('expired');
    expect(terminalFromHttp(429, 'rate_limited')).toBeNull();
    expect(kind({ ...initialMemory(), terminal: 'expired' })).toBe('expired');
    const inv = deriveView({ ...fold({}), terminal: 'invalid' }, T0);
    expect(inv.kind).toBe('invalid');
    expect(inv.phone).toBeNull();
  });

  it('offline overlays live states, never the terminal ones', () => {
    const m = { ...fold({}), offline: true };
    expect(deriveView(m, T0)).toMatchObject({ kind: 'offline', base: 'bus' });
    expect(kind({ ...m, terminal: 'ended' })).toBe('ended');
  });

  it('language: stored choice wins, else the share lang', () => {
    expect(pickLang(null, 'en')).toBe('en');
    expect(pickLang(null, 'zh-SG')).toBe('zh');
    expect(pickLang('zh', 'en-SG')).toBe('zh');
    expect(pickLang(null, null)).toBe('zh');
  });

  it('reconnect backoff 1, 2, 5, 10, 30 s then stays at 30 s', () => {
    expect([0, 1, 2, 3, 4, 9].map(backoffMs)).toEqual([1000, 2000, 5000, 10000, 30000, 30000]);
  });
});

describe('viewer copy and markup', () => {
  it('uses the exact §6e.2 sentences', () => {
    const zh = copy({ lang: 'zh', me: '妈妈', dest: '陈笃生医院' });
    expect(zh.onWay).toBe('妈妈正在去 陈笃生医院');
    expect(zh.helpTitle).toBe('妈妈按了“帮忙”');
    expect(zh.helpLine).toBe('妈妈可能需要你。请打电话给妈妈。');
    expect(zh.etaAbout(Date.parse('2026-11-17T02:39:00Z'))).toMatch(/^约 \d{1,2}:39 到达$/);
    const en = copy({ lang: 'en', me: 'Mum', dest: 'Tan Tock Seng Hospital' });
    expect(en.helpLine).toBe('They may need you. Please give them a call.');
    expect(en.notYetLine).toBe('Once they set off, you’ll see where they are here.');
    expect(en.expiredLine).toBe('Sharing lasts 4 hours at most. You can ask Mum for a new one.');
    // No pronoun is ever sent or guessed (M34 review): zh repeats {me}, en says "they".
    expect(en.helpCleared).toBe('Mum says everything’s okay now.');
    expect(zh.helpCleared).toBe('妈妈说自己没事了。');
  });

  it('formats times 24-hour, no 上午/下午 or am/pm (M-12, §1.2 rule 5)', () => {
    const t = new Date(2026, 10, 17, 10, 39).getTime();
    expect(timeText('zh', t)).toBe('10:39');
    expect(timeText('en', t)).toBe('10:39');
    expect(timeText('en', new Date(2026, 10, 17, 14, 5).getTime())).toBe('14:05');
    expect(copy({ lang: 'zh', me: '妈妈', dest: '陈笃生医院' }).etaTo(t)).toBe('大约 10:39 到 陈笃生医院');
  });

  it('call button only with a phone; help moves it into the saffron panel and is assertive', () => {
    const help = renderParts(deriveView(fold({ status: 'help' }), T0), 'zh', 'Toa Payoh Lorong 4');
    expect(help.assertive).toBe(true);
    expect(help.status).toContain('class="helpbox"');
    expect(help.status).toContain('href="tel:+6591234567"');
    expect(help.status).toContain('Toa Payoh Lorong 4 附近');
    // The call button lives in the panel; the call area keeps only "Open in Maps" (QA-44).
    expect(help.call).not.toContain('viewer-call');
    expect(help.call).toContain('data-testid="viewer-maps"');
    expect(help.title).toBe('妈妈按了帮忙');
    const noPhone = renderParts(deriveView(fold({ senderPhone: null }), T0), 'zh', null);
    expect(noPhone.call).not.toContain('viewer-call');
    expect(noPhone.status + noPhone.call).not.toContain('tel:');
  });

  it('escapes sender-provided text', () => {
    const p = renderParts(deriveView(fold({ senderName: '<b>x</b>', destName: '"><img src=x>' }), T0), 'en', null);
    expect(p.status).not.toContain('<img');
    expect(p.status).toContain('&lt;b&gt;');
  });

  it('defaults {me} to "your family member" with no senderName; no destination on the map', () => {
    const p = renderParts(deriveView(fold({ senderName: null }), T0), 'en', null);
    expect(p.title).toBe('Your family member is on the way to 陈笃生医院');
    expect(p.map).toBe(true);
  });

  it('puck: accuracy circle only when acc > 30 m; heading cone when known', () => {
    const kinds = (acc: number | null, heading: number | null) =>
      puckFeatures({ lat: 1.3, lng: 103.8, acc, heading, grey: false }).features.map((f) => f.properties!.kind);
    expect(kinds(12, null)).toEqual(['dot']);
    expect(kinds(45, 90)).toEqual(['acc', 'cone', 'dot']);
  });
});

describe('M3/M4 fix B: viewer too many viewers (QA-43) and Open in Maps (QA-44)', () => {
  it('a full share shows "看的人太多了，请稍后再试" over the last state; terminal states never do', () => {
    const m = { ...fold({ status: 'travelling' }), full: true };
    const p = renderParts(deriveView(m, T0), 'zh', null);
    expect(p.note).toContain('看的人太多了，请稍后再试');
    expect(p.note).toContain('data-testid="viewer-full"');
    expect(p.status).not.toBe('');
    expect(renderParts(deriveView(m, T0), 'en', null).note).toContain('Too many people are watching');
    expect(deriveView({ ...m, terminal: 'ended' }, T0).full).toBe(false);
    expect(renderParts(deriveView(fold({ status: 'travelling' }), T0), 'zh', null).note).not.toContain('viewer-full');
  });
  it('Open in Maps links the current position (Google Maps URL), only when there is one', () => {
    const v = deriveView(fold({ status: 'travelling' }), T0);
    expect(v.mapsUrl).toMatch(/^https:\/\/maps\.google\.com\/\?q=1\.\d{5},103\.\d{5}$/);
    const p = renderParts(v, 'en', null);
    expect(p.call).toContain('Open in Maps');
    expect(p.call).toContain('rel="noopener noreferrer"');
    expect(renderParts(v, 'zh', null).call).toContain('在地图上打开');
    expect(deriveView(fold({ status: 'waiting', lat: null, lng: null }), T0).mapsUrl).toBeNull();
    expect(deriveView({ ...fold({ status: 'travelling' }), terminal: 'ended' }, T0).mapsUrl).toBeNull();
  });
});

describe('M5 UI-1 L8: viewer footer privacy link', () => {
  it('links /privacy in the viewer language, on live and terminal footers', () => {
    const v = deriveView(fold({}), T0 + 1000);
    expect(renderParts(v, 'zh', null).foot).toContain('href="/privacy?lang=zh"');
    expect(renderParts(v, 'zh', null).foot).toContain('隐私说明');
    expect(renderParts(v, 'en', null).foot).toContain('href="/privacy?lang=en"');
    const p = renderParts(v, 'en', null).foot;
    expect(p.indexOf('30 minutes')).toBeLessThan(p.indexOf('/privacy'));
    const ended = deriveView({ ...fold({}), terminal: 'expired' }, T0);
    expect(renderParts(ended, 'en', null).foot).toContain('href="/privacy?lang=en"');
  });
});
