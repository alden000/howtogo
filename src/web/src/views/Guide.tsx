/**
 * 2.0 guidance (STYLE-GUIDE v2.0 H5, H6, H6b, H11, H12, G1, G3; M7 AC 34–48). The screen IS the full-height step
 * card: top band (帮忙 left · voice · 家人 · 结束 right, then the sharing / re-route / voice rows), the card (trip note
 * → step number → instruction → distance → sign card / arrival line / stops → action → 再说一遍 → 上一步 / 下一步 /
 * 放口袋), then the quiet 看地图 row (the map is a full-screen view on demand, never a strip). Everything comes from
 * `runtime.ui` + `store.trip` through guidanceModel (sign cards from the engine only, never invented); every decision
 * stays in the runtime. 1.2.x fixes kept: the compass arrow reads runtime.heading in its own component (1.2.1, no
 * Guide re-render per sample) and only shows when the compass is reliable; the band/card/map row are flex children
 * inside --app-h (1.2.2); the last walk draws a sign card, not a stretched icon (1.2.3).
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { bearing, type AlertState, type Step } from '@howtogo/shared';
import { online } from '../api/offline';
import { useT5 } from '../i18n/m5lazy';
import { useServices, useT, type TFn } from '../context';
import { log } from '../log';
import type { ActiveTrip, UiLang } from '../state/store';
import { announce, Icon, showToast, useStateHook, type IconName } from '../ui/kit';
import { TopBar, RoundButton } from '../ui/topbar';
import { Button } from '../ui/button';
import { BusNo, LineTag, PlacePlate } from '../ui/plate';
import { CompassArrow } from '../ui/compass';
import { fillParts } from '../ui/timeline';
import { ArrivedFamily, SharePill, useShareOnStart } from './share';
import { ArrivalChip, rerouteAvoid, TripDisruption } from './transit';
import { lineName } from '../transit/m3';
import { HelpNote } from './helpNote';
import { lazyView } from '../ui/lazy';
import { MiniMap, releaseMiniMap } from '../map/MiniMap';
import { miniMapAllowed, type MiniTarget } from '../map/miniRules';

/** AC 50 demo controls (`?demo=1` only), loaded on demand so guidance does not pull the trip sheets in. */
const DemoControls = lazyView(() => import('./tripSheets').then((m) => m.DemoControls), { idle: false });
import { alertCopy, pickNote, pocketText, stepActions, stepGroup, walkMinutes, type NoteId } from './guideModel';
import { guidanceModel, rideRows, stopLabel, type RideRow, type StepCardModel } from './guidanceModel';
import { stopsTable } from '@howtogo/shared/signs';
import { hm, signProps } from './b20';
import { SignCard } from '../ui/signCard';
import { StepCard } from '../ui/stepCard';
import { rraw, rt } from '../i18n/routes20';
import { toLang } from '../state/store';
import { family } from '../state/family';

export { useTick, dwellLabel } from './viewUtil';
import { useTick, dwellLabel } from './viewUtil';
import { m6t, type M6Key } from '../i18n/m6';
import { enVoice, killed as m6killed } from '../m6/core';

const placeOf = (s: Step | undefined): string => String(s?.params.dest ?? s?.params.stop ?? '');
const focusHeadline = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="instr"]')?.focus());

export function Guide() {
  const { store, router, runtime } = useServices();
  const trip = store.trip.value;
  const ui = runtime.ui.value;
  useStateHook(trip ? null : 'guide-none');
  // AC 60: /guide without an active trip goes Home.
  useEffect(() => {
    if (!trip) router.reset('/');
  }, [!trip]);
  if (!trip) return null;
  const phase = trip.phase ?? (trip.guidance.status === 'arrived' ? 'arrived' : 'guiding');
  if (phase === 'arrived' || ui.phase === 'arrived') return <Arrival trip={trip} />;
  if (phase === 'waypoint' || ui.phase === 'waypoint') return <Waypoint trip={trip} />;
  return <Live trip={trip} />;
}

/** Destination of the current segment (journeys) or the trip. */
const destOf = (trip: ActiveTrip) => trip.places[(trip.journey?.segment ?? 0) + 1] ?? trip.places[trip.places.length - 1];
const placeName = (p: { name: string; zh?: string } | undefined, lang: UiLang) => (p ? (lang === 'zh' && p.zh ? p.zh : p.name) : '');

// ------------------------------------------------------------------ H5

