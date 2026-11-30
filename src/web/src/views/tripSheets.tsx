/**
 * M2 sheets (STYLE-GUIDE §6 H9/H10, §6c.3/6c.6/6c.9/6c.11): H9 Help (M2 subset, OQ4),
 * H10 Show the driver, G7 voice help, G6 "End your current trip?", G4 stale trip, G2 dwell picker.
 * Each is a history entry (router sheet), so Back closes the topmost one first.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Place } from '@howtogo/shared';
import { DWELL_CHOICES_MIN } from '@howtogo/shared';
import { useServices, useT } from '../context';
import { here, lastAddress, locate } from '../state/location';
import { backfillAddress, hasPostal, postalOf, samePoint, streetLine } from '../state/address';
import { online } from '../api/offline';
import { clock } from './present';
import { announce, Icon, NumSteps, Sheet } from '../ui/kit';
import { log } from '../log';
import { dwellLabel } from './viewUtil';
import { TaxiButtons } from './taxi';
import { Button } from '../ui/button';
import { v2t } from '../i18n/v20ui';
import { useC20 } from '../i18n/other20';
import type { DriverTab } from '../router/flow';
import { chooseDriverTab, tripDestination } from './driverTarget';
import { driverCard, SR_LEAD, usableHome, whereAmILines } from './driverCard';
import { stepGroup, vehicleIcon } from './guideModel';
import type { FakePlatform } from '../platform';

/** H9 Help is the full M4 sheet in helpSheet.tsx (it renders DemoControls below on a trip). */
/**
 * AC 50: demo mode (`?demo=1`) controls that play every new state without walking. Shown only in demo
 * mode, at the bottom of H9 on a trip, so H5 itself looks exactly like the real app.
 */
export function DemoControls() {
  const { mode, platform, store, router, runtime } = useServices();
  const t = useT();
  const fake = (platform as Partial<FakePlatform>).fake;
  if (!mode.demo || !fake) return null;
  const yieldNow = () => new Promise((r) => setTimeout(r, 0));
  /** Play the scripted trip forward, fix by fix, until `done()` (or the script ends). */
  const until = async (done: () => boolean) => {
    for (let i = 0; i < 5000 && !done(); i++) {
      if (!fake.step()) break;
      if (i % 4 === 3) await yieldNow();
    }
  };
  /** Fixes next to the last one: `dLat` off the line (wrong way) or with poor accuracy (weak location). */
  const burst = async (dLat: number, acc: number) => {
    for (let i = 1; i <= 4; i++) {
      const g = store.trip.peek()?.guidance;
      const p = g?.fix ?? g?.steps[0]?.start;
      if (!p) return;
      fake.emit({ lat: p.lat + dLat, lng: p.lng + (dLat ? i * 2e-5 : 0), acc, t: (g?.fix?.t ?? Date.now()) + 1000, speed: 1 });
      await yieldNow();
    }
  };
  const run = (name: string, f: () => Promise<void> | void) => () => {
    log(`demo:${name}`);
    router.closeSheet();
    setTimeout(() => void f(), 0);
  };
  const busy = () => store.trip.peek()?.alert != null;
  const items: [string, Parameters<typeof t>[0], IconNameLike, () => Promise<void> | void][] = [
    ['getoff', 'demo_getoff', 'bell', () => until(busy)],
    ['offroute', 'demo_offroute', 'route', () => burst(0.004, 8)],
    ['weak', 'demo_weak', 'loc', () => burst(0, 180)],
    ['skip', 'demo_skip', 'chev', () => void runtime.next()],
    ['arrive', 'demo_arrive', 'check', () => until(() => runtime.ui.peek().phase !== 'guiding' || !store.trip.peek())],
  ];
  return (
    <div class="democtl" data-testid="demo-controls" role="group" aria-labelledby="demo-t">
      <h3 class="t-label" id="demo-t" style={{ margin: 'var(--s-5) 0 var(--s-1)' }}>
        {t('demo_t')}
      </h3>
      <p class="lead">{t('demo_s')}</p>
      <div class="opts">
        {items.map(([id, label, icon, f]) => (
          <button type="button" class="btn btn-secondary" data-testid={`demo-${id}`} onClick={run(id, f)}>
            <Icon name={icon} />
            {t(label)}
          </button>
        ))}
      </div>
    </div>
  );
}

type IconNameLike = Parameters<typeof Icon>[0]['name'];

