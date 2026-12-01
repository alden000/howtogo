"""Download the public TTS models used by the bake-off into ./models (git-ignored).

Sources: Hugging Face rhasspy/piper-voices and GitHub thewh1teagle/kokoro-onnx releases.
Generic User-Agent only.
"""
import os
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(HERE, "models")
UA = {"User-Agent": "voice-bakeoff/1.0"}
HF = "https://huggingface.co/rhasspy/piper-voices/resolve/main/"

PIPER = [
    "zh/zh_CN/huayan/medium/zh_CN-huayan-medium",
    "zh/zh_CN/xiao_ya/medium/zh_CN-xiao_ya-medium",
    "zh/zh_CN/chaowen/medium/zh_CN-chaowen-medium",
    "en/en_GB/alba/medium/en_GB-alba-medium",
    "en/en_US/amy/medium/en_US-amy-medium",
    "en/en_GB/cori/medium/en_GB-cori-medium",
]
KOKORO = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
KOKORO_FILES = ["kokoro-v1.0.onnx", "kokoro-v1.0.int8.onnx", "voices-v1.0.bin"]


def get(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    print("fetch", os.path.basename(dest))
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req) as r, open(dest + ".part", "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    os.replace(dest + ".part", dest)


def main():
    os.makedirs(MODELS, exist_ok=True)
    for p in PIPER:
        name = p.rsplit("/", 1)[1]
        for ext in (".onnx", ".onnx.json"):
            get(HF + p + ext, os.path.join(MODELS, name + ext))
    for f in KOKORO_FILES:
        get(KOKORO + f, os.path.join(MODELS, f))


if __name__ == "__main__":
    main()