function Live({ trip }: { trip: ActiveTrip }) {
  useShareOnStart();
  const { store, router, runtime, platform: plat, mode } = useServices();
  const t = useT();
  const tick = useTick();
  const ui = runtime.ui.value;
  const g = trip.guidance;
  const step = g.steps[g.stepIndex];
  const group = stepGroup(step);
  const lang = store.settings.value.lang;
  const muted = store.settings.value.muted;
  const sheet = router.sheet.value;
  const dest = destOf(trip);

  useEffect(() => runtime.setSheetOpen(!!sheet), [sheet]);
  useEffect(() => () => releaseMiniMap(), []);
  useEffect(() => {
    if (!ui.resumed) return;
    showToast('resume', t('resume_toast'));
    runtime.dismissResumed();
  }, [ui.resumed]);
  const [foundYou, setFoundYou] = useState(false);
  const wasManual = useRef(ui.manual);
  useEffect(() => {
    const was = wasManual.current;
    wasManual.current = ui.manual;
    if (!was || ui.manual) return;
    setFoundYou(true);
    const id = setTimeout(() => setFoundYou(false), 4200);
    return () => clearTimeout(id);
  }, [ui.manual]);
  const [noVoiceOff, setNoVoiceOff] = useState(false);
  useEffect(() => {
    if (ui.reroute !== 'searching' && ui.reroute !== 'found') rerouteAvoid.value = null;
  }, [ui.reroute]);
  const native = !!plat.capabilities.native;
  useEffect(() => {
    if (native) void plat.speech.voices().then((v) => (enVoice.value = v.en)).catch(() => {});
  }, []);
  const note = pickNote(ui, { online: online.value, foundYou, noVoiceDismissed: noVoiceOff, native, killed: m6killed.value });
  useStateHook(note ? `note-${note}` : null);

  const gm = useMemo(
    () =>
      guidanceModel({
        itinerary: trip.itinerary,
        steps: g.steps,
        stepIndex: g.stepIndex,
        signs: trip.signs ?? null,
        destination: { name: dest?.name ?? '', ...(dest?.zh ? { zh: dest.zh } : {}) },
        distanceToNextActionM: g.distanceToNextActionM,
        stopsLeft: ui.stopsLeft,
      }),
    [trip.itinerary, g.steps, g.stepIndex, trip.signs, g.distanceToNextActionM, ui.stopsLeft, dest?.name],
  );
  const cm = gm.current;
  const mrt = group === 'ride' && step?.mode !== 'bus' ? ui.mrt : null;
  const acts0 = stepActions(group, { manual: ui.manual, gpsWeak: ui.gpsWeak });
  // AC 41 (Director ruling): a walk change between stations is the 换车 card and keeps 我上车了 (the model's action);
  // on_board then skips the boarding step that follows it, straight to the ride.
  const acts = cm?.action === 'on_board' && acts0.a !== 'im_on' ? { ...acts0, a: 'im_on' as const } : acts0;
  const prog = ui.progress && ui.progress.places > 1 ? ui.progress : null;
  const etaMs = Date.now() + g.remainingS * 1000;

  const onTouch = (e: Event) => {
    if ((e.target as Element | null)?.closest?.('.pocket')) return;
    runtime.touch();
  };
  const sayAgain = () => {
    runtime.repeat();
    if (ui.noVoice) showToast('cant-speak', t('cant_speak'));
  };
  const actBtn = (name: 'im_on' | 'got_off' | 'next', primary: boolean) =>
    name === 'im_on' ? (
      <Button variant={primary ? 'primary' : 'sec'} hero={primary} testid="im-on" icon={step?.mode === 'bus' ? 'bus' : 'train'} onClick={() => runtime.onBoard()}>
        {t('im_on')}
      </Button>
    ) : name === 'got_off' ? (
      <Button variant={primary ? 'primary' : 'sec'} hero={primary} testid="got-off" icon="exit" onClick={() => runtime.gotOff()}>
        {t('got_off2')}
      </Button>
    ) : (
      <Button variant={primary ? 'primary' : 'sec'} hero={primary} testid="step-next" icon="chev" onClick={() => runtime.next()}>
        {t('step_next')}
      </Button>
    );

  const noteEl = (
    <div class="b-notes">
      {note && note !== 'wakelock' && <TripNote id={note} trip={trip} t={t} onNoVoiceOff={() => setNoVoiceOff(true)} />}
      <HelpNote />
      <TripDisruption itinerary={trip.itinerary} legIndex={step?.legIndex ?? 0} />
      {prog && (
        <p class="cap b-seg" data-testid="journey-progress">
          {t('jp_to', { k: prog.place, n: prog.places, p: prog.to?.name ?? '' })}
        </p>
      )}
    </div>
  );

  const alert = trip.alert;
  // A new step (or the get-off takeover) starts at the top of the card.
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [g.stepIndex, alert?.kind]);
  const screen = alert ? (alert.kind === 'now' ? 'H6b' : 'H6') : 'H5';
  return (
    <div class={`b-scr b-guide${alert?.kind === 'now' ? ' b-now' : ''}`} data-screen={screen} data-testid="guide" data-step={g.stepIndex} onPointerDownCapture={onTouch} onKeyDownCapture={onTouch}>
      <div class="b-band" data-testid="guide-band">
        <TopBar lang={lang} onHelp={() => router.openSheet('help')} onEnd={() => router.openSheet('end-trip')}>
          <RoundButton
            icon={muted ? 'mute' : 'speaker'}
            label={rt(lang, muted ? 'g_unmute_sr' : 'g_mute_sr')}
            testid="guide-mute"
            onClick={() => {
              tick();
              store.updateSettings({ muted: !muted });
            }}
          />
        </TopBar>
        <div class="b-rows">
          <SharePill onOpen={() => router.openSheet('share')} />
          {(ui.reroute === 'searching' || ui.reroute === 'found') && <RerouteBanner found={ui.reroute === 'found'} trip={trip} lang={lang} />}
          {ui.mrtPreAlert && mrt && (
            <div class="bnr ok" role="status" data-testid="mrt-prealert">
              <Icon name="train" />
              <p class="bx">
                <b>{t('g_mrt_pre_t')}</b> · {t('g_mrt_pre_s', { p: mrt.station })}
              </p>
            </div>
          )}
          {ui.voiceUnlockNeeded && (
            <Button variant="primary" testid="voice-unlock" icon={muted ? 'eye' : 'speaker'} onClick={() => void runtime.unlockVoice()}>
              {t(muted ? 'voice_bar_muted' : 'voice_bar')}
            </Button>
          )}
        </div>
      </div>
      <div class="b-gscroll" ref={scroller}>
        {alert ? (
          <GetOffAlert alert={alert} cm={cm} lang={lang} t={t} onAgain={sayAgain} />
        ) : cm && step ? (
          <StepView
            trip={trip}
            step={step}
            cm={cm}
            lang={lang}
            t={t}
            note={noteEl}
            noteBottom={note === 'wakelock' ? <TripNote id={note} trip={trip} t={t} onNoVoiceOff={() => setNoVoiceOff(true)} /> : undefined}
            mrt={mrt}
            arrive={hm(etaMs, lang)}
            action={acts.a ? actBtn(acts.a, acts.aPrimary) : undefined}
            pocket={acts.pocket && !ui.manual ? () => runtime.pocket() : undefined}
            onAgain={sayAgain}
          />
        ) : null}
        <div class="b-botrow">
          <button type="button" class="bt quiet" data-testid="show-map" onClick={() => router.openSheet('map', { from: 'guide' })}>
            <Icon name="map" />
            {rt(lang, 'g_map')}
          </button>
          <button type="button" class="bt quiet" data-testid="guide-family" aria-label={rt(lang, 'g_fam_sr')} onClick={() => router.openSheet('share')}>
            <Icon name="family" />
            {rt(lang, 'g_fam')}
          </button>
        </div>
        {mode.demo && <DemoControls />}
      </div>
      {alert && <div class={`edgeglow${alert.kind === 'now' ? ' now' : ''}`} aria-hidden="true" data-testid="edge-glow" />}
      {ui.pocket && !alert && !sheet && <Pocket trip={trip} t={t} />}
    </div>
  );
}