/** AC 12: "全部步骤 / All steps" — the remaining steps in the H4 timeline style, the current one marked. A history entry. */
export function AllStepsSheet() {
  const { store } = useServices();
  const t = useT();
  const trip = store.trip.value;
  if (!trip) return null;
  const g = trip.guidance;
  const rest = g.steps.slice(g.stepIndex);
  const dest = trip.places[trip.places.length - 1]?.name ?? '';
  return (
    <Sheet id="all-steps" title={t('all_steps')}>
      <ol class="timeline allsteps" data-testid="all-steps" lang={trip.lang}>
        {rest.map((st, i) => {
          const grp = stepGroup(st);
          const veh = grp !== 'walk';
          const cls = st.mode === 'bus' ? 'bus' : 'train';
          return (
            <li class={`${grp === 'ride' ? 'ride' : ''}${i === 0 ? ' cur' : ''}`} aria-current={i === 0 ? 'step' : undefined} data-testid={`all-step-${g.stepIndex + i}`}>
              <span class={`ic${veh ? ` ${cls}` : ''}`} aria-hidden="true">
                <Icon name={veh ? vehicleIcon(st) : 'walk'} />
              </span>
              <div>
                <b>
                  {st.say ?? st.text}
                  {i === 0 && <span class="nowtag">{t('all_steps_now')}</span>}
                </b>
                <span>{st.detail}</span>
              </div>
            </li>
          );
        })}
      </ol>
      {dest && <p class="lead">{t('all_steps_done', { p: dest })}</p>}
    </Sheet>
  );
}


/** H10 Show the driver: always-light card, tabs dest (trip or plan only) / home / here. Back → H9 (the sheet underneath). */
/** H10 card lines (§3.8): max → min px; the fit loop steps every line down by 1 px together. */
const FIT = { name: [64, 30], addr: [34, 20], postal: [64, 40], zh: [32, 22] } as const;
type FitKey = keyof typeof FIT;
/** The rotate hint shows the first time per app session only (memory, not storage). */
let rotateShown = false;
const digits = (s: string) => s.split('').join(' ');

/**
 * 2.0 H10 Show the driver (STYLE-GUIDE v2.0 §3.8, H10): full bleed, always white, ignores the app text size (px only),
 * keeps the screen awake. The card is fitted: every line steps down 1 px from its max until no word overflows its
 * line and the card ends above the switch row, so the postal code (saffron) is always above the fold.
 * Under the card: the switch row naming the other two cards, then the taxi hand-off (below the fold).
 * 1.2 back-fill (QA-72): a Home / destination without a postal code gets its full address from the reverse geocoder
 * once, shown and cached back into the saved place.
 */
