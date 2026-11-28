/**
 * Fake `whereisthebus-lta-proxy` (service binding LTA_PROXY) for the 2.0.1 stop-index tests. NEVER calls LTA.
 * - `small`: the SYNTHETIC DataMall pages in fixtures/ joined into the proxy's plain-array shape.
 * - `realistic`: SYNTHETIC datasets at production size (5 100 stops ≈ 0.7 MB; 26 000 route rows with every
 *   DataMall BusRoutes field ≈ 6.2 MB, the size the director measured on the live proxy). Deterministic.
 */
import stops0 from "../fixtures/lta-busstops-page0.json";
import stops1 from "../fixtures/lta-busstops-page1.json";
import routes0 from "../fixtures/lta-busroutes-page0.json";
import routes1 from "../fixtures/lta-busroutes-page1.json";
import { realisticDatasets } from "./realistic-datasets";

export { realisticDatasets };

export interface Datasets {
  lastUpdated: string | null;
  stops: string;
  routes: string;
}

export const smallDatasets = (lastUpdated = "2026-11-27T19:01:12.000Z"): Datasets => ({
  lastUpdated,
  stops: JSON.stringify([...stops0.value, ...stops1.value]),
  routes: JSON.stringify([...routes0.value, ...routes1.value]),
});

/** A body as a stream of `chunk`-byte pieces, as a service binding delivers it. */
export function streamOf(text: string, chunk = 65_536): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  let i = 0;
  return new ReadableStream({
    pull(c) {
      if (i >= bytes.length) return c.close();
      c.enqueue(bytes.slice(i, i + chunk));
      i += chunk;
    },
  });
}

export type ProxyMode = "ok" | "503" | "down" | "status-only";

/**
 * Fake Fetcher for LTA_PROXY. `data` and `mode` can be changed between calls; `paths` records every request.
 * `native`: answer with a native body + Content-Length (as a real service binding does) instead of a JS stream
 * without a length (the read-to-the-end path).
 */
export function fakeProxy(data: Datasets, mode: ProxyMode = "ok", opts: { native?: boolean } = {}) {
  const state = { data, mode, paths: [] as string[] };
  const fetcher = {
    fetch: async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      state.paths.push(url.pathname);
      if (state.mode === "down") throw new Error("network");
      if (url.pathname === "/cache/status") {
        if (state.mode === "503") return new Response("Cache backend temporarily unavailable", { status: 503 });
        return Response.json({ lastUpdated: state.data.lastUpdated, refreshInProgress: false, cursor: null, lastError: null });
      }
      const body = url.pathname === "/bus-stops" ? state.data.stops : url.pathname === "/bus-routes" ? state.data.routes : null;
      if (body === null) return new Response("Not found", { status: 404 });
      if (state.mode !== "ok" || !state.data.lastUpdated) return new Response("Cache not populated yet — trigger /cache/refresh first", { status: 503 });
      if (opts.native) {
        const bytes = new TextEncoder().encode(body);
        return new Response(bytes, { headers: { "Content-Type": "application/json", "Content-Length": String(bytes.byteLength) } });
      }
      return new Response(streamOf(body), { headers: { "Content-Type": "application/json" } });
    },
    connect: () => {
      throw new Error("unused");
    },
  } as unknown as Fetcher;
  return { fetcher, state };
}
