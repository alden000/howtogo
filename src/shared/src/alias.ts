/**
 * 1.1 smart search, layer 1 (pure): normalise a typed or spoken query and expand it through the curated
 * alias table (alias-data.ts) plus the official Chinese MRT/LRT station names (data/stations.ts) into
 * OneMap search terms. No I/O; used by the Worker before it calls OneMap.
 */
import { ALIASES, ABBREVIATIONS, type AliasEntry } from './alias-data';
import { DIALECT_ALIASES } from './alias-dialect';
import { STATIONS } from './data/stations';
import { ZH_PLACES } from './alias-zh';
import { T2S_PAIRS } from './pinyin-table';

export { ALIASES, ABBREVIATIONS, DIALECT_ALIASES };
export type { AliasEntry, AliasKind } from './alias-data';

/** Most OneMap terms one query may expand to. */
export const MAX_ALIAS_TERMS = 5;

/** Traditional → simplified for the characters that appear in our keys (input may be either). */
const T2S: Record<string, string> = {
  觀: '观', 廟: '庙', 醫: '医', 機: '机', 場: '场', 車: '车', 濱: '滨', 灣: '湾', 烏: '乌', 節: '节',
  陳: '陈', 篤: '笃', 馬: '马', 東: '东', 國: '国', 華: '华', 龍: '龙', 門: '门', 寶: '宝', 鳥: '鸟',
  園: '园', 圖: '图', 書: '书', 館: '馆', 長: '长', 開: '开', 嶺: '岭', 葉: '叶', 蘭: '兰', 雙: '双',
  臺: '台', 島: '岛', 億: '亿', 豐: '丰', 達: '达', 綜: '综', 合: '合', 診: '诊', 療: '疗', 實: '实',
  後: '后', 盛: '盛', 榜: '榜', 鵝: '鹅', 樂: '乐', 廣: '广', 興: '兴', 礼: '礼', 禮: '礼', 蔡: '蔡',
  厝: '厝', 碼: '码', 頭: '头', 駁: '驳', 魚: '鱼', 獅: '狮', 環: '环', 球: '球', 影: '影', 動: '动',
  物: '物', 間: '间', 飛: '飞', 禽: '禽', 摩: '摩', 輪: '轮', 藝: '艺', 術: '术', 美: '美',
  體: '体', 育: '育', 麥: '麦', 芝: '芝', 罗: '罗', 羅: '罗', 員: '员', 協: '协', 會: '会', 總: '总',
  積: '积', 金: '金', 屋: '屋', 發: '发', 展: '展', 局: '局', 關: '关', 卡: '卡', 職: '职', 價: '价',
  超: '超', 學: '学', 選: '选', 鄉: '乡', 寺: '寺', 傳: '传', 染: '染', 癌: '癌', 臟: '脏', 腦: '脑',
  經: '经', 牙: '牙', 科: '科', 齒: '齿', 衛: '卫', 歷: '历', 區: '区', 為: '为', 廊: '廊', 裕: '裕',
  兀: '兀', 淡: '淡', 尼: '尼', 洛: '洛', 義: '义', 順: '顺', 戰: '战', 紀: '纪', 剎: '刹', 巴: '巴',
  爾: '尔', 號: '号', 搭: '搭', 客: '客', 廈: '厦', 第: '第', 聖: '圣', 淘: '淘', 勝: '胜', 世: '世',
  界: '界', 錫: '锡', 參: '参', 鄭: '郑', 鄰: '邻', 張: '张', 黃: '黄', 廷: '廷', 邱: '邱', 拔: '拔',
  軍: '军', 頓: '顿', 維: '维', 納: '纳', 岡: '冈', 崗: '岗', 灘: '滩', 紐: '纽', 雲: '云', 線: '线',
  鐵: '铁', 站: '站', 轉: '转', 換: '换', 這: '这', 帶: '带', 讓: '让', 歐: '欧', 莊: '庄',
};

// 1.3: plus every traditional → simplified pair seen in the zh place DB (its zh_trad column).
for (let i = 0; i + 1 < T2S_PAIRS.length; i += 2) T2S[T2S_PAIRS[i]!] ??= T2S_PAIRS[i + 1]!;

/** QA-70: a polytechnic's name in front of "poly" ("ngee ann poly", "sp" is a curated key). */
const POLYTECHNIC_HEAD = /\b(ngee ann|temasek|singapore|republic|nanyang) poly\b/g;

/** Speech/typing fillers around a place name ("我要去宏茂桥站" → "宏茂桥"). */
export const ZH_PREFIX = /^(?:请|請)?(?:带我去|帶我去|我要去|我想去|我去|去|到|往)/;
export const ZH_SUFFIX = /(?:地铁站|地鐵站|巴士转换站|巴士轉換站|转换站|轉換站|车站|車站|站)$/;

/**
 * Normalised key: NFKC (full-width → half-width), lower case, traditional → simplified (basic), dots,
 * apostrophes and punctuation → space, collapsed spaces, and runs of single letters joined ("K K H",
 * "k.k.h." → "kkh") — speech-to-text spells abbreviations out letter by letter.
 */
