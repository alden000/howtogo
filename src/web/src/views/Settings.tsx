/**
 * 2.0 S Settings (STYLE-GUIDE v2.0 S, S-*): a short list of big rows on the home page, each opening one subpage
 * (a screen and a history entry). Nothing is chosen on the home list itself. Subpages apply at once (no Save).
 * Plus the Settings sheets (name, home, clear, install, report, battery, route prefs) and L2 About.
 *
 * CLS (AC 67): everything on the Settings home is in its first paint: no lazy card above the rows (the 1.x
 * Get-the-app card D2 moved to the end of S-more as a quiet row).
 */
import { family, normalizePhone } from '../state/family';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { BatterySaverPref, BatterySaverState } from '@howtogo/shared';
import { createSaverState } from '../state/battery';
import { useT5 } from '../i18n/m5lazy';
import { useServices, useT } from '../context';
import { canInstall, promptInstall } from '../pwa/install';
import { buildReport } from '../report';
import { TEXT_SCALE, TEXT_SIZES, type MotionPref, type Settings, type TextSize, type Theme } from '../state/store';
import { DATA_AS_OF } from '@howtogo/shared';
import { APP_VERSION, BUILD_DATE } from '../version';
import { sampleMode } from '../state/sample';
import { announce, Icon, NumSteps, Sheet, showToast, Wordmark, type IconName } from '../ui/kit';
import { dataDate } from '../transit/m3';
import { HomeConfirm } from './HomeConfirm';
import { lazyView } from '../ui/lazy';
import omLogo from '../assets/onemap/onemap-logo.png';
import omLogo2x from '../assets/onemap/onemap-logo@2x.png';
import { showUpdBar } from '../pwa/launch';
import { isAndroidBrowser, newer } from '../m6/core';
import { TopBar } from '../ui/topbar';
import { Row } from '../ui/row';
import { Button } from '../ui/button';
import { PlacePlate } from '../ui/plate';
import { Banner } from '../ui/banner';
import { useC20, type C20Key } from '../i18n/other20';

// 6f.3 L3: the update bar sits at the top of the Settings list (lazy launch chunk, shared with H1).
const UpdateBar = lazyView(() => import('./launch').then((m) => m.UpdateBar));
// M6 (6h.10): update notice + native rows (app only).
const m6Views = () => import('./m6');
const UpdateNotice = lazyView(() => m6Views().then((m) => m.UpdateNotice), { idle: false });
const NativeAppRows = lazyView(() => m6Views().then((m) => m.NativeAppRows), { idle: false });
const VersionRow = lazyView(() => m6Views().then((m) => m.VersionRow), { idle: false });
const FamilyList = lazyView(() => import('./family').then((m) => m.FamilyList));

const NAME_MAX = 20;
export const isStandalone = () => typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/** S-size names: 85 → 小一点 85% … 200 → 最大 200%. */
const SIZE_KEY: Record<TextSize, C20Key> = { small: 'sz_85', standard: 'sz_100', large: 'sz_125', xlarge: 'sz_150', xxlarge: 'sz_200' };
const pct = (s: TextSize) => Math.round(TEXT_SCALE[s] * 100);
const PREF_KEY = { least_walk: 'rt_least', fewest_transfers: 'rt_fewest', fastest: 'rt_fastest' } as const;
const THEME_KEY: Record<Theme, C20Key> = { auto: 'col_auto', light: 'col_light', dark: 'col_dark' };

/** Screen frame for every Settings page: ‹ 返回 · 帮忙, the title (h1), content. */
function Page({ title, testid, frame, children }: { title: string; testid: string; frame: string; children: ComponentChildren }) {
  const { router, store } = useServices();
  return (
    <>
      <TopBar lang={store.settings.value.lang} onBack={() => router.back()} onHelp={() => router.openSheet('help')} />
      <main class="scroll c-page" data-testid={testid} data-screen={frame}>
        <h1 class="c-title">{title}</h1>
        {children}
      </main>
    </>
  );
}

