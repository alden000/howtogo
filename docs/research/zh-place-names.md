# Chinese ↔ OneMap place-name database (research, 2026-11-24)

Data for the smart-search alias layer: what an elder types in Chinese → what to send to OneMap. **1.3: the high + medium file is compiled into the Worker alias layer by `src/shared/scripts/gen-zh-aliases.mjs` (→ `src/shared/src/alias-zh.ts`); re-run it after editing the JSON.**

| File | What |
|---|---|
| `zh-place-names.json` | 724 entries, confidence high + medium. Safe to build aliases from. |
| `zh-place-names-low.json` | 362 entries, confidence low. Needs review before use. |
| `zh-typos.json` | 145 typo / homophone / look-alike cases (`{typed, intended, kind, …}`): the 1.3 typo-tolerance test set. |
| `verify-zh.mjs` | Re-checks every entry against the live API (rate-limited). `node docs/research/verify-zh.mjs [file] [--limit N] [--gap ms] [--cache dir]` |

## Entry format

```json
{"zh":"宏茂桥综合诊疗所","zh_trad":"宏茂橋綜合診療所","pinyin":"hong mao qiao zong he zhen liao suo",
 "english_query":"Ang Mo Kio Polyclinic",
 "onemap":{"name":"Ang Mo Kio Polyclinic","postal":"569666","lat":1.374325,"lng":103.845678,"match":"exact"},
 "category":"polyclinic","source":[{"title":"…","url":"…"}],"confidence":"medium"}
```

- `zh`: simplified. `zh_trad`: OpenCC traditional (Taiwan standard), only where it differs. Elders may type either form, so the alias key normaliser should map traditional to simplified anyway.
- `pinyin`: toneless, one syllable per character, space-separated, ü written `v` (IME convention). It comes from `pinyin-pro` with phrase context. I then checked every polyphonic character by hand (about 90 characters across the set) and made these fixes: 刹 = **sha** in 巴刹 / 勿刹 (Malay *pasar* / *besar*, not *cha*), 阿都 = a du, 厝 = cuo, 峇 = ba. Other readings checked as right in context: 厦 sha in 大厦 but xia in 厦门街, 长 zhang in 长老会, 车 che, 弄 nong in 罗弄, 柏 bai, 爪哇 zhao wa, 乐 le, 重 chong in 重建局, 会 hui, 和 he. The pinyin drives homophone matching, so treat it as data, not decoration.
- `english_query`: the string to send to OneMap. In a few cases a postal code is used where the name search fails (e.g. 狮城大厦 → `238839`).
- `onemap`: the best result from `https://howtogo.wwweeeiii.com/api/search?step=1&q=…` (step=1 means OneMap only, no AI). `match` is `exact` when every significant word of the query is in the result name; for town, road and colloquial entries the address also counts. `partial` means at least 75% of the words matched on a query of 3+ words. `postal` is null for roads and areas.
- `station_codes` and `opens` appear on MRT/LRT entries only.

## Method

1. **Candidates.** Collected from the sources below. Each candidate is a (zh, English query, category, source) tuple. All extraction was scripted: I downloaded and parsed zh.wikipedia pages (UA `HowToGo-Research/1.0`, ≥1.5 s per request) rather than retyping tables.
2. **Station duplicates removed.** Any non-station candidate whose zh is exactly a station name was dropped (24, e.g. 牛车水 / Chinatown), because the app already adds station names from the station table. MRT/LRT entries are listed with source "official station table" and taken from `src/shared/src/data/stations.ts`, not re-researched.
3. **zh.wikipedia cross-check.** Every zh name was queried against the zh.wikipedia API (with redirects and variant conversion), and the English interlanguage link was recorded where one exists. A hit is added as a second `source`, and its `en:` text lets a reviewer see that the zh and English refer to the same place.
4. **OneMap verification.** Each `english_query` was sent to the project's own API, at ≥1.1 s between requests, with responses cached on disk and backoff on 429. Pacing at 450 ms drew a few 429s, so I slowed down; there were none after that. Misses were retried with generic variants ("… Food Centre", "… Integrated Transport Hub", "Saint …", postal codes), which recovered 27.
5. **Confidence.**
   - **high**: official Singapore-government zh (LTA station names) plus a OneMap hit. Only MRT/LRT stations reach high.
   - **medium**: a reputable or listed zh source plus a OneMap hit. That means one of: a zh.wikipedia list, navbox or template (planning areas, 新加坡地区 navbox, 新加坡巴士, 新加坡主要道路, 新加坡牛车水道路, 新加坡医院列表); a zh.wikipedia article whose English interlanguage link names the place; a derived name; or a sourced colloquial term from `dialect-place-names.json`. A derived name is an official place zh plus the Singaporean Mandarin Database's official generic term, e.g. 宏茂桥 + 综合诊疗所 (polyclinic), 民众俱乐部 (community club) or 民众联络所 (community centre).
   - **low**: everything else. That covers: no OneMap hit; a name known only to the researcher with no written source checked (most hawker centres, many parks and government offices); malls listed only on the unreferenced zh.wikipedia mall list; derived HDB road names (宏茂桥3道 etc.); community clubs whose place part has no sourced zh; and 3 manual demotions where OneMap matched a different place (CPF Building → CPF Bishan Building; 裕廊体育场 → Jurong *East* Stadium; 实乞纳民众联络所 → Siglap *South* CC).
