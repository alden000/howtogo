/**
 * M4 share flow on the senior's phone (STYLE-GUIDE 6e.1): who → how (WhatsApp / SMS / Web Share /
 * copy), sharing pill states, sharing sheet (preview, send again, also someone else, stop).
 * Honest copy: we open the app with the message ready; we never claim family saw it.
 */
import { useEffect, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { useServices, useT, type TFn } from '../context';
import { log } from '../log';
import { family, waDigits, type Contact } from '../state/family';
import { Icon, Sheet, showToast } from '../ui/kit';
import { clock } from './present';
import { tf } from '../i18n/ui';
import { failKind, type FailKind } from '../api/errors';
import { c20 } from '../i18n/other20';

import { afterSend, openExternal, senderFor, setSharedWith, sharedWithName, smsUrl, waUrl } from './shareUtil';
export { afterSend, openExternal, senderFor, setSharedWith, sharedWithName, smsUrl, waUrl };

/**
 * QA-46 (Director ruling 2026-11-18, M4 AC 5): no times in the message — a forwarded message must not leak a
 * schedule. Destination name + link only; the viewer page shows the live ETA instead.
 * Message language = the contact's (6e.4), which may differ from the UI language.
 */
function useShareMsg() {
  const { store } = useServices();
  return (url: string, lang: 'zh' | 'en', _t?: TFn) => {
    const trip = store.trip.peek();
    const dest = trip?.places[trip.places.length - 1]?.name ?? '';
    return tf(lang, 'sh_msg_not', { dest, url });
  };
}

const famName = (t: TFn) => sharedWithName() ?? t('sh_family_fb');

type Channel = 'wa' | 'sms' | 'more' | 'copy';

/** P1 share sheet: step 1 (who) + step 2 (how); while sharing, the sharing sheet. */
export function ShareSheet() {
  const { store, router, runtime, platform } = useServices();
  const t = useT();
  const trip = store.trip.value;
  const share = trip?.share;
  const contacts = family.contacts.value;
  const data = (router.sheetData.value ?? {}) as { also?: boolean };
  const [pick, setPick] = useState<number>(contacts.length ? 0 : -1);
  const [busy, setBusy] = useState<Channel | null>(null);
  const [failed, setFailed] = useState<FailKind | null>(null);
  const msgOf = useShareMsg();
  const lang = store.settings.value.lang;
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;

  if (share && !data.also) return <SharingSheet />;

  const send = async (ch: Channel) => {
    const c = pick >= 0 ? (contacts[pick] ?? null) : null;
    setBusy(ch);
    setFailed(null);
    try {
      const s = store.trip.peek()?.share ?? (await runtime.startShare(senderFor(c, store.settings.peek().name)));
      if (!s) throw new Error('no trip');
      const url = new URL(s.viewPath, location.origin).toString();
      const msg = msgOf(url, c?.lang ?? lang, t);
      setSharedWith(c?.name ?? null);
      log(`share:channel ${ch}`);
      if (ch === 'wa') openExternal(waUrl(msg, c));
      else if (ch === 'sms') openExternal(smsUrl(msg, c));
      else if (ch === 'more') await platform.share(url, msg);
      else {
        await navigator.clipboard?.writeText(url).catch(() => {});
        showToast('copied', t('sh_copied'));
      }
      router.closeSheet();
      void platform.vibrate('confirm');
      if (ch !== 'copy') afterSend(c ? t('sh_sent', { fam: c.name }) : t('sh_sent_any'));
    } catch (e) {
      setFailed(failKind(e));
      log('state:share-failed');
    } finally {
      setBusy(null);
    }
  };

  const TID: Record<Channel, string> = { wa: 'share-send', sms: 'share-sms', more: 'share-other', copy: 'share-link' };
  const btn = (ch: Channel, variant: 'jade' | 'sec' | 'quiet', icon: 'msg' | 'share' | 'copy', label: string, hero = false) => (
    <button type="button" class={`bt ${variant}${hero ? ' hero' : ''}`} data-testid={TID[ch]} aria-busy={busy === ch} disabled={!!busy} onClick={() => void send(ch)}>
      {busy === ch ? <span class="spin" aria-hidden="true" /> : <Icon name={icon} />}
      {busy === ch ? t('sh_preparing') : label}
    </button>
  );
  const who = pick >= 0 ? contacts[pick] : undefined;

  return (
    <Sheet id="share" title={t('sh_title')}>
      <div role="radiogroup" aria-label={t('sh_title')} class="c-who" data-testid="share-who">
        {contacts.map((ct, i) => (
          <button type="button" role="radio" class="c-radio c-person" aria-checked={pick === i} data-testid={`share-contact-${i}`} onClick={() => setPick(i)}>
            <span class="c-av x-big" aria-hidden="true">
              {[...ct.name][0]}
            </span>
            <span class="c-rl">
              <span class="c-rn">{ct.name}</span>
              <span class="c-rs">{t(`rel_${ct.relation}`)}</span>
            </span>
            <RadioMark on={pick === i} />
          </button>
        ))}
        {!contacts.length && (
          <button type="button" class="c-radio c-dashed" data-testid="share-add" onClick={() => router.navigate('/family/edit')}>
            <Icon name="plus" />
            <span class="c-rl">
              <span class="c-rn">{t('sh_add')}</span>
            </span>
          </button>
        )}
        <button type="button" role="radio" class="c-radio c-person" aria-checked={pick === -1} data-testid="share-someone" onClick={() => setPick(-1)}>
          <span class="c-av quiet x-big" aria-hidden="true">
            <Icon name="person" />
          </span>
          <span class="c-rl">
            <span class="c-rn">{t('sh_someone')}</span>
          </span>
          <RadioMark on={pick === -1} />
        </button>
      </div>
      {failed ? (
        <div class="c-card" role="alert" data-testid="share-failed">
          <p class="c-rn">{t('sh_fail_t')}</p>
          {/* QA-45 (AC 47): a rate-limited create says "try again in a minute", not "check your internet". */}
          <p class="c-lead">{failed === 'rate' ? t('err_rate') : t('sh_fail_b')}</p>
          <div class="c-stack">
            <button type="button" class="bt primary hero" data-testid="share-retry" onClick={() => setFailed(null)}>
              {t('try_again')}
            </button>
            {who && (
              <button type="button" class="bt sec" data-testid="share-fail-call" onClick={() => openExternal(`tel:${who.phone}`)}>
                <Icon name="phone" />
                {t('sh_call', { fam: who.name })}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div class="c-stack">
          {btn('wa', 'jade', 'msg', who ? c20(lang, 's_send', { fam: who.name }) : c20(lang, 's_send_any'), true)}
          <p class="c-lead" data-testid="share-honest">
            {who ? c20(lang, 's_honest', { fam: who.name }) : c20(lang, 's_honest_any')}
          </p>
          {btn('sms', 'sec', 'msg', t('sh_sms'))}
          {canShare && btn('more', 'sec', 'share', c20(lang, 's_other'))}
          {btn('copy', 'quiet', 'copy', c20(lang, 's_link'))}
        </div>
      )}
      <p class="c-cap c-ic">
        <Icon name="lock" />
        <span>{c20(lang, 's_lock')}</span>
      </p>
    </Sheet>
  );
}

function WaIcon() {
  return <Icon name="msg" />;
}

/** Sharing sheet (tap pill / share control while sharing). Stop is one tap (6e.1). */
export function SharingSheet() {
  const { store, router, runtime, platform } = useServices();
  const t = useT();
  const share = store.trip.value?.share;
  if (!share) return null;
  const lang = store.settings.value.lang;
  const url = new URL(share.viewPath, location.origin).toString();
  const msgOf = useShareMsg();
  const first = family.contacts.value.find((c) => c.name === sharedWithName()) ?? null;
  return (
    <Sheet id="share" title={t('sh_sharing_t', { fam: famName(t) })}>
      <p class="c-lead">{t('sh_sharing_lead', { t: share.expiresAt ? clock(Date.parse(share.expiresAt), lang) : '' })}</p>
      <div class="c-stack">
        <button type="button" class="bt sec" data-testid="share-preview" onClick={() => openExternal(url)}>
          <Icon name="eye" />
          {t('sh_preview')}
        </button>
        <button type="button" class="bt sec" data-testid="share-again" onClick={() => openExternal(waUrl(msgOf(url, first?.lang ?? lang, t), first))}>
          <Icon name="msg" />
          {t('sh_again')}
        </button>
        <button type="button" class="bt sec" data-testid="share-also" onClick={() => router.openSheet('share', { also: true })}>
          <Icon name="family" />
          {t('sh_also')}
        </button>
        <button
          type="button"
          class="bt primary hero"
          data-testid="share-stop"
          onClick={() => {
            const who = famName(t);
            void runtime.stopShare();
            router.closeSheet();
            void platform.vibrate('confirm');
            showToast('share-stopped', t('sh_stopped', { fam: who }));
          }}
        >
          <Icon name="close" />
          {t('sh_stop')}
        </button>
      </div>
    </Sheet>
  );
}

/** §6e.1 pill inside the H5 band (and pocket view). */
export function SharePill({ onOpen }: { onOpen: () => void }) {
  const { store, runtime } = useServices();
  const t = useT();
  const share = store.trip.value?.share;
  const ui = runtime.ui.value;
  useEffect(() => {
    if (ui.shareGone) showToast('share-gone', t('sh_gone'));
  }, [ui.shareGone]);
  if (!share) return null;
  const lang = store.settings.value.lang;
  const fam = famName(t);
  const state = share.status === 'help' ? 'help' : share.status === 'arrived' ? 'arrived' : ui.sharePaused ? 'paused' : 'sharing';
  const text =
    state === 'help' ? t('sh_pill_help', { fam })
    : state === 'arrived' ? t('sh_pill_arrived', { t: clock(Date.now() + 30 * 60_000, lang) })
    : state === 'paused' ? t('sh_pill_paused')
    : sharedWithName() ? t('sh_pill', { fam }) : t('sh_pill_any');
  return (
    <button type="button" class={`sharepill s-${state}`} data-testid="share-pill" data-state={state} aria-label={text + t('sh_pill_sr')} onClick={onOpen}>
      {state === 'sharing' && <span class="live" aria-hidden="true" />}
      {state === 'paused' && <Icon name="wifi-off" />}
      {state === 'help' && <Icon name="help" />}
      {state === 'arrived' && <Icon name="check" />}
      <span>{text}</span>
    </button>
  );
}


/**
 * H12 (6e.1): honest lines — "{fam}'s page shows you've arrived" when shared; otherwise a one-off WhatsApp "I've arrived".
 * Review H-1: the 2.0 `.bt sec` button (label at the chrome cap --tc, min 56 px, grows with its label); the icon
 * leaves at big text so the label never overflows the pill at 360 × 740 @ 200 %.
 */
export function ArrivedFamily({ shared, dest }: { shared: boolean; dest: string }) {
  const t = useT();
  const first = family.contacts.value[0] ?? null;
  const [told, setTold] = useState(false);
  const fam = sharedWithName() ?? first?.name ?? t('sh_family_fb');
  if (shared)
    return (
      <p class="t-body" data-testid="arrived-shared">
        <Icon name="check" /> {t('arr_shared', { fam })}
      </p>
    );
  if (told && first)
    return (
      <p class="t-body" data-testid="arrived-told">
        <Icon name="check" /> {t('arr_told', { fam: first.name })}
      </p>
    );
  return (
    <button
      type="button"
      class="bt sec b-arrtell"
      data-testid="arrived-tell"
      onClick={() => {
        openExternal(waUrl(t('arr_msg', { dest }), first));
        setTold(true);
      }}
    >
      <Icon name="msg" cls="x-big" />
      {first ? t('arr_tell', { fam: first.name }) : t('arr_tell_any')}
    </button>
  );
}

/** H4 "Tell family before I go": Start, then the share sheet opens on H5 (see Guide). */
export const shareOnStart = signal(false);

/** Opens the share sheet once H5 is up after "Tell family before I go". */
export function useShareOnStart() {
  const { router } = useServices();
  useEffect(() => {
    if (!shareOnStart.peek()) return;
    shareOnStart.value = false;
    router.openSheet('share');
  }, []);
}

/** Review #6: the picked contact is not colour-only: a filled disc with a check; unpicked is an empty ring. */
function RadioMark({ on }: { on: boolean }) {
  return (
    <span class={`rmark${on ? ' on' : ''}`} aria-hidden="true">
      {on && <Icon name="check" />}
    </span>
  );
}