/** One-of-n radio list (56+ px rows, check mark, role=radio). */
export function RadioList<V extends string>(p: { label: string; value: V; opts: { v: V; label: string; sub?: string; testid: string; lang?: string; swatch?: string }[]; onPick: (v: V) => void; big?: boolean }) {
  return (
    <div class={`c-radios${p.big ? ' big' : ''}`} role="radiogroup" aria-label={p.label}>
      {p.opts.map((o) => (
        <button type="button" role="radio" class="c-radio" aria-checked={p.value === o.v} data-testid={o.testid} lang={o.lang} onClick={() => p.onPick(o.v)}>
          {o.swatch && <span class={`c-swatch ${o.swatch}`} aria-hidden="true" />}
          <span class="c-rl">
            <span class="c-rn">{o.label}</span>
            {o.sub && <span class="c-rs">{o.sub}</span>}
          </span>
          <span class="c-mark" aria-hidden="true">
            {p.value === o.v && <Icon name="check" />}
          </span>
        </button>
      ))}
    </div>
  );
}

/** On/off switch row (role=switch, whole row is the target). */
export function SwitchRow(props: { label: string; sub?: string; on: boolean; testid: string; onChange: (v: boolean) => void }) {
  const c = useC20();
  return (
    <button type="button" class="c-switch" role="switch" aria-checked={props.on} data-testid={props.testid} onClick={() => props.onChange(!props.on)}>
      <span class="c-rl">
        <span class="c-rn">{props.label}</span>
        {props.sub && <span class="c-rs">{props.sub}</span>}
      </span>
      <span class="c-sw" aria-hidden="true">
        <i />
      </span>
      <span class="sr">{props.on ? c('v_on') : c('v_off')}</span>
    </button>
  );
}

const Sect = ({ children }: { children: ComponentChildren }) => <h2 class="c-sect">{children}</h2>;

/** S Settings home ★: 11 rows in STYLE-GUIDE order, value as the sub line (dropped at big-text). */
export function SettingsScreen() {
  const { store, router, platform } = useServices();
  const native = !!platform.capabilities.native;
  const c = useC20();
  const s = store.settings.value;
  const home = store.places.value.home;
  const places = store.places.value.others.length;
  const fam = family.contacts.value;
  const pref = s.preference in PREF_KEY ? PREF_KEY[s.preference as keyof typeof PREF_KEY] : 'rt_least';
  const go = (sub: string) => router.navigate(`/settings/${sub}`);
  const rows: { id: string; icon: IconName; tone?: 'primary' | 'jade' | 'sun' | 'sky' | 'quiet'; name: string; value?: string; onClick: () => void }[] = [
    { id: 'me', icon: 'person', name: c('st_me'), value: [s.name || c('me_notset'), home ? c('v_home', { p: home.name }) : ''].filter(Boolean).join(' · '), onClick: () => go('me') },
    { id: 'places', icon: 'loc', tone: 'jade', name: c('st_places'), value: c('v_places', { n: places }), onClick: () => router.navigate('/places') },
    { id: 'family', icon: 'family', tone: 'sky', name: c('st_family'), value: fam.length ? fam.map((x) => x.name).join(s.lang === 'en' ? ', ' : '、') : c('v_none'), onClick: () => go('family') },
    { id: 'size', icon: 'text', tone: 'sun', name: c('st_size'), value: c(SIZE_KEY[s.textSize]), onClick: () => go('size') },
    { id: 'lang', icon: 'globe', tone: 'quiet', name: c('st_lang'), value: s.lang === 'en' ? 'English' : '中文', onClick: () => go('lang') },
    { id: 'colour', icon: 'moon', tone: 'quiet', name: c('st_colour'), value: c(THEME_KEY[s.theme]), onClick: () => go('colour') },
    { id: 'sound', icon: 'speaker', tone: 'quiet', name: c('st_sound'), value: c('v_sound', { v: c(s.muted ? 'v_off' : 'v_on'), h: c(s.haptics ? 'v_on' : 'v_off') }), onClick: () => go('sound') },
    { id: 'route', icon: 'route', tone: 'quiet', name: c('st_route'), value: c(pref), onClick: () => go('route') },
    { id: 'more', icon: 'sliders', tone: 'quiet', name: c('st_more'), onClick: () => go('more') },
    { id: 'privacy', icon: 'lock', tone: 'quiet', name: c('st_privacy'), onClick: () => router.navigate('/privacy') },
    { id: 'about', icon: 'info', tone: 'quiet', name: c('st_about'), value: c('v_version', { v: APP_VERSION }), onClick: () => router.navigate('/about') },
  ];
  return (
    <Page title={c('st_title')} testid="settings" frame="S">
      {showUpdBar.value && <UpdateBar />}
      {native && <UpdateNotice />}
      <div class="c-rows">
        {rows.map((r) => (
          <Row key={r.id} testid={`setting-row-${r.id}`} icon={r.icon} tone={r.tone} name={r.name} sub={r.value} ariaLabel={r.value ? c('v_now_sr', { row: r.name, v: r.value }) : undefined} onClick={r.onClick} />
        ))}
      </div>
    </Page>
  );
}

