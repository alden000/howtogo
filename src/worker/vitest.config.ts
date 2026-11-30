import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

declare const process: { env: Record<string, string | undefined> };

export default defineConfig({
  plugins: [
    cloudflareTest({
      // 2.0.5: the [ai] binding (Whisper) is always remote; tests never open a remote session (hermetic, no login):
      // the voice tests pass their own fake `AI`.
      remoteBindings: false,
      // The embedded-assets variant of wrangler.toml (no [assets]: the embedded build is served by src/static.ts),
      // top level = the preview Worker's bindings.
      wrangler: { configPath: "./wrangler.embed.toml" },
      miniflare: {
        bindings: {
          ONEMAP_EMAIL: "test@example.com",
          ONEMAP_PASSWORD: "s3cret-pass",
          LTA_ACCOUNT_KEY: "lta-test-key",
          ALLOWED_ORIGINS: "https://app.example.sg,http://localhost:5173",
          SHARE_TTL_HOURS: "4",
          // wrangler.toml turns fixture mode on for the preview (D-10); unit tests start from real mode.
          FIXTURE_MODE: "0",
        },
        // wrangler.embed.toml binds LTA_PROXY to the owner's whereisthebus-lta-proxy Worker, which does
        // not exist locally; stand in a dead service (tests pass their own fake via env, test/lta-proxy.test.ts).
        serviceBindings: { LTA_PROXY: () => new Response("LTA_PROXY not available in tests", { status: 502 }) },
      },
    }),
  ],
  // HTG_SHOW_LOGS=1 shows console output (e.g. the stop-index size measurements, test/stops-size.test.ts).
  test: { reporters: ["dot"], onConsoleLog: () => (process.env.HTG_SHOW_LOGS ? undefined : false) },
});