export function DriverSheet() {
  const { router, store, platform, api } = useServices();
  const c = useC20();
  const lang = store.settings.value.lang;
  const trip = store.trip.value;
  const home = store.places.value.home;
  const offline = !online.value;
  const last = offline ? lastAddress.value : null;
  const data = (router.sheetData.value ?? {}) as { tab?: DriverTab };
  // 2.0.4: the trip destination (running trip, else the plan on H3/H4/guidance) whenever there is one; see driverTarget.ts.
  const dest = tripDestination({ trip, planTo: store.plan.value.to, route: router.route.value.name });
  const [tab, setTab] = useState<DriverTab>(() => chooseDriverTab({ requested: data.tab, dest, home: home ?? null, here: here.peek() }));
  const [finding, setFinding] = useState(false);
  const [hint] = useState(() => !rotateShown && (rotateShown = true));
  useEffect(() => {
    log(`state:driver-${tab}`);
    // QA-38 (AC 36): always a fresh fix + address for "here" (2.0.4-rc.2: 正在找地址… meanwhile).
    if (tab !== 'here' || offline) return;
    let live = true;
    setFinding(true);
    void locate(platform, api).finally(() => live && setFinding(false));
    return () => {
      live = false;
    };
  }, [tab]);
  useEffect(() => {
    void platform.wakeLock.acquire();
    // 2.0 integration: the full-bleed card hides the screen under it (no stray targets under the card, SR stays in it).
    document.documentElement.classList.add('c-driver-open');
    return () => {
      document.documentElement.classList.remove('c-driver-open');
      if (!store.trip.peek()) void platform.wakeLock.release();
    };
  }, []);
  // 1.2 back-fill (QA-72): a destination / Home without a postal code gets its address once.
  const target: Place | null = tab === 'dest' ? dest : tab === 'home' ? usableHome(home) : null;
  const [filled, setFilled] = useState<{ key: string; address: string; postal: string } | null>(null);
  const fillKey = target && !hasPostal(target) ? `${target.lat},${target.lng}` : '';
  useEffect(() => {
    if (!fillKey || offline || !target) return;
    const p = target;
    let live = true;
    void backfillAddress(api, p).then((r) => {
      if (!r) return;
      if (live) setFilled({ key: fillKey, ...r });
      const cur = store.places.peek();
      if (cur.home && samePoint(cur.home, p) && !hasPostal(cur.home)) store.setHome({ ...cur.home, ...r });
      const i = cur.others.findIndex((o) => samePoint(o, p) && !hasPostal(o));
      if (i >= 0) store.places.value = { ...store.places.peek(), others: store.places.peek().others.map((o, k) => (k === i ? { ...o, ...r } : o)) };
      log('driver:backfill');
    });
    return () => {
      live = false;
    };
  }, [fillKey, offline]);
  const withFill = (p: Place | null | undefined) => (p && filled && filled.key === `${p.lat},${p.lng}` && !hasPostal(p) ? { ...p, ...filled } : (p ?? null));
  // 2.0.4-rc.2: the mode, its lead and its lines come from one pure function (driverCard.ts, unit-tested).
  const card = driverCard({ mode: tab, dest: withFill(dest), home: withFill(usableHome(home)), here: last ?? here.value, finding: finding && !last });
  const mode = card.mode;
  const sr =
    card.kind === 'nohome'
      ? c('d_nohome')
      : [
          SR_LEAD[mode][lang === 'en' ? 'en' : 'zh'],
          card.kind === 'card' && card.pre ? (lang === 'en' ? 'near bus stop' : '近巴士站') : '',
          card.kind === 'finding' || card.kind === 'notfound' ? (lang === 'en' ? card.addr : card.name) : card.name,
          card.kind === 'card' ? card.addr : '',
          card.kind === 'card' && card.postal ? `${lang === 'en' ? 'postal code' : '邮区'} ${digits(card.postal)}` : '',
          card.kind === 'card' ? card.zh : '',
        ]
          .filter(Boolean)
          .join('，');
  const name = card.kind === 'nohome' ? '' : card.name;
  const addr = card.kind === 'nohome' ? '' : card.addr;
  const postal = card.kind === 'card' ? card.postal : '';
  const zhName = card.kind === 'card' ? card.zh : '';

  // Fit loop (§3.8): px only, so the card is identical at every app text size (AC 51, AC 74).
  const cardEl = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = cardEl.current;
    if (!el) return;
    const fit = () => {
      const avail = innerHeight - (row.current?.offsetHeight ?? 0) - 24;
      for (let s = 0; s <= 34; s++) {
        for (const k of Object.keys(FIT) as FitKey[]) el.style.setProperty(`--fs-${k}`, `${Math.max(FIT[k][1], FIT[k][0] - s)}px`);
        const wraps = [...el.querySelectorAll<HTMLElement>('[data-fit]')].some((l) => l.scrollWidth > l.clientWidth + 1);
        if (!wraps && el.getBoundingClientRect().bottom <= avail) return;
      }
    };
    fit();
    void document.fonts?.ready.then(fit);
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [mode, card.kind, name, addr, postal, zhName]);

  const label = (x: DriverTab) => c(x === 'dest' ? 'd_dest' : x === 'home' ? 'd_home' : 'd_here');
  return (
    <div class="c-driverwrap" role="dialog" aria-modal="true" aria-label={c('d_title')} data-testid="sheet-driver" data-mode={mode}>
      <button type="button" class="c-dclose" data-testid="driver-close" aria-label={v2t(lang, 'close')} onClick={() => router.closeSheet()}>
        <Icon name="close" />
      </button>
      {card.kind === 'nohome' ? (
        <div class="c-dnone" data-testid="driver-nohome">
          <p>{c('d_nohome')}</p>
          <Button variant="hero" testid="driver-sethome" onClick={() => router.navigate('/search?mode=home')}>
            {c('d_sethome')}
          </Button>
        </div>
      ) : (
        <div class="driver" ref={cardEl} data-testid="driver-card" data-kind={card.kind} lang="en">
          <h1 class="sr">{sr}</h1>
          <div aria-hidden="true">
            <p class="dlead" data-testid="driver-lead">
              {card.lead}
            </p>
            {card.kind === 'card' && card.pre && (
              <p class="dpre" data-testid="driver-pre">
                {card.pre}
              </p>
            )}
            {name && (
              <p class={card.kind === 'card' ? 'dname' : 'dname dsoft'} data-fit data-testid="driver-name">
                {name}
              </p>
            )}
            {addr && (
              <p class="daddr" data-fit data-testid="driver-addr">
                {addr}
              </p>
            )}
            {postal && (
              <p class="dpostal" data-testid="driver-postal">
                <span data-fit>{postal}</span>
              </p>
            )}
            {zhName && (
              <p class="dzh" lang="zh" data-fit data-testid="driver-zh">
                {zhName}
              </p>
            )}
            {card.kind === 'notfound' && card.coords && (
              <p class="c-cap dcoords" data-testid="driver-coords">
                {card.coords}
              </p>
            )}
          </div>
        </div>
      )}
      <div class="c-dbelow">
        <div class="c-dswitch" ref={row}>
          {card.switches.map((x) => (
            <Button variant="sec" testid={`driver-switch-${x}`} onClick={() => setTab(x)}>
              {label(x)}
            </Button>
          ))}
        </div>
        {mode === 'here' && last && (
          <p class="c-cap" data-testid="here-at">
            {c('w_at', { time: clock(last.at, lang) })}
          </p>
        )}
        {hint && (
          <p class="c-cap c-ic" data-testid="driver-rotate">
            <Icon name="refresh" />
            <span>{c('d_rotate')}</span>
          </p>
        )}
        <TaxiButtons />
      </div>
    </div>
  );
}