/** /settings/:sub — one subpage per path (Back → S; a reload seeds S under it). */
export function SettingsSub() {
  const { router } = useServices();
  const sub = router.route.value.params.sub ?? '';
  // My places is round A's /places screen.
  useEffect(() => {
    if (sub === 'places') router.navigate('/places', { replace: true });
  }, [sub]);
  switch (sub) {
    case 'me':
      return <MePage />;
    case 'family':
      return <FamilyList />;
    case 'size':
      return <SizePage />;
    case 'lang':
      return <LangPage />;
    case 'colour':
      return <ColourPage />;
    case 'sound':
      return <SoundPage />;
    case 'route':
      return <RoutePage />;
    case 'more':
      return <MorePage />;
    default:
      return null;
  }
}

function MePage() {
  const { store, router } = useServices();
  const c = useC20();
  const s = store.settings.value;
  const home = store.places.value.home;
  return (
    <Page title={c('st_me')} testid="settings-me" frame="S-me">
      <HomeConfirm />
      <div class="c-rows">
        <Row testid="row-name" icon="person" name={c('me_name')} sub={s.name || c('me_notset')} onClick={() => router.openSheet('name')} />
        <Row
          testid="row-home"
          icon="home"
          name={home ? <PlacePlate lang={s.lang} variant="row" tag="span" en={home.name} {...(home.zh ? { zh: home.zh } : {})} codes={false} /> : c('me_home')}
          sub={home ? undefined : c('me_notset')}
          ariaLabel={home ? `${c('me_home')}，${home.name}` : undefined}
          onClick={() => (home ? router.openSheet('home') : router.navigate('/search?mode=home'))}
        />
      </div>
    </Page>
  );
}

/** S-size ★: live preview + 大一点 / 小一点 + 现在：…, and all five as a radio list. 85 % caption (F1). */
function SizePage() {
  const { store } = useServices();
  const c = useC20();
  const t = useT();
  const s = store.settings.value;
  const i = TEXT_SIZES.indexOf(s.textSize);
  const set = (v: TextSize) => {
    store.updateSettings({ textSize: v });
    announce(c('sz_now', { v: c(SIZE_KEY[v]) }));
  };
  return (
    <Page title={c('st_size')} testid="settings-size" frame="S-size">
      <div class="c-card c-preview" aria-hidden="true">
        <p class="c-p1">{s.name ? c('sz_prev1', { name: s.name }) : c('sz_prev1_noname')}</p>
        <p class="c-p2">{c('sz_prev2')}</p>
      </div>
      <p class="c-now" data-testid="size-now">
        {c('sz_now', { v: c(SIZE_KEY[s.textSize]) })}
      </p>
      <div class="c-pair">
        <Button variant="sec" icon="plus" testid="size-bigger" why={i >= TEXT_SIZES.length - 1 ? '200%' : undefined} onClick={() => set(TEXT_SIZES[i + 1]!)}>
          {c('sz_bigger')}
        </Button>
        <Button variant="sec" testid="size-smaller" why={i <= 0 ? '85%' : undefined} onClick={() => set(TEXT_SIZES[i - 1]!)}>
          {c('sz_smaller')}
        </Button>
      </div>
      {s.textSize === 'small' && (
        <p class="c-cap" data-testid="size-85-note">
          {t('size_85_note')}
        </p>
      )}
      <RadioList label={t('set_text')} value={s.textSize} onPick={set} opts={TEXT_SIZES.map((v) => ({ v, label: c(SIZE_KEY[v]), testid: `size-opt-${pct(v)}` }))} />
    </Page>
  );
}

