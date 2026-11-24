/**
 * 1.2.2 (owner bug, S3): is an LTA TrainServiceAlerts message about the MRT/LRT network?
 * LTA sometimes publishes bus-only notices ("Bus services 170 and 170X have been diverted…") on the
 * train-alerts feed with Status 1; those must never raise the "LTA: train service news" note.
 * Pure and dependency-free so the Worker (normaliseTrainAlerts) and the web banner share one rule.
 */

/** Rail line prefixes of station codes (MRT + LRT incl. lines under construction). Kept ⊇ lines.ts ALL_LINE_CODES (test). */
export const RAIL_CODE_PREFIXES = ['NS', 'EW', 'CG', 'NE', 'CC', 'CE', 'DT', 'TE', 'BP', 'SE', 'SW', 'PE', 'PW', 'STC', 'PTC', 'JS', 'JE', 'JW', 'CR', 'CP'] as const;

const CODE = new RegExp(`\\b(?:${RAIL_CODE_PREFIXES.join('|')})\\d{1,2}\\b`);
/** A rail line referred to by code alone ("NSL", "CCL", "BPLRT", "NS line"). */
const LINE_CODE = /\b(?:NSL|EWL|CCL|DTL|NEL|TEL|CRL|JRL|BPLRT|SKLRT|PGLRT|(?:NS|EW|CC|DT|NE|TE|BP)\s+line)\b/i;
const WORDS =
  /\b(?:MRT|LRT|trains?|(?:North[\s-]*South|East[\s-]*West|Circle|Downtown|North[\s-]*East|Thomson[\s-]*East\s*Coast|Cross\s+Island|Jurong\s+Region)\s+Line)\b/i;
const ZH = /地铁|轻轨|列车|火车|地鐵|輕軌|列車/;

/** True when the text mentions the MRT/LRT (a station code, a line code or name, or the words MRT/LRT/train). */
export function isRailText(text: string | null | undefined): boolean {
  const s = (text ?? '').trim();
  if (!s) return false;
  return CODE.test(s) || LINE_CODE.test(s) || WORDS.test(s) || ZH.test(s);
}

/** The messages worth a train banner: non-empty and rail-relevant. */
export function railMessages<T extends { text: string }>(messages: readonly T[] | null | undefined): T[] {
  return (messages ?? []).filter((m) => isRailText(m.text));
}
