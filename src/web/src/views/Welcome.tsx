/**
 * F1 First run 2.0 (STYLE-GUIDE v2.0 F1, M7 AC 57): once, 4 pages, one question per page, no scrolling at any size.
 *   /welcome (F1-lang, root) → /welcome/size (live preview, 大一点 / 小一点) → /welcome/name → /welcome/home.
 * Every page: "第 n 步，共 4 步" left, 跳过 right (→ Home with defaults); the hero 下一步 at the bottom (a dock).
 * Each page is a history entry (Back → the previous page; a reload seeds /welcome under it, router).
 * Lazy chunk: the first run is never on the Home entry's path (AC 66 budget).
 */
import { useEffect, useState } from 'preact/hooks';
import { useServices, useT } from '../context';
import { here, locate } from '../state/location';
import { TEXT_SIZES, type TextSize } from '../state/store';
import { announce, Icon, showToast } from '../ui/kit';
import { lazyView } from '../ui/lazy';
import { pendingHome } from '../state/pendingHome';
import { firstRunNext, firstRunPosition, firstRunStepOf, paths, type FirstRunStep } from '../router/flow';
import { useA, type AKey } from '../i18n/a20';

const HomeConfirm = lazyView(() => import('./HomeConfirm').then((m) => m.HomeConfirm));

const SIZE_KEY: Record<TextSize, AKey> = { small: 's_small', standard: 's_standard', large: 's_large', xlarge: 's_xlarge', xxlarge: 's_xxlarge' };
const FRAME: Record<FirstRunStep, string> = { lang: 'F1-lang', size: 'F1-size', name: 'F1-name', home: 'F1-home' };