function LangPage() {
  const { store } = useServices();
  const c = useC20();
  return (
    <Page title={c('st_lang')} testid="settings-lang" frame="S-lang">
      <RadioList
        big
        label={c('st_lang')}
        value={store.settings.value.lang}
        onPick={(v) => store.updateSettings({ lang: v })}
        opts={[
          { v: 'zh', label: '中文', testid: 'lang-zh', lang: 'zh-CN' },
          { v: 'en', label: 'English', testid: 'lang-en', lang: 'en' },
        ]}
      />
    </Page>
  );
}

function ColourPage() {
  const { store } = useServices();
  const c = useC20();
  return (
    <Page title={c('st_colour')} testid="settings-colour" frame="S-colour">
      <RadioList
        label={c('st_colour')}
        value={store.settings.value.theme}
        onPick={(v) => store.updateSettings({ theme: v })}
        opts={(['auto', 'light', 'dark'] as Theme[]).map((v) => ({ v, label: c(THEME_KEY[v]), testid: `theme-${v}`, swatch: v }))}
      />
    </Page>
  );
}

function SoundPage() {
  const { runtime, platform, store, router } = useServices();
  const t = useT();
  const c = useC20();
  const [voices, setVoices] = useState<{ zh: boolean; en: boolean } | null>(null);
  useEffect(() => {
    void platform.speech.voices().then(setVoices).catch(() => {});
  }, []);
  const s = store.settings.value;
  const missing = voices && !(s.lang === 'en' ? voices.en : voices.zh);
  return (
    <Page title={c('st_sound')} testid="settings-sound" frame="S-sound">
      <SwitchRow label={c('snd_voice')} on={!s.muted} testid="voice-switch" onChange={(v) => store.updateSettings({ muted: !v })} />
      <Button variant="sec" icon="speaker" testid="test-voice" onClick={() => runtime.testVoice()}>
        {c('snd_test')}
      </Button>
      {missing && (
        <p class="c-cap" data-testid="no-zh-voice">
          {t('no_zh_voice')}{' '}
          <button type="button" class="c-link" data-testid="voice-help" onClick={() => router.openSheet('voice-help')}>
            {t('novoice_how')}
          </button>
        </p>
      )}
      <SwitchRow label={c('snd_vib')} sub={c('snd_vib_s')} on={s.haptics} testid="haptics-switch" onChange={(v) => store.updateSettings({ haptics: v })} />
    </Page>
  );
}

/** Route preference list (S-route and the H3b sheet): least walking (default), fewest changes, fastest. */
function PrefList({ onPick }: { onPick?: (label: string) => void }) {
  const { store } = useServices();
  const c = useC20();
  const cur = store.settings.value.preference;
  return (
    <RadioList
      label={c('st_route')}
      value={cur}
      onPick={(v) => {
        store.updateSettings({ preference: v } as Partial<Settings>);
        onPick?.(c(PREF_KEY[v as keyof typeof PREF_KEY]));
      }}
      opts={(Object.keys(PREF_KEY) as (keyof typeof PREF_KEY)[]).map((v) => ({ v, label: c(PREF_KEY[v]), testid: `pref-${v}`, ...(v === cur ? { sub: c('rt_sub') } : {}) }))}
    />
  );
}

