/**
 * 2.0 H9m More help (STYLE-GUIDE v2.0 H9m; lazy, not on Home: M7 AC 66). Every other 1.x Help row lives here
 * (AC 50): find my way again (trip) / take me home, let family see where I am (only while nothing is shared),
 * call someone else (2+ contacts), see the whole trip (trip), send my location, and (2.0.4) 打 995 last.
 * The taxi hand-off moved to the help sheet's 叫车 row and the night screen (taxi.tsx).
 * ‹ 返回 and Back → H9 (the sheet is its own history entry over H9).
 */
import { useState } from 'preact/hooks';
import { tf } from '../i18n/ui';
import { useServices, useT } from '../context';
import { log } from '../log';
import { online } from '../api/offline';
import { isApiError } from '../api/errors';
import { family, type Contact } from '../state/family';
import { helpShare } from '../state/helpShare';
import { here } from '../state/location';
import { announce, NeedsNet, Sheet } from '../ui/kit';
import { HelpButton, HelpButtons } from '../ui/helpButtons';
import { Button } from '../ui/button';
import { v2t } from '../i18n/v20ui';
import { useC20 } from '../i18n/other20';
import { afterSend, openExternal, senderFor, setSharedWith, waUrl } from './shareUtil';

export function MoreHelpSheet() {
  const { router, store, runtime, platform } = useServices();
  const t = useT();
  const c = useC20();
  const lang = store.settings.value.lang;
  const trip = store.trip.value;
  const guiding = !!trip && runtime.ui.value.phase === 'guiding';
  const contacts = family.contacts.value;
  const first = contacts[0] ?? null;
  const offline = !online.value;
  const canShare = !trip?.share && !helpShare.current.value;
  const offTap = () => {
    void platform.vibrate('tick');
    announce(t('need_net_sr'));
  };
  const withNet = (label: string) =>
    offline ? (
      <span class="c-two">
        {label}
        <NeedsNet />
      </span>
    ) : (
      label
    );
  return (
    <Sheet id="morehelp" title={c('mh_title')}>
      <HelpButtons>
        {guiding ? (
          <HelpButton
            kind="plain"
            icon="refresh"
            testid="help-reroute"
            label={withNet(c('mh_reroute'))}
            onClick={() => {
              router.backBy(2, () => void runtime.reroute());
            }}
          />
        ) : (
          !trip &&
          store.places.value.home && (
            <HelpButton
              kind="plain"
              icon="home"
              testid="help-home"
              label={withNet(c('mh_home'))}
              onClick={() => {
                if (!online.peek()) return offTap();
                const home = store.places.peek().home!;
                store.setPlan({ from: null, to: home, options: [], selected: 0 });
                router.backBy(2, () => router.navigate('/routes'));
              }}
            />
          )
        )}
        {canShare && <HelpShareRow first={first} offline={offline} />}
        {contacts.length > 1 && <HelpButton kind="plain" icon="family" testid="help-call-other" label={c('mh_call_other')} onClick={() => router.navigate('/family')} />}
        {trip && <HelpButton kind="plain" icon="route" testid="help-allsteps" label={c('mh_allsteps')} onClick={() => router.replaceSheet('all-steps')} />}
        {first && <SendMyLocation first={first} />}
        {/* 2.0.4: 995 lives here, last, not in the main help sheet; it still opens its confirm sheet. */}
        <HelpButton kind="e995" testid="help-995" label={c('mh_995')} onClick={() => router.openSheet('confirm-995')} />
      </HelpButtons>
      <div class="c-gap">
        <Button variant="sec" icon="back" testid="morehelp-back" onClick={() => router.closeSheet()}>
          {v2t(lang, 'back')}
        </Button>
      </div>
    </Sheet>
  );
}

/**
 * QA-37 (M4 AC 35): "让家人看到我在哪里" while nothing is shared. On a trip: start the trip's share with status
 * `help`. Not on a trip: a help-only share ("我在这里"). Then WhatsApp to the first contact with the link.
 * Offline, rate-limited or failed create (AC 47): WhatsApp still opens with a plain "我需要帮忙" + address/coords.
 */
