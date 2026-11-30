/**
 * 6e.6 taxi hand-off (2.0.4): Book with Grab / Book with CDG Zig + the fare note, and the taxi block that puts a
 * big "Show the driver" (the trip destination, see driverTarget.ts) above them. Used inline on the night screen
 * (H3 `no_service_now`), in the help sheet's 叫车 row and under the driver card. Links: taxiLinks.ts.
 * Offline the buttons say 需要网络 and stay put.
 */
import { useState } from 'preact/hooks';
import { useServices, useT } from '../context';
import { log } from '../log';
import { online } from '../api/offline';
import { announce, Icon } from '../ui/kit';
import { Button } from '../ui/button';
import { useC20 } from '../i18n/other20';
import { openExternal } from './shareUtil';
import { cdgLink, grabLink, taxiOs } from './taxiLinks';
import { tripDestination } from './driverTarget';
import { here } from '../state/location';

/** Android `intent:` URLs must be a top-level navigation (window.open would open a blank tab). */
const go = (href: string) => {
  if (/^(intent|grab):/.test(href)) {
    log(`ext:${href.split(':')[0]}`);
    location.href = href;
  } else openExternal(href);
};

export function TaxiButtons({ prefix = 'taxi' }: { prefix?: string }) {
  const { platform, store, router } = useServices();
  const t = useT();
  const [noGrab, setNoGrab] = useState(false);
  const offline = !online.value;
  const offTap = () => {
    void platform.vibrate('tick');
    announce(t('need_net_sr'));
  };
  const os = () => taxiOs(navigator.userAgent);
  const grab = () => {
    if (!online.peek()) return offTap();
    log('taxi:grab');
    // 2.0.4-rc.2: the trip destination rides along for a booking variant (taxiLinks.ts GRAB_ANDROID_VARIANT).
    const to = tripDestination({ trip: store.trip.peek(), planTo: store.plan.peek().to, route: router.route.value.name });
    const h = here.peek();
    const l = grabLink(os(), { to, from: h ? { lat: h.lat, lng: h.lng } : null });
    const t0 = Date.now();
    go(l.href);
    if (l.probe)
      setTimeout(() => {
        if (document.visibilityState === 'visible' && Date.now() - t0 < 3000) setNoGrab(true);
      }, 1500);
  };
  const cdg = () => {
    if (!online.peek()) return offTap();
    log('taxi:cdg');
    go(cdgLink(os()));
  };
  return (
    <div class="c-stack c-taxi" data-testid={prefix}>
      <Button variant="sec" icon="car" testid={`${prefix}-grab`} why={offline ? t('need_net') : undefined} onClick={grab}>
        {t('tx_grab')}
      </Button>
      {noGrab && (
        <p class="c-cap" role="status" data-testid={`${prefix}-nograb`}>
          {t('tx_nograb')}
        </p>
      )}
      <Button variant="sec" icon="car" testid={`${prefix}-cdg`} why={offline ? t('need_net') : undefined} onClick={cdg}>
        {t('tx_cdg')}
      </Button>
      <p class="c-cap c-ic">
        <Icon name="info" />
        <span>{t('tx_note')}</span>
      </p>
    </div>
  );
}

/** Big "Show the driver" (driver card for the trip destination) + the two booking buttons. */
export function TaxiBlock({ prefix, driverTestid }: { prefix: string; driverTestid: string }) {
  const { router } = useServices();
  const c = useC20();
  return (
    <div class="c-taxiblock" data-testid={`${prefix}-block`}>
      <Button variant="hero" icon="car" testid={driverTestid} onClick={() => router.openSheet('driver', { tab: 'dest' })}>
        {c('tx_driver')}
      </Button>
      <TaxiButtons prefix={prefix} />
    </div>
  );
}