function RoutePage() {
  const t = useT();
  const c = useC20();
  const p = family.prefs.value;
  return (
    <Page title={c('st_route')} testid="settings-route" frame="S-route">
      <PrefList />
      <SwitchRow label={c('rt_wheel')} on={p.wheelchair} testid="wheelchair-switch" onChange={(v) => family.setPrefs({ wheelchair: v })} />
      <SwitchRow label={c('rt_conc')} on={p.concession} testid="concession-switch" onChange={(v) => family.setPrefs({ concession: v })} />
      <SwitchRow label={c('rt_lift')} sub={t('set_liftfriendly_s')} on={p.liftFriendly} testid="lift-switch" onChange={(v) => family.setPrefs({ liftFriendly: v })} />
    </Page>
  );
}

/** S-more: section-labelled rows; the Get-the-app row is last (web on Android only). */
function MorePage() {
  const { store, router, platform } = useServices();
  const native = !!platform.capabilities.native;
  const c = useC20();
  const t5 = useT5();
  const s = store.settings.value;
  const nothing = store.recents.value.length === 0;
  const st = useMemo(() => createSaverState(store), [store]).value;
  const motion: Record<MotionPref, string> = { auto: 'auto', on: 'less', off: 'normal' };
  return (
    <Page title={c('st_more')} testid="settings-more" frame="S-more">
      <Sect>{c('mo_see')}</Sect>
      {/* M-11: the radio group's own visible label line (画面动作 / Screen motion). */}
      <p class="c-glabel" data-testid="motion-label" aria-hidden="true">
        {c('mo_motion')}
      </p>
      <RadioList
        label={c('mo_motion')}
        value={s.motion}
        onPick={(v) => store.updateSettings({ motion: v })}
        opts={(['auto', 'on', 'off'] as MotionPref[]).map((v) => ({ v, label: c(v === 'auto' ? 'mo_m_auto' : v === 'on' ? 'mo_m_less' : 'mo_m_normal'), testid: `motion-${motion[v]}` }))}
      />
      <Sect>{c('mo_out')}</Sect>
      <div class="c-rows">
        <Row testid="battery-row" icon="leaf" tone="jade" name={t5('bs_row')} sub={t5(batteryValue(s.batterySaver ?? 'auto', st))} onClick={() => router.openSheet('battery')} />
      </div>
      {native && (
        <>
          <Sect>{c('mo_phone')}</Sect>
          <NativeAppRows />
        </>
      )}
      <Sect>{c('mo_rec')}</Sect>
      <div class="c-rows">
        <Row testid="clear-recent" icon="trash" tone="quiet" name={c('mo_clear')} sub={nothing ? c('mo_clear_none') : undefined} chevron={!nothing} onClick={() => !nothing && router.openSheet('clear')} />
      </div>
      <Sect>{c('mo_priv')}</Sect>
      <SwitchRow label={t5('set_errors')} sub={t5('set_errors_s')} on={s.errorCounts !== false} testid="errors-switch" onChange={(v) => store.updateSettings({ errorCounts: v })} />
      <button type="button" class="c-link" data-testid="set-errors-more" onClick={() => router.navigate('/privacy?s=sent')}>
        {t5('set_errors_more')}
      </button>
      <div class="c-rows">
        <Row testid="delete-all" icon="trash" tone="quiet" name={c('mo_delete')} onClick={() => router.openSheet('delete-all')} />
      </div>
      <Sect>{c('mo_app')}</Sect>
      <div class="c-rows">
        {!native && !isStandalone() && <Row testid="install-row" icon="install" tone="quiet" name={c('mo_install')} onClick={() => router.openSheet('install')} />}
        <Row testid="report-row" icon="report" tone="quiet" name={c('mo_report')} onClick={() => router.openSheet('report')} />
      </div>
      {isAndroidBrowser(undefined, native) && (
        <a class="bt quiet c-getapp" href="/android" data-testid="getapp-row">
          <Icon name="smartphone" />
          <span>{c('mo_getapp')}</span>
        </a>
      )}
      {native && newer.value ? (
        <VersionRow />
      ) : (
        <p class="c-cap c-center" data-testid="version">
          {c('v_version', { v: APP_VERSION })}
        </p>
      )}
    </Page>
  );
}

