/**
 * 2.0.6: by voice, the "Found by “…”" quiet line only repeats the 你要找 banner when the search's guess is what they
 * asked for (the server's clean `heard`) or the first voice query, so it is hidden then. Typed searches keep it.
 */
const loose = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s.,'’"“”()\-]+/g, '');

export function voiceGuessRepeats(v: { guess?: string | undefined; asked?: string | undefined; query?: string | undefined }): boolean {
  const g = v.guess ? loose(v.guess) : '';
  if (!g) return false;
  return [v.asked, v.query].some((t) => !!t && loose(t) === g);
}
