"""Candidate C: Cloudflare Workers AI, through the throwaway worker/ run locally with
  cd worker && npx wrangler dev --remote --port 8931      (never `wrangler deploy`)
MeloTTS (@cf/myshell-ai/melotts) was deprecated on 2026-11-20 and now errors (5028), so this
also renders Cloudflare's suggested replacement, Deepgram Aura-2 (English only).
Writes audio/C-<model>-<key>.mp3 and merges timings.json.
"""
import json
import os
import time
import urllib.error
import urllib.request

from sentences import SENTENCES

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIO = os.path.join(HERE, "audio")
TIMINGS = os.path.join(HERE, "timings.json")
URL = "http://127.0.0.1:8931/"
MODELS = {  # short -> (model id, langs)
    "melotts": ("@cf/myshell-ai/melotts", ["zh", "en"]),
    "aura2": ("@cf/deepgram/aura-2-en", ["en"]),
}


def main():
    os.makedirs(AUDIO, exist_ok=True)
    timings = json.load(open(TIMINGS, encoding="utf-8")) if os.path.exists(TIMINGS) else {}
    for short, (model, langs) in MODELS.items():
        for key, text in SENTENCES.items():
            if key[:2] not in langs:
                continue
            cid = f"C-{short}-{key}"
            body = json.dumps({"model": model, "prompt": text, "lang": key[:2]}).encode()
            req = urllib.request.Request(URL, data=body, headers={
                "Content-Type": "application/json", "User-Agent": "voice-bakeoff/1.0"})
            try:
                t0 = time.perf_counter()
                with urllib.request.urlopen(req, timeout=120) as r:
                    audio, ms = r.read(), r.headers.get("x-ms", "0")
                dt = time.perf_counter() - t0
                with open(os.path.join(AUDIO, cid + ".mp3"), "wb") as f:
                    f.write(audio)
                timings[cid] = {"synth_s": round(dt, 2), "server_s": round(int(ms) / 1000, 2)}
                print(cid, timings[cid])
            except urllib.error.HTTPError as e:
                msg = e.read().decode("utf-8", "replace")[:160]
                timings[cid] = {"error": msg}
                print(cid, "FAILED", msg)
    with open(TIMINGS, "w", encoding="utf-8") as f:
        json.dump(timings, f, indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