export function Welcome() {
  const { store, router, platform, api } = useServices();
  const t = useT();
  const a = useA();
  const step = firstRunStepOf(router.route.value) ?? 'lang';
  const s = store.settings.value;
  const [name, setName] = useState(s.name);
  const [wantHere, setWantHere] = useState(false);
  const pos = firstRunPosition(step);
  const lang = s.lang;

  const finish = (toast = false) => {
    store.updateSettings({ onboarded: true });
    router.reset('/');
    if (toast) showToast('home-set', t('toast_home_set'));
  };
  const next = () => {
    const n = firstRunNext(step);
    if (n) router.navigate(paths.firstRun(n));
  };

  // 用我现在的位置: explainer first unless permission is already granted (F2), then reverse geocode.
  const useHere = async () => {
    if ((await platform.location.permission().catch(() => 'prompt')) === 'granted') {
      if ((await locate(platform, api)) === 'ok') setWantHere(true);
      return;
    }
    setWantHere(true);
    router.openSheet('loc-explain');
  };
  useEffect(() => {
    const h = here.value;
    if (wantHere && h && !router.sheet.value) {
      // QA-73: keep the full address + postal (the card shows them to confirm); the estate name names the Home.
      pendingHome.value = {
        name: h.estate ?? h.label ?? t('where_now'),
        lat: h.lat,
        lng: h.lng,
        ...(h.address ? { address: h.address } : {}),
        ...(h.postal ? { postal: h.postal } : {}),
        ...(h.estate ? { estate: h.estate } : {}),
        fromHere: true,
        ...(h.sample ? { noBlockAsk: true } : {}),
      };
      setWantHere(false);
    }
  }, [wantHere, here.value, router.sheet.value]);

  const i = TEXT_SIZES.indexOf(s.textSize);
  const sizeName = a(SIZE_KEY[s.textSize]);
  const setSize = (d: -1 | 1) => {
    const z = TEXT_SIZES[i + d];
    if (!z) return;
    store.updateSettings({ textSize: z });
    announce(a(SIZE_KEY[z]).replace(' ', lang === 'zh' ? '，' : ', '));
  };
  const atMax = i >= TEXT_SIZES.length - 1;
  const atMin = i <= 0;

  return (
    <div class="a-frame" data-screen={FRAME[step]}>
      <header class="topbar a-frbar">
        <p class="a-step" data-testid="fr-step">
          <span class="sr">{a('step', { n: pos.n })}</span>
          <span class="not-big" aria-hidden="true">
            {a('step', { n: pos.n })}
          </span>
          <span class="only-big" aria-hidden="true">
            {a('step_s', { n: pos.n })}
          </span>
        </p>
        <span class="r">
          <button type="button" class="bt quiet inline" data-testid="fr-skip" aria-label={a('skip_sr')} onClick={() => finish()}>
            {a('skip')}
          </button>
        </span>
      </header>
      <main class="scroll a-fr">
        {step === 'lang' && (
          <>
            <h1 class="a-title">
              <span lang="zh-CN">你好！</span>
              <br />
              <span lang="en">Hello!</span>
            </h1>
            <div class="a-langs" role="radiogroup" aria-label="语言 / Language">
              {(['zh', 'en'] as const).map((l) => (
                <button
                  type="button"
                  role="radio"
                  class="a-choice"
                  lang={l === 'zh' ? 'zh-CN' : 'en'}
                  aria-checked={lang === l}
                  data-testid={`fr-lang-${l}`}
                  onClick={() => store.updateSettings({ lang: l })}
                >
                  {l === 'zh' ? '中文' : 'English'}
                  {lang === l && <Icon name="check" />}
                </button>
              ))}
            </div>
          </>
        )}
        {step === 'size' && (
          <>
            <h1 class="a-title kp">{a('size_t')}</h1>
            <div class="a-preview" data-testid="fr-preview">
              <p class="a-greet kp">{a('prev_greet')}</p>
              <p>{a('prev_body')}</p>
            </div>
            <div class="a-two">
              <button
                type="button"
                class="bt sec"
                data-testid="fr-bigger"
                aria-disabled={atMax ? 'true' : undefined}
                aria-label={a('bigger_sr', { s: sizeName })}
                onClick={() => setSize(1)}
              >
                {a('bigger')}
              </button>
              <button
                type="button"
                class="bt sec"
                data-testid="fr-smaller"
                aria-disabled={atMin ? 'true' : undefined}
                aria-label={a('smaller_sr', { s: sizeName })}
                onClick={() => setSize(-1)}
              >
                {a('smaller')}
              </button>
            </div>
            <p class="a-sect" data-testid="fr-size-now">
              {a('now', { s: '' })}
              <span class="nb">{sizeName}</span>
            </p>
            {(atMax || atMin) && <p class="cap">{a(atMax ? 'max_cap' : 'min_cap')}</p>}
            {s.textSize === 'small' && (
              <p class="cap" data-testid="size-85-note">
                {a('s85_note')}
              </p>
            )}
          </>
        )}
        {step === 'name' && (
          <>
            <h1 class="a-title">{t('fr_name_t')}</h1>
            <p class="a-sub">{a('name_b')}</p>
            <label class="a-sect" for="fr-name">
              {t('name_label')}
            </label>
            <div class="a-field">
              <input id="fr-name" data-testid="fr-name" maxLength={20} placeholder={t('name_ph')} value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
            </div>
          </>
        )}
        {step === 'home' && (
          <>
            <h1 class="a-title">{a('home_t')}</h1>
            <p class="a-sub">{a('home_b')}</p>
            {pendingHome.value ? (
              <HomeConfirm onDone={() => finish(true)} />
            ) : (
              <>
                <button type="button" class="lrow" data-testid="fr-home-search" onClick={() => router.navigate(paths.search({ mode: 'home' }))}>
                  <span class="disc" aria-hidden="true">
                    <Icon name="mic" />
                  </span>
                  <span class="nm">
                    <span class="n">{a('home_say')}</span>
                  </span>
                  <Icon name="chev" cls="chev" />
                </button>
                <button type="button" class="lrow" data-testid="fr-home-here" onClick={useHere}>
                  <span class="disc jade" aria-hidden="true">
                    <Icon name="loc" />
                  </span>
                  <span class="nm">
                    <span class="n">{t('use_here')}</span>
                  </span>
                  <Icon name="chev" cls="chev" />
                </button>
                <button type="button" class="bt quiet" data-testid="fr-home-later" onClick={() => finish()}>
                  {a('home_later')}
                </button>
              </>
            )}
          </>
        )}
      </main>
      {step !== 'home' && (
        <div class="dock stack">
          <button
            type="button"
            class="bt primary hero"
            data-testid="fr-next"
            onClick={() => {
              if (step === 'name') store.updateSettings({ name: name.trim().slice(0, 20) });
              next();
            }}
          >
            {a('next')}
          </button>
          {step === 'name' && (
            <button type="button" class="bt quiet" data-testid="fr-no-thanks" onClick={() => (store.updateSettings({ name: '' }), next())}>
              {t('no_thanks')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
