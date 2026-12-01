# Voice bake-off (spoken step guidance)

Six real guidance lines (3 zh, 3 en) rendered with every candidate. Open `index.html` and listen.
The audio and models are not in git; the scripts below rebuild them.

## Rebuild

```sh
pip install "piper-tts[zh]" kokoro-onnx soundfile imageio-ffmpeg faster-whisper
python fetch_models.py                 # Piper voices (HF rhasspy/piper-voices), Kokoro (GitHub)
python render_local.py                 # A Piper + B Kokoro -> audio/*.mp3, timings.json
powershell -ExecutionPolicy Bypass -File render_windows.ps1   # D System.Speech (WAV; convert with ffmpeg)
cd worker && npx wrangler dev --remote --port 8931   # C, in a second shell. NEVER deploy.
python render_cloud.py                 # C Workers AI -> audio/C-*.mp3 (needs CLOUDFLARE_ACCOUNT_ID)
python asr_check.py                    # Whisper-small clarity proxy -> asr.json
python build_page.py                   # index.html
```

## What ran

| Candidate | Voices | Phone download | Offline | Speed on this PC (CPU) |
|---|---|---|---|---|
| A Piper | zh: huayan, xiao_ya, chaowen; en: alba, amy, cori (all medium) | 60 MB per voice. xiao_ya and chaowen also need the g2pW pinyin model, +152 MB once | yes | 0.2-0.4x real time (fast); pinyin voices 0.3-1.5x |
| B Kokoro-82M | en: af_heart, bf_emma; zh: zf_xiaoxiao, zf_xiaobei | 88 MB int8 (310 MB fp32) + 0.5 MB per voice | yes | int8 about 5x slower than real time; fp32 about 3x slower |
| C Workers AI | MeloTTS failed; Deepgram Aura-2 (en only) instead | none | no | 2.6-4.1 s per line round trip |
| D Windows System.Speech | Huihui (zh), Zira (en) | built in | yes | instant |

**Failures**
- MeloTTS: Cloudflare deprecated `@cf/myshell-ai/melotts` on 2026-11-20 and it now returns error 5028. Cloudflare suggests `@cf/deepgram/aura-2-en`, which has no Chinese. I rendered the English lines with Aura-2 so C has something to hear.
- Kokoro zh: the clips render, but no one can follow them. kokoro-onnx phonemises Chinese with espeak, and Whisper heard 88-130% character errors. Kokoro's proper Chinese G2P (misaki[zh]) might fix this; I didn't test it.

## Listening notes

I can't hear audio myself. These notes come from the Whisper transcripts (`asr.json`, shown under each clip), the phoneme output and what each model is known for. **Judge warmth by ear.** The ASR score is only a fair guide to clarity.

- **Piper xiao_ya (zh):** the clearest Chinese on the phone. Lines 2 and 3 came back word-perfect. Line 1 lost "Blk" and the "M" of 901M, because the pinyin front-end drops Latin letters. A young female voice.
- **Piper chaowen (zh):** close to xiao_ya, but line 1 lost more (坐 heard as 做, "Blk" and "M" dropped). Slower pacing.
- **Piper huayan (zh):** the voice we have today, and noticeably worse. Its espeak front-end gets tones wrong: 按铃 was heard as 安陵 and 过马路 as 锅码路. It also mangled "Blk 639".
- **Windows Huihui (zh):** the most intelligible of all, with 0-24% errors (the 24% is only traditional-character output). But it's the robotic baseline. The phone's own system TTS is probably in the same class, and it's the real competitor.
- **English:** every Piper voice, both Kokoro voices, Aura-2 and Zira scored about 0% errors, so all are clear. Kokoro af_heart and Aura-2 should sound the most natural and lively. Kokoro is far too slow for a phone, and Aura-2 needs the network. Piper amy (US) and cori (GB) are the practical warm choices.
- **Every engine** stumbles on "Blk" and "901M". Whatever we choose, normalise the text before speaking it: "Blk 639" becomes 第639座 or "Block 639", and 901M becomes 九零一M.

## Recommendation (an elderly Chinese-speaking user: clarity first, warmth second)

1. **Keep the phone's system zh-CN voice as the default for Chinese, and add text normalisation now.** Nothing on-device beat the system-class voice on clarity, and it costs 0 MB.
2. **Offer Piper zh_CN-xiao_ya-medium as an optional "warmer voice" download.** Do this only after normalisation handles Latin letters and bus numbers. It's the clearest natural-sounding zh voice here, but the download is about 212 MB (60 MB model plus 152 MB g2pW), so make it opt-in on Wi-Fi.
3. **Drop huayan.** It's less clear than both alternatives.
4. **For English, use Piper en_US-amy-medium or en_GB-cori-medium** (60 MB, fast, clear). Kokoro sounds better but is too slow for a phone.
5. **Don't build on Workers AI.** MeloTTS is gone, and its replacement speaks English only.
