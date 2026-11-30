/**
 * 2.0 H9 Help (STYLE-GUIDE v2.0 H9, §3.7) + the 995 confirm. Big buttons: call family (96, jade, first),
 * show the driver, 叫车 (2.0.4: opens Show the driver + Grab + CDG Zig inline), where am I; then 更多帮忙 › (H9m, lazy).
 * 2.0.4: 打 995 moved to the bottom of More help (owner); its confirm sheet stays here.
 * Kept in the entry (it must open offline before the service worker has precached the lazy chunks), so it is
 * small: its copy is inline, everything else (More help, the driver card, Where am I) is lazy.
 * While sharing, calling family or confirming 995 also sets the share's `help` status (D-7).
 */
import { useEffect, useState } from 'preact/hooks';
import type { UiKey } from '../i18n/ui';
import { useServices, useT } from '../context';
import { log } from '../log';
import { family } from '../state/family';
import { Sheet } from '../ui/kit';
import { HelpButton, HelpButtons } from '../ui/helpButtons';

import { openExternal } from './shareUtil';
import { lazyView } from '../ui/lazy';
import type { UiLang } from '../state/store';

// Demo-only controls live with the trip sheets (lazy chunk): Home must not pull them in (M5 AC 3).
const DemoControls = lazyView(() => import('./tripSheets').then((m) => m.DemoControls));
// 2.0.4 叫车 row: Show the driver (trip destination) + Grab + CDG Zig, inline under the row (lazy chunk).
const TaxiBlock = lazyView(() => import('./taxi').then((m) => m.TaxiBlock));

const H9 = {
  zh: { call: '打给{fam}', sr: '打给{fam}，{rel}，一按就打', srs: '打给{fam}，{fam}的页面也会显示你需要帮忙', add: '加一个家人的电话', driver: '给司机看地址', taxi: '叫车', where: '我在哪里' },
  en: { call: 'Call {fam}', sr: 'Call {fam}, {rel}, one tap', srs: "Call {fam}. {fam}'s page will also show you need help", add: 'Add a family phone number', driver: 'Show the driver', taxi: 'Get a taxi', where: 'Where am I' },
};
const h9 = (lang: UiLang, k: keyof (typeof H9)['zh'], p: Record<string, string> = {}) => H9[lang === 'en' ? 'en' : 'zh'][k].replace(/\{(\w+)\}/g, (_, x: string) => p[x] ?? '');

export function HelpSheet() {
  const { router, store, runtime, platform } = useServices();
  const t = useT();
  const lang = store.settings.value.lang;
  const trip = store.trip.value;
  const guiding = !!trip && runtime.ui.value.phase === 'guiding';
  const sharing = !!trip?.share;
  const first = family.contacts.value[0];
  const [taxi, setTaxi] = useState(false);
  useEffect(() => void platform.vibrate('tick'), []);
  return (
    <Sheet id="help" title={t('help_t')}>
      <HelpButtons>
        {first ? (
          <HelpButton
            kind="call"
            testid="help-call"
            label={h9(lang, 'call', { fam: first.name })}
            ariaLabel={sharing ? h9(lang, 'srs', { fam: first.name }) : h9(lang, 'sr', { fam: first.name, rel: t(`rel_${first.relation}` as UiKey) })}
            onClick={() => {
              if (sharing && trip?.share?.status !== 'help') runtime.help();
              void platform.vibrate('confirm');
              router.closeSheet();
              openExternal(`tel:${first.phone}`);
            }}
          />
        ) : (
          <HelpButton kind="call" icon="plus" testid="help-add" label={h9(lang, 'add')} onClick={() => router.navigate('/family/edit')} />
        )}
        {/* 2.0.4: the driver card picks the trip destination itself (driverTarget.ts); home only with no trip. */}
        <HelpButton kind="plain" icon="car" testid="help-driver" label={h9(lang, 'driver')} onClick={() => router.openSheet('driver', { tab: 'dest' })} />
        <HelpButton kind="plain" icon="car" testid="help-taxi" label={h9(lang, 'taxi')} expanded={taxi} onClick={() => setTaxi((x) => !x)} />
        {taxi && <TaxiBlock prefix="htaxi" driverTestid="htaxi-driver" />}
        <HelpButton kind="plain" icon="loc" testid="help-where" label={h9(lang, 'where')} onClick={() => router.navigate('/where')} />
        <HelpButton kind="more" testid="help-more" label={lang === 'en' ? 'More help' : '更多帮忙'} onClick={() => router.openSheet('more-help')} />
      </HelpButtons>
      {guiding && <DemoControls />}
    </Sheet>
  );
}

/** 995 confirm (6e.3): the only c-danger fill in the app. Back = No. Both buttons 80 px, equal size. */
export function Confirm995Sheet() {
  const { router, store, runtime } = useServices();
  const t = useT();
  return (
    <Sheet id="995" title={t('hp_995_t')}>
      <p class="c-lead">{t('hp_995_b')}</p>
      <div class="c-stack">
        <a
          class="bt danger hero"
          href="tel:995"
          data-testid="call-995"
          onClick={() => {
            const tr = store.trip.peek();
            if (tr?.share && tr.share.status !== 'help') runtime.help();
            log('help:995');
          }}
        >
          {t('hp_995_go')}
        </a>
        <button type="button" class="bt sec hero" data-testid="no-995" onClick={() => router.closeSheet()}>
          {t('hp_995_no')}
        </button>
      </div>
    </Sheet>
  );
}

export { HelpNote } from './helpNote';