/** The step card for the current step (H5 step table). */
let lastShown = '';

function StepView(p: {
  trip: ActiveTrip;
  step: Step;
  cm: StepCardModel;
  lang: UiLang;
  t: TFn;
  note: ComponentChildren;
  noteBottom?: ComponentChildren;
  mrt: { stopsLeft: number; station: string } | null;
  arrive: string;
  action?: ComponentChildren;
  pocket?: () => void;
  onAgain: () => void;
}) {
  const { router, runtime, store } = useServices();
  const { trip, step, cm, lang, t } = p;
  const g = trip.guidance;
  const ui = runtime.ui.value;
  const legs = trip.itinerary.legs;
  const dest = destOf(trip);
  const dname = placeName(dest, lang);
  const svc = cm.service ?? step.route ?? '';
  const lineRef = step.line ? { code: step.line.code, colorToken: step.line.colorToken } : null;
  const nextRide = legs.slice(step.legIndex + 1).find((l) => l.mode !== 'walk');
  // M-2: a direct rail→rail change is the boarding step itself (its own line is the one to change to).
  const direct = step.kind === 'board_train';
  const nextLine =
    direct && lineRef ? lineRef
    : cm.sign && cm.sign.kind === 'station' && cm.sign.rideLine ? cm.sign.rideLine
    : nextRide?.line ? { code: nextRide.line.code, colorToken: nextRide.line.colorToken }
    : null;
  const towards = typeof step.params.towards === 'string' && step.params.towards ? step.params.towards : undefined;
  const nb = (s: string | number) => <span class="nb">{s}</span>;

  // ---- instruction (long, short, SR)
  let long: ComponentChildren = step.say ?? step.text;
  let short: ComponentChildren | undefined;
  let sr = step.say ?? step.text;
  const tpl = (key: Parameters<typeof rt>[1], nodes: Record<string, ComponentChildren>, text: Record<string, string | number>) => {
    sr = rt(lang, key, text);
    return <>{fillParts(rraw(lang, key), nodes)}</>;
  };
  const sign = cm.sign;
  switch (cm.kind) {
    case 'walk':
      if (sign?.kind === 'bus_stop') {
        long = tpl('g_walk_stop', {}, {});
        short = rt(lang, 'g_walk_stop_s');
      } else if (sign?.kind === 'station') {
        long = tpl('g_walk_station', {}, {});
        short = rt(lang, 'g_walk_station_s');
      }
      break;
    case 'wait-bus':
      if (svc) {
        short = fillParts(rraw(lang, 'g_wait_bus_s'), { bus: <BusNo n={svc} /> });
        long = tpl('g_wait_bus', { bus: <BusNo n={svc} /> }, { bus: svc });
      }
      break;
    case 'wait-train':
      if (lineRef) {
        short = rt(lang, 'g_wait_train_s');
        long = towards
          ? tpl('g_wait_train', { line: <LineTag line={lineRef} />, x: <span lang="en">{towards}</span> }, { line: lineName(lineRef.code, toLang(lang)), x: towards })
          : tpl('g_wait_train_nt', { line: <LineTag line={lineRef} /> }, { line: lineName(lineRef.code, toLang(lang)) });
      }
      break;
    case 'ride-bus':
    case 'ride-train':
      long = tpl('g_ride', {}, {});
      break;
    case 'transfer':
      if (nextLine) {
        short = fillParts(rraw(lang, 'g_transfer_s'), { line: <LineTag line={nextLine} /> });
        const nm = lineName(nextLine.code, toLang(lang));
        long = tpl('g_transfer', { line: <LineTag line={nextLine} />, name: nm !== nextLine.code ? nm : '' }, { line: nextLine.code, name: nm !== nextLine.code ? nm : '' });
      }
      break;
    case 'exit':
      if (sign?.kind === 'station' && sign.exit) long = tpl('g_exit', { x: <b lang="en">{sign.exit.code}</b> }, { x: sign.exit.code });
      break;
    case 'last-walk':
      if (dname) long = tpl('g_last', { p: <span class="kp">{dname}</span> }, { p: dname });
      break;
  }

  // ---- line 3: distance / count
  let distance: ComponentChildren;
  let count = false;
  const metres = cm.metres ?? 0;
  const mins = cm.minutes ?? walkMinutes(metres);
  if (cm.kind === 'walk' || cm.kind === 'exit' || cm.kind === 'last-walk') {
    distance = (
      <>
        <span class="not-big">{fillParts(rraw(lang, 'g_far'), { m: nb(metres), n: nb(mins) })}</span>
        <span class="only-big" aria-hidden="true">
          {fillParts(rraw(lang, 'g_far_s'), { m: nb(metres) })}
        </span>
      </>
    );
  } else if (cm.kind === 'transfer' && direct) {
    // No walk leg from OneMap: the walking time is unknown, so line 3 only says which signs to follow.
    distance = nextLine ? <span class="x-big">{fillParts(rraw(lang, 'g_transfer_far_nt'), { line: <LineTag line={nextLine} /> })}</span> : null;
  } else if (cm.kind === 'transfer') {
    distance = nextLine ? (
      <>
        <span class="not-big">{fillParts(rraw(lang, 'g_transfer_far'), { line: <LineTag line={nextLine} />, n: nb(mins) })}</span>
        <span class="only-big" aria-hidden="true">
          {fillParts(rraw(lang, 'g_transfer_far_s'), { n: nb(mins) })}
        </span>
      </>
    ) : (
      fillParts(rraw(lang, 'g_far'), { m: nb(metres), n: nb(mins) })
    );
  } else if (cm.kind === 'ride-bus' || cm.kind === 'ride-train') {
    const n = p.mrt ? p.mrt.stopsLeft : (cm.stopsLeft ?? step.stopCount);
    count = true;
    distance = (
      <span data-testid="stops-left" class="nb">
        {rt(lang, p.mrt ? 'g_stops_est' : 'g_stops', { n })}
      </span>
    );
  }

  // ---- body: sign card / arrival line / stops
  const signFor = (o: Parameters<typeof signProps>[2] = {}) => {
    const sp = signProps(lang, sign, o);
    return sp ? <SignCard {...sp} /> : null;
  };
  let body: ComponentChildren = null;
  switch (cm.kind) {
    case 'walk':
      body = signFor();
      break;
    case 'wait-bus':
      // Review H-4: no separate "上车前看清楚" line; the check lives in the chip's arriving state (看清楚车头的号码，再上车。).
      body = (
        <>
          {svc && (
            <div class="b-arrline" data-testid="arrival-line">
              <span class="b-svc nb x-big">{fillParts(rraw(lang, 'g_bus_no'), { bus: <BusNo n={svc} /> })}</span>
              <ArrivalChip stop={step.fromCode} svc={svc} active={!ui.pocket} />
            </div>
          )}
          {signFor()}
        </>
      );
      break;
    case 'wait-train':
      body = signFor({ ...(towards ? { towards } : {}) });
      break;
    case 'ride-bus':
    case 'ride-train': {
      // M-5: display names (station table "Braddell · 布莱德 NS18", LTA "Blk 190"), never OneMap's upper case.
      const rail = cm.kind === 'ride-train';
      const table = stopsTable(trip.signs ?? null);
      const lc = step.line?.code;
      const names = (step.stops ?? []).map((s) => stopLabel(s, rail, table, lc));
      const board = legs[step.legIndex]?.from;
      const left = p.mrt ? p.mrt.stopsLeft : ui.stopsLeft;
      const rows = rideRows(board ? stopLabel(board, rail, table, lc) : '', names, left);
      const nowRow = rows.find((r) => r.kind === 'now');
      const next = nowRow && nowRow.kind === 'now' ? nowRow.name : placeOf(step);
      body = (
        <>
          <p class="b-next kp" data-testid="next-stop">
            {p.mrt ? rt(lang, 'g_no_loc') : rt(lang, 'g_next_stop', { p: next })}
          </p>
          {!p.mrt && <p class="x-big b-tell">{rt(lang, 'g_tell')}</p>}
          {rows.length > 0 && <RideList rows={rows} lang={lang} est={!!p.mrt} />}
        </>
      );
      break;
    }
    case 'transfer': {
      const prev = legs.slice(0, step.legIndex).reverse().find((l) => l.mode !== 'walk');
      const from = prev?.line ? { code: prev.line.code, colorToken: prev.line.colorToken, name: lineName(prev.line.code, toLang(lang)) } : undefined;
      body = (
        <>
          {signFor({ change: from, ...(towards ? { towards } : {}) })}
          <p class="cap">{rt(lang, 'g_transfer_sub')}</p>
        </>
      );
      break;
    }
    case 'exit':
      body =
        sign?.kind === 'station' && sign.exit ? (
          <>
            {signFor()}
            <p class="cap">{rt(lang, 'g_exit_sub', { x: sign.exit.code })}</p>
          </>
        ) : dest ? (
          <SignCard kind="dest" lang={lang} en={dest.name} {...(dest.zh ? { zh: dest.zh } : {})} />
        ) : null;
      break;
    case 'last-walk':
      body = cm.destPlate ? <SignCard kind="dest" lang={lang} en={cm.destPlate.name} {...(cm.destPlate.zh ? { zh: cm.destPlate.zh } : {})} /> : null;
      break;
  }

  // AC 72: a step change is announced once, politely, in the shared live region (not on the first paint).
  // Keyed by trip + step at module level: the card may remount on a step change.
  useEffect(() => {
    const k = `${trip.id}:${g.stepIndex}`;
    if (lastShown && lastShown !== k && lastShown.startsWith(`${trip.id}:`)) announce(sr);
    lastShown = k;
  }, [g.stepIndex]);

  const walking = cm.kind === 'walk' || cm.kind === 'transfer' || cm.kind === 'exit' || cm.kind === 'last-walk';
  // 2.0.6: the mini map on walk steps (not at text size >= 175 %); a tap opens 看地图.
  const mini = miniMapAllowed(cm.kind, store.settings.value.textSize) && step.geometry.length >= 1;
  const miniKind: MiniTarget = cm.kind === 'last-walk' ? 'dest' : sign?.kind === 'bus_stop' ? 'stop' : sign?.kind === 'station' ? 'station' : 'dest';
  const prefix = cm.kind === 'transfer' ? `${t('tr_meta')} · ` : undefined;
  return (
    <StepCard
      lang={lang}
      kind={cm.kind}
      n={g.stepIndex + 1}
      total={g.steps.length}
      arrive={p.arrive}
      {...(prefix ? { prefix } : {})}
      stepNoSr={`${rt(lang, 'a_title')}，${prefix ?? ''}${t('g_step_of', { a: g.stepIndex + 1, b: g.steps.length })}`}
      onStepNo={() => router.openSheet('all-steps')}
      instruction={long}
      {...(short ? { instructionShort: short } : {})}
      instructionSr={sr}
      instrLang={trip.lang}
      distance={distance}
      count={count}
      note={p.note}
      noteBottom={p.noteBottom}
      action={p.action}
      heading={walking ? <Heading trip={trip} step={step} lang={lang} /> : undefined}
      onAgain={p.onAgain}
      onPrev={() => runtime.previous()}
      onNext={() => runtime.next()}
      prevOff={g.stepIndex === 0}
      nextOff={g.stepIndex >= g.steps.length - 1}
      onLast={() => announce(rt(lang, 'g_last_step'))}
      {...(p.pocket ? { onPocket: p.pocket } : {})}
      map={
        mini ? (
          <MiniMap
            lang={lang}
            geometry={step.geometry}
            target={step.end}
            targetKind={miniKind}
            paused={ui.pocket || !!router.sheet.value}
            onOpen={() => router.openSheet('map', { from: 'guide' })}
          />
        ) : undefined
      }
    >
      {body}
    </StepCard>
  );
}

