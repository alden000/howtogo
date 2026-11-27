/**
 * 1.3 "Chinese & typo search", fuzzy layer (pure, Worker-only). Runs only when a query has NO exact alias
 * hit (and the Worker found too few OneMap hits); its answers are "Did you mean …?" suggestions, never a
 * route by themselves (Director ruling 2026-11-24).
 *
 * Chinese: typed characters → toneless pinyin (generated table, all readings of polyphones) → compared,
 * position by position, with the alias keys of the same length:
 *   tier 1  same sound   (宏茂乔 → 宏茂桥: qiao = qiao)
 *   tier 2  only when tier 1 found nothing: Singapore-Mandarin near sounds (zh/z ch/c sh/s an/ang en/eng
 *           in/ing n/l f/h: 生林大厦 → 森林大厦) and handwriting look-alikes (鸟节路 → 乌节路).
 * English / pinyin typed in Latin letters: Damerau-Levenshtein (optimal string alignment) ≤ 1 for keys of
 * ≤ 6 letters, ≤ 2 for longer, against the Latin alias keys and the English place names; a query that IS a
 * known name (distance 0) is never rewritten. Mixed (去 KK 医园): Latin words and Chinese characters are
 * units; each unit is matched by its own rule.
 */
import { aliasKeys, compact, expandAliases, normaliseAliasKey, ZH_PREFIX, ZH_SUFFIX, type AliasDisplay, type AliasSource, type Indexed } from './alias';
import { STATIONS } from './data/stations';
import { ZH_PLACES } from './alias-zh';
import { LOOKALIKE_RESEARCH, PINYIN_GROUPS } from './pinyin-table';

export type FuzzyKind = 'same_sound' | 'near_sound' | 'lookalike' | 'spelling';

export interface FuzzySuggestion {
  /** The alias key (normalised) the query was taken for, e.g. "宏茂桥". */
  key: string;
  /** OneMap terms of that place (search these, tag the hits `via: "fuzzy"`). */
  terms: string[];
  /** Display names for "你是不是要找 X？/ Did you mean X?". */
  display: AliasDisplay;
  /** Lower is closer (sum of per-unit costs). */
  score: number;
  kind: FuzzyKind;
}

/** Most suggestions returned. */
export const MAX_SUGGESTIONS = 3;

// ---------------- pinyin ----------------
let readings: Map<string, string[]> | null = null;
function table(): Map<string, string[]> {
  if (readings) return readings;
  readings = new Map();
  for (const group of PINYIN_GROUPS.split(' ')) {
    const m = /^[a-z]+/.exec(group);
    if (!m) continue;
    for (const ch of Array.from(group.slice(m[0].length))) {
      const r = readings.get(ch);
      if (r) r.push(m[0]);
      else readings.set(ch, [m[0]]);
    }
  }
  return readings;
}

/** All toneless readings of one character (ü = v); [] when unknown. */
export function charPinyin(ch: string): readonly string[] {
  return table().get(ch) ?? [];
}