export { whereAmILines };

/** G7 voice help (6c.11): how to add a Chinese voice; the device's platform first. */
export function VoiceHelpSheet() {
  const { platform } = useServices();
  const t = useT();
  const ios = platform.capabilities.os === 'ios';
  const android = [t('vh_a1'), t('vh_a2'), t('vh_a3'), t('vh_a4'), t('vh_a5')];
  const iphone = [t('vh_i1'), t('vh_i2'), t('vh_i3')];
  const first = ios ? { h: 'vh_iphone' as const, s: iphone } : { h: 'vh_android' as const, s: android };
  const other = ios ? { h: 'vh_android' as const, s: android } : { h: 'vh_iphone' as const, s: iphone };
  return (
    <Sheet id="voice-help" title={t('voicehelp_t')}>
      <h3 class="t-headline">{t(first.h)}</h3>
      <NumSteps items={first.s} />
      <h3 class="t-label" style={{ marginTop: 'var(--s-5)', color: 'var(--c-ink-2)' }}>
        {t('vh_other')} · {t(other.h)}
      </h3>
      <NumSteps items={other.s} />
    </Sheet>
  );
}

/** G6 "End your current trip?" (AC 5): from H4 Start while a trip is active. */
export function EndFirstSheet({ onGo }: { onGo: () => void }) {
  const { router, store } = useServices();
  const t = useT();
  const dest = store.trip.value?.places.at(-1)?.name ?? '';
  return (
    <Sheet id="end-first" title={t('endfirst_t')} close={false}>
      <p class="lead">{t('endfirst_b', { p: dest })}</p>
      <div class="opts" data-testid="end-first">
        <button type="button" class="btn btn-primary" data-testid="end-first-back" onClick={() => router.enterGuide()}>
          <Icon name="nav" />
          {t('endfirst_back')}
        </button>
        <button type="button" class="btn btn-secondary" data-testid="end-first-go" onClick={onGo}>
          {t('endfirst_go')}
        </button>
      </div>
    </Sheet>
  );
}

/** G4 stale trip (older than ETA + 2 h): Continue → H5 at the stored step · End → deleted, H1 stays. */
export function StaleSheet() {
  const { router, runtime } = useServices();
  const t = useT();
  const dest = runtime.ui.value.stale?.dest ?? '';
  return (
    <Sheet id="stale-trip" title={t('stale_t')} close={false}>
      <p class="lead">{t('stale_b', { p: dest })}</p>
      <div class="opts" data-testid="stale-trip">
        <button
          type="button"
          class="btn btn-primary"
          data-testid="stale-continue"
          onClick={async () => {
            await runtime.continueStale();
            router.enterGuide();
          }}
        >
          <Icon name="nav" />
          {t('stale_continue')}
        </button>
        <button
          type="button"
          class="btn btn-secondary"
          data-testid="stale-end"
          onClick={async () => {
            await runtime.endStale();
            router.closeSheet();
          }}
        >
          {t('stale_end')}
        </button>
      </div>
    </Sheet>
  );
}

/** G2 dwell picker: 15 / 30 / 60 / 90 min radio cards. */
export function DwellSheet({ onPick }: { onPick: (i: number, min: number) => void }) {
  const { router, store } = useServices();
  const t = useT();
  const { i } = (router.sheetData.value ?? { i: 0 }) as { i: number };
  const stop = store.plan.value.stops?.[i];
  const cur = stop?.dwellMin ?? 30;
  return (
    <Sheet id="dwell" title={t('dwell_t', { p: stop?.name ?? '' })}>
      <div class="radiogrid" role="radiogroup" aria-label={t('dwell_t', { p: stop?.name ?? '' })}>
        {DWELL_CHOICES_MIN.map((m) => (
          <button
            type="button"
            class="radiocard"
            role="radio"
            aria-checked={cur === m}
            data-testid={`dwell-${m}`}
            onClick={() => {
              onPick(i, m);
              router.closeSheet();
              announce(t('jb_dwell_set', { p: stop?.name ?? '', d: dwellLabel(m, t) }));
            }}
          >
            <Icon name={cur === m ? 'check' : 'clock'} />
            {dwellLabel(m, t)}
          </button>
        ))}
      </div>
      <p class="t-caption" style={{ color: 'var(--c-ink-2)', marginTop: 'var(--s-4)' }}>
        {t('dwell_note')}
      </p>
    </Sheet>
  );
}
