/**
 * Round A sheets (lazy chunk; never in the Home entry): What's new 2.0 (L3), the place menu (H1 long-press / 改,
 * QA-78) and "how to allow the microphone" (AC 8, the LocationSheets pattern). Each is a kit <Sheet>: a history
 * entry, so Back / Escape / the scrim close it and focus returns to the trigger.
 */
import { useEffect, useState } from 'preact/hooks';
import { useServices } from '../context';
import { whatsNewShown } from '../pwa/whatsnew';
import { Icon, NumSteps, Sheet, type IconName } from '../ui/kit';
import { PlacePlate } from '../ui/plate';
import { placeMenu, type PlaceMenuActionId, type PlaceTarget } from './placesModel';
import { useA, type AKey } from '../i18n/a20';

const WN: [IconName, AKey][] = [
  ['mic', 'wn_1'],
  ['check', 'wn_2'],
  ['bus', 'wn_3'],
];

/** What's new 2.0: once per device after updating (flag settings.whatsNewSeen = "2.0"); Back = 知道了. */
export function WhatsNewSheet() {
  const { router } = useServices();
  const a = useA();
  useEffect(() => {
    whatsNewShown();
    return () => {
      // Back to Home's voice hero (or the typing hero).
      setTimeout(() => document.querySelector<HTMLElement>('[data-testid="home-voice"],[data-testid="home-type"]')?.focus({ preventScroll: true }));
    };
  }, []);
  return (
    <Sheet id="whatsnew" title={a('wn_t')} close={false}>
      <ul class="a-wn">
        {WN.map(([icon, k]) => (
          <li key={k}>
            <span class="disc quiet" aria-hidden="true">
              <Icon name={icon} />
            </span>
            <span>{a(k)}</span>
          </li>
        ))}
      </ul>
      <p class="cap">{a('wn_line')}</p>
      <button type="button" class="bt primary hero" data-testid="whatsnew-ok" onClick={() => router.closeSheet()}>
        {a('wn_ok')}
      </button>
    </Sheet>
  );
}

const PM_TESTID: Record<PlaceMenuActionId, string> = { rename: 'pm-rename', change: 'pm-address', remove: 'pm-remove', remove_home: 'pm-remove', cancel: 'pm-cancel' };

/** Long-press / 改 menu: 改名字 · 换地址 · 删掉这个地方 · 不用了 (Home: 换地址 · 删掉家 · 不用了). */
export function PlaceMenuSheet() {
  const { store, router } = useServices();
  const a = useA();
  const lang = store.settings.value.lang;
  const target = router.sheetData.value as PlaceTarget | undefined;
  const m = target ? placeMenu(store.places.value, target) : null;
  if (!m) return null;
  const title = m.title.label ?? (lang === 'zh' ? '家' : 'Home');
  return (
    <Sheet id="placemenu" title={title}>
      <div class="a-menu">
        <PlacePlate lang={lang} variant="row" zh={m.title.zh} en={m.title.name} />
        {m.actions.map((act) => (
          <button
            type="button"
            key={act.id}
            class={`bt ${act.id === 'cancel' ? 'quiet' : 'sec'}`}
            data-testid={PM_TESTID[act.id]}
            onClick={() => {
              const go = act.go;
              if ('close' in go) router.closeSheet();
              else if ('sheet' in go) router.replaceSheet(go.sheet, go.data);
              else router.navigate(go.path);
            }}
          >
            {act.icon && <Icon name={act.icon} />}
            {a(act.key)}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
/** 2.0.2: opened from the home-screen icon (no address bar to tap). */
const installedApp = () => !!window.matchMedia?.('(display-mode: standalone)').matches;

/** The mic was refused: how to allow it (Android / iPhone), or type instead. */
export function MicHowSheet() {
  const { router } = useServices();
  const a = useA();
  const [tab, setTab] = useState<'android' | 'ios'>(isIOS() ? 'ios' : 'android');
  return (
    <Sheet id="mic-how" title={a('mic_t')}>
      <p class="a-sub">{a('mic_b')}</p>
      <div class="a-two" role="group">
        <button type="button" class="bt sec" aria-pressed={tab === 'android'} onClick={() => setTab('android')}>
          {a('tab_android')}
        </button>
        <button type="button" class="bt sec" aria-pressed={tab === 'ios'} onClick={() => setTab('ios')}>
          {a('tab_ios')}
        </button>
      </div>
      <NumSteps items={tab === 'android' ? [a('mic_and1'), a('mic_and2'), a('mic_and3')] : [a('mic_ios1'), a('mic_ios2'), a('mic_ios3')]} />
      {tab === 'android' && installedApp() && (
        <p class="a-sub" data-testid="mic-how-app">
          {a('mic_app')}
        </p>
      )}
      <button type="button" class="bt primary hero" data-testid="mic-how-type" onClick={() => (router.route.value.name === 'search' ? router.closeSheet() : router.navigate('/search'))}>
        <Icon name="search" />
        {a('type_instead')}
      </button>
    </Sheet>
  );
}
