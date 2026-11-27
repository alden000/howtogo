/**
 * 2.0 answer card (STYLE-GUIDE v2.0 §3.5, `.answer`): one voice-search result, very large ("是这里吗？", H2-voice).
 * surface, r-xl, e-1: place disc (hidden at big-text) → plate--answer → one quiet hint line only when the plate
 * has no code boxes. Below: 对，去这里 (hero 80, check icon) → 不是，看下一个 (56) → "还有 N 个差不多的地方" (tappable when
 * `onMore`, else plain text). The screen owns the "是这里吗？" title (pass its id as `labelledBy`) and the state machine.
 */
import type { UiLang } from '../state/store';
import { v2t } from '../i18n/v20ui';
import { Icon, type IconName } from './icons';
import { hasCodes, PlacePlate, type PlaceView } from './plate';
import { Disc, type DiscTone } from './row';

export interface AnswerCardProps {
  lang: UiLang;
  place: PlaceView & { road?: string };
  icon?: IconName;
  tone?: DiscTone;
  /** id of the screen's "是这里吗？" heading. */
  labelledBy?: string;
  /** false = plate without code boxes + the quiet hint line "在 {area}，邮区 {postal}" (or road) instead. Default true. */
  codes?: boolean;
  onYes?: () => void;
  onNo?: () => void;
  /** Places left after this one (count line shown when ≥ 1). */
  more?: number;
  onMore?: () => void;
}

/** "在 {area}，邮区 {postal}" when the plate shows no code boxes (falls back to the road; nothing without a postal code). */
export function answerHint(lang: UiLang, p: AnswerCardProps['place'], codes = true): string | undefined {
  if ((codes && hasCodes(p)) || !p.postal) return undefined;
  if (p.area) return v2t(lang, 'ans_hint', { area: p.area, postal: p.postal });
  if (p.road) return v2t(lang, 'ans_hint_road', { road: p.road, postal: p.postal });
  return undefined;
}

export function AnswerCard(p: AnswerCardProps) {
  const hint = answerHint(p.lang, p.place, p.codes !== false);
  const more = p.more ?? 0;
  return (
    <>
      <div class="answer" role="group" aria-labelledby={p.labelledBy} data-testid="answer">
        <Disc icon={p.icon ?? 'pin'} tone={p.tone ?? 'jade'} big />
        <PlacePlate lang={p.lang} variant="answer" {...p.place} codes={p.codes} />
        {hint && <p class="cap">{hint}</p>}
      </div>
      {p.onYes && (
        <button type="button" class="bt primary hero" data-testid="answer-yes" onClick={p.onYes}>
          <Icon name="check" />
          {v2t(p.lang, 'yes_go')}
        </button>
      )}
      {p.onNo && (
        <button type="button" class="bt sec" data-testid="answer-no" onClick={p.onNo}>
          {v2t(p.lang, 'no_next')}
        </button>
      )}
      {more > 0 &&
        (p.onMore ? (
          <button type="button" class="bt quiet count" data-testid="answer-more" onClick={p.onMore}>
            {v2t(p.lang, 'ans_more', { n: more })}
          </button>
        ) : (
          <p class="count" data-testid="answer-more">
            {v2t(p.lang, 'ans_more', { n: more })}
          </p>
        ))}
    </>
  );
}
