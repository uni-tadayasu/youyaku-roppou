#!/usr/bin/env python3
"""Generate resumable, content-addressed Mei AAC audio; no remote TTS service.

Run audio-plan.mjs first. The PCM and encoder caches stay outside the repository.
Only a complete run writes the production manifest. --sample limits synthesis
to a few representative files and writes a separate sample report.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor, as_completed
import hashlib
from importlib.metadata import version as package_version
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
ENGINE = None
SETTINGS = None
PCM_DIR = None
SAMPLE_RATE = 48000


def json_bytes(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode()


def digest(value):
    return hashlib.sha256(value).hexdigest()


def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + f".{os.getpid()}.tmp")
    temporary.write_bytes(data)
    temporary.replace(path)


def init_synth(settings, pcm_directory):
    global ENGINE, SETTINGS, PCM_DIR
    import pyopenjtalk
    ENGINE = pyopenjtalk
    SETTINGS = settings
    PCM_DIR = Path(pcm_directory)
    if package_version(settings["engine"]["package"]) != settings["engine"]["version"]:
        raise RuntimeError("Install the exact engine version in audio-requirements.txt")


def synthesize(task):
    key, text = task
    target = PCM_DIR / f"{key}.pcm"
    if target.exists() and target.stat().st_size > 2:
        return key, target.stat().st_size // 2, True
    engine, trim = SETTINGS["engine"], SETTINGS["pcm"]
    # A legal-term-safe chunk boundary can leave a standalone full stop. Keep
    # its cue and timing while treating it as punctuation rather than speech.
    if not any(character.isalnum() for character in text):
        samples = round(SAMPLE_RATE * (trim["leadMs"] + trim["trailMs"]) / 1000)
        atomic_write(target, bytes(samples * 2))
        return key, samples, False
    signal, sample_rate = ENGINE.tts(
        text, speed=engine["speed"], half_tone=engine["halfTone"],
        predict_nani=engine["predictNani"],
        use_sudachi_kanji_yomi=engine["useSudachiKanjiYomi"],
        normalize_mode=engine["normalizeMode"],
    )
    if sample_rate != SAMPLE_RATE or len(signal) == 0 or not np.isfinite(signal).all():
        raise RuntimeError(f"Invalid synthesis for {text!r}")
    voiced = np.flatnonzero(np.abs(signal) > trim["threshold"])
    if not len(voiced):
        raise RuntimeError(f"Silent synthesis for {text!r}")
    signal = signal[voiced[0]:voiced[-1] + 1]
    # The ceiling leaves AAC/resampling headroom; do not amplify quiet material.
    peak = float(np.max(np.abs(signal)))
    signal = signal * min(1.0, trim["peak"] * 32767 / peak)
    lead = round(SAMPLE_RATE * trim["leadMs"] / 1000)
    tail = round(SAMPLE_RATE * trim["trailMs"] / 1000)
    pcm = np.concatenate((np.zeros(lead), signal, np.zeros(tail)))
    pcm = np.rint(np.clip(pcm, -32768, 32767)).astype("<i2")
    atomic_write(target, pcm.tobytes())
    return key, len(pcm), False


def encode_track(task):
    track, phrase_keys, pcm_directory, encoding, encode_directory, asset_directory, fingerprint = task
    pcm_directory, encode_directory, asset_directory = map(Path, (pcm_directory, encode_directory, asset_directory))
    cache = encode_directory / f"{track['id']}-{fingerprint}.json"
    if cache.exists():
        cached = json.loads(cache.read_text())
        file = asset_directory / Path(cached["src"]).name
        if file.exists() and file.stat().st_size == cached["bytes"] and digest(file.read_bytes()) == cached["sha256"]:
            return track["id"], cached, True
    buffers, cues = [], []
    samples = 0
    for part in track["parts"]:
        data = (pcm_directory / f"{phrase_keys[part['text']]}.pcm").read_bytes()
        start = samples / SAMPLE_RATE
        samples += len(data) // 2
        cues.append({"target": part["target"], "text": part["text"], "start": round(start, 6), "end": round(samples / SAMPLE_RATE, 6)})
        buffers.append(data)
    pcm = b"".join(buffers)
    signal = np.frombuffer(pcm, dtype="<i2").astype(np.float64)
    rms = float(np.sqrt(np.mean(signal * signal)))
    peak = float(np.max(np.abs(signal)))
    if rms <= 1 or len(pcm) < 400:
        raise RuntimeError(f"Silent or empty track: {track['id']}")
    temporary = encode_directory / f"{track['id']}.{os.getpid()}.m4a"
    command = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        "-f", "s16le", "-ar", str(SAMPLE_RATE), "-ac", "1", "-i", "pipe:0",
        "-map_metadata", "-1", "-vn", "-c:a", encoding["codec"], "-profile:a", encoding["profile"],
        "-ar", str(encoding["sampleRate"]), "-ac", str(encoding["channels"]),
        "-b:a", str(encoding["bitrate"]), "-threads", "1", "-fflags", "+bitexact", "-flags:a", "+bitexact",
        "-movflags", "+faststart", str(temporary)]
    result = subprocess.run(command, input=pcm, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode:
        raise RuntimeError(f"ffmpeg failed for {track['id']}: {result.stderr.decode()}")
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
        "format=duration:stream=codec_name,sample_rate,channels", "-of", "json", str(temporary)], capture_output=True, check=True)
    info = json.loads(probe.stdout)
    stream = info["streams"][0]
    duration = float(info["format"]["duration"])
    expected = samples / SAMPLE_RATE
    if stream["codec_name"] != "aac" or int(stream["sample_rate"]) != encoding["sampleRate"] or stream["channels"] != 1:
        raise RuntimeError(f"Unexpected encoded stream: {info}")
    if abs(duration - expected) > 0.08:
        raise RuntimeError(f"AAC duration mismatch: {duration} vs {expected}")
    audio = temporary.read_bytes()
    sha = digest(audio)
    destination = asset_directory / f"{sha}.m4a"
    if len(audio) >= 10_000_000:
        raise RuntimeError(f"Audio file exceeds 10 MB: {track['id']}")
    temporary.replace(destination)
    data = {"src": f"assets/audio/{sha}.m4a", "cues": cues, "duration": duration,
        "bytes": len(audio), "sha256": sha, "pcmPeak": round(peak / 32768, 6),
        "pcmRmsDb": round(20 * math.log10(rms / 32768), 3)}
    atomic_write(cache, json_bytes(data))
    return track["id"], data, False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", type=Path, default=ROOT.parent / "audio-research/work/plan.json")
    parser.add_argument("--work-dir", type=Path, default=ROOT.parent / "audio-research/work")
    parser.add_argument("--manifest", type=Path, default=ROOT / "content/audio/manifest.json")
    parser.add_argument("--assets", type=Path, default=ROOT / "assets/audio")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--sample", type=int, default=0, help="Generate preview and this many other tracks without publishing a manifest")
    parser.add_argument("--bitrate", type=int, choices=(24000, 32000), help="Benchmark an alternate bitrate")
    args = parser.parse_args()
    if not 1 <= args.workers <= 4:
        parser.error("Use between 1 and 4 workers")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        parser.error("ffmpeg and ffprobe must be installed")
    plan = json.loads(args.plan.read_text())
    encoding = dict(plan["encoding"])
    if args.bitrate:
        encoding["bitrate"] = args.bitrate
    settings = {"engine": plan["engine"], "pcm": plan["pcm"]}
    if package_version(plan["engine"]["package"]) != plan["engine"]["version"]:
        parser.error("The installed pyopenjtalk-plus version differs from the pinned plan")
    ffmpeg = subprocess.run(["ffmpeg", "-version"], text=True, capture_output=True, check=True).stdout.splitlines()[0]
    fingerprint = digest(json_bytes({"settings": settings, "encoding": encoding, "ffmpeg": ffmpeg}))[:16]
    pcm_directory = args.work_dir / "pcm" / digest(json_bytes(settings))[:16]
    encode_directory = args.work_dir / "encoded"
    for directory in (pcm_directory, encode_directory, args.assets):
        directory.mkdir(parents=True, exist_ok=True)
    tracks = plan["tracks"]
    if args.sample:
        ids = {plan["preview"]["track"]}
        ids.update(t["id"] for t in tracks[:args.sample])
        tracks = [t for t in tracks if t["id"] in ids]
    phrases = sorted({p["text"] for t in tracks for p in t["parts"]})
    phrase_keys = {text: digest(json_bytes({"settings": settings, "text": text})) for text in phrases}
    phrase_tasks = [(phrase_keys[text], text) for text in phrases]
    started = time.monotonic()
    last_progress = started
    synthesis_samples, cache_hits = 0, 0
    print(json.dumps({"phase": "synthesis", "phrases": len(phrases), "tracks": len(tracks), "workers": args.workers}), flush=True)
    with ProcessPoolExecutor(max_workers=args.workers, initializer=init_synth, initargs=(settings, str(pcm_directory))) as pool:
        futures = [pool.submit(synthesize, task) for task in phrase_tasks]
        for count, future in enumerate(as_completed(futures), 1):
            _, samples, cached = future.result()
            synthesis_samples += samples
            cache_hits += int(cached)
            now = time.monotonic()
            if now - last_progress >= 15 or count == len(futures):
                print(json.dumps({"phase": "synthesis", "done": count, "total": len(futures), "cached": cache_hits,
                    "elapsedSeconds": round(now-started, 1), "pcmSeconds": round(synthesis_samples/SAMPLE_RATE, 1)}), flush=True)
                last_progress = now
    encoded, cache_hits = {}, 0
    last_progress = time.monotonic()
    print(json.dumps({"phase": "encoding", "tracks": len(tracks), "bitrate": encoding["bitrate"]}), flush=True)
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(encode_track, (track, phrase_keys, str(pcm_directory), encoding,
            str(encode_directory), str(args.assets), fingerprint)) for track in tracks]
        for count, future in enumerate(as_completed(futures), 1):
            track_id, data, cached = future.result()
            encoded[track_id] = data
            cache_hits += int(cached)
            now = time.monotonic()
            if now-last_progress >= 15 or count == len(futures):
                print(json.dumps({"phase": "encoding", "done": count, "total": len(futures), "cached": cache_hits,
                    "elapsedSeconds": round(now-started, 1), "bytes": sum(d["bytes"] for d in encoded.values())}), flush=True)
                last_progress = now
    unique = {data["src"]: data for data in encoded.values()}
    total_bytes = sum(d["bytes"] for d in unique.values())
    if total_bytes >= 800_000_000:
        raise RuntimeError("Audio exceeds the 800 MB budget; keep the complete site below 1 GB")
    report = {"inputHash": plan["inputHash"], "engine": plan["engine"], "pcm": plan["pcm"], "encoding": encoding,
        "ffmpeg": ffmpeg, "tracks": len(encoded), "files": len(unique), "bytes": total_bytes,
        "durationSeconds": round(sum(d["duration"] for d in unique.values()), 3),
        "minFileBytes": min(d["bytes"] for d in unique.values()), "maxFileBytes": max(d["bytes"] for d in unique.values()),
        "minDurationSeconds": min(d["duration"] for d in unique.values()), "maxDurationSeconds": max(d["duration"] for d in unique.values()),
        "maxPcmPeak": max(d["pcmPeak"] for d in unique.values()),
        "minPcmRmsDb": min(d["pcmRmsDb"] for d in unique.values()), "maxPcmRmsDb": max(d["pcmRmsDb"] for d in unique.values()),
        "elapsedSeconds": round(time.monotonic()-started, 1)}
    report_name = f"sample-{encoding['bitrate']}-report.json" if args.sample else "report.json"
    atomic_write(args.work_dir / report_name, json_bytes(report))
    if not args.sample:
        def entry(reference):
            item = encoded[reference["track"]]
            return {"src": item["src"], "cues": item["cues"]}
        manifest = {"version": 1, "voice": "mei",
            "lessons": {key: entry(value) for key, value in plan["lessons"].items()},
            "terms": {term: {"default": entry(value["default"]),
                "contexts": {law: entry(item) for law, item in value["contexts"].items()}} for term, value in plan["terms"].items()},
            "preview": entry(plan["preview"])}
        atomic_write(args.manifest, json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).encode())
        report["manifest"] = str(args.manifest)
    else:
        atomic_write(args.work_dir / f"sample-{encoding['bitrate']}-tracks.json", json_bytes(encoded))
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    main()
