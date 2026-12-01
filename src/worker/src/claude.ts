/**
 * 1.1: the Claude call (official SDK, structured output, effort "low", server-side refusal fallback).
 * Loaded lazily by ai.ts so the SDK is not evaluated on cold starts that never need it.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { AI_CONFIG, AI_MAX_QUERY, AI_MAX_TERMS, AI_MODEL, SYSTEM_PROMPT, VOICE_HEARD_MAX, VOICE_MAX_QUERIES, VOICE_MAX_TEXT, VOICE_SYSTEM_PROMPT, logSkip, type RewriteResult, type SkipReason, type VoiceAiResult } from "./ai";
import type { Env } from "./env";

export const RewriteSchema = z.object({
  terms: z.array(z.string().min(1).max(60)).min(1).max(AI_MAX_TERMS),
  confidence: z.enum(["high", "medium", "low"]),
});

/** Clean the model's terms: trimmed, non-empty, ≤ 60 chars, distinct, ≤ 5. */
export function sanitise(terms: readonly string[]): string[] {
  const out: string[] = [];
  for (const t of terms) {
    const s = t.replace(/\s+/g, " ").trim().slice(0, 60);
    if (s && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s);
    if (out.length >= AI_MAX_TERMS) break;
  }
  return out;
}

const client = (env: Env) =>
  new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    timeout: AI_CONFIG.timeoutMs,
    maxRetries: 0,
    // Resolve fetch at call time (Workers global; lets tests stub it).
    fetch: (input, init) => fetch(input, init),
  });

/** SDK error → redacted skip reason. */
function failure(err: unknown): { ok: false; reason: SkipReason } {
  if (err instanceof Anthropic.APIConnectionTimeoutError) return { ok: false, reason: "timeout" };
  if (err instanceof Anthropic.RateLimitError) return { ok: false, reason: "api_rate_limited" };
  if (err instanceof Anthropic.APIConnectionError) return { ok: false, reason: "connection" };
  if (err instanceof Anthropic.APIError) {
    logSkip("api_error", err.status);
    return { ok: false, reason: "api_error" };
  }
  return { ok: false, reason: "error" };
}

/** One Claude call. Exported for tests; production goes through aiRewrite(). */
export async function callClaude(env: Env, query: string): Promise<RewriteResult> {
  try {
    const res = await client(env).beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 1024,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: query.trim().slice(0, AI_MAX_QUERY) }],
      output_config: { effort: "low", format: betaZodOutputFormat(RewriteSchema) },
    });
    if (res.stop_reason === "refusal") return { ok: false, reason: "refusal" };
    if (res.stop_reason !== "end_turn" || !res.parsed_output) return { ok: false, reason: "no_output" };
    const terms = sanitise(res.parsed_output.terms);
    if (!terms.length) return { ok: false, reason: "no_output" };
    return { ok: true, terms, confidence: res.parsed_output.confidence, cached: false };
  } catch (err) {
    return failure(err);
  }
}

/** 2.0.5 voice: the place(s) the person wants, from a (possibly mixed-language) transcript. */
export const VoiceSchema = z.object({
  queries: z.array(z.string().min(1).max(80)).min(1).max(VOICE_MAX_QUERIES),
  said: z.string().max(VOICE_MAX_TEXT),
  /** 2.0.6: one short clean line of what they asked for (mishearings fixed), shown as "You asked for: …". */
  heard: z.string().max(VOICE_HEARD_MAX),
});

/** One Claude call for /api/voice. Exported for tests; production goes through aiVoice(). */
export async function callClaudeVoice(env: Env, transcript: string): Promise<VoiceAiResult> {
  try {
    const res = await client(env).beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 1024,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: VOICE_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: transcript.trim().slice(0, VOICE_MAX_TEXT) }],
      output_config: { effort: "low", format: betaZodOutputFormat(VoiceSchema) },
    });
    if (res.stop_reason === "refusal") return { ok: false, reason: "refusal" };
    if (res.stop_reason !== "end_turn" || !res.parsed_output) return { ok: false, reason: "no_output" };
    const queries = sanitise(res.parsed_output.queries).slice(0, VOICE_MAX_QUERIES);
    if (!queries.length) return { ok: false, reason: "no_output" };
    const said = res.parsed_output.said.replace(/\s+/g, " ").trim().slice(0, VOICE_MAX_TEXT);
    const heard = res.parsed_output.heard.replace(/\s+/g, " ").trim().slice(0, VOICE_HEARD_MAX) || queries[0]!;
    return { ok: true, queries, said, heard, cached: false };
  } catch (err) {
    return failure(err);
  }
}