6. **Sanity pass.** I listed every medium entry whose OneMap name does not contain the full query (15) and checked each by hand. Besides the 3 demotions above, the rest are naming variants: Saint/St, a temporary interchange, full official church names.

## Sources

- **Official station table**: `src/shared/src/data/stations.ts` (LTA System Map (Chinese) 2026 via Wikipedia, zh.wikipedia LRT tables).
- **Singaporean Mandarin Database** (languagecouncils.sg, Promote Mandarin Council): generic terms 综合诊疗所 (polyclinic, `/terms/polyclinic`) and 民众俱乐部 (community club, `/terms/community-club`).
- **zh.wikipedia**:
  - 新加坡规划区 (55 URA planning areas, zh/en table);
  - the 新加坡地区 navbox (分区或地区) embedded in e.g. 宏茂桥;
  - Template:新加坡巴士 (interchanges and terminals);
  - Template:新加坡主要道路;
  - Template:新加坡牛车水道路;
  - 新加坡医院列表;
  - 新加坡购物中心列表 (unreferenced, so it only counts with corroboration);
  - category members with English interlanguage links: 新加坡國家古蹟, 旅遊景點, 公園, 道教宫庙, 佛寺, 清真寺, 教堂, 印度教寺庙, 商場, 醫院, 博物館, 道路, 街道, 地名, 巴士转换站 and others.
- **NTU thesis** 《论新加坡街名及其译名的历时演变》 (dr.ntu.edu.sg): historical street-name transliterations, used for observed old variants in the typo set. It also notes that the 2010 *Singapore Street Directory* revised 巴耶利峇路 to **巴耶利巴路**, so both spellings are legitimate.
- **`docs/research/dialect-place-names.json`** (earlier PM research): colloquial terms; reused, not duplicated.

## Counts (all files)

| category | high | medium | low |
|---|---|---|---|
| mrt_lrt | 190 | 0 | 1 |
| bus_interchange | 0 | 44 | 6 |
| hospital | 0 | 34 | 2 |
| specialist_centre | 0 | 0 | 11 |
| polyclinic | 0 | 24 | 7 |
| town_estate | 0 | 90 | 7 |
| mall | 0 | 46 | 97 |
| market_hawker | 0 | 2 | 52 |
| community_club | 0 | 34 | 19 |
| religious | 0 | 38 | 14 |
| landmark | 0 | 86 | 31 |
| government | 0 | 8 | 16 |
| park | 0 | 20 | 27 |
| road | 0 | 98 | 72 |
| colloquial | 0 | 10 | 0 |
| **total** | **190** | **534** | **362** |

The 1,086 entries split by state: 724 shippable, 288 low but with a OneMap hit (a source is missing, not the place), and 74 with no OneMap match.

## Known gaps / follow-ups

