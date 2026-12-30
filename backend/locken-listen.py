import json
import sys
from time import monotonic
from collections import deque

import numpy as np
import sounddevice as sd
from faster_whisper import WhisperModel


def emit(**event):
    print(json.dumps(event), flush=True)


def transcribe(model, audio):
    peak = float(np.max(np.abs(audio)))
    if 0 < peak < .72:
        audio = audio * min(4.0, .72 / peak)
    # Keep actions out of the hint. Whisper may echo them on a short wake utterance.
    segments, _ = model.transcribe(
        audio, language="ar", beam_size=3, vad_filter=True,
        condition_on_previous_text=False, hotwords="يا لوكين، Hey Locken",
    )
    return " ".join(segment.text.strip() for segment in segments).strip()


def listen(model_path, check=False):
    model = WhisperModel(model_path, device="cpu", compute_type="int8", cpu_threads=2, local_files_only=True)
    if check:
        sd.check_input_settings(samplerate=16000, channels=1, dtype="float32")
        emit(ready=True)
        return
    pre_roll = deque(maxlen=4)
    floor = .0025
    voiced = 0
    steady = baseline = 0
    utterance = []
    quiet = 0
    levels = []
    with sd.InputStream(samplerate=16000, channels=1, dtype="float32", blocksize=1600) as microphone:
        emit(ready=True)
        while True:
            samples, overflow = microphone.read(1600)
            if overflow:
                utterance.clear()
                pre_roll.clear()
                quiet = voiced = 0
            samples = samples[:, 0]
            rms = float(np.sqrt(np.mean(samples * samples)))
            if not baseline or abs(rms - baseline) > baseline * .12:
                baseline, steady = rms, 0
            steady += 1
            if utterance and baseline < .025 and steady >= 13 and steady >= voiced:
                floor = baseline
                utterance.clear()
                quiet = voiced = 0
                continue
            levels.append(rms)
            if len(levels) == 4:
                emit(level=min(100, round(max(levels) * 1000)))
                levels.clear()
            threshold = max(.0045, floor * 2.4)
            loud = rms > threshold * (.68 if utterance else 1)
            if not utterance and not loud:
                floor += .2 * (rms - floor)
                pre_roll.append(samples)
                continue
            if not utterance:
                started = monotonic() - .1
                utterance.extend(pre_roll)
                pre_roll.clear()
            utterance.append(samples)
            voiced += int(loud)
            quiet = 0 if loud else quiet + 1
            if quiet < 8 and len(utterance) < 120:
                continue
            if voiced < 2:
                utterance.clear()
                quiet = voiced = 0
                continue
            audio = np.concatenate(utterance)
            utterance.clear()
            quiet = voiced = 0
            phrase = transcribe(model, audio)
            if phrase:
                emit(text=phrase, started=started)
            available = microphone.read_available
            if available:
                microphone.read(available)


if __name__ == "__main__":
    try:
        listen(sys.argv[1], "--check" in sys.argv[2:])
    except Exception as error:
        emit(error=str(error))
        sys.exit(1)