/** Toneless pinyin of a string, first reading per character, Latin runs kept: "宏茂桥" → "hong mao qiao". */
export function toPinyin(s: string): string {
  return Array.from(s)
    .map((ch) => (/\p{Script=Han}/u.test(ch) ? (charPinyin(ch)[0] ?? ch) : ch))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Singapore-Mandarin near-sound folding of one syllable: zh→z ch→c sh→s, n→l, f→h, -ang→-an -eng→-en -ing→-in. */
export function foldSyllable(s: string): string {
  let x = s.replace(/^([zcs])h/, '$1').replace(/([aei])ng$/, '$1n');
  if (x.startsWith('n')) x = `l${x.slice(1)}`;
  // f ↔ hu (fa/hua, fei/hui, fang/huang, fen/feng/hun).
  else if (x.startsWith('f')) x = `hu${x.slice(1)}`.replace(/^huu/, 'hu').replace(/^huei$/, 'hui').replace(/^huen$/, 'hun');
  return x;
}

/** Folded forms of a syllable: its fold, plus feng ↔ hong (the Hokkien-speaker merger: 凤山寺 "hong san"). */
export function nearForms(s: string): string[] {
  const f = foldSyllable(s);
  return s === 'feng' || s === 'hong' ? [f, 'hong'] : [f];
}

// ---------------- look-alikes ----------------
/** Curated handwriting look-alike pairs (shape, not sound), concatenated two by two. */
const LOOKALIKE_CURATED =
  '己已已巳己巳未末土士日曰人入入八大太太犬大犬天夫王玉玉主王主木本木禾禾未千干干于千于午牛今令乌鸟兀元刀力刀刃' +
  '贝见戍戌戌戊侯候买卖拔拨茂戊宏宠港巷岗冈滨宾淡谈尼泥洛络勿匆兰岚田由由甲甲申申电白自自目目且日白问间间闻门们' +
  '广厂万方方放风凤鸟岛乌岛马鸟东车东乐公分心必桥侨桥娇园圆宫官官管林材材村湾弯滩摊滩难汀江江红洪浩清情晴睛请清' +
  '坡波坡玻埠阜埠埔厝措措错芽牙笼龙笼宠窑窖窑窗巴吧巴把巴色峇岑勿忽洛各兀几义叉叉又顺须兰半里理里黑礼札礼扎岗刚' +
  '刚钢盛威榜膀鹅娥蔡祭蔡察厦夏裕浴裕俗廊廓廊郎文丈丈大礼社社杜杜村宜宣宜官旺汪旺枉泰秦泰奏淡谈淘掏淘陶樟漳立位' +
  '达这笃竺加如加架芭笆牛午水永永泳山出川州州洲金全全令石右石古古吉吉告武式知和班斑福富福副宝室城域城诚路络道遁' +
  '街衔场汤场扬扬杨院完院阮医区区匹综棕诊珍疗疔民氏氏氐众从俱具寺守寺等庙厨庄压堂常常尝观现观视新亲坊访坊纺中申' +
  '中巾央夹土上上止止正北比比此西四西酉湖胡湖潮海梅海悔花化花华景京楼搂站占线钱地他地池铁失士土转传转砖换唤换焕' +
  '后启甘某格各冷今冷泠那哪丹舟丹月戎戒戎戍宁宇宁守亚业逸免免兔直真落洛惹若若苦刹杀实宝实买龙尤七匕七十九丸九力' +
  '百白雅稚慕幕墓暮荷何菜采茶荼米来园围英央岭领岭玲峰锋峰蜂峡侠泉原原源河何沙抄沙砂基甚蓝篮蓝监芳方芳劳劳荣荣营' +
  '华毕锦绵绵棉秀季季李丰韦凯岂悦说说兑碧璧坪评滑猾森淼巿市市币贞员员页莱菜纽钮';

let lookalikes: Set<string> | null = null;
function lookalikeSet(): Set<string> {
  if (lookalikes) return lookalikes;
  lookalikes = new Set();
  for (const src of [LOOKALIKE_CURATED, LOOKALIKE_RESEARCH]) {
    const cs = Array.from(src);
    for (let i = 0; i + 1 < cs.length; i += 2) {
      lookalikes.add(cs[i]! + cs[i + 1]!);
      lookalikes.add(cs[i + 1]! + cs[i]!);
    }
  }
  return lookalikes;
}

/** True when two characters are a known handwriting look-alike pair. */
export function isLookalike(a: string, b: string): boolean {
  return a !== b && lookalikeSet().has(a + b);
}

/** Number of curated + research look-alike pairs (tests). */
export function lookalikePairCount(): number {
  return lookalikeSet().size / 2;
}

// ---------------- edit distance ----------------
/** Damerau-Levenshtein distance (optimal string alignment: adjacent transpositions count 1). */
export function damerauLevenshtein(a: string, b: string, max = Infinity): number {
  const x = Array.from(a);
  const y = Array.from(b);
  if (Math.abs(x.length - y.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[y.length]!;
}

/** Allowed English edits for a key of this many letters: ≤ 1 up to 6, ≤ 2 longer (none under 4). */
export const allowedEdits = (len: number) => (len < 4 ? 0 : len <= 6 ? 1 : 2);

// ---------------- candidates ----------------
const HAN = /\p{Script=Han}/u;
type Unit = { han: string } | { word: string };
function units(key: string): Unit[] {
  const out: Unit[] = [];
  for (const tok of key.split(' ')) {
    let word = '';
    for (const ch of Array.from(tok)) {
      if (HAN.test(ch)) {
        if (word) out.push({ word }), (word = '');
        out.push({ han: ch });
      } else word += ch;
    }
    if (word) out.push({ word });
  }
  return out;
}

interface ZhCandidate {
  key: string;
  units: Unit[];
  /** Per Han unit: the readings to compare against (DB context reading, else every table reading). */
  sounds: (readonly string[] | null)[];
  entry: Indexed;
}
interface EnCandidate {
  key: string;
  compact: string;
  entry: Indexed;
}

let zhCands: ZhCandidate[] | null = null;
let enCands: EnCandidate[] | null = null;
/** Compact English names that ARE places: a query equal to one is never rewritten. */
let knownNames: Set<string> | null = null;

const STATION_SUFFIX = / (mrt|lrt) station$/;

function build(): void {
  zhCands = [];
  enCands = [];
  knownNames = new Set();
  const seenEn = new Set<string>();
  const addEn = (name: string, entry: Indexed) => {
    const key = normaliseAliasKey(name);
    const c = compact(key);
    knownNames!.add(c);
    if (c.length < 4 || seenEn.has(c)) return;
    seenEn.add(c);
    enCands!.push({ key, compact: c, entry });
  };
  for (const k of aliasKeys()) {
    const us = units(k.key);
    if (us.some((u) => 'han' in u)) {
      const py = k.pinyin?.split(' ');
      const hanCount = us.filter((u) => 'han' in u).length;
      let h = 0;
      const sounds = us.map((u) => ('han' in u ? (py && py.length === hanCount ? [py[h++]!] : charPinyin(u.han)) : null));
      zhCands.push({ key: k.key, units: us, sounds, entry: k.entry });
    } else addEn(k.key, k.entry);
    // English names of the places (station "Tampines", DB "Ang Mo Kio Polyclinic") are typo targets too.
    for (const t of [k.entry.terms[0], k.entry.display?.en]) {
      if (!t || /^\d+$/.test(t)) continue;
      addEn(t, k.entry);
      const short = normaliseAliasKey(t).replace(STATION_SUFFIX, '');
      if (short !== normaliseAliasKey(t)) addEn(short, k.entry);
    }
  }
  for (const st of STATIONS) knownNames.add(compact(normaliseAliasKey(st.en)));
  for (const [, , term, en] of ZH_PLACES) (knownNames.add(compact(normaliseAliasKey(term))), knownNames.add(compact(normaliseAliasKey(en))));
}

/** Per-unit match cost: 0 equal, 1 same sound / one-letter slip, 2 near sound or look-alike; null = no match. */
function hanCost(typed: string, cand: string, sounds: readonly string[]): { cost: number; kind: FuzzyKind } | null {
  if (typed === cand) return { cost: 0, kind: 'same_sound' };
  const tr = charPinyin(typed);
  if (tr.some((r) => sounds.includes(r))) return { cost: 1, kind: 'same_sound' };
  if (isLookalike(typed, cand)) return { cost: 2, kind: 'lookalike' };
  const folded = new Set(sounds.flatMap(nearForms));
  if (tr.some((r) => nearForms(r).some((f) => folded.has(f)))) return { cost: 2, kind: 'near_sound' };
  return null;
}

const KIND_RANK: Record<FuzzyKind, number> = { spelling: 0, same_sound: 0, near_sound: 1, lookalike: 1 };
const SOURCE_RANK: Record<AliasSource, number> = { curated: 0, station: 1, dialect: 2, zhdb: 3 };
type Cand = FuzzySuggestion & { src: AliasSource };

function zhMatches(q: Unit[]): Cand[] {
  const hanTotal = q.filter((u) => 'han' in u).length;
  if (hanTotal < 2 && q.length < 2) return [];
  const out: Cand[] = [];
  // A Chinese name typed short (章宜 for 樟宜…) may match the START of a longer key (樟宜机场), one point worse.
  const prefixOk = hanTotal >= 2 && hanTotal === q.length;
  for (const c of zhCands!) {
    if (c.units.length !== q.length && !(prefixOk && c.units.length > q.length)) continue;
    let score = c.units.length > q.length ? 1 : 0;
    let changed = 0;
    let kind: FuzzyKind = 'same_sound';
    let ok = true;
    for (let i = 0; i < q.length && ok; i++) {
      const a = q[i]!;
      const b = c.units[i]!;
      if ('han' in a && 'han' in b) {
        const r = hanCost(a.han, b.han, c.sounds[i]!);
        if (!r) ok = false;
        else if (r.cost) {
          score += r.cost;
          changed++;
          if (KIND_RANK[r.kind] > KIND_RANK[kind]) kind = r.kind;
        }
      } else if ('word' in a && 'word' in b) {
        if (a.word === b.word) continue;
        const d = damerauLevenshtein(a.word, b.word, 1);
        if (d > allowedEdits(b.word.length)) ok = false;
        else (score += 1), changed++;
      } else ok = false;
    }
    // At most half the units may differ (at least one stays exact), and something must differ.
    if (!ok || changed === 0 || changed > Math.max(1, Math.floor(q.length / 2))) continue;
    out.push({ key: c.key, terms: c.entry.terms, display: displayOf(c.key, c.entry), score, kind, src: c.entry.source });
  }
  // Near sounds and look-alikes only when no same-sound (exact pinyin) candidate exists.
  const tier1 = out.filter((s) => KIND_RANK[s.kind] === 0);
  return tier1.length ? tier1 : out;
}

function enMatches(qc: string): Cand[] {
  if (qc.length < 4 || knownNames!.has(qc)) return [];
  const out: Cand[] = [];
  for (const c of enCands!) {
    const max = allowedEdits(c.compact.length);
    if (!max) continue;
    const d = damerauLevenshtein(qc, c.compact, max);
    if (d >= 1 && d <= max) out.push({ key: c.key, terms: c.entry.terms, display: displayOf(c.key, c.entry), score: d, kind: 'spelling', src: c.entry.source });
  }
  return out;
}

function displayOf(key: string, e: Indexed): AliasDisplay {
  if (e.display) return e.display;
  const zh = HAN.test(key) ? key : undefined;
  return zh ? { zh, en: e.terms[0]! } : { en: e.terms[0]! };
}

/**
 * "Did you mean" candidates for a query with no exact alias hit, best first, one per place (≤ 3).
 * [] when the query is an exact alias (exact wins), a known English place name, or nothing is close.
 */
export function fuzzySuggest(query: string, max = MAX_SUGGESTIONS): FuzzySuggestion[] {
  if (expandAliases(query).match !== 'none') return [];
  if (!zhCands) build();
  let key = normaliseAliasKey(query);
  key = key.replace(ZH_PREFIX, '').trim().replace(ZH_SUFFIX, '').trim();
  if (!key) return [];
  const us = units(key);
  const found = us.some((u) => 'han' in u) ? zhMatches(us) : enMatches(compact(key));
  const ranked = found
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.score - b.s.score || SOURCE_RANK[a.s.src] - SOURCE_RANK[b.s.src] || a.i - b.i)
    .map((x) => x.s);
  const out: FuzzySuggestion[] = [];
  const places = new Set<string>();
  for (const s of ranked) {
    const place = s.terms[0]!.toLowerCase();
    if (places.has(place)) continue;
    places.add(place);
    const { src: _src, ...plain } = s;
    out.push(plain);
    if (out.length >= max) break;
  }
  return out;
}