- **High tier is stations only.** Hospitals, polyclinics and CCs have no official zh list checked; their own sites or the MOH/HealthHub zh pages would lift them to high. SGH, KKH, TTSH and the others are well known and medium is conservative.
- **Hawker centres and markets (52 low):** no written zh source found. NEA publishes English names only. Lianhe Zaobao usage would be the source to mine. Most names (老巴刹, 麦士威, 竹脚巴刹, 旧机场路, 中峇鲁巴刹) are standard and have OneMap hits.
- **Malls (97 low):** the zh.wikipedia list is unreferenced, and some of its names are dubious (福士城 for Raffles City; the usual name is 莱佛士城, which is included). Low entries need a mall's own zh page or Zaobao.
- **Roads:** only major roads (navbox) and Chinatown streets are medium. HDB arterial names (宏茂桥3道, 大巴窑1巷 …) follow a clear generic pattern but are low. Systematic generation for every HDB road would add ~1,000 entries once the pattern is approved.
- **Specialist centres, government service centres:** zh names are researcher knowledge (low). The CPF head-office target needs a decision: OneMap "CPF Building" now resolves to CPF Bishan.
- **Not yet open / not in OneMap:** Founders' Memorial station, several new interchanges (Bedok South, Chencharu, Kallang), Woodlands Health Campus, Bishan / Admiralty / Woodlands North polyclinics. Re-run `verify-zh.mjs` after openings.
- **Community clubs:** 民众俱乐部 vs 民众联络所 follows the English (Club vs Centre). Elders use both, so the alias layer should accept either suffix.
- **App finding (for Dev):** searching `Plaza Singapura` with step=1 returns `[alias]` results such as "Blood Bank Dhoby Ghaut MRT Station" and never the mall. The current alias layer seems to swallow some English mall names. `Tangs` also misses (OneMap knows "Tang Plaza").
- Schools are skipped except NUS and NTU, which are kept as landmarks.

## Typos, homophones and look-alikes (1.3 test set)