function HelpShareRow({ first, offline }: { first: Contact | null; offline: boolean }) {
  const { store, router, runtime, platform, api } = useServices();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy) return;
    setBusy(true);
    const lang = first?.lang ?? store.settings.peek().lang;
    const sender = senderFor(first, store.settings.peek().name);
    try {
      if (!online.peek()) throw new Error('offline');
      const trip = store.trip.peek();
      let viewPath: string;
      if (trip) {
        const s = await runtime.startShare({ ...sender, help: true });
        if (!s) throw new Error('no share');
        viewPath = s.viewPath;
      } else {
        const fix = await platform.location.current().catch(() => null);
        const pos = fix ?? here.peek();
        const s = await helpShare.start(api, { destName: tf(lang, 'hp_here_dest'), lang, ...sender }, first?.name ?? null, pos);
        viewPath = s.viewPath;
      }
      setSharedWith(first?.name ?? null);
      const url = new URL(viewPath, location.origin).toString();
      openExternal(waUrl(tf(lang, 'hp_share_msg', { url }), first));
      afterSend(first ? t('sh_sent', { fam: first.name }) : t('sh_sent_any'));
    } catch (e) {
      log(`state:help-share-${isApiError(e) && e.status === 429 ? 'limited' : 'failed'}`);
      openExternal(waUrl(await plainHelp(lang), first));
    } finally {
      setBusy(false);
      void platform.vibrate('confirm');
      router.closeSheet();
    }
  };
  const plainHelp = async (lang: 'zh' | 'en') => {
    const h = here.peek() ?? (await platform.location.current().then((f) => ({ ...f, label: null as string | null, address: undefined as string | undefined })).catch(() => null));
    if (!h) return tf(lang, 'hp_need_help');
    const a = h.address?.replace(/\s*Singapore\s*\d{6}$/i, '') || h.label || `${h.lat.toFixed(4)}, ${h.lng.toFixed(4)}`;
    return tf(lang, 'hp_share_plain', { a, u: mapsLink(h.lat, h.lng) });
  };
  return (
    <HelpButton
      kind="plain"
      icon="share"
      testid="help-share-loc"
      label={
        offline ? (
          <span class="c-two">
            {t('hp_share')}
            <NeedsNet />
          </span>
        ) : busy ? (
          <span class="c-two">
            {t('hp_share')}
            <span class="spin" aria-hidden="true" />
          </span>
        ) : (
          t('hp_share')
        )
      }
      onClick={() => void go()}
    />
  );
}

export const mapsLink = (lat: number, lng: number) => `https://maps.google.com/?q=${lat.toFixed(5)},${lng.toFixed(5)}`;

/** 6e.3: WhatsApp to the first contact with the address (or coordinates) and a maps link. `place` given → no lookup. */
export function SendMyLocation({ first, place, testid = 'send-my-location', jade }: { first: Contact; place?: { name: string; lat: number; lng: number; address?: string } | null; testid?: string; jade?: boolean }) {
  const { platform } = useServices();
  const t = useT();
  const send = async () => {
    let p = place ?? null;
    if (!p) {
      const h = here.peek() ?? (await platform.location.current().then((f) => ({ ...f, label: null as string | null, address: undefined as string | undefined })).catch(() => null));
      if (h) p = { name: h.label ?? `${h.lat.toFixed(4)}, ${h.lng.toFixed(4)}`, lat: h.lat, lng: h.lng, ...(h.address ? { address: h.address } : {}) };
    }
    const msg = p ? t('hp_loc_msg', { a: p.address ?? p.name, u: mapsLink(p.lat, p.lng) }) : tf(first.lang ?? 'zh', 'hp_need_help');
    openExternal(`https://wa.me/${first.phone.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`);
  };
  return jade ? (
    <Button variant="jade" icon="msg" testid={testid} onClick={() => void send()}>
      {t('hp_sendloc', { fam: first.name })}
    </Button>
  ) : (
    <HelpButton kind="plain" icon="msg" testid={testid} label={t('hp_sendloc', { fam: first.name })} onClick={() => void send()} />
  );
}
