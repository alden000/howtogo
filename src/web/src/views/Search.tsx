/**
 * H2 Search 2.0 (STYLE-GUIDE v2.0 H2, M7 AC 16–26): speaking → one place at a time; typing → a 3-row list.
 * Renders `useSearch()` (search/useSearch.ts, flow contract) in three frames:
 *   H2-listen  — listening (ring, partial words, 停止 / 打字找) and its states (没听到声音 / 没听清楚 / 没法用麦克风 / offline);
 *   H2-voice   — 你说：“…” → 是这里吗？ → one answer card → 对，去这里 (80) / 不是，看下一个 (56) → count line;
 *                after the last 不是: 没有别的了 (再说一次 / 看全部 N 个 / 打字找); after the 3rd: the list (说别的 / 打字);
 *   H2-list    — field (+ mic, clear) → 最近去过 (empty field) or 找到这些地方 / 你是不是要找： (3 rows + 再看 N 个).
 * No result (Director ruling): 再说一次 / 打字找 / 输入邮区编号 / 问家人. Offline: one line, then saved places + recents.
 * Back (‹ 返回 and system) leaves Search (Director ruling: not to the previous answer). Never says "AI" or "智能".
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlateItem } from '@howtogo/shared/search-flow';
import { NOS_BEFORE_LIST } from '@howtogo/shared/search-flow';
// QA-63: the speech engine wrapper ships with H2 (web.ts loads it lazily; importing it here preloads it).
import '../platform/speechRec';
import { useServices, useT } from '../context';
import { useSearch } from '../search/useSearch';
import type { PlaceRow } from '../search/controller';
import type { ChoiceOutcome } from '../search/choose';
import { here } from '../state/location';
import { announce, Icon, Sheet, showToast, StatePanel } from '../ui/kit';
import { TopBar } from '../ui/topbar';
import { PlacePlate } from '../ui/plate';
import { Disc } from '../ui/row';
import { AnswerCard } from '../ui/answerCard';
import { useA, type AKey } from '../i18n/a20';
import { voiceGuessRepeats } from '../search/voiceGuess';

/** Loose form for "differs from what was typed": case, spaces and punctuation ignored. */
const loose = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s.,'’"“”()\-]+/g, '');

const reduced = () => typeof document !== 'undefined' && document.documentElement.classList.contains('rm');

