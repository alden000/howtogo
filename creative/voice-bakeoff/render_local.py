"""Render the guidance sentences with the on-device candidates (A Piper, B Kokoro).

Writes audio/<id>.mp3 and merges timings into timings.json.
Usage: python render_local.py [A] [B]
"""
import json
import os
import subprocess
import sys
import time
import wave

import imageio_ffmpeg
import numpy as np
import soundfile as sf

from sentences import SENTENCES

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(HERE, "models")
AUDIO = os.path.join(HERE, "audio")
TIMINGS = os.path.join(HERE, "timings.json")
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

PIPER_VOICES = {  # short name -> (model, langs)
    "huayan": ("zh_CN-huayan-medium", ["zh"]),
    "xiaoya": ("zh_CN-xiao_ya-medium", ["zh"]),
    "chaowen": ("zh_CN-chaowen-medium", ["zh"]),
    "alba": ("en_GB-alba-medium", ["en"]),
    "amy": ("en_US-amy-medium", ["en"]),
    "cori": ("en_GB-cori-medium", ["en"]),
}
KOKORO_VOICES = {  # short name -> (voice id, lang code, langs)
    "heart": ("af_heart", "en-us", ["en"]),
    "emma": ("bf_emma", "en-gb", ["en"]),
    "xiaoxiao": ("zf_xiaoxiao", "cmn", ["zh"]),
    "xiaobei": ("zf_xiaobei", "cmn", ["zh"]),
}


def load_timings():
    if os.path.exists(TIMINGS):
        with open(TIMINGS, encoding="utf-8") as f:
            return json.load(f)
    return {}


def save_timings(t):
    with open(TIMINGS, "w", encoding="utf-8") as f:
        json.dump(t, f, indent=1, ensure_ascii=False)


def to_mp3(wav_path, mp3_path):
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-i", wav_path,
                    "-codec:a", "libmp3lame", "-q:a", "3", mp3_path], check=True)
    os.remove(wav_path)


def wav_seconds(path):
    info = sf.info(path)
    return info.frames / info.samplerate


def run_piper(timings):
    from piper import PiperVoice
    for short, (model, langs) in PIPER_VOICES.items():
        voice = PiperVoice.load(os.path.join(MODELS, model + ".onnx"), download_dir=MODELS)
        for key, text in SENTENCES.items():
            if key[:2] not in langs:
                continue
            cid = f"A-piper-{short}-{key}"
            wav_path = os.path.join(AUDIO, cid + ".wav")
            try:
                t0 = time.perf_counter()
                with wave.open(wav_path, "wb") as wf:
                    voice.synthesize_wav(text, wf)
                dt = time.perf_counter() - t0
                dur = wav_seconds(wav_path)
                to_mp3(wav_path, os.path.join(AUDIO, cid + ".mp3"))
                timings[cid] = {"synth_s": round(dt, 2), "audio_s": round(dur, 2)}
                print(cid, timings[cid])
            except Exception as e:  # noqa: BLE001
                timings[cid] = {"error": str(e)[:200]}
                print(cid, "FAILED", e)


def run_kokoro(timings):
    from kokoro_onnx import Kokoro
    kokoro = Kokoro(os.path.join(MODELS, "kokoro-v1.0.int8.onnx"),
                    os.path.join(MODELS, "voices-v1.0.bin"))
    for short, (vid, lang, langs) in KOKORO_VOICES.items():
        for key, text in SENTENCES.items():
            if key[:2] not in langs:
                continue
            cid = f"B-kokoro-{short}-{key}"
            wav_path = os.path.join(AUDIO, cid + ".wav")
            try:
                t0 = time.perf_counter()
                samples, sr = kokoro.create(text, voice=vid, speed=1.0, lang=lang)
                dt = time.perf_counter() - t0
                sf.write(wav_path, np.asarray(samples), sr)
                dur = len(samples) / sr
                to_mp3(wav_path, os.path.join(AUDIO, cid + ".mp3"))
                timings[cid] = {"synth_s": round(dt, 2), "audio_s": round(dur, 2)}
                print(cid, timings[cid])
            except Exception as e:  # noqa: BLE001
                timings[cid] = {"error": str(e)[:200]}
                print(cid, "FAILED", e)


def main():
    os.makedirs(AUDIO, exist_ok=True)
    which = set(sys.argv[1:]) or {"A", "B"}
    timings = load_timings()
    if "A" in which:
        run_piper(timings)
    if "B" in which:
        run_kokoro(timings)
    save_timings(timings)


if __name__ == "__main__":
    main()
