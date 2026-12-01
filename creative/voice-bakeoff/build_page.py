"""Build index.html from audio/, timings.json, timings-D.json and asr.json."""
import html
import json
import os

from sentences import SENTENCES

HERE = os.path.dirname(os.path.abspath(__file__))


def load(name):
    p = os.path.join(HERE, name)
    if not os.path.exists(p):
        return {}
    with open(p, encoding="utf-8-sig") as f:
        return json.load(f)


# id prefix -> (label, langs, size note, offline)
VOICES = [
    ("A-piper-xiaoya", "A Piper zh_CN-xiao_ya-medium", "zh", "60 MB model + 152 MB g2pW pinyin tables", "yes"),
    ("A-piper-chaowen", "A Piper zh_CN-chaowen-medium", "zh", "60 MB model + 152 MB g2pW pinyin tables", "yes"),
    ("A-piper-huayan", "A Piper zh_CN-huayan-medium", "zh", "60 MB (espeak-ng, ~2 MB data)", "yes"),
    ("B-kokoro-xiaoxiao", "B Kokoro-82M zf_xiaoxiao", "zh", "88 MB int8 model + 0.5 MB/voice", "yes"),
    ("B-kokoro-xiaobei", "B Kokoro-82M zf_xiaobei", "zh", "88 MB int8 model + 0.5 MB/voice", "yes"),
    ("C-melotts", "C MeloTTS (Workers AI)", "zh en", "cloud", "no"),
    ("D-windows-huihui", "D Windows Huihui (baseline)", "zh", "built into Windows", "yes"),
    ("A-piper-alba", "A Piper en_GB-alba-medium", "en", "60 MB", "yes"),
    ("A-piper-amy", "A Piper en_US-amy-medium", "en", "60 MB", "yes"),
    ("A-piper-cori", "A Piper en_GB-cori-medium", "en", "60 MB", "yes"),
    ("B-kokoro-heart", "B Kokoro-82M af_heart", "en", "88 MB int8 model + 0.5 MB/voice", "yes"),
    ("B-kokoro-emma", "B Kokoro-82M bf_emma", "en", "88 MB int8 model + 0.5 MB/voice", "yes"),
    ("C-aura2", "C Deepgram Aura-2 (Workers AI, MeloTTS replacement)", "en", "cloud", "no"),
    ("D-windows-zira", "D Windows Zira (baseline)", "en", "built into Windows", "yes"),
]


def main():
    t = {**load("timings.json"), **load("timings-D.json")}
    asr = load("asr.json")
    keys = list(SENTENCES)
    head = "".join(f"<th>{k}<br><small>{html.escape(SENTENCES[k])}</small></th>" for k in keys)
    rows = []
    for prefix, label, langs, size, offline in VOICES:
        cells, synth, audio_s = [], [], []
        for k in keys:
            cid = f"{prefix}-{k}"
            if k[:2] not in langs.split():
                cells.append('<td class="na">-</td>')
                continue
            info = t.get(cid, {})
            if os.path.exists(os.path.join(HERE, "audio", cid + ".mp3")):
                a = asr.get(cid, {})
                cer = a.get("cer")
                heard = html.escape(a.get("heard", ""))
                badge = "" if cer is None else f'<div class="cer {"bad" if cer > 0.3 else "ok" if cer <= 0.1 else "mid"}" title="Whisper heard: {heard}">ASR error {cer:.0%}</div>'
                cells.append(f'<td><audio controls preload="none" src="audio/{cid}.mp3"></audio>{badge}<div class="heard">{heard}</div></td>')
                if "synth_s" in info:
                    synth.append(info["synth_s"])
                    if "audio_s" in info:
                        audio_s.append(info["audio_s"])
            else:
                err = html.escape(info.get("error", "not rendered"))[:90]
                cells.append(f'<td class="fail">failed<br><small>{err}</small></td>')
        if synth:
            speed = f"{sum(synth) / len(synth):.1f} s/clip"
            if audio_s:
                speed += f"<br><small>{sum(synth) / sum(audio_s):.2f}x real time</small>"
        else:
            speed = "-"
        rows.append(f"<tr><th class='v'>{html.escape(label)}</th>{''.join(cells)}"
                    f"<td>{size}</td><td>{offline}</td><td>{speed}</td></tr>")
    page = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Voice bake-off</title>
<style>
:root{{--bg:#fff;--fg:#1d1d1f;--muted:#666;--line:#ddd;--ok:#1a7f37;--mid:#9a6700;--bad:#cf222e}}
@media (prefers-color-scheme:dark){{:root{{--bg:#16171a;--fg:#e8e8ea;--muted:#999;--line:#333;--ok:#4ac26b;--mid:#d4a72c;--bad:#ff7b72}}}}
body{{background:var(--bg);color:var(--fg);font:14px/1.4 system-ui,sans-serif;margin:16px}}
.wrap{{overflow-x:auto}} table{{border-collapse:collapse}} th,td{{border:1px solid var(--line);padding:6px;vertical-align:top}}
th small{{font-weight:normal;color:var(--muted)}} th.v{{text-align:left;min-width:150px}}
audio{{width:190px;height:32px}} .na{{color:var(--muted);text-align:center}} .fail{{color:var(--bad)}}
.cer{{font-size:12px;font-weight:600}} .ok{{color:var(--ok)}} .mid{{color:var(--mid)}} .bad{{color:var(--bad)}}
.heard{{font-size:11px;color:var(--muted);max-width:190px}}
</style></head><body>
<h1>怎么去? voice bake-off</h1>
<p>Each cell plays one clip. "ASR error" is a clarity proxy: Whisper-small transcribed the clip and we counted
characters that differ from the script (lower is clearer; grey text is what it heard). Speed is seconds to
synthesise on the dev PC (CPU). Size is the one-time phone download. See README.md for listening notes.</p>
<div class="wrap"><table><tr><th>Voice</th>{head}<th>Size</th><th>Offline</th><th>Speed</th></tr>
{''.join(rows)}</table></div></body></html>"""
    with open(os.path.join(HERE, "index.html"), "w", encoding="utf-8") as f:
        f.write(page)
    print("wrote index.html")


if __name__ == "__main__":
    main()