/** M-4: the vertical stop list (max 5 rows; dropped at big text, where the count and the next stop stay). */
function RideList({ rows, lang, est }: { rows: RideRow[]; lang: UiLang; est: boolean }) {
  return (
    <ol class={`b-sl x-big${est ? ' est' : ''}`} data-testid="ride-stops" aria-hidden="true">
      {rows.map((r) => {
        const cls = r.kind === 'first' || r.kind === 'passed' ? 'past' : r.kind === 'now' ? (r.goal ? 'now dest' : 'now') : r.kind === 'goal' ? 'dest' : '';
        const text =
          r.kind === 'passed' ? <span class="cap">{rt(lang, 'g_sl_passed', { n: r.n })}</span>
          : r.kind === 'more' ? <span class="cap">{rt(lang, 'g_sl_more', { n: r.n })}</span>
          : r.kind === 'now' ? <span class="kp">{rt(lang, 'g_sl_now', { p: r.name })}</span>
          : <span class="kp" lang="en">{r.name}</span>;
        return (
          <li class={cls} data-row={r.kind}>
            <span class="d" />
            {text}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Heading disc (G-walk, OQ4): own component so each compass sample re-renders only the arrow (1.2.1). Hidden when the
 * compass is unreliable (runtime.heading is null then), she is still, or reduce motion is on.
 */
function Heading({ trip, step, lang }: { trip: ActiveTrip; step: Step; lang: UiLang }) {
  const { runtime } = useServices();
  const heading = runtime.heading.value;
  const g = trip.guidance;
  const pos = g.snapped ?? g.fix;
  if (!pos || document.documentElement.classList.contains('rm')) return null;
  if (g.fix?.speed !== undefined && g.fix.speed < 0.2) return null;
  const b = bearing(pos, step.end);
  return <CompassArrow lang={lang} heading={heading} bearing={b} reliable={heading != null} />;
}

function RerouteBanner({ found, trip, lang }: { found: boolean; trip: ActiveTrip; lang: UiLang }) {
  const t = useT();
  useStateHook(found ? 'reroute-found' : 'reroute-searching');
  const avoid = rerouteAvoid.value;
  const dest = destOf(trip);
  const first = trip.guidance.steps[trip.guidance.stepIndex];
  const text = !found
    ? rt(lang, 'g_rr_search')
    : avoid
      ? `${t('rr_title', { dest: dest?.name ?? '' })} · ${t('rr_note', { line: lineName(avoid, toLang(lang)) })}`
      : rt(lang, 'g_rr_found', { x: first?.say ?? first?.text ?? '' }).replace(/。。$/, '。');
  return (
    <div class="bnr ok" role="status" data-testid="reroute-banner" data-state={found ? 'found' : 'searching'}>
      {found ? <Icon name="check" /> : <span class="spinner" aria-hidden="true" />}
      <p class="bx">{text}</p>
    </div>
  );
}

// ------------------------------------------------------------------ trip note (6c.10; H11 copy without the map)

const NOTE: Record<NoteId, { icon: IconName; title: Parameters<TFn>[0]; line?: Parameters<TFn>[0] }> = {
  'reroute-failed': { icon: 'route', title: 'rf_t' },
  'reroute-offline': { icon: 'route', title: 'ro_t' },
  offline: { icon: 'wifi-off', title: 'note_offline' },
  weak: { icon: 'loc', title: 'note_weak' },
  manual: { icon: 'loc', title: 'note_manual' },
  'found-you': { icon: 'loc', title: 'note_found_you' },
  wakelock: { icon: 'eye', title: 'note_wake_t', line: 'note_wake_s' },
  'notify-ask': { icon: 'bell', title: 'note_notify_ask' },
  'notify-denied': { icon: 'bell', title: 'note_notify_denied', line: 'note_notify_denied_s' },
  novoice: { icon: 'mute', title: 'note_novoice_zh' },
  killed: { icon: 'battery', title: 'note_novoice_zh' },
};

/** M6 notes inside the app (6h.3 A5, 6h.4 B3, 6h.5 C1 native copy). */
function NativeNote({ id, onNoVoiceOff }: { id: NoteId; onNoVoiceOff: () => void }) {
  const s = useServices();
  const { runtime, router, platform, store } = s;
  const L = (k: M6Key) => m6t(store.settings.value.lang, k);
  if (id === 'notify-denied')
    return (
      <div class="tripnote m6n" role="status" data-testid="trip-note-notify" data-note={id}>
        <Icon name="bell-off" />
        <div class="tx">
          <b>{L('a5_t')}</b>
          <span>{L('a5_s')}</span>
        </div>
        <button type="button" class="iconbtn x" data-testid="trip-note-close" aria-label={L('ok_sr')} onClick={() => runtime.dismissNotifyNote()}>
          <Icon name="close" />
        </button>
        <div class="bacts">
          <button
            type="button"
            class="btn btn-secondary"
            data-testid="note-notify-on"
            onClick={() => {
              void import('./m6').then((m) => {
                const off = m.watchNotifyReturn(s, () => {
                  off();
                  runtime.dismissNotifyNote();
                });
              });
              void platform.device?.openSettings('notifications');
            }}
          >
            {L('a5_btn')}
          </button>
        </div>
      </div>
    );
  if (id === 'killed')
    return (
      <div class="tripnote m6n" role="status" data-testid="trip-note-killed" data-note={id}>
        <Icon name="battery" />
        <div class="tx">
          <b>{L('b3_t')}</b>
          <span>{L('b3_s')}</span>
        </div>
        <button type="button" class="iconbtn x" data-testid="trip-note-close" aria-label={L('ok_sr')} onClick={() => (m6killed.value = false)}>
          <Icon name="close" />
        </button>
        <div class="bacts">
          <button
            type="button"
            class="btn btn-secondary"
            data-testid="note-killed-setup"
            onClick={() => {
              m6killed.value = false;
              router.openSheet('battery-guide');
            }}
          >
            {L('b3_btn')}
          </button>
        </div>
      </div>
    );
  return (
    <div class="tripnote m6n" role="status" data-testid="trip-note" data-note={id}>
      <Icon name="mute" />
      <div class="tx">
        <b>{keepWords(L('c1_note'))}</b>
        <button type="button" class="btn-quiet linkish" data-testid="no-voice-add" onClick={() => void platform.device?.openSettings('tts-install')}>
          {keepWords(L('c1_add'))}
        </button>
      </div>
      <button type="button" class="iconbtn x" data-testid="trip-note-close" aria-label={L('ok_sr')} onClick={onNoVoiceOff}>
        <Icon name="close" />
      </button>
    </div>
  );
}

/** Review M-1: the voice words never break inside (中文语 / 音); the rest of the sentence wraps normally. */
const KEEP = /(中文语音|英文语音|Chinese voice|English voice)/;
function keepWords(s: string): ComponentChildren {
  return s.split(KEEP).map((p, i) => (i % 2 ? <span class="nb">{p}</span> : p));
}

function TripNote({ id, trip, t, onNoVoiceOff }: { id: NoteId; trip: ActiveTrip; t: TFn; onNoVoiceOff: () => void }) {
  const { runtime, router, platform, store } = useServices();
  if (platform.capabilities.native && (id === 'notify-denied' || id === 'killed' || (id === 'novoice' && trip.lang === 'zh-CN' && enVoice.value)))
    return <NativeNote id={id} onNoVoiceOff={onNoVoiceOff} />;
  const lang = store.settings.value.lang;
  const n = NOTE[id];
  const title = id === 'novoice' && trip.lang === 'en-SG' ? t('note_novoice_en') : t(n.title);
  const reroute = id === 'reroute-failed' || id === 'reroute-offline';
  const line = reroute ? rt(lang, id === 'reroute-failed' ? 'g_rf_s' : 'g_ro_s') : n.line ? t(n.line) : null;
  const close = reroute
    ? () => runtime.dismissRerouteNote()
    : id === 'wakelock'
      ? () => runtime.dismissWakeNote()
      : id === 'notify-denied'
        ? () => runtime.dismissNotifyNote()
        : id === 'novoice'
          ? onNoVoiceOff
          : null;
  const fam = family.contacts.value[0];
  return (
    <div class="tripnote" role="status" data-testid="trip-note" data-note={id}>
      <Icon name={n.icon} />
      <div class="tx">
        <b>{keepWords(title)}</b>
        {line && <span>{line}</span>}
        {id === 'novoice' && (
          <button type="button" class="btn-quiet linkish" data-testid="no-voice" onClick={() => router.openSheet('voice-help')}>
            {keepWords(t('novoice_how'))}
          </button>
        )}
      </div>
      {close && (
        <button type="button" class="iconbtn x" data-testid="trip-note-close" aria-label={t('ok_sr')} onClick={close}>
          <Icon name="close" />
        </button>
      )}
      {reroute && (
        <div class="bacts">
          <button type="button" class="btn btn-secondary" data-testid="note-driver" onClick={() => router.openSheet('driver', { tab: 'dest' })}>
            <Icon name="car" />
            {t('show_driver')}
          </button>
          {fam?.phone && (
            <a class="btn btn-secondary b-jade" href={`tel:${fam.phone}`} data-testid="note-call">
              <Icon name="phone" />
              {rt(lang, 'g_call', { fam: fam.name })}
            </a>
          )}
          <a class="btn btn-danger-outline" href="tel:995" data-testid="note-995">
            <Icon name="phone" />
            {t('emergency')}
          </a>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ H6 / H6b (state of the ride step)

function GetOffAlert({ alert, cm, lang, t, onAgain }: { alert: AlertState; cm: StepCardModel | null; lang: UiLang; t: TFn; onAgain: () => void }) {
  const { runtime } = useServices();
  const c = alertCopy(alert);
  const now = alert.kind === 'now';
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), [alert.kind]);
  useStateHook(`alert-${alert.kind}`);
  const ack = () => {
    runtime.ackAlert();
    focusHeadline();
  };
  const sp = signProps(lang, cm?.sign);
  const lineText = t(c.line);
  return (
    <section class={`stepfull ${now ? 'k-now' : 'k-sun'} b-alert`} data-testid="stepcard" data-kind={now ? 'get-off-now' : 'get-off-next'} key={alert.kind}>
      <div class="b-alertin" role="alertdialog" aria-labelledby="ga-t" aria-describedby="ga-d" data-testid={now ? 'getoff-now' : 'getoff-next'} data-escalated={alert.escalated ? '1' : '0'}>
        {!now && (
          <span class="b-bell" aria-hidden="true" key={alert.escalated ? 'e' : 'n'}>
            <Icon name={c.icon} />
          </span>
        )}
        <h2 id="ga-t" class="b-atitle kp" tabIndex={-1} ref={title}>
          {t(c.title)}
        </h2>
        <div id="ga-d" class="b-adesc">
          {!now && <p class="b-ahero">{lineText}</p>}
          <div data-testid="getoff-sign">
            {sp ? (
              <>
                <SeeOut lang={lang} />
                <SignCard {...sp} inv lead={false} />
              </>
            ) : (
              <>
                <SeeOut lang={lang} />
                <p class="b-signtext">{alert.code && alert.mode === 'train' ? t('sign_train_code', { s: alert.sign ?? alert.stop, code: alert.code }) : t(c.sign, { s: alert.sign ?? alert.stop })}</p>
              </>
            )}
          </div>
          {now && <p class="b-ahero">{lineText}</p>}
        </div>
        <span class="spacer" />
        <button type="button" class="bt hero b-ack" data-testid={now ? 'getoff-now-ack' : 'getoff-ack'} onClick={ack}>
          <Icon name="check" />
          {t('ok_got_it')}
        </button>
        {!now && (
          <button type="button" class="bt sec" data-testid="getoff-again" onClick={onAgain}>
            <Icon name="speaker" />
            {t('say_again')}
          </button>
        )}
      </div>
      <div class="sr" aria-live="assertive" id="live2" data-testid="live-assertive">
        {`${t(c.title)}。${t(c.line)}`}
      </div>
    </section>
  );
}

/** H6 / H6b caption: 窗外会看到这个牌子： (big text: 窗外会看到：, review H-2b); the long form stays for screen readers. */
function SeeOut({ lang }: { lang: UiLang }) {
  return (
    <p class="see b-seeout">
      <span class="sr-big">{rt(lang, 'g_see_out')}</span>
      <span class="only-big" aria-hidden="true">
        {rt(lang, 'g_see_out_s')}
      </span>
    </p>
  );
}

// ------------------------------------------------------------------ G1 pocket view

function Pocket({ trip, t }: { trip: ActiveTrip; t: TFn }) {
  const t5 = useT5();
  const { runtime, store } = useServices();
  const tick = useTick();
  const ui = runtime.ui.value;
  const g = trip.guidance;
  const step = g.steps[g.stepIndex];
  const pt = pocketText(step, g, ui, placeOf(step));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  const exit = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    tick();
    runtime.touch();
    log('ui:pocket-exit');
    focusHeadline();
  };
  return (
    <div class="pocket" ref={ref} role="region" aria-label={t('pocket_l')} tabIndex={-1} data-testid="pocket-view" data-screen="G1" onClick={exit} onKeyDown={exit}>
      <div class="glyph" aria-hidden="true">
        <Icon name={pt.glyph} />
      </div>
      <p class="line" lang={trip.lang} data-testid="pocket-line">
        {t(pt.line.key, pt.line.p)}
      </p>
      {runtime.power.value.saver && (
        <p class="saver" data-testid="pocket-saver">
          {t5('bs_row')}
        </p>
      )}
      {pt.count && (
        <p class="count" data-testid="pocket-count">
          <span class="nb">{t(pt.count.key, pt.count.p)}</span>
        </p>
      )}
      {store.settings.value.muted && (
        <p class="muted">
          <Icon name="mute" />
          {t('pocket_muted')}
        </p>
      )}
      <button type="button" class="btn" data-testid="pocket-show" aria-label={t('pocket_show_sr')} onClick={exit}>
        <Icon name="eye" />
        {t('pocket_show')}
      </button>
      <p class="hint">
        <span class="nb">{t('pocket_hint')}</span>
      </p>
      <p class="sr" aria-live="polite">
        {t('pocket_on')}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ G3 waypoint arrival

function Waypoint({ trip }: { trip: ActiveTrip }) {
  const { runtime, store } = useServices();
  const t = useT();
  const ui = runtime.ui.value;
  const lang = store.settings.value.lang;
  const seg = trip.journey?.segment ?? 0;
  const here = trip.places[seg + 1];
  const next = trip.places[seg + 2];
  const places = trip.places.length - 1;
  useStateHook(ui.segmentError ? 'waypoint-none' : 'waypoint');
  const cont = () => void runtime.continueJourney();
  if (ui.segmentError && next) {
    return (
      <div class="b-scr" data-screen="G3">
        <main class="scroll b-routes" data-testid="waypoint">
          <h1 class="b-title">{t('how_to', { p: next.name })}</h1>
          <div class="state" data-testid="state-none">
            <p role="status">{t('no_route')}</p>
            <div class="b-stack">
              <Button variant="primary" testid="waypoint-continue" icon="refresh" onClick={cont}>
                {t('try_again')}
              </Button>
              <Button variant="sec" testid="waypoint-end" onClick={() => runtime.endAtWaypoint()}>
                {t('wp_end')}
              </Button>
            </div>
          </div>
        </main>
      </div>
    );
  }
  return (
    <div class="wpscreen b-scr" data-testid="waypoint" data-screen="G3">
      <main class="arrive wp" tabIndex={0} aria-label={t('wp_t', { p: here?.name ?? '' })}>
        <p class="cap eyebrow" data-testid="waypoint-count">
          {t('wp_eyebrow', { k: seg + 1, n: places })}
        </p>
        <h1 class="b-arrtitle" aria-live="polite">
          {t('wp_t', { p: here?.name ?? '' })}
        </h1>
        <p>{t('wp_b')}</p>
        {next && (
          <div class="b-nextcard">
            <PlacePlate lang={lang} en={next.name} {...(next.zh ? { zh: next.zh } : {})} variant="row" />
            <span class="cap">{t('wp_stay', { d: dwellLabel(here?.dwellMin ?? 30, t) })}</span>
          </div>
        )}
      </main>
      <div class="dock stack">
        <Button variant="hero" testid="waypoint-continue" icon="nav" onClick={() => !ui.continuing && cont()}>
          {ui.continuing ? t('wp_finding') : t('wp_continue')}
        </Button>
        <Button variant="quiet" testid="waypoint-end" onClick={() => runtime.endAtWaypoint()}>
          {t('wp_end')}
        </Button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ H12 arrival

function Arrival({ trip }: { trip: ActiveTrip }) {
  const { runtime, router, store } = useServices();
  const t = useT();
  const lang = store.settings.value.lang;
  const seg = trip.journey?.segment ?? 0;
  const dest = trip.journey ? trip.places[seg + 1] : trip.places[trip.places.length - 1];
  const mins = Math.max(1, Math.round((Date.now() - trip.startedAt) / 60000));
  const home = store.places.value.home;
  const isHome = !!home && !!dest && Math.abs(home.lat - dest.lat) < 1e-4 && Math.abs(home.lng - dest.lng) < 1e-4;
  useStateHook('arrived');
  useEffect(() => announce(isHome ? rt(lang, 'h_home') : t('arr_t')), []);
  const done = async () => {
    await runtime.end();
    router.reset('/');
  };
  const routeHome = async () => {
    await runtime.end();
    store.setPlan({ from: null, to: home!, options: [], selected: 0 });
    router.reset('/', '/routes');
  };
  return (
    <div class="wpscreen b-scr b-arr" data-testid="arrived" data-screen="H12">
      <main class="arrive" role="region" aria-labelledby="arr-t" tabIndex={0}>
        <svg class="mark seal b-seal" viewBox="0 0 512 512" aria-hidden="true">
          <g class="stamp">
            <rect width="512" height="512" rx="112" fill="#9A3412" />
            <rect x="40" y="40" width="432" height="432" rx="80" fill="none" stroke="#FBF5EC" stroke-width="12" opacity=".9" />
            <g transform="translate(256 262) scale(.84) translate(-256 -256)" fill="none" stroke="#FBF5EC" stroke-linecap="round" stroke-linejoin="round">
              <path d="M256 96V204" stroke-width="56" />
              <path d="M196 128H316M100 216H412" stroke-width="50" />
              <path class="qpath" pathLength={1} d="M262 292L178 408L304 396" stroke-width="56" />
              <circle class="drop" cx="388" cy="392" r="44" fill="#FFD23F" stroke="none" />
            </g>
          </g>
        </svg>
        <h1 id="arr-t" class="b-arrtitle" data-testid="arrived-title">
          {isHome ? rt(lang, 'h_home') : t('arr_t')}
        </h1>
        {dest && (
          <div data-testid="arrived-plate" class="b-arrplate">
            <PlacePlate lang={lang} en={dest.name} {...(dest.zh ? { zh: dest.zh } : {})} variant="sun" />
          </div>
        )}
        <p class="x-big b-took" data-testid="took-min">
          {t('took_min', { n: mins })}
        </p>
        <p class="b-well" data-testid="well-done">
          {t('well_done')}
        </p>
        <ArrivedFamily shared={!!trip.share} dest={dest?.name ?? ''} />
      </main>
      <div class="dock stack">
        <Button variant="hero" testid="arrived-done" icon="check" onClick={done}>
          {t('done')}
        </Button>
        {home && !isHome && (
          <Button variant="quiet" testid="route-home" icon="home" onClick={routeHome}>
            {t('route_home')}
          </Button>
        )}
      </div>
    </div>
  );
}
