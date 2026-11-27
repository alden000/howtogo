/**
 * 2.0 H10w Where am I (STYLE-GUIDE v2.0 H10w): its own screen (was a driver-card tab). Bar ‹ 返回 · 帮忙, title
 * 你在这里, the nearest address as an answer plate with the accuracy caption, the coordinates line, then
 * 给司机看 (hero → H10 here) · 把我的位置发给{fam} (jade) · 看地图 (quiet → M centred on her).
 * States: locating, no fix (try again / show the driver the home address), offline (last known address + time).
 * Also serves the 1.x /help path.
 */
import { useEffect, useState } from 'preact/hooks';
import { useServices } from '../context';
import { online } from '../api/offline';
import { family } from '../state/family';
import { here, lastAddress, locate } from '../state/location';
import { postalOf } from '../state/address';
import { useC20 } from '../i18n/other20';
import { TopBar } from '../ui/topbar';
import { Button } from '../ui/button';
import { PlacePlate } from '../ui/plate';
import { StatePanel } from '../ui/kit';
import { whereAmILines } from './tripSheets';
import { SendMyLocation } from './moreHelp';
import { clock } from './present';

export function Help() {
  const { router, store, platform, api } = useServices();
  const c = useC20();
  const lang = store.settings.value.lang;
  const offline = !online.value;
  const [state, setState] = useState<'locating' | 'ok' | 'nofix'>(here.peek() ? 'ok' : 'locating');
  const find = () => {
    setState(here.peek() ? 'ok' : 'locating');
    void locate(platform, api).then((r) => setState(r === 'ok' || here.peek() ? 'ok' : 'nofix'));
  };
  useEffect(find, []);
  const last = offline ? lastAddress.value : null;
  const h = last ?? here.value;
  const first = family.contacts.value[0];
  const w = h ? whereAmILines({ name: h.label ?? '', ...(h.address ? { address: h.address } : {}) }) : null;
  const en = w ? (w.lines[0] ?? w.near ?? '') : '';
  const postal = h ? postalOf({ postal: h.postal, address: h.address }) : undefined;
  const acc = h?.acc ? Math.max(10, Math.round(h.acc / 10) * 10) : null;
  return (
    <>
      <TopBar lang={lang} onBack={() => router.back()} onHelp={() => router.openSheet('help')} />
      <main class="scroll c-page" data-testid="where-screen" data-screen="H10w">
        <h1 class="c-title">{c('w_title')}</h1>
        {!h && state === 'locating' && <StatePanel id="where-locating" icon="loc" title={c('w_locating')} />}
        {!h && state === 'nofix' && (
          <StatePanel id="where-nofix" icon="loc" title={c('w_nofix')}>
            <Button variant="hero" testid="where-retry" onClick={find}>
              {c('w_retry')}
            </Button>
            <Button variant="sec" testid="where-home-driver" onClick={() => router.openSheet('driver', { tab: 'home' })}>
              {c('w_home_driver')}
            </Button>
          </StatePanel>
        )}
        {h && (
          <>
            <section class="c-card" data-testid="where-addr">
              {en && <PlacePlate lang={lang} variant="answer" en={en} {...(postal ? { postal } : {})} />}
              {w?.near && w.near !== en && <p class="c-cap kp">{w.near}</p>}
              {last ? (
                <p class="c-cap" data-testid="where-at">
                  {c('w_at', { time: clock(last.at, lang) })}
                </p>
              ) : (
                acc && <p class="c-cap">{c('w_acc', { m: acc })}</p>
              )}
              <p class="c-cap" data-testid="where-coords">
                {c('w_coords')} <span class="nb">{h.lat.toFixed(4)}, {h.lng.toFixed(4)}</span>
              </p>
            </section>
            <div class="c-stack">
              <Button variant="hero" testid="where-driver" onClick={() => router.openSheet('driver', { tab: 'here' })}>
                {c('w_driver')}
              </Button>
              {first && <SendMyLocation first={first} jade testid="where-send" place={{ name: h.label ?? en, lat: h.lat, lng: h.lng, ...(h.address ? { address: h.address } : {}) }} />}
              <Button variant="quiet" icon="map" testid="where-map" onClick={() => router.openSheet('map', { from: 'where' })}>
                {c('w_map')}
              </Button>
            </div>
          </>
        )}
      </main>
    </>
  );
}
