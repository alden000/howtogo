/**
 * 2.0 fix round (Creative review M-9, STYLE-GUIDE v2.0 §1.2 rules 2–3): shared typesetting for every screen.
 *   rule 2 — a number and its unit never split across lines: "4 站" / "6 个地方" / "4 min" / "3 stops".
 *            In strings the space becomes U+00A0 (no break either side); with nodes, `fillParts` (ui/timeline)
 *            wraps the node and its unit in `.nb`.
 *   rule 3 — a thin space (U+2009) where Chinese meets a Latin word: "到 Raffles Place", "在 Newton".
 * Every `{param}` translator (v2t, rt, tf, home20/other20/m5 fill) runs its result through `typeset`.
 */

const HAN = '\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff';
/** zh units and measure words that follow a number. */
const ZH_UNIT = '(?:分钟|小时|秒|站|个|米|公里|号|岁|天|次|步|班|位|条|元|%)';
/** en units that follow a number (whole words). */
const EN_UNIT = '(?:mins?|minutes?|hours?|hrs?|h|secs?|seconds?|stops?|stations?|places?|m|km|steps?|times?|people|%)';

const NUM_ZH = new RegExp(`(\\d) (?=${ZH_UNIT})`, 'g');
const NUM_EN = new RegExp(`(\\d) (?=${EN_UNIT}(?![A-Za-z]))`, 'g');
const HAN_LATIN = new RegExp(`([${HAN}])(?=[A-Za-z])`, 'g');
const LATIN_HAN = new RegExp(`([A-Za-z])(?=[${HAN}])`, 'g');

export const NBSP = ' ';
export const THIN = ' ';

/** Apply rules 2 and 3 to a finished UI string. Idempotent. */
export function typeset(s: string): string {
  return s.replace(NUM_ZH, `$1${NBSP}`).replace(NUM_EN, `$1${NBSP}`).replace(HAN_LATIN, `$1${THIN}`).replace(LATIN_HAN, `$1${THIN}`);
}

/** Fill `{name}` placeholders, then typeset. */
export function fillText(template: string, params: Record<string, string | number> = {}): string {
  return typeset(template.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)));
}

/** A unit that starts a literal right after a number node: " 站", " 分钟", " stops", " min" (with its space). */
export const UNIT_AFTER = new RegExp(`^[ \\u00a0](?:${ZH_UNIT}|${EN_UNIT}(?![A-Za-z]))`);

/** Thin space needed between two adjacent text runs `a` + `b` (rule 3)? */
export function needsThin(a: string, b: string): boolean {
  const x = a.slice(-1);
  const y = b.slice(0, 1);
  return (new RegExp(`[${HAN}]`).test(x) && /[A-Za-z]/.test(y)) || (/[A-Za-z]/.test(x) && new RegExp(`[${HAN}]`).test(y));
}