/** 6f.5 L5 Settings row value: 自动 · 自动（现在开着）· 自动（这部手机不支持）· 开 · 关. */
export function batteryValue(pref: BatterySaverPref, st: BatterySaverState): 'bs_auto' | 'bs_auto_now' | 'bs_auto_na' | 'bs_on' | 'bs_off' {
  if (pref === 'on') return 'bs_on';
  if (pref === 'off') return 'bs_off';
  if (!st.autoAvailable) return 'bs_auto_na';
  return st.active ? 'bs_auto_now' : 'bs_auto';
}

/** 6f.5 L5 Battery saver sheet: Auto / On / Off with sub-lines; changes apply at once (copy unchanged). */
export function BatterySheet() {
  const { store } = useServices();
  const t5 = useT5();
  const st = useMemo(() => createSaverState(store), [store]).value;
  const cur = store.settings.value.batterySaver ?? 'auto';
  return (
    <Sheet id="battery" title={t5('bs_row')}>
      <RadioList
        label={t5('bs_row')}
        value={cur}
        onPick={(v) => store.updateSettings({ batterySaver: v })}
        opts={[
          { v: 'auto' as BatterySaverPref, label: t5('bs_auto'), sub: t5(st.autoAvailable ? 'bs_auto_s' : 'bs_auto_s_na'), testid: 'battery-auto' },
          { v: 'on' as BatterySaverPref, label: t5('bs_on'), sub: t5('bs_on_s'), testid: 'battery-on' },
          { v: 'off' as BatterySaverPref, label: t5('bs_off'), sub: t5('bs_off_s'), testid: 'battery-off' },
        ]}
      />
      <p class="c-cap c-ic">
        <Icon name="leaf" />
        <span>{t5('bs_note')}</span>
      </p>
    </Sheet>
  );
}