Elders do not type pinyin. They type characters, either with a pinyin IME that picks a wrong same-sound character, or by handwriting that picks a look-alike. The full machine-readable set, with `typed_pinyin` and `intended_pinyin`, is in `zh-typos.json`: 145 cases, 65 same-sound, 46 near-sound and 34 look-alike. **Observed** means the form was seen in a source (Director's owner examples, historical spellings in the NTU thesis). **Constructed** means the researcher built a realistic error. A row whose detail says "control" should *not* match. Rare characters are the main trap: 峇 (ba), 厝 (cuo), 笼 vs 龙, and 刹 (sha). Elders usually cannot find these on an IME and type 巴 / 错 / 龙 / 杀 instead.

### A. Same-sound wrong characters (pinyin IME picked the wrong homophone)

Toneless pinyin of typed = intended (checked by script).

| typed | intended | detail | status |
|---|---|---|---|
| 宏茂乔 | 宏茂桥 | 乔/桥 qiao | observed (Director brief 2026-11-24) |
| 红茂桥 | 宏茂桥 | 红/宏 hong | constructed |
| 洪茂桥 | 宏茂桥 | 洪/宏 hong | constructed |
| 宏贸桥 | 宏茂桥 | 贸/茂 mao | constructed |
| 大八窑 | 大巴窑 | 八/巴 ba | observed (Director brief 2026-11-24) |
| 大巴摇 | 大巴窑 | 摇/窑 yao | constructed |
| 大吧窑 | 大巴窑 | 吧/巴 ba | constructed |
| 勿落 | 勿洛 | 落/洛 luo | constructed |
| 物洛 | 勿洛 | 物/勿 wu | constructed |
| 淡宾尼 | 淡滨尼 | 宾/滨 bin | constructed |
| 淡滨泥 | 淡滨尼 | 泥/尼 ni | constructed |
| 宜顺 | 义顺 | 宜/义 yi | constructed |
| 意顺 | 义顺 | 意/义 yi | constructed |
| 乌兰 | 兀兰 | 乌/兀 wu | constructed |
| 屋兰 | 兀兰 | 屋/兀 wu | constructed |
| 菜厝港 | 蔡厝港 | 菜/蔡 cai | constructed |
| 蔡错港 | 蔡厝港 | 错/厝 cuo | constructed |
| 裕郎东 | 裕廊东 | 郎/廊 lang | constructed |
| 玉廊东 | 裕廊东 | 玉/裕 yu | constructed |
| 金文太 | 金文泰 | 太/泰 tai | constructed |
| 金文台 | 金文泰 | 台/泰 tai | constructed |
| 盛岗 | 盛港 | 岗/港 gang | constructed |
| 实龙港 | 实龙岗 | 港/岗 gang | constructed |
| 石龙岗 | 实龙岗 | 石/实 shi | constructed |
| 傍鹅 | 榜鹅 | 傍/榜 bang | constructed |
| 榜额 | 榜鹅 | 额/鹅 e | constructed |
| 巴西利 | 巴西立 | 利/立 li | constructed |
| 武吉巴肚 | 武吉巴督 | 肚/督 du | constructed |
| 武吉知码 | 武吉知马 | 码/马 ma | constructed |
| 武吉班壤 | 武吉班让 | 壤/让 rang | constructed |
| 乌结路 | 乌节路 | 结/节 jie | constructed |
| 芽龙 | 芽笼 | 龙/笼 long | constructed |
| 丹戎巴格 | 丹戎巴葛 | 格/葛 ge | constructed |
| 竹角 | 竹脚 | 角/脚 jiao | constructed |
| 陈督生 | 陈笃生 | 督/笃 du | constructed |
| 陈笃声 | 陈笃生 | 声/生 sheng | constructed |
| 丘德拔 | 邱德拔 | 丘/邱 qiu | constructed |
| 黄庭方 | 黄廷方 | 庭/廷 ting | constructed |
| 中洋医院 | 中央医院 | 洋/央 yang | constructed |
| 巴杀 | 巴刹 | 杀/刹 sha | constructed |
| 老巴沙 | 老巴刹 | 沙/刹 sha | constructed |
| 三巴望 | 三巴旺 | 望/旺 wang | constructed |
| 马林白列 | 马林百列 | 白/百 bai | constructed |
| 实里打 | 实里达 | 打/达 da | constructed |
| 文里 | 文礼 | 里/礼 li | constructed |
| 扬厝港 | 杨厝港 | 扬/杨 yang | constructed |
| 汤深 | 汤申 | 深/申 shen | constructed |
| 壁山 | 碧山 | 壁/碧 bi | constructed |
| 候港 | 后港 | 候/后 hou | constructed |
| 先区 | 先驱 | 区/驱 qu | constructed |
| 巴耶利巴 | 巴耶利峇 | 巴/峇 ba; the 2010 street guide itself spells 巴耶利巴路 | observed (NTU thesis 论新加坡街名及其译名的历时演变) |
| 巴巴 | 峇峇 | 巴/峇 ba | constructed |
| 武吉市 | 武吉士 | 市/士 shi | constructed |
| 章宜 | 樟宜 | 章/樟 zhang | constructed |
| 张宜机场 | 樟宜机场 | 张/樟 zhang | constructed |
| 圣陶沙 | 圣淘沙 | 陶/淘 tao | constructed |
| 宾海湾 | 滨海湾 | 宾/滨 bin | constructed |
| 麦波深 | 麦波申 | 深/申 shen | constructed |
| 阿裕泥 | 阿裕尼 | 泥/尼 ni | constructed |
| 师城大厦 | 狮城大厦 | 师/狮 shi | constructed |
| 百丽宫 | 百利宫 | 丽/利 li | constructed |
| 义安成 | 义安城 | 成/城 cheng | constructed |
| 真珠坊 | 珍珠坊 | 真/珍 zhen | constructed |
| 牛车税 | 牛车水 | 税/水 shui | constructed |
| 综合诊疗处 | 综合诊疗所 | 处 chu / 所 suo (wrong word, not sound) | constructed |

### B. Singapore-Mandarin near-sounds (z/zh, c/ch, s/sh, an/ang, en/eng, in/ing, n/l, f/h) and old transliterations

| typed | intended | detail | status |
|---|---|---|---|
| 生林大厦 | 森林大厦 | s/sh + en/eng | observed (Director brief 2026-11-24) |
| 足脚 | 竹脚 | zh/z | constructed |
| 宗央医院 | 中央医院 | zh/z | constructed |
| 自落亚逸 | 直落亚逸 | zh/z | constructed |
| 脏宜 | 樟宜 | zh/z | constructed |
| 柴厝港 | 蔡厝港 | c/ch | constructed |
| 牛册水 | 牛车水 | ch/c | constructed |
| 藏堤坊 | 长堤坊 | ch/c | constructed |
| 山巴旺 | 三巴旺 | s/sh | constructed |
| 司里达 | 实里达 | sh/s | constructed |
| 丝城大厦 | 狮城大厦 | sh/s | constructed |
| 森淘沙 | 圣淘沙 | sh/s + eng/en | constructed |
| 四龙岗 | 实龙岗 | sh/s | constructed |
| 荡滨尼 | 淡滨尼 | an/ang | constructed |
| 当戎巴葛 | 丹戎巴葛 | an/ang | constructed |
| 桑巴旺 | 三巴旺 | an/ang | constructed |
| 占宜 | 樟宜 | ang/an | constructed |
| 王礼 | 万礼 | an/ang | constructed |
| 板鹅 | 榜鹅 | ang/an | constructed |
| 盛干 | 盛港 | ang/an | constructed |
| 后干 | 后港 | ang/an | constructed |
| 汤生 | 汤申 | en/eng | constructed |
| 翁礼 | 文礼 | en/eng | constructed |
| 金翁泰 | 金文泰 | en/eng | constructed |
| 正美 | 振美 | en/eng | constructed |
| 慎港 | 盛港 | eng/en | constructed |
| 分加 | 丰加 | eng/en | constructed |
| 京文泰 | 金文泰 | in/ing | constructed |
| 尽山 | 静山 | ing/in | constructed |
| 淡兵尼 | 淡滨尼 | in/ing | constructed |
| 陵厝港 | 林厝港 | in/ing | constructed |
| 民古连 | 明古连 | ing/in | constructed |
| 吕皇镇 | 女皇镇 | n/l | constructed |
| 淡滨离 | 淡滨尼 | n/l | constructed |
| 阿裕丽 | 阿裕尼 | n/l | constructed |
| 刘车水 | 牛车水 | n/l | constructed |
| 加能 | 加冷 | l/n | constructed |
| 南茂桥 | 宏茂桥 | h/n? (not a merger; control case, should NOT match) | constructed |
| 发拉公园 | 花拉公园 | h/f | constructed |
| 胡康宁 | 福康宁 | f/h | constructed |
| 回瑞医院 | 斐瑞医院 | f/h | constructed |
| 荒林公园 | 芳林公园 | f/h | constructed |
| 轰山寺 | 凤山寺 | f/h + eng/ong | constructed |
| 巴爷黎峇 | 巴耶利峇 | old transliteration (ye/li same sound, 黎/利) | observed (NTU thesis 论新加坡街名及其译名的历时演变) |
| 实乞叻 | 实乞纳 | old transliteration of Siglap (le/na) | observed (NTU thesis 论新加坡街名及其译名的历时演变) |
| 武疑士 | 武吉士 | old transliteration of Bugis (yi/ji) | observed (NTU thesis 论新加坡街名及其译名的历时演变) |

### C. Handwriting look-alikes

| typed | intended | detail | status |
|---|---|---|---|
| 大巳窑 | 大巴窑 | 巳/巴 | constructed |
| 大巴窖 | 大巴窑 | 窖/窑 | constructed |
| 天福官 | 天福宫 | 官/宫 | constructed |
| 斗母官 | 斗母宫 | 官/宫 | constructed |
| 百利官 | 百利宫 | 官/宫 | constructed |
| 鸟节路 | 乌节路 | 鸟/乌 | constructed |
| 元兰 | 兀兰 | 元/兀 | constructed |
| 几兰 | 兀兰 | 几/兀 | constructed |
| 巴耶利岑 | 巴耶利峇 | 岑/峇 | constructed |
| 祭厝港 | 蔡厝港 | 祭/蔡 | constructed |
| 宏戊桥 | 宏茂桥 | 戊/茂 | constructed |
| 宏茂轿 | 宏茂桥 | 轿/桥 | constructed |
| 匆洛 | 勿洛 | 匆/勿 | constructed |
| 裕廓东 | 裕廊东 | 廓/廊 | constructed |
| 浴廊东 | 裕廊东 | 浴/裕 | constructed |
| 谈滨尼 | 淡滨尼 | 谈/淡 | constructed |
| 金文秦 | 金文泰 | 秦/泰 | constructed |
| 芽宠 | 芽笼 | 宠/笼 | constructed |
| 加泠 | 加冷 | 泠/冷 | constructed |
| 丹戒巴葛 | 丹戎巴葛 | 戒/戎 | constructed |
| 三巴汪 | 三巴旺 | 汪/旺 | constructed |
| 文札 | 文礼 | 札/礼 | constructed |
| 漳宜 | 樟宜 | 漳/樟 | constructed |
| 陈竺生 | 陈笃生 | 竺/笃 | constructed |
| 邱德拨 | 邱德拔 | 拨/拔 | constructed |
| 滨海弯 | 滨海湾 | 弯/湾 | constructed |
| 圣掏沙 | 圣淘沙 | 掏/淘 | constructed |
| 实龙冈 | 实龙岗 | 冈/岗 | constructed |
| 后巷 | 后港 | 巷/港 | constructed |
| 综合诊疔所 | 综合诊疗所 | 疔/疗 | constructed |
| 狮城大夏 | 狮城大厦 | 夏/厦 | constructed |
| 老巴利 | 老巴刹 | 利/刹 | constructed |
| 榜娥 | 榜鹅 | 娥/鹅 | constructed |
| 膀鹅 | 榜鹅 | 膀/榜 | constructed |

