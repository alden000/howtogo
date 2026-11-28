/**
 * `useSearch()` — the Preact hook the Home + Search round renders H2 from (contract: docs/process/2.0-flow-contract.md).
 *
 * Wraps `createSearchController` with the app services and the router:
 *  - reads the H2 mode from the route (`mode=home|add|place`, `field=from`, `replace=i`) and `voice=1`
 *    (Home voice hero: adopts the listening session Home started inside the tap, 2.0.2); otherwise opens in the remembered input mode (AC 26);
 *  - Back (Director ruling 2026-11-27): Back on any voice confirm, the list or listening leaves Search for where
 *    it was opened (H1 from the voice hero); "不是" is the only way to the next candidate, so it pushes no
 *    history entry (Search is one entry);
 *  - choosing: applies the mode (`applySearchChoice`), then leaves Search (H3 is pushed for a destination: Back → Search).
 */
import { useEffect, useMemo } from 'preact/hooks';
import type { Place } from '@howtogo/shared';
import { useServices } from '../context';
import { online } from '../api/offline';
import { createSearchController, type PlaceRow, type SearchController, type SearchScreenView } from './controller';
import { applySearchChoice, searchModeOf, type ChoiceOutcome } from './choose';
import { paths } from '../router/flow';
import { micPermission, takeVoice, watchMicPermission, type VoiceSession } from './voiceStart';

export interface UseSearch {
  view: SearchScreenView;
  controller: SearchController;
  listen(): void;
  stopListening(): void;
  type(): void;
  input(text: string): void;
  submit(text?: string): void;
  /** 不是，看下一个. */
  no(): void;
  /** In-app ‹ 返回 (= system Back): leaves Search. */
  back(): void;
  showList(): void;
  more(): void;
  retry(): void;
  /** 对，去这里 / row tap (result index). */
  choose(index: number): ChoiceOutcome | null;
  /** Recent / saved row tap. */
  chooseRow(row: PlaceRow): ChoiceOutcome;
}

export function useSearch(): UseSearch {
  const { store, router, api, platform } = useServices();
  const route = router.route.value;
  const mode = searchModeOf(route.query);
  const replace = route.query.get('replace');
  const voice = route.query.get('voice') === '1';
  // 2.0.2: the session Home started inside the tap, handed to the controller's first listen().
  const held = useMemo(() => ({ s: null as VoiceSession | null }), []);
  const ctl = useMemo(
    () =>
      createSearchController({
        api,
        recognition: platform.recognition,
        lang: () => store.settings.peek().lang,
        online,
        recents: () => store.recents.peek(),
        places: () => store.places.peek(),
        rememberMode: (m) => {
          if (store.settings.peek().searchMode !== m) store.updateSettings({ searchMode: m });
        },
        mode,
        adopt: () => {
          const p = held.s;
          held.s = null;
          return p;
        },
        micDenied: () => micPermission.peek() === 'denied',
        input: voice ? 'voice' : store.settings.peek().searchMode === 'typed' ? 'typed' : mode === 'to' ? 'voice' : 'typed',
      }),
    [],
  );
  useEffect(() => {
    platform.recognition?.prepare?.();
    watchMicPermission();
    // 2.0.2: listening normally started in the Home tap (adopted here). Without that session (reload, a deep link)
    // start here only when no prompt is needed (mic already allowed); otherwise open typing with the mic button,
    // so the next start() is inside a tap and Chrome can ask.
    if (voice) {
      held.s = takeVoice();
      if (held.s || micPermission.peek() === 'granted') void ctl.listen();
      else ctl.type();
    }
    return () => ctl.dispose();
  }, []);

  const leave = (then?: () => void) => router.backBy(1, then);
  const finish = (p: Place): ChoiceOutcome => {
    const out = applySearchChoice(store, mode, p, replace !== null ? { replace: Number(replace) } : {});
    if (out.next === 'routes') {
      // AC 59 (2.0 integration): Route options is pushed, so Back returns to Search ("one screen back in what she
      // saw"). Drop `voice=1` from this entry first so coming back does not start listening again.
      if (voice && typeof history !== 'undefined') {
        const u = new URL(location.href);
        u.searchParams.delete('voice');
        history.replaceState(history.state, '', u.pathname + u.search + u.hash);
      }
      router.navigate(paths.routes());
    }
    else leave();
    return out;
  };

  return {
    view: ctl.view.value,
    controller: ctl,
    listen: () => void ctl.listen(),
    stopListening: ctl.stopListening,
    type: ctl.type,
    input: ctl.input,
    submit: ctl.submit,
    no() {
      ctl.no();
    },
    back() {
      if (ctl.state.peek().phase === 'listening') ctl.stopListening();
      leave();
    },
    showList: ctl.showList,
    more: ctl.more,
    retry: ctl.retry,
    choose(index) {
      const p = ctl.choose(index);
      return p ? finish(p) : null;
    },
    chooseRow: (row) => finish(ctl.chooseRow(row)),
  };
}