export function NameSheet() {
  const { store, router } = useServices();
  const t = useT();
  const [v, setV] = useState(store.settings.value.name);
  return (
    <Sheet id="name" title={t('fr_name_t')}>
      <p class="c-lead">{t('fr_name_b')}</p>
      <label class="c-label" for="name-in">
        {t('name_label')}
      </label>
      <input id="name-in" class="c-field" data-testid="name-input" maxLength={NAME_MAX} placeholder={t('name_ph')} value={v} onInput={(e) => setV((e.target as HTMLInputElement).value)} />
      <div class="c-stack">
        <Button
          variant="hero"
          testid="name-save"
          onClick={() => {
            store.updateSettings({ name: v.trim().slice(0, NAME_MAX) });
            router.closeSheet();
          }}
        >
          {t('save')}
        </Button>
        {store.settings.value.name && (
          <Button
            variant="sec"
            testid="name-remove"
            onClick={() => {
              store.updateSettings({ name: '' });
              router.closeSheet();
            }}
          >
            {t('remove_name')}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

/** S-me home sheet: 换个地址 / 删掉家 → confirm (不用了 primary 80 · 删掉 secondary). */
export function HomeSheet() {
  const { store, router } = useServices();
  const t = useT();
  const c = useC20();
  const home = store.places.value.home;
  const [ask, setAsk] = useState(false);
  if (ask)
    return (
      <Sheet id="home" title={c('me_remove_q')}>
        <p class="c-lead">{c('me_remove_b')}</p>
        <div class="c-stack">
          <Button variant="hero" testid="home-keep" onClick={() => router.closeSheet()}>
            {c('me_keep')}
          </Button>
          <Button
            variant="sec"
            testid="clear-home"
            onClick={() => {
              store.setHome(undefined);
              router.closeSheet();
            }}
          >
            {c('me_remove_yes')}
          </Button>
        </div>
      </Sheet>
    );
  return (
    <Sheet id="home" title={home ? t('home_label', { p: home.name }) : t('home_tile')}>
      <div class="c-stack">
        <Button variant="sec" testid="home-change" onClick={() => router.navigate('/search?mode=home')}>
          {c('me_change')}
        </Button>
        <Button variant="sec" icon="trash" testid="home-remove" onClick={() => setAsk(true)}>
          {c('me_remove')}
        </Button>
      </div>
    </Sheet>
  );
}

/** S-clear (QA-78): 常去的地方不会删除 first; 不用了 primary 80 · 清除 secondary. */
export function ClearSheet() {
  const { store, router } = useServices();
  const t = useT();
  const c = useC20();
  return (
    <Sheet id="clear" title={t('clear_q')}>
      <p class="c-lead" data-testid="clear-body">
        {t('clear_b')}
      </p>
      <div class="c-stack">
        <Button variant="hero" testid="clear-cancel" onClick={() => router.closeSheet()}>
          {c('clr_keep')}
        </Button>
        <Button
          variant="sec"
          testid="clear-yes"
          onClick={() => {
            store.clearRecents();
            router.closeSheet();
            showToast('cleared', t('toast_cleared'));
          }}
        >
          {c('clr_yes')}
        </Button>
      </div>
    </Sheet>
  );
}

export function InstallSheet() {
  const t = useT();
  return (
    <Sheet id="install" title={t('inst_t')}>
      <p class="c-lead">{t('inst_b')}</p>
      <Wordmark name={t('app_name')} tag="p" />
      {canInstall.value ? (
        <Button variant="hero" icon="install" testid="install" onClick={() => void promptInstall()}>
          {t('inst_btn')}
        </Button>
      ) : isIOS() ? (
        <>
          <NumSteps items={[t('inst_ios_1'), t('inst_ios_2'), t('inst_ios_3')]} />
          <p class="c-cap">{t('inst_ios_more')}</p>
        </>
      ) : (
        <NumSteps items={[t('inst_and_1'), t('inst_and_2'), t('inst_and_3')]} />
      )}
    </Sheet>
  );
}

export function ReportSheet() {
  const { store, platform, router } = useServices();
  const t = useT();
  const [show, setShow] = useState(false);
  const text = buildReport(store.settings.value);
  return (
    <Sheet id="report" title={t('report')}>
      <p class="c-lead">{t('rep_b')}</p>
      <div class="c-stack">
        <Button
          variant="hero"
          testid="report-send"
          onClick={async () => {
            const r = await platform.share('', text);
            if (r === 'shared' || r === 'copied') {
              router.closeSheet();
              showToast(r === 'shared' ? 'report' : 'copied', t(r === 'shared' ? 'toast_report' : 'toast_copied'));
            }
          }}
        >
          {t('rep_send')}
        </Button>
        <button type="button" class="bt quiet" aria-expanded={show} data-testid="report-see" onClick={() => setShow(!show)}>
          {t('rep_see')}
        </button>
      </div>
      {show && (
        <pre class="reportbox" data-testid="report-text">
          {text}
        </pre>
      )}
    </Sheet>
  );
}

const MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "17 November 2026" (the LTA licence line spells the month out). */
export const longDateEn = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${Number(m[3])} ${MONTH_EN[Number(m[2]) - 1]} ${m[1]}` : iso;
};

/**
 * 2.0 L2 About: seal 72 + wordmark + 版本 {v}（{date}）→ sample banner → Maps and data (attribution unchanged) →
 * Your privacy + 隐私说明 → 报告问题 → What's new 2.0. No open-source licences screen (owner).
 */
export function About() {
  const { store, router } = useServices();
  const t = useT();
  const t5 = useT5();
  const c = useC20();
  const lang = store.settings.value.lang;
  return (
    <Page title={t('about_row')} testid="about" frame="L2">
      <Wordmark name={t('app_name')} tag="p" size={72} />
      <p data-testid="about-version">{t5('ab_version', { v: APP_VERSION, d: dataDate(BUILD_DATE, lang) })}</p>
      {sampleMode.value && (
        <div data-testid="about-sample">
          <Banner lang={lang} tone="sample" icon="info" text={t5('ab_sample')} />
        </div>
      )}
      <h2 class="c-sect">{t('ab_maps_h')}</h2>
      <div class="c-card abattrib" data-testid="about-attrib">
        <p class="omline">
          <img src={omLogo} srcSet={`${omLogo} 1x, ${omLogo2x} 2x`} alt="OneMap" width={28} height={28} decoding="async" />
          <span lang="en">{t('ab_mapdata')}</span>
        </p>
        <p>{t('ab_maps')}</p>
        <p class="c-cap" data-testid="about-lta" lang="en">
          <LtaLine text={t5('ab_lta_on', { d: longDateEn(DATA_AS_OF) })} />
        </p>
        <p class="c-cap" data-testid="about-stops-asof">
          {t('ab_data', { d: dataDate(DATA_AS_OF, lang) })}
        </p>
      </div>
      <section data-testid="privacy" aria-labelledby="ab-priv-h">
        <h2 class="c-sect" id="ab-priv-h">
          {t('ab_priv_h')}
        </h2>
        <p>{t5('ab_priv_line')}</p>
        <div class="c-rows">
          <Row testid="about-privacy" icon="lock" tone="quiet" name={t('pv_link')} onClick={() => router.navigate('/privacy')} />
          <Row testid="about-report" icon="report" tone="quiet" name={t('report')} onClick={() => router.openSheet('report')} />
          <Row testid="whatsnew-row" icon="info" tone="quiet" name={c('ab_whatsnew')} onClick={() => router.openSheet('whatsnew')} />
        </div>
      </section>
    </Page>
  );
}

/** M3 AC 41: the licence sentence (English in both UIs) with the Singapore Open Data Licence linked. */
export const ODL_URL = 'https://data.gov.sg/open-data-licence';
const ODL_TEXT = 'Singapore Open Data Licence version 1.0';
function LtaLine({ text }: { text: string }) {
  const [a, b] = text.split(ODL_TEXT);
  if (b === undefined) return <>{text}</>;
  return (
    <>
      {a}
      {/* QA-50: one 56 px target; the trailing punctuation sits inside it so it never strands on its own line. */}
      <a class="inlink" href={ODL_URL} target="_blank" rel="noopener noreferrer" lang="en" data-testid="about-odl">
        <span>
          <span class="u">{ODL_TEXT}</span>
          {b}
        </span>
      </a>
    </>
  );
}

/** H3b Route options sheet (AC 33): Show first only. A pick re-ranks, announces and closes the sheet (400 ms). */
export function RoutePrefsSheet() {
  const { router } = useServices();
  const t = useT();
  const onPick = (label: string) => {
    announce(t('pref_now', { label }));
    const reduced = document.documentElement.classList.contains('rm');
    setTimeout(() => {
      if (router.sheet.value === 'route-prefs') router.closeSheet();
    }, reduced ? 0 : 400);
  };
  return (
    <Sheet id="route-prefs" title={t('pref_sheet_t')}>
      <PrefList onPick={onPick} />
    </Sheet>
  );
}

/** S-family privacy rows (6f.7): my phone number + "let family call me when I share". */
export function PhoneRows() {
  const t = useT();
  const p = family.prefs.value;
  const [phone, setPhone] = useState(p.myPhone.replace(/^\+65/, ''));
  const [bad, setBad] = useState(false);
  return (
    <>
      <div class={`field2${bad ? ' bad' : ''}`}>
        <label for="my-phone">{t('set_myphone')}</label>
        <div class="telrow">
          <span class="pre" aria-hidden="true">
            +65
          </span>
          <input
            id="my-phone"
            type="tel"
            inputMode="tel"
            data-testid="my-phone"
            aria-describedby="my-phone-h"
            value={phone}
            onInput={(e) => setPhone(e.currentTarget.value)}
            onBlur={() => {
              if (!phone.trim()) return family.setPrefs({ myPhone: '' });
              const r = normalizePhone(phone);
              setBad(!r.e164);
              if (r.e164) family.setPrefs({ myPhone: r.e164 });
            }}
          />
        </div>
        {bad && <span class="fnote">{t('fam_err_fmt')}</span>}
        <p class="c-cap c-ic" id="my-phone-h" data-testid="my-phone-help">
          <Icon name="lock" />
          <span>{t('set_myphone_h')}</span>
        </p>
      </div>
      {p.myPhone && <SwitchRow label={t('set_sendphone')} sub={t('set_sendphone_s')} on={p.sendPhone} testid="set-sendphone" onChange={(v) => family.setPrefs({ sendPhone: v })} />}
    </>
  );
}
