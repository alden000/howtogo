/**
 * H1 Home 2.0 (STYLE-GUIDE v2.0 H1, M7 AC 7–14): say where you want to go, nothing else.
 * Bar (seal · 帮忙 · 我) → greeting (h1) → voice hero (or the typing hero without speech recognition)
 * → 打字找地方 → 回家 → from line → 常去的地方 rows (tap → H3, long-press / 改 → place menu, QA-78) → + 加一个地方 → 改常去的地方
 * → install card → 最近去过 (3, with remove). Banners (update, iab, disruption, nudge, help-only) stay in the flow;
 * the offline band is a slim band at the bottom edge (no layout jump, AC 12/67). No dock in 2.0.
 * Home entry budget (AC 66): only small shared parts here; every sheet and secondary card is a lazy chunk.
 */
import { useEffect, useRef } from 'preact/hooks';
import { haversine, type Place } from '@howtogo/shared';
import { useServices, useT } from '../context';
import { online } from '../api/offline';
import { here, locate } from '../state/location';
import { hasPostal, homeNudge } from '../state/address';
import { pendingHome } from '../state/pendingHome';
import { announce, Icon, Seal, showToast, useStateHook, type IconName } from '../ui/kit';
import { lazyView, warmView } from '../ui/lazy';
import { whatsNew } from '../pwa/whatsnew';
import { refreshAlerts, refreshLifts } from '../transit/live';
import { MAX_PLACES, placeKind, type PlaceKind } from '../state/places';
import type { PlaceTarget } from './placesModel';
import { HelpNote } from './helpNote';
import { useH } from '../i18n/home20';

// Lazy (M5 AC 3 / M7 AC 66): shown only when there is something to say.
const DisruptionBanner = lazyView(() => import('./transit').then((m) => m.DisruptionBanner));
const SetupUndo = lazyView(() => import('./family').then((m) => m.SetupUndo));
const HomeConfirm = lazyView(() => import('./HomeConfirm').then((m) => m.HomeConfirm));
const HomeNudge = lazyView(() => import('./blockPick').then((m) => m.HomeNudge));
const launch = () => import('./launch');
const LaunchTop = lazyView(() => launch().then((m) => m.LaunchTop));
const LaunchCard = lazyView(() => launch().then((m) => m.LaunchCard));
const UpdateNotice = lazyView(() => import('./m6').then((m) => m.UpdateNotice), { idle: false });
const KilledBar = lazyView(() => import('./m6').then((m) => m.KilledBar), { idle: false });

const KIND_ICON: Record<PlaceKind, IconName> = { clinic: 'clinic', market: 'market', daughter: 'family', other: 'loc' };
const KIND_TONE: Record<PlaceKind, string> = { clinic: 'jade', market: 'sun', daughter: 'sky', other: 'quiet' };
/** "Already near home" radius for 回家 (the too-close threshold of AC 34). */
export const NEAR_HOME_M = 200;
/** AC 14: Home shows the last 3 destinations. */
export const HOME_RECENT_ROWS = 3;

export function greetingKey(hour: number): 'greet_morning' | 'greet_afternoon' | 'greet_evening' {
  return hour < 12 ? 'greet_morning' : hour < 18 ? 'greet_afternoon' : 'greet_evening';
}

/** Hour in Singapore time (the app is SG-only). */
export const sgHour = (d = new Date()) =>
  Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Singapore' }).format(d));

const sameSpot = (a: Place, b: Place) => a.name === b.name && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;

