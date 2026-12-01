"""Clarity proxy: transcribe every clip with Whisper (faster-whisper "small", CPU int8) and
score character error rate against the script. Lower = easier to understand.
Not a listening test, but it catches mumbled numbers, dropped letters and wrong tones.
Writes asr.json.
"""
import glob
import json
import os
import re
import subprocess
import unicodedata

import imageio_ffmpeg
import numpy as np

from faster_whisper import WhisperModel

from sentences import SENTENCES

HERE = os.path.dirname(os.path.abspath(__file__))
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

NUM_WORDS = {"two hundred": "200", "九百零一": "901", "六百三十九": "639", "两百": "200", "二百": "200"}


def norm(s):
    s = unicodedata.normalize("NFKC", s).lower()
    for k, v in NUM_WORDS.items():
        s = s.replace(k, v)
    s = s.replace("block", "blk").replace("meters", "metres")
    return re.sub(r"[\W_]+", "", s)


def cer(ref, hyp):
    r, h = norm(ref), norm(hyp)
    d = list(range(len(h) + 1))
    for i, rc in enumerate(r, 1):
        prev, d[0] = d[0], i
        for j, hc in enumerate(h, 1):
            prev, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, prev + (rc != hc))
    return d[len(h)] / max(1, len(r))


def load16k(path):
    raw = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-loglevel", "error", "-i", path,
                          "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def main():
    model = WhisperModel("small", device="cpu", compute_type="int8")
    out = {}
    for path in sorted(glob.glob(os.path.join(HERE, "audio", "*.mp3"))):
        cid = os.path.basename(path)[:-4]
        key = cid.rsplit("-", 1)[1]
        segs, _ = model.transcribe(load16k(path), language=key[:2], beam_size=5)
        text = "".join(s.text for s in segs).strip()
        out[cid] = {"heard": text, "cer": round(cer(SENTENCES[key], text), 2)}
        print(cid, out[cid]["cer"], text)
    with open(os.path.join(HERE, "asr.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