export function Search() {
  const { store, router } = useServices();
  const t = useT();
  const a = useA();
  const lang = store.settings.value.lang;
  const s = useSearch();
  const v = s.view;
  const voiceParam = router.route.value.query.get('voice') === '1';
  const [ended, setEnded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const stopRef = useRef<HTMLButtonElement>(null);
  const help = () => router.openSheet('help');

  // Not from the voice hero: Search opens typing (the remembered mode decides only voice vs typed elsewhere, AC 26).
  useEffect(() => {
    if (!voiceParam) s.type();
  }, []);

  const listening = v.phase === 'listening';
  const voiceErr = v.mode === 'voice' && (v.phase === 'voice_error' || (v.phase === 'offline' && !v.total));
  const voiceFlow = v.mode === 'voice' && v.phase !== 'idle' && !listening && !voiceErr;
  const confirm = voiceFlow && v.layout === 'confirm' && !ended;
  const cand = v.candidate;
  const position = v.position;

  // Focus: Stop while listening; the 是这里吗？ title on each answer; the field when typing.
  useEffect(() => {
    if (listening) stopRef.current?.focus();
  }, [listening]);
  useEffect(() => {
    if (!confirm || !cand) return;
    titleRef.current?.focus();
    const name = cand.zh && lang === 'zh' ? cand.zh : cand.en;
    const heard = v.heard ? a('heard_sr', { text: v.asked || v.heard }) + (lang === 'zh' ? '。' : '. ') : '';
    announce(`${heard}${a('sr_confirm', { name })}${v.total - position > 0 ? (lang === 'zh' ? '' : ' ') + a('sr_more', { n: v.total - position }) : ''}`);
  }, [confirm, cand?.index, cand?.en]);
  useEffect(() => {
    if (v.mode === 'typed') inputRef.current?.focus();
  }, [v.mode]);
  useEffect(() => {
    if (v.phase !== 'results') setEnded(false);
  }, [v.phase, v.query]);
  // AC 8: the mic was refused → the "how to allow" sheet once; the screen is already typing.
  useEffect(() => {
    if (v.voiceError === 'denied' && !router.sheet.value) router.openSheet('mic-how');
  }, [v.voiceError]);
  useEffect(() => {
    if (listening) announce(a('sr_listening'));
  }, [listening]);

  const done = (out: ChoiceOutcome | null) => {
    if (!out || out.next !== 'back') return;
    if (out.toast === 'place-saved' || out.toast === 'place-changed') showToast('place-saved', a('saved'));
    if (out.toast === 'stop-added') announce(a('stop_added', { n: out.stops ?? 0 }));
  };
  const pick = (index: number) => done(s.choose(index));
  const pickRow = (row: PlaceRow) => done(s.chooseRow(row));
  const no = () => {
    s.no();
    const st = s.controller.state.peek();
    if (st.list && st.noCount < NOS_BEFORE_LIST) setEnded(true);
  };
  const typeNow = () => {
    s.type();
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange?.(el.value.length, el.value.length);
    });
  };
  const listen = () => {
    setEnded(false);
    s.listen();
  };

  // "用我现在的位置" (from mode): explainer first unless location is already known.
  const [wantHere, setWantHere] = useState(false);
  const useHere = () => {
    store.setPlan({ from: null, options: [] });
    if (here.value) return router.back();
    setWantHere(true);
    router.openSheet('loc-explain');
  };
  useEffect(() => {
    if (wantHere && here.value && !router.sheet.value) router.back();
  }, [wantHere, here.value, router.sheet.value]);

  const sheet = router.sheet.value;
  const postal = sheet === 'postal' && <PostalSheet onGo={(p) => (router.closeSheet(), s.submit(p))} />;

  /* ---------- H2-listen ---------- */
  if (listening || voiceErr) {
    const kind = v.phase === 'offline' ? 'offline' : v.voiceError === 'no_speech' ? 'nohear' : 'nomatch';
    const T: Record<typeof kind, [AKey, AKey]> = { nohear: ['nohear_t', 'nohear_b'], nomatch: ['nomatch_t', 'nomatch_b'], offline: ['voff_t', 'voff_b'] };
    return (
      <div class="a-frame" data-screen="H2-listen">
        <TopBar lang={lang} onBack={s.back} />
        {listening ? (
          <main class="scroll a-listen" data-testid="search-listening" data-reduced={reduced() ? '1' : undefined}>
            <span class={v.voiceStage === 'think' ? 'a-ring think' : 'a-ring'} aria-hidden="true">
              <Icon name={v.voiceStage === 'think' ? 'search' : 'mic'} />
            </span>
            {reduced() && v.voiceStage === 'listen' && <p class="a-static">{a('listening_static')}</p>}
            {/* 2.0.5: the recorded-clip path (meter) says 正在听… / 正在想… / 请再说一次; Web Speech keeps 我在听… */}
            <h1 class="a-title" data-testid="voice-stage" data-stage={v.meter ? 'listen' : v.voiceStage === 'listen' ? 'web' : v.voiceStage}>
              {a(v.voiceStage === 'think' ? 'v_think' : v.voiceStage === 'again' ? 'v_again' : v.meter ? 'v_listen' : 'listening')}
            </h1>
            <p class="a-sub">{a(v.voiceStage === 'think' ? 'v_think_sub' : v.voiceStage === 'again' ? 'v_again_sub' : v.meter ? 'v_listen_sub' : 'listen_sub')}</p>
            {v.meter && v.voiceStage === 'listen' && (
              <span class="a-meter" data-testid="voice-meter" aria-hidden="true">
                <span style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, v.level)).toFixed(2)})` }} />
              </span>
            )}
            {v.partial && (
              <p class="a-partial kp" data-testid="search-partial">
                “{v.partial}”
              </p>
            )}
            <span class="spacer" />
            {v.voiceStage !== 'think' && (
              <button type="button" ref={stopRef} class="bt sec" data-testid="search-stop" onClick={s.stopListening}>
                {a('stop')}
              </button>
            )}
            <button type="button" class="bt quiet" data-testid="search-type-instead" onClick={typeNow}>
              {a('type_instead')}
            </button>
          </main>
        ) : (
          <main class="scroll a-state">
            <div data-testid="voice-error" data-kind={kind}>
              <StatePanel id={`voice-${kind}`} icon={kind === 'offline' ? 'wifi-off' : 'mic'} title={a(T[kind][0])} body={a(T[kind][1])}>
                {kind !== 'offline' && (
                  <button type="button" class="bt primary hero" data-testid="search-say-again" onClick={listen}>
                    {a('say_again')}
                  </button>
                )}
                <button type="button" class="bt quiet" data-testid="search-type-instead" onClick={typeNow}>
                  {a('type_instead')}
                </button>
              </StatePanel>
            </div>
          </main>
        )}
      </div>
    );
  }

  /* ---------- H2-voice ---------- */
  if (voiceFlow) {
    const heard = v.heard && (
      <div class="a-heard" data-testid="search-heard">
        <Icon name="mic" />
        <span class="t kp">{a('heard', { text: v.asked || v.heard })}</span>
        <button type="button" class="bt quiet inline a-change" data-testid="search-change" onClick={typeNow}>
          {a('change')}
        </button>
      </div>
    );
    let body;
    if (confirm && cand) {
      const others = v.total - position;
      body = (
        <>
          <h1 class="a-title" id="a-cf" ref={titleRef} tabIndex={-1} data-testid="confirm-title">
            {a(v.didYouMean ? 'dym_t' : 'is_it')}
          </h1>
          <QuietLine v={v} a={a} lang={lang} voice />
          <AnswerCard
            lang={lang}
            labelledBy="a-cf"
            place={{ ...(cand.zh ? { zh: cand.zh } : {}), en: cand.en, ...(cand.postal ? { postal: cand.postal } : {}) }}
            onYes={() => pick(cand.index)}
            yesLabel={a(v.confirmKey === 'go_here' ? 'yes_go' : 'thats_it')}
            onNo={no}
            noLabel={a('no_next')}
            more={others}
            onMore={s.showList}
            moreLabel={a('others', { n: others })}
            {...(v.total > 1 ? { lastLabel: a('last') } : {})}
          />
        </>
      );
    } else if (ended) {
      body = (
        <div data-testid="voice-end">
          <StatePanel id="voice-end" icon="search" title={a('end_t')} body={a('end_b')}>
            <button type="button" class="bt primary hero" data-testid="voice-end-again" onClick={listen}>
              {a('say_again')}
            </button>
            <button type="button" class="bt sec" data-testid="voice-end-all" onClick={() => setEnded(false)}>
              {a('end_all', { n: v.total })}
            </button>
            <button type="button" class="bt quiet" data-testid="search-type-instead" onClick={typeNow}>
              {a('type_instead')}
            </button>
          </StatePanel>
        </div>
      );
    } else if (v.layout === 'list') {
      body = (
        <>
          <h1 class="a-title">{a(v.didYouMean ? 'dym' : 'found')}</h1>
          <Rows rows={v.rows} lang={lang} onPick={pick} />
          <div class="a-two">
            <button type="button" class="bt sec" onClick={listen}>
              <Icon name="mic" />
              {a('other_say')}
            </button>
            <button type="button" class="bt sec" onClick={typeNow}>
              <Icon name="search" />
              {a('type_short')}
            </button>
          </div>
        </>
      );
    } else body = <Outcome v={v} a={a} t={t} listen={listen} typeNow={typeNow} retry={s.retry} openPostal={() => router.openSheet('postal')} askFamily={help} />;
    return (
      <div class="a-frame" data-screen="H2-voice">
        <TopBar lang={lang} onBack={s.back} onHelp={help} />
        <main class="scroll a-voice">
          {heard}
          {body}
        </main>
        {postal}
      </div>
    );
  }

  /* ---------- H2-list ---------- */
  const m = v.searchMode;
  const title: AKey = m === 'home' ? 'title_home' : m === 'add' || m === 'place' ? 'title_add' : m === 'from' ? 'title_from' : 'title_to';
  const off = v.offline;
  const empty = !v.field.trim() && (v.phase === 'typing' || v.phase === 'idle');
  const busy = v.phase === 'searching' || (v.phase === 'assist' && !v.total);
  const offRows = off ? [...v.savedRows, ...v.recentRows.filter((r) => !v.savedRows.some((x) => x.en === r.en))] : [];
  return (
    <div class="a-frame" data-screen="H2-list">
      <TopBar lang={lang} onBack={s.back} onHelp={help} />
      <main class="scroll a-list2">
        <h1 class="a-title">
          <BigHide text={a(title)} />
        </h1>
        <label for="a-q" class="a-sect">
          <BigHide text={a('field')} />
        </label>
        <div class="a-field">
          <input
            id="a-q"
            ref={inputRef}
            type="search"
            data-testid="search-input"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={100}
            value={v.field}
            aria-describedby={off ? 'a-q-off' : undefined}
            onInput={(e) => s.input((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => e.key === 'Enter' && s.submit((e.target as HTMLInputElement).value)}
          />
          {v.field && (
            <button type="button" class="roundb" data-testid="search-clear" aria-label={a('clear')} onClick={() => (s.submit(''), inputRef.current?.focus())}>
              <Icon name="close" />
            </button>
          )}
          {v.micAvailable && (
            <button type="button" class="roundb" data-testid="search-mic" aria-label={a('mic')} aria-disabled={off ? 'true' : undefined} onClick={() => (off ? announce(t('need_net_sr')) : listen())}>
              <Icon name="mic" />
            </button>
          )}
        </div>
        {off && (
          <p class="a-need" id="a-q-off">
            <Icon name="wifi-off" />
            {t('need_net')}
          </p>
        )}
        {v.voiceError === 'denied' && (
          <div data-testid="voice-error" data-kind="nomic" class="a-nomic">
            <p class="a-sub">
              <b>{a('nomic_t')}</b> {a('nomic_b')}
            </p>
          </div>
        )}
        {off ? (
          <>
            <p class="a-offline" data-testid="search-offline" role="status">
              <Icon name="wifi-off" />
              <span>{a('offline_list')}</span>
            </p>
            {offRows.length > 0 && (
              <ul class="a-ul" data-testid="search-recent">
                {offRows.map((r, i) => (
                  <li key={r.key}>
                    <button type="button" class="prow" data-testid={`search-result-${i}`} onClick={() => pickRow(r)}>
                      <Disc icon={r.label ? (r.label === 'home' ? 'home' : 'loc') : 'clock'} tone={r.label ? 'primary' : 'quiet'} />
                      <PlacePlate lang={lang} variant="row" tag="span" zh={r.label ? (r.label === 'home' ? t('home_tile') : r.label) : r.zh} en={r.label ? (r.zh ?? r.en) : r.en} />
                      <Icon name="chev" cls="chev" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : empty ? (
          <>
            {m === 'from' && (
              <button type="button" class="prow" data-testid="search-use-here" onClick={useHere}>
                <Disc icon="loc" />
                <span class="pl pl-row">
                  <span class="z">{a('use_here')}</span>
                </span>
                <Icon name="chev" cls="chev" />
              </button>
            )}
            {v.recentRows.length > 0 && (
              <section aria-labelledby="a-rec-h">
                <h2 class="a-sect" id="a-rec-h">
                  <BigHide text={a('recent')} />
                </h2>
                <ul class="a-ul" data-testid="search-recent">
                  {v.recentRows.map((r, i) => (
                    <li key={r.key}>
                      <button type="button" class="prow" data-testid={`recent-${i}`} onClick={() => pickRow(r)}>
                        <Disc icon="clock" tone="quiet" />
                        <PlacePlate lang={lang} variant="row" tag="span" zh={r.zh} en={r.en} />
                        <Icon name="chev" cls="chev" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : busy ? (
          v.assistLine ? (
            <AssistLine a={a} />
          ) : (
            <div aria-busy="true" data-testid="search-loading">
              <p class="a-sect" role="status">
                {a('loading')}
              </p>
              <ul class="a-ul a-skel" aria-hidden="true">
                <li />
                <li />
                <li />
              </ul>
            </div>
          )
        ) : v.layout === 'list' ? (
          <section data-testid={v.didYouMean ? 'search-didyoumean' : undefined} aria-labelledby="a-res-h">
            <h2 class="a-sect" id="a-res-h">
              <BigHide text={a(v.didYouMean ? 'dym' : 'found')} />
            </h2>
            <QuietLine v={v} a={a} lang={lang} />
            <Rows rows={v.rows} lang={lang} onPick={pick} />
            {v.assistLine && <AssistLine a={a} />}
            {v.more > 0 && (
              <button type="button" class="bt quiet" data-testid="search-more" onClick={s.more}>
                {a('more', { n: v.more })}
              </button>
            )}
          </section>
        ) : (
          <Outcome v={v} a={a} t={t} listen={listen} typeNow={typeNow} retry={s.retry} openPostal={() => router.openSheet('postal')} askFamily={help} />
        )}
      </main>
      {postal}
    </div>
  );
}

type A = ReturnType<typeof useA>;

/**
 * STYLE-GUIDE H2-list big-text: the title, the field label and the section header are visually hidden but kept for
 * screen readers. Drawn as an SR copy + a visible copy dropped at big-text (`.x-big`), so nothing is a clipped box.
 */
function BigHide({ text }: { text: string }) {
  return (
    <>
      <span class="sr">{text}</span>
      <span class="x-big" aria-hidden="true">
        {text}
      </span>
    </>
  );
}
type V = ReturnType<typeof useSearch>['view'];

function Rows({ rows, lang, onPick }: { rows: PlateItem[]; lang: 'zh' | 'en'; onPick: (index: number) => void }) {
  return (
    <ul class="a-ul" data-testid="search-results">
      {rows.map((r, i) => (
        <li key={`${r.index}-${r.en}`}>
          <button type="button" class="prow" data-testid={`search-result-${i}`} onClick={() => onPick(r.index)}>
            <Disc icon="pin" tone={r.zh ? 'jade' : 'primary'} />
            <PlacePlate lang={lang} variant="row" tag="span" zh={r.zh} en={r.en} postal={r.postal} />
            <Icon name="chev" cls="chev" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function AssistLine({ a }: { a: A }) {
  return (
    <p class="a-assist" data-testid="search-assist" role="status">
      <Icon name="search" />
      <span>{a('assist')}</span>
    </p>
  );
}

/** Alias / guess quiet line (archive §6g.2), only when it says something the person did not type. */
function QuietLine({ v, a, lang, voice = false }: { v: V; a: A; lang: 'zh' | 'en'; voice?: boolean }) {
  // 2.0.6: by voice, "Found by …" only repeats the banner when it is what they asked for or the first voice query.
  const repeats = voice && voiceGuessRepeats(v);
  if (v.guess && !v.didYouMean && !repeats)
    return (
      <p class="a-quiet" data-testid="search-guess-line">
        {a(voice ? 'guess_v' : 'guess_l', { term: v.guess })}
      </p>
    );
  if (v.alias) {
    const full = lang === 'zh' ? (v.alias.zh ?? v.alias.en) : v.alias.en;
    if (loose(full) !== loose(v.query))
      return (
        <p class="a-quiet" data-testid="search-alias-line">
          {a('alias', { q: v.query, full })}
        </p>
      );
  }
  return null;
}

/** Searching / assist / none / error panels, shared by the voice and typed frames. */
function Outcome(p: { v: V; a: A; t: ReturnType<typeof useT>; listen: () => void; typeNow: () => void; retry: () => void; openPostal: () => void; askFamily: () => void }) {
  const { v, a } = p;
  if (v.phase === 'none') {
    const acts = v.noneActions;
    return (
      <StatePanel id="none" icon="search" title={a('none_t', { q: v.query })} body={a('none_b')}>
        {acts.includes('say_again') && (
          <button type="button" class={`bt ${v.mode === 'voice' ? 'primary hero' : 'sec'}`} data-testid="none-say" onClick={p.listen}>
            <Icon name="mic" />
            {a('say_again')}
          </button>
        )}
        <button type="button" class="bt sec" data-testid="none-type" onClick={p.typeNow}>
          <Icon name="search" />
          {a('type_instead')}
        </button>
        <button type="button" class="bt sec" data-testid="none-postal" onClick={p.openPostal}>
          {a('none_postal')}
        </button>
        <button type="button" class="bt quiet" data-testid="none-family" onClick={p.askFamily}>
          <Icon name="phone" />
          {a('none_family')}
        </button>
      </StatePanel>
    );
  }
  if (v.phase === 'error' || v.phase === 'offline')
    return (
      <StatePanel id="search-error" icon="refresh" title={a('error_t')}>
        <button type="button" class="bt primary hero" data-testid="search-retry" onClick={p.retry}>
          {a('retry')}
        </button>
      </StatePanel>
    );
  if (v.assistLine) return <AssistLine a={a} />;
  return (
    <p class="a-sect" role="status" data-testid="search-loading">
      {a('loading')}
    </p>
  );
}

/** 输入邮区编号: a 6-digit numeric field in a sheet (a history entry: Back closes it, the panel stays). */
function PostalSheet({ onGo }: { onGo: (postal: string) => void }) {
  const a = useA();
  const [val, setVal] = useState('');
  const ok = /^\d{6}$/.test(val);
  return (
    <Sheet id="postal" title={a('none_postal')}>
      <label for="a-postal" class="a-sect">
        {a('postal_label')}
      </label>
      <div class="a-field">
        <input
          id="a-postal"
          data-testid="postal-input"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          autoComplete="postal-code"
          value={val}
          onInput={(e) => setVal((e.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 6))}
          onKeyDown={(e) => e.key === 'Enter' && ok && onGo(val)}
        />
      </div>
      <button type="button" class="bt primary hero" data-testid="postal-go" aria-disabled={ok ? undefined : 'true'} onClick={() => ok && onGo(val)}>
        {a('postal_go')}
      </button>
    </Sheet>
  );
}