export function Home() {
  const { store, router, platform, api } = useServices();
  const t = useT();
  const h = useH();
  const s = store.settings.value;
  const lang = s.lang;
  const { home, others } = store.places.value;
  const trip = store.trip.value;
  const native = !!platform.capabilities.native;
  const near = here.value;
  const plan = store.plan.value;
  const off = !online.value;
  const stt = !!platform.recognition;
  const typeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    void refreshAlerts(api);
    refreshLifts(api);
    // "你在 … 附近": only when location is already allowed; Home never asks (F2).
    if (!here.value)
      platform.location
        .permission()
        .then((p) => (p === 'granted' ? locate(platform, api) : null))
        .catch(() => null);
  }, []);

  const nearHome = !!(home && near && haversine(home, near) < NEAR_HOME_M);
  useStateHook(nearHome ? 'home-at-home' : near ? 'home-away' : 'home-default');

  const offTap = () => {
    void platform.vibrate('tick');
    announce(t('need_net_sr'));
  };
  const go = (to: Place) => {
    if (off) return offTap();
    // A new destination starts a new plan: the G2 stop list is kept only until H1 (6c.3).
    store.setPlan({ to, options: [], stops: undefined, journey: undefined });
    router.navigate('/routes');
  };
  const takeMeHome = () => {
    if (!home) return;
    if (off) return offTap();
    if (nearHome) return showToast('already-home', t('already_home'));
    go(home);
  };
  const voice = () => {
    if (off) {
      offTap();
      return typeRef.current?.focus();
    }
    router.navigate('/search?voice=1');
  };
  const typeIt = () => router.navigate('/search');
  const menu = (target: PlaceTarget) => {
    void platform.vibrate('tick');
    router.openSheet('place-menu', target);
  };

  const greet = t(greetingKey(sgHour()));
  const day = new Date().toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-SG', { weekday: 'long', timeZone: 'Asia/Singapore' });
  const named = s.name ? t('greet_named', { g: greet, n: s.name }) : greet;
  const fromText = plan.from ? h('from_set', { p: plan.from.name }) : nearHome ? h('from_near', { p: h('home') }) : near?.label ? h('from_near', { p: near.label }) : h('from_here');
  const need = off ? <NeedNet text={t('need_net')} /> : null;
  // AC 14: last 3 destinations (each place once).
  const recents: Place[] = [];
  for (const r of store.recents.value) if (recents.length < HOME_RECENT_ROWS && !recents.some((x) => sameSpot(x, r.to))) recents.push(r.to);
  const nudge = home && !hasPostal(home) && !homeNudge.seen.value && !pendingHome.value && !whatsNew.value && router.sheet.value !== 'whatsnew';

  return (
    <div class="a-frame" data-screen="H1">
      <header class="topbar a-hbar">
        <Seal />
        <span class="r">
          <button type="button" class="helpbtn" data-testid="bar-help" onClick={() => router.openSheet('help')}>
            {t('help')}
          </button>
          <button
            type="button"
            class="bt sec inline a-me"
            data-testid="nav-settings"
            aria-label={h('settings')}
            // QA-67: warm the Settings chunk first, so its heading exists (and takes focus) right after the tap.
            onFocus={() => warmView('settings')}
            onPointerDown={() => warmView('settings')}
            onClick={() => router.navigate('/settings')}
          >
            <Icon name="person" />
            {h('me')}
          </button>
        </span>
      </header>
      <main class="scroll a-home">
        <LaunchTop />
        {native && !trip && <UpdateNotice />}
        {native && !trip && <KilledBar />}
        <HelpNote />
        <SetupUndo />
        <DisruptionBanner where="home" />
        <h1 class="a-greet kp" data-testid="greeting">
          <span class="nb">{named}</span> <span class="nb">· {day}</span>
        </h1>
        {trip && trip.guidance.status !== 'arrived' && (
          <button type="button" class="bt sec" data-testid="continue-trip" onClick={() => router.enterGuide()}>
            <Icon name="nav" />
            {t('continue_trip')}
          </button>
        )}
        {pendingHome.value && <HomeConfirm />}
        {stt ? (
          <>
            <button type="button" class="voice" data-testid="home-voice" data-state={off ? 'offline' : 'idle'} aria-label={off ? `${h('voice_sr')}${h('sep')}${t('need_net')}` : h('voice_sr')} onClick={voice}>
              <span class="ring" aria-hidden="true">
                <Icon name="mic" />
              </span>
              <b class="kp">{h('voice')}</b>
              {need}
            </button>
            <button type="button" ref={typeRef} class="bt sec" data-testid="home-type" onClick={typeIt}>
              <Icon name="search" />
              <span class="btl">
                <span>{h('type')}</span>
                {need}
              </span>
            </button>
          </>
        ) : (
          <button type="button" ref={typeRef} class="voice" data-testid="home-type" data-hero="1" onClick={typeIt}>
            <span class="ring" aria-hidden="true">
              <Icon name="search" />
            </span>
            <b class="kp">{h('type_hero')}</b>
            {need}
          </button>
        )}
        {home ? (
          <button
            type="button"
            class="lrow"
            data-testid="go-home"
            aria-disabled={off ? 'true' : undefined}
            aria-label={`${h('go_home')}${h('sep')}${off ? t('need_net') : home.name}`}
            aria-description={h('hold_sr')}
            {...press(() => menu({ kind: 'home' }), takeMeHome)}
          >
            <span class="disc" aria-hidden="true">
              <Icon name="home" />
            </span>
            <span class="nm">
              <span class="n">{h('go_home')}</span>
              {off ? need : <span class="sub x-big" lang="en">{home.name}</span>}
            </span>
            <Icon name="chev" cls="chev" />
          </button>
        ) : (
          <button type="button" class="lrow" data-testid="set-your-home" onClick={() => router.navigate('/search?mode=home')}>
            <span class="disc sun" aria-hidden="true">
              <Icon name="home" />
            </span>
            <span class="nm">
              <span class="n">{h('set_home')}</span>
            </span>
            <Icon name="chev" cls="chev" />
          </button>
        )}
        {nudge && <HomeNudge onAdd={() => (pendingHome.value = { ...home })} />}
        <button type="button" class="bt quiet a-from" data-testid="from-line" aria-label={h('from_sr', { p: fromText })} onClick={() => router.navigate('/search?field=from')}>
          <Icon name="pin" />
          <span class="kp">
            {fromText} · <b>{h('change')}</b>
          </span>
        </button>
        {others.length > 0 ? (
          <section class="a-list" aria-labelledby="a-places-h">
            <h2 class="a-sect" id="a-places-h">
              {t('my_places')}
            </h2>
            {others.map((p, i) => {
              const k = placeKind(p.label);
              const sub = lang === 'zh' ? (p.zh ?? p.name) : p.name;
              return (
                <div class="a-prow" key={`${p.label}-${i}`}>
                  <button
                    type="button"
                    class="lrow"
                    data-testid={`place-row-${i}`}
                    aria-label={`${p.label}${p.label !== sub ? `${h('sep')}${sub}` : ''}${off ? `${h('sep')}${t('need_net')}` : ''}`}
                    aria-description={h('hold_sr')}
                    {...press(() => menu({ kind: 'place', i }), () => go(p))}
                  >
                    <span class={`disc ${KIND_TONE[k]}`} aria-hidden="true">
                      <Icon name={KIND_ICON[k]} />
                    </span>
                    <span class="nm">
                      <span class="n kp">{p.label}</span>
                      {off ? need : p.label !== sub && <span class="sub x-big kp">{sub}</span>}
                    </span>
                  </button>
                  <button type="button" class="bt sec inline a-edit" data-testid={`place-edit-${i}`} aria-label={h('edit_sr', { p: p.label })} onClick={() => menu({ kind: 'place', i })}>
                    {h('edit')}
                  </button>
                </div>
              );
            })}
            {others.length + 1 < MAX_PLACES && (
              <button type="button" class="lrow a-add" data-testid="home-place-add" onClick={() => router.navigate('/search?mode=place')}>
                <span class="disc quiet" aria-hidden="true">
                  <Icon name="plus" />
                </span>
                <span class="nm">
                  <span class="n">{h('add_place')}</span>
                </span>
              </button>
            )}
            <button type="button" class="bt quiet" data-testid="home-edit-places" onClick={() => router.navigate('/places')}>
              {h('edit_places')}
            </button>
          </section>
        ) : (
          <>
            <button type="button" class="lrow a-add" data-testid="home-place-add" onClick={() => router.navigate('/search?mode=place')}>
              <span class="disc quiet" aria-hidden="true">
                <Icon name="plus" />
              </span>
              <span class="nm">
                <span class="n">{h('add_first')}</span>
              </span>
            </button>
            <button type="button" class="bt quiet" data-testid="home-family-setup" onClick={() => router.navigate('/setup/start')}>
              {h('family_setup')}
            </button>
          </>
        )}
        <LaunchCard />
        {recents.length > 0 && (
          <section class="a-list" data-testid="recent-trips" aria-labelledby="a-recent-h">
            <h2 class="a-sect" id="a-recent-h">
              {h('recent')}
            </h2>
            <ul class="a-ul">
              {recents.map((to, n) => (
                <li class="a-prow" key={`${to.name}-${n}`} data-testid={`recent-trip-${n}`}>
                  <button type="button" class="lrow" data-testid={`home-recent-${n}`} aria-disabled={off ? 'true' : undefined} onClick={() => go(to)}>
                    <span class="disc quiet" aria-hidden="true">
                      <Icon name="clock" />
                    </span>
                    <span class="nm">
                      <Plate lang={lang} zh={to.zh} en={to.name} />
                      {need}
                    </span>
                  </button>
                  <button
                    type="button"
                    class="roundb"
                    data-testid={`rtrip-remove-${n}`}
                    aria-label={h('remove_sr', { p: to.zh && lang === 'zh' ? to.zh : to.name })}
                    onClick={() => (store.recents.value = store.recents.value.filter((r) => !sameSpot(r.to, to)))}
                  >
                    <Icon name="trash" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      {off && (
        <div class="a-offband">
          <p class="bnr" role="status" data-testid="offline-notice">
            <Icon name="wifi-off" />
            <span class="bx">{h('offline')}</span>
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * A place name in a Home row, as the plate's two lines (ui/plate.tsx rules, D22: no zh → English only; the en UI
 * puts English first). Drawn here with the shared `.pl` classes so the Home entry does not pull the plate module.
 */
function Plate({ lang, zh, en }: { lang: 'zh' | 'en'; zh?: string | undefined; en: string }) {
  const [main, second] = lang === 'zh' ? [zh ?? en, zh && zh !== en ? en : undefined] : [en, zh && zh !== en ? zh : undefined];
  return (
    <span class="pl pl-row">
      <span class="z kp" lang={main === en ? 'en' : 'zh-CN'}>
        {main}
      </span>
      {second && (
        <span class="e" lang={second === en ? 'en' : 'zh-CN'}>
          {second}
        </span>
      )}
    </span>
  );
}

/** Second line on controls that need the network (archive §6f.6): keeps the label, says why. */
function NeedNet({ text }: { text: string }) {
  return (
    <span class="a-need">
      <Icon name="wifi-off" />
      {text}
    </span>
  );
}

/** When the last long press fired: the click that follows it (on any re-rendered row) is swallowed. */
let longAt = 0;
/** QA-78 long press (placesModel LONG_PRESS_MS / SLOP; inlined to keep the model module off the Home entry). */
const LONG_MS = 500;
const SLOP_PX = 10;
/** One finger at a time: the pending hold lives here, so a re-render between down and up cannot orphan it. */
let timer: ReturnType<typeof setTimeout> | undefined;
let x0 = 0;
let y0 = 0;
const stop = () => clearTimeout(timer);

/**
 * Tap + long-press on one row (QA-78): 500 ms hold → `onLong` (the place menu), a plain tap → `onTap`.
 * Keyboard Enter/Space is a tap; Android's contextmenu (its own long press) opens the menu too.
 */
function press(onLong: () => void, onTap: () => void) {
  const long = () => {
    longAt = Date.now();
    onLong();
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      stop();
      x0 = e.clientX;
      y0 = e.clientY;
      timer = setTimeout(long, LONG_MS);
    },
    onPointerMove: (e: PointerEvent) => Math.hypot(e.clientX - x0, e.clientY - y0) > SLOP_PX && stop(),
    onPointerUp: stop,
    onPointerCancel: stop,
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      stop();
      if (Date.now() - longAt > 1000) long();
    },
    onClick: () => {
      if (Date.now() - longAt < 1000) return;
      onTap();
    },
  };
}
