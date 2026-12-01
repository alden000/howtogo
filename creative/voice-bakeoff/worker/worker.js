// Throwaway bake-off Worker: only ever run with `wrangler dev --remote`. Never deploy.
// POST {model, prompt, lang} -> audio bytes (audio/mpeg). Header x-ms = model time.
export default {
  async fetch(request, env) {
    if (request.method !== "POST") return new Response("POST {model, prompt, lang}", { status: 405 });
    const { model, prompt, lang } = await request.json();
    const t0 = Date.now();
    try {
      let audio;
      if (model.includes("melotts")) {
        const out = await env.AI.run(model, { prompt, lang });
        audio = Uint8Array.from(atob(out.audio), (c) => c.charCodeAt(0));
      } else {
        // Deepgram Aura (suggested MeloTTS replacement): {text, speaker, encoding}
        audio = await env.AI.run(model, { text: prompt, encoding: "mp3" }, { returnRawResponse: false });
        if (!(audio instanceof Uint8Array)) audio = new Uint8Array(await new Response(audio).arrayBuffer());
      }
      return new Response(audio, { headers: { "content-type": "audio/mpeg", "x-ms": String(Date.now() - t0) } });
    } catch (e) {
      return Response.json({ error: String(e) }, { status: 502 });
    }
  },
};
