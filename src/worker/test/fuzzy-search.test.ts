/**
 * 1.3 "Chinese & typo search" in /api/search: exact alias → OneMap direct → fuzzy ("Did you mean", via fuzzy)
 * → Claude assist; QA-79 tenant collapse. OneMap and Anthropic are stubbed: nothing real is called.
 */
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index.embed";
import { evictCached, resetMemoryCache } from "../src/cache";
import { TOKEN_KV_KEY, resetTokenCache } from "../src/onemap";
import { resetRateLimit } from "../src/ratelimit";
import { jsonRes, stubFetch } from "./helpers";

type E = typeof env;
const aiEnv = (): E => ({ ...env, ANTHROPIC_API_KEY: "sk-ant-test-not-a-real-key" }) as E;

async function get(path: string, e: E = env): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request("https://api.test" + path), e, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

interface Body {
  results: { name: string; via: string }[];
  didYouMean: boolean;
  suggestions?: { zh?: string; en: string; kind: string }[];
  assist?: boolean;
}

let n = 0;
const row = (building: string) => {
  n++;
  const postal = String(200000 + n);
  return { SEARCHVAL: building, BUILDING: building, BLK_NO: "1", ROAD_NAME: "TEST ROAD", ADDRESS: `1 TEST ROAD ${building} SINGAPORE ${postal}`, POSTAL: postal, LATITUDE: "1.3", LONGITUDE: "103.8" };
};

async function upstream(places: Record<string, string[]>, alsoEvict: string[] = []) {
  for (const t of [...Object.keys(places), ...alsoEvict]) await evictCached(`search:v2:${t.toLowerCase()}`);
  const oneMap: string[] = [];
  const ai: string[] = [];
  stubFetch(async (url) => {
    if (url.hostname === "api.anthropic.com") {
      ai.push("call");
      return jsonRes({ error: { type: "overloaded_error" } }, 529);
    }
    const q = url.searchParams.get("searchVal") ?? "";
    oneMap.push(q);
    return jsonRes({ found: 0, results: (places[q] ?? []).map(row) });
  });
  return { oneMap, ai };
}

const search = async (q: string, e?: E, extra = "") => (await get(`/api/search?q=${encodeURIComponent(q)}${extra}`, e)).json() as Promise<Body>;

