#!/usr/bin/env python3
"""
Lays voice-over clips onto the finished video, each at its own start time.

  python3 demo/add_voice.py <folder with 01.mp3, 02.mp3, ...> [video]

Clip names follow the ids in demo/out/vo_lines.json (one clip per line, generated in ElevenLabs).
Writes demo/out/demo_with_voice.mp4 and warns about any clip longer than its slot.
"""
import json, os, subprocess, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "out")
folder = sys.argv[1]
video = sys.argv[2] if len(sys.argv) > 2 else os.path.join(OUT, "demo_captioned.mp4")
lines = json.load(open(os.path.join(OUT, "vo_lines.json")))

inputs, filters, labels = ["-i", video], [], []
for v in lines:
    f = next((os.path.join(folder, v["id"] + ext) for ext in (".mp3", ".wav", ".m4a") if os.path.exists(os.path.join(folder, v["id"] + ext))), None)
    if not f:
        print("missing clip", v["id"]); continue
    d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout or 0)
    if d > v["max_seconds"] + 0.3:
        print(f"clip {v['id']} is {d:.1f}s, slot is {v['max_seconds']:.1f}s: it will overlap the next line (speed it up or shorten the text)")
    n = len(inputs) // 2
    inputs += ["-i", f]
    ms = int(v["start"] * 1000)
    filters.append(f"[{n}:a]adelay={ms}|{ms},aresample=48000[a{n}]")
    labels.append(f"[a{n}]")
filters.append("".join(labels) + f"amix=inputs={len(labels)}:normalize=0,loudnorm=I=-16:TP=-1.5[vo]")
outp = os.path.join(OUT, "demo_with_voice.mp4")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", ";".join(filters), "-map", "0:v", "-map", "[vo]",
                "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", outp], check=True)
print("wrote", outp)