export function normaliseAliasKey(input: string): string {
  let s = input.normalize('NFKC').toLowerCase();
  s = Array.from(s, (ch) => T2S[ch] ?? ch).join('');
  s = s.replace(/[’'`]/g, '').replace(/[.,;:!?/\\()[\]{}"“”‘、，。！？：；（）\-_&+]+/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  // Join runs of 2+ single Latin letters: "k k h" → "kkh"; "k k 医院" → "kk 医院".
  s = s.replace(/\b(?:[a-z] )+[a-z]\b/g, (m) => m.replace(/ /g, ''));
  return s;
}

/** The lookup form: spaces removed, so "kk 医院", "kk医院" and "niu che shui"/"niucheshui" meet. */
export const compact = (s: string) => s.replace(/\s+/g, '');

const railLabel = (lines: readonly string[]) => (lines.every((l) => /^(BP|SE|SW|PE|PW)$/.test(l)) ? 'LRT' : 'MRT');

/** Where an index key came from, in priority order (an earlier source keeps its key). 1.3: + the zh place DB. */
export type AliasSource = 'curated' | 'station' | 'dialect' | 'zhdb';

export interface Indexed {
  terms: string[];
  source: AliasSource;
  /** 1.1 UI (6g.2 a): display names when the entry names exactly one place. */
  display?: AliasDisplay;
  /** 1.2.1: an area name (several places) → the UI shows the hits as a "Did you mean:" list. */
  area?: true;
  /** 1.2.1: the first term is the place meant, the others are fallbacks (e.g. its nearest MRT). */
  lead?: true;
}

/** Display names of a one-place alias ({zh} falls back to {en} in the UI when missing). */
export interface AliasDisplay {
  zh?: string;
  en: string;
}

const HAN_ONLY = /^\p{Script=Han}+$/u;
/** zh display name: the entry's `zh`, else its longest all-Chinese key (the full name in our curated keys). */
function zhName(e: AliasEntry): string | undefined {
  if (e.zh) return e.zh;
  let best: string | undefined;
  for (const k of e.keys) if (HAN_ONLY.test(k) && (!best || k.length > best.length)) best = k;
  return best;
}

let index: Map<string, Indexed> | null = null;

/** 1.3: every key that won its slot, in its normalised (spaced) form, for the fuzzy layer. */
export interface IndexedKey {
  key: string;
  entry: Indexed;
  /** Toneless syllables of an all-Chinese key when the research DB gives them (context readings). */
  pinyin?: string;
}
let keyList: IndexedKey[] = [];

/** 1.3: zh place-DB rows compiled into the index (a row counts when at least one of its keys won). */
let zhCompiled = 0;

/** Community clubs: elders use either suffix (research note), so each accepts the other. */
const CC_SUFFIX: [RegExp, string][] = [
  [/民众俱乐部$/, '民众联络所'],
  [/民众联络所$/, '民众俱乐部'],
];

function indexed(e: AliasEntry, source: 'curated' | 'dialect'): Indexed {
  const terms = e.terms.slice(0, MAX_ALIAS_TERMS);
  const zh = zhName(e);
  const display = terms.length === 1 && !e.many ? { en: e.en ?? terms[0]!, ...(zh ? { zh } : {}) } : undefined;
  const area = !!e.area && terms.length > 1;
  // Dialect names that mean one place list it first, then a fallback such as its nearest MRT station.
  const lead = source === 'dialect' && !area && terms.length > 1;
  return { terms, source, ...(display ? { display } : {}), ...(area ? { area: true as const } : {}), ...(lead ? { lead: true as const } : {}) };
}

function buildIndex(): Map<string, Indexed> {
  const m = new Map<string, Indexed>();
  const spaced = new Map<string, { key: string; pinyin?: string }>();
  for (const e of ALIASES) {
    const v = indexed(e, 'curated');
    for (const key of e.keys) {
      const n = normaliseAliasKey(key);
      m.set(compact(n), v);
      spaced.set(compact(n), { key: n });
    }
  }
  // Official Chinese station names (open stations only); curated entries win.
  for (const st of STATIONS) {
    if (st.opens || !st.zh) continue;
    const k = compact(normaliseAliasKey(st.zh));
    const label = railLabel(st.lines);
    const en = `${st.en} ${label} Station`;
    if (!m.has(k)) {
      m.set(k, { terms: [en], source: 'station', display: { en, zh: `${st.zh}${label === 'LRT' ? '轻轨站' : '地铁站'}` } });
      spaced.set(k, { key: normaliseAliasKey(st.zh) });
    }
  }
  // 1.2.1 dialect / old names (generated, HIGH confidence only): a key already taken keeps its meaning.
  for (const e of DIALECT_ALIASES) {
    const v = indexed(e, 'dialect');
    for (const key of e.keys) {
      const n = normaliseAliasKey(key);
      const k = compact(n);
      if (!m.has(k)) {
        m.set(k, v);
        spaced.set(k, { key: n });
      }
    }
  }
  // 1.3 zh place DB (generated, high + medium): zh name (traditional folds onto it), the CC suffix twin,
  // and the toneless pinyin — lowest priority, whole-query keys only (the 1.2.1 rule).
  const pyTargets = new Map<string, Set<string>>();
  for (const [, py, term] of ZH_PLACES) {
    const k = compact(py);
    if (!pyTargets.has(k)) pyTargets.set(k, new Set());
    pyTargets.get(k)!.add(term.toLowerCase());
  }
  zhCompiled = 0;
  for (const [zh, py, term, en] of ZH_PLACES) {
    const v: Indexed = { terms: [term], source: 'zhdb', display: { zh, en } };
    let won = false;
    // A Latin key (the pinyin, or a name written in Latin such as "JEM") that spells the start of the English
    // name stays out ("bi shan" = "Bishan": OneMap finds it directly; as an alias it would only add a
    // "means" line to a plain English search).
    const lowerNames = [term, en].map((s) => compact(normaliseAliasKey(s)));
    const put = (key: string, pinyin?: string) => {
      const n = normaliseAliasKey(key);
      const k = compact(n);
      if (!k || m.has(k)) return;
      if (!/\p{Script=Han}/u.test(k) && lowerNames.some((x) => x.startsWith(k))) return;
      m.set(k, v);
      spaced.set(k, pinyin ? { key: n, pinyin } : { key: n });
      won = true;
    };
    put(zh, py);
    for (const [re, twin] of CC_SUFFIX) if (re.test(zh)) put(zh.replace(re, twin), py);
    // Pinyin key: 2+ syllables and one target only (homophone names are left to the fuzzy layer).
    if (py.includes(' ') && pyTargets.get(compact(py))!.size === 1) put(py);
    if (won) zhCompiled++;
  }
  keyList = [...m].map(([k, entry]) => ({ ...spaced.get(k)!, entry }));
  return m;
}

/** 1.3: every indexed key (normalised, spaced), its entry and (zh DB keys) the research pinyin. */
export function aliasKeys(): readonly IndexedKey[] {
  index ??= buildIndex();
  return keyList;
}

/** 1.3: how many zh place-DB rows won at least one key (the rest were all taken by earlier sources). */
export function zhPlacesCompiled(): number {
  index ??= buildIndex();
  return zhCompiled;
}

function lookup(key: string): Indexed | undefined {
  index ??= buildIndex();
  return index.get(compact(key));
}

export interface AliasExpansion {
  /** OneMap search terms (0..5), best first, never equal to the query itself. */
  terms: string[];
  /** Which rule fired. */
  match: 'exact' | 'filler' | 'abbreviation' | 'none';
  /** 1.1 UI: set when a whole-query alias names exactly one place (for the "“KKH” means …" line). */
  display?: AliasDisplay;
  /** 1.2.1: the alias is an area name (大坡, 小坡, 芽笼 …): show its places as "Did you mean:". */
  area?: true;
  /** 1.2.1: terms[0] is the place meant (四马路 → the Kwan Im temple); rank its hits above the fallbacks. */
  lead?: true;
}

/**
 * Expands a query into OneMap terms. Order of rules: whole-query alias → the same after stripping zh
 * fillers ("去…", "…站") → whole-word short forms inside a longer query ("amk ave 3").
 */
export function expandAliases(query: string): AliasExpansion {
  const key = normaliseAliasKey(query);
  if (!key) return { terms: [], match: 'none' };
  const qLower = query.trim().toLowerCase();
  const clean = (terms: string[]) => terms.filter((t) => t.toLowerCase() !== qLower).slice(0, MAX_ALIAS_TERMS);

  const exact = lookup(key);
  const extra = (x: Indexed) => ({
    ...(x.display ? { display: x.display } : {}),
    ...(x.area ? { area: true as const } : {}),
    ...(x.lead && clean(x.terms)[0] === x.terms[0] ? { lead: true as const } : {}),
  });
  if (exact) return { terms: clean(exact.terms), match: 'exact', ...extra(exact) };

  const stripped = key.replace(ZH_PREFIX, '').replace(ZH_SUFFIX, '').trim();
  if (stripped && stripped !== key) {
    const hit = lookup(stripped);
    if (hit) return { terms: clean(hit.terms), match: 'filler', ...extra(hit) };
  }

  // QA-70: "ngee ann poly", "temasek poly" … → polytechnic; every other "poly" stays a polyclinic.
  const poly = key.replace(POLYTECHNIC_HEAD, '$1 polytechnic');
  const words = poly.split(' ');
  if (words.length > 1 && (poly !== key || words.some((w) => w in ABBREVIATIONS))) {
    const expanded = words.map((w) => ABBREVIATIONS[w] ?? w).join(' ');
    if (expanded !== key) return { terms: clean([expanded]), match: 'abbreviation' };
  }
  return { terms: [], match: 'none' };
}

/** Test hook: every indexed key (compact form) → terms. */
export function aliasIndex(): ReadonlyMap<string, { terms: readonly string[]; source: AliasSource; area?: true }> {
  index ??= buildIndex();
  return index;
}