// ai.ts loads the SDK lazily; warm it up once (as smart-search.test.ts does).
beforeAll(async () => {
  await import("../src/claude");
}, 120_000);
beforeEach(async () => {
  resetTokenCache();
  resetMemoryCache();
  resetRateLimit();
  await env.TOKEN_KV.put(TOKEN_KV_KEY, JSON.stringify({ token: "tok-A", expiresAt: Date.now() + 48 * 3600_000 }));
  for (const k of (await env.TOKEN_KV.list({ prefix: "ai:" })).keys) await env.TOKEN_KV.delete(k.name);
  for (const m of ["log", "warn", "error", "info"] as const) vi.spyOn(console, m).mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("1.3 fuzzy layer in /api/search", () => {
  it("宏茂乔 (IME homophone) → Did you mean Ang Mo Kio, via fuzzy; Claude is not asked", async () => {
    const { oneMap, ai } = await upstream({ 宏茂乔: [], "Ang Mo Kio MRT Station": ["ANG MO KIO MRT STATION", "ANG MO KIO MRT STATION EXIT A"] });
    const body = await search("宏茂乔", aiEnv());
    expect(body.didYouMean).toBe(true);
    expect(body.results.map((r) => [r.name, r.via])).toEqual([
      ["Ang Mo Kio MRT Station", "fuzzy"],
      ["Ang Mo Kio MRT Station Exit A", "fuzzy"],
    ]);
    expect(body.suggestions).toEqual([{ zh: "宏茂桥", en: "Ang Mo Kio MRT Station", kind: "same_sound" }]);
    expect(oneMap).toContain("Ang Mo Kio MRT Station");
    expect(ai).toHaveLength(0);
  });

  it("step=1: fuzzy hits answer in Layer 1 and the assist is not offered", async () => {
    await upstream({ 宏茂乔: [], "Ang Mo Kio MRT Station": ["ANG MO KIO MRT STATION", "ANG MO KIO MRT STATION EXIT A"] });
    const body = await search("宏茂乔", aiEnv(), "&step=1");
    expect(body.assist).toBe(false);
    expect(body.didYouMean).toBe(true);
  });

  it("an exact alias is never rewritten (宏茂桥 → alias hits, no fuzzy)", async () => {
    await upstream({ 宏茂桥: [], "Ang Mo Kio MRT Station": ["ANG MO KIO MRT STATION"], "Ang Mo Kio Bus Interchange": ["ANG MO KIO BUS INTERCHANGE"] });
    const body = await search("宏茂桥");
    expect(body.didYouMean).toBe(false);
    expect(body.suggestions).toBeUndefined();
    expect(body.results.every((r) => r.via === "alias")).toBe(true);
  });

  it("zh place DB: a medium-confidence name is an alias (安微尼亚山医院 → Mount Alvernia Hospital)", async () => {
    await upstream({ 安微尼亚山医院: [], "Mount Alvernia Hospital": ["MOUNT ALVERNIA HOSPITAL"] });
    const body = (await (await get(`/api/search?q=${encodeURIComponent("安微尼亞山醫院")}`)).json()) as Body & { alias?: unknown };
    expect(body.results[0]).toMatchObject({ name: "Mount Alvernia Hospital", via: "alias" });
    expect(body.alias).toEqual({ zh: "安微尼亚山医院", en: "Mount Alvernia Hospital" });
  });

  it("English spelling slip (tampenis) with no OneMap hit → Did you mean Tampines", async () => {
    await upstream({ tampenis: [], "Tampines MRT Station": ["TAMPINES MRT STATION"], "Tampines Bus Interchange": ["TAMPINES BUS INTERCHANGE"] });
    const body = await search("tampenis");
    expect(body.didYouMean).toBe(true);
    expect(body.results[0]).toMatchObject({ name: "Tampines MRT Station", via: "fuzzy" });
  });

  it("OneMap direct comes first: 2+ direct hits → no fuzzy lookups", async () => {
    const { oneMap } = await upstream({ tampenis: ["TAMPENIS TOWER", "TAMPENIS COURT"] });
    const body = await search("tampenis");
    expect(body.didYouMean).toBe(false);
    expect(body.results.every((r) => r.via === "direct")).toBe(true);
    expect(oneMap).toEqual(["tampenis"]);
  });

  it("nothing close → no fuzzy, the Claude assist runs as before", async () => {
    const { ai } = await upstream({ qwertyuiop: [] });
    const body = await search("qwertyuiop", aiEnv());
    expect(body.suggestions).toBeUndefined();
    expect(ai).toHaveLength(1);
  });

  it("voice: a homophone in the speech text gets the same fuzzy path", async () => {
    await upstream({ 大八窑: [], "Toa Payoh MRT Station": ["TOA PAYOH MRT STATION", "TOA PAYOH MRT STATION EXIT B"] }, ["Toa Payoh Bus Interchange"]);
    const body = await search("去大八窑");
    expect(body.didYouMean).toBe(true);
    expect(body.results[0]!.via).toBe("fuzzy");
  });
});

describe("QA-79: tenant rows collapse under their building", () => {
  it("Plaza Singapura: Dhoby Ghaut tenant rows no longer push out the other hits", async () => {
    await upstream({
      "Plaza Singapura": ["PLAZA SINGAPURA", "PLAZA SINGAPURA (CARPARK)", "THE ATRIUM@ORCHARD"],
      "Dhoby Ghaut MRT Station": ["BLOOD BANK DHOBY GHAUT MRT STATION", "DAO DAO DHOBY GHAUT MRT STATION", "CHEERS DHOBY GHAUT MRT STATION", "DHOBY GHAUT MRT STATION"],
    });
    const body = await search("Plaza Singapura");
    const names = body.results.map((r) => r.name);
    expect(names[0]).toBe("Plaza Singapura");
    expect(names.slice(0, 4)).toEqual(expect.arrayContaining(["Plaza Singapura (Carpark)", "Dhoby Ghaut MRT Station"]));
    expect(names.slice(-3)).toEqual(["Blood Bank Dhoby Ghaut MRT Station", "Dao Dao Dhoby Ghaut MRT Station", "Cheers Dhoby Ghaut MRT Station"]);
  });
});
