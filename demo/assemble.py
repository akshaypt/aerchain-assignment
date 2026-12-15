#!/usr/bin/env python3
"""
Edits the recorded scenes and slides into the demo video.

  python3 demo/assemble.py            -> demo/out/demo_captioned.mp4, demo_clean.mp4, captions.srt, voiceover_script.md, vo_lines.json

How time is decided:
  - each narration line (demo/narration.json) needs words / WPM seconds plus a short breath;
  - the recorded beat plays at real speed, except AI waits ("cuts"), which are squeezed to CUT_S and badged "sped up";
  - if the line needs longer than the beat, the beat's last frame is held; if the beat is longer, the screen just keeps moving.
So the captions (and a voice-over generated from the same lines) always fit the picture.
"""
import json, os, re, subprocess, shutil, math

ROOT = os.path.dirname(os.path.abspath(__file__))
B = os.path.join(ROOT, "build")
OUT = os.path.join(ROOT, "out")
TMP = os.path.join(B, "assemble")
FPS = 30
WPM = 145          # target voice-over pace (plain, unhurried)
BREATH = 0.6       # pause after each line
CUT_S = 2.5        # an AI wait plays back in this many seconds
FADE = 0.25

N = json.load(open(os.path.join(ROOT, "narration.json")))

ORDER = [
    ("slide", "title", None),
    ("slide", "problem", None),
    ("scene", "draft", "1 · Write the RFQ"),
    ("scene", "responses", "2 · Quotes in any format"),
    ("scene", "grid", "3 · Apples to apples"),
    ("scene", "review", "4 · What needs a human"),
    ("scene", "analyst", "5 · Ask the AI analyst"),
    ("scene", "award", "6 · The award decision"),
    ("slide", "tests1", "7 · How I tested it"),
    ("slide", "tests2", None),
    ("slide", "close", None),
]


def need(text):
    return len(text.split()) / WPM * 60 + BREATH


def say_for(orig):
    if orig not in N["beats"]:
        raise SystemExit(f"no narration for beat: {orig!r}")
    return N["beats"][orig]


def scene_plan(name):
    """Returns (frames list of (file, out_dur)), lines [(t_out, dur, text)], fast [(t0, t1)] relative to the clip."""
    tl = json.load(open(os.path.join(B, "frames", name, "timeline.json")))
    frames = tl["frames"]
    ts = [f["ts"] for f in frames]
    # segments: (src_a, src_b, out_len); src_a == src_b means hold that instant
    segs, lines, fast = [], [], []
    t_out = 0.0

    def add(a, b, out_len, kind="normal"):
        nonlocal t_out
        if out_len <= 0.001:
            return
        segs.append((a, b, out_len))
        if kind == "fast":
            fast.append((t_out, t_out + out_len))
        t_out += out_len

    beats = tl["beats"]
    cursor = tl["t0"]
    for bt in beats:
        if bt["start"] > cursor:
            add(cursor, bt["start"], (bt["start"] - cursor) / 1000)
        start_out = t_out
        cuts = [c for c in tl["cuts"] if c["start"] >= bt["start"] - 5 and c["end"] <= bt["end"] + 5]
        p = bt["start"]
        for c in cuts:
            add(p, c["start"], (c["start"] - p) / 1000)
            dur = (c["end"] - c["start"]) / 1000
            add(c["start"], c["end"], min(dur, CUT_S), "fast" if dur > CUT_S + 0.3 else "normal")
            p = c["end"]
        add(p, bt["end"], (bt["end"] - p) / 1000)
        text = say_for(bt["say"])
        n = need(text)
        if t_out - start_out < n:
            add(bt["end"], bt["end"], n - (t_out - start_out))
        lines.append((start_out + 0.15, n - BREATH, text))
        cursor = bt["end"]
    if tl["end"] > cursor:
        add(cursor, tl["end"], min((tl["end"] - cursor) / 1000, 1.5))

    # sample the timeline at FPS and pick the latest recorded frame at each instant
    out = []
    total = sum(s[2] for s in segs)
    nfr = int(round(total * FPS))
    seg_i, seg_t0 = 0, 0.0
    j = 0
    for k in range(nfr):
        t = k / FPS
        while seg_i < len(segs) - 1 and t >= seg_t0 + segs[seg_i][2]:
            seg_t0 += segs[seg_i][2]
            seg_i += 1
        a, b, L = segs[seg_i]
        src = a + (b - a) * min(1.0, (t - seg_t0) / L) if b > a else a
        while j < len(ts) - 1 and ts[j + 1] <= src:
            j += 1
        while j > 0 and ts[j] > src:
            j -= 1
        f = frames[j]["file"]
        if out and out[-1][0] == f:
            out[-1][1] += 1
        else:
            out.append([f, 1])
    return [(f, c / FPS) for f, c in out], lines, fast, nfr / FPS


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        print(r.stderr[-3000:])
        raise SystemExit("ffmpeg failed")


def render_scene(name, frames, dur, outp):
    lst = os.path.join(TMP, f"{name}.ffconcat")
    d = os.path.join(B, "frames", name)
    with open(lst, "w") as fh:
        fh.write("ffconcat version 1.0\n")
        for f, du in frames:
            fh.write(f"file '{os.path.join(d, f)}'\nduration {du:.6f}\n")
        fh.write(f"file '{os.path.join(d, frames[-1][0])}'\n")
    vf = f"scale=1920:1080:flags=lanczos,fps={FPS},format=yuv420p,fade=t=in:st=0:d={FADE},fade=t=out:st={dur - FADE:.3f}:d={FADE}"
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-vf", vf, "-t", f"{dur:.3f}",
         "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-r", str(FPS), outp])


def render_still(img, dur, outp):
    vf = f"scale=1920:1080:flags=lanczos,format=yuv420p,fade=t=in:st=0:d={FADE * 2},fade=t=out:st={dur - FADE:.3f}:d={FADE}"
    run(["ffmpeg", "-y", "-loglevel", "error", "-loop", "1", "-framerate", str(FPS), "-i", img, "-vf", vf, "-t", f"{dur:.3f}",
         "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-r", str(FPS), outp])


def chunks(text, maxc=64):
    """Caption chunks: one line each. Sentences first, then whole clauses packed up to maxc, words only as a last resort."""
    out = []
    for sent in re.split(r"(?<=[.?!])\s+", text.strip()):
        clauses = re.split(r"(?<=[,:;])\s+", sent)
        cur = ""
        for cl in clauses:
            if len(cl) > maxc:
                if cur:
                    out.append(cur); cur = ""
                words = cl.split()
                k = math.ceil(len(cl) / maxc)
                target = len(cl) / k
                w = ""
                for word in words:
                    if w and len(w) + 1 + len(word) > target + 6:
                        out.append(w); w = word
                    else:
                        w = f"{w} {word}".strip()
                cur = w
            elif cur and len(cur) + 1 + len(cl) > maxc:
                out.append(cur); cur = cl
            else:
                cur = f"{cur} {cl}".strip()
        if cur:
            out.append(cur)
    merged = []
    for c in out:
        if merged and len(c) < 16 and len(merged[-1]) + 1 + len(c) <= maxc + 8:
            merged[-1] += " " + c
        else:
            merged.append(c)
    return merged


def ts_ass(t):
    h = int(t // 3600); m = int(t % 3600 // 60); s = t % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def ts_srt(t):
    ms = int(round(t * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def ass_escape(s):
    return s.replace("{", "(").replace("}", ")")


def main():
    shutil.rmtree(TMP, ignore_errors=True)
    os.makedirs(TMP, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    clips, lines, fast, chapters = [], [], [], []
    t = 0.0
    for kind, name, chapter in ORDER:
        outp = os.path.join(TMP, f"{len(clips):02d}_{name}.mp4")
        if kind == "slide":
            text = N["slides"][name]
            dur = need(text) + 0.9
            render_still(os.path.join(B, f"slide_{name}.png"), dur, outp)
            lines.append((t + 0.5, need(text) - BREATH, text, name))
        else:
            frames, ln, fs, dur = scene_plan(name)
            render_scene(name, frames, dur, outp)
            for (a, d, tx) in ln:
                lines.append((t + a, d, tx, name))
            for (a, b) in fs:
                fast.append((t + a, t + b))
        if chapter:
            chapters.append((t + 0.3, min(4.0, dur - 0.5), chapter))
        print(f"{name:10s} {dur:6.1f}s  at {t:6.1f}s")
        clips.append(outp)
        t += dur
    total = t

    # join
    lst = os.path.join(TMP, "all.txt")
    with open(lst, "w") as fh:
        for c in clips:
            fh.write(f"file '{c}'\n")
    clean = os.path.join(OUT, "demo_clean.mp4")
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", "-movflags", "+faststart", clean])

    # captions (ASS for burn-in, SRT to upload alongside)
    caps = []
    for (a, d, tx, _) in lines:
        cs = chunks(tx)
        tot = sum(len(c) for c in cs)
        tt = a
        for c in cs:
            du = d * len(c) / tot
            caps.append((tt, tt + du - 0.04, c))
            tt += du
    ass = [
        "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1920", "PlayResY: 1080", "WrapStyle: 2", "ScaledBorderAndShadow: yes", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: Cap,Inter SemiBold,46,&H00FFFFFF,&H00FFFFFF,&H28141018,&H28141018,0,0,0,0,100,100,0,0,3,16,0,2,120,120,56,1",
        "Style: Chap,Inter SemiBold,34,&H00FFFFFF,&H00FFFFFF,&H00D81643,&H00D81643,0,0,0,0,100,100,0,0,3,14,0,7,36,36,26,1",
        "Style: Fast,Inter SemiBold,30,&H00141018,&H00141018,&H0000C8FF,&H0000C8FF,0,0,0,0,100,100,0,0,3,12,0,9,36,36,26,1",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for (a, b, c) in caps:
        ass.append(f"Dialogue: 2,{ts_ass(a)},{ts_ass(b)},Cap,,0,0,0,,{ass_escape(c)}")
    for (a, d, c) in chapters:
        ass.append(f"Dialogue: 1,{ts_ass(a)},{ts_ass(a + d)},Chap,,0,0,0,,{{\\fad(300,400)}}{ass_escape(c)}")
    for (a, b) in fast:
        ass.append(f"Dialogue: 1,{ts_ass(a)},{ts_ass(b)},Fast,,0,0,0,,{{\\fad(150,150)}}AI working · sped up")
    assp = os.path.join(TMP, "captions.ass")
    open(assp, "w").write("\n".join(ass) + "\n")
    with open(os.path.join(OUT, "captions.srt"), "w") as fh:
        for i, (a, b, c) in enumerate(caps, 1):
            fh.write(f"{i}\n{ts_srt(a)} --> {ts_srt(b)}\n{c}\n\n")

    capd = os.path.join(OUT, "demo_captioned.mp4")
    run(["ffmpeg", "-y", "-loglevel", "error", "-i", clean, "-vf", f"ass={assp}:fontsdir=/usr/share/fonts/opentype/inter",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-movflags", "+faststart", capd])

    # voice-over script and per-line timings (for ElevenLabs, then demo/add_voice.py)
    vo = [{"id": f"{i + 1:02d}", "start": round(a, 2), "max_seconds": round(d + BREATH - 0.1, 2), "scene": s, "text": tx}
          for i, (a, d, tx, s) in enumerate(lines)]
    json.dump(vo, open(os.path.join(OUT, "vo_lines.json"), "w"), indent=1, ensure_ascii=False)
    with open(os.path.join(OUT, "voiceover_script.md"), "w") as fh:
        fh.write(f"# Voice-over script\n\nTotal length {int(total // 60)}:{int(total % 60):02d}. Pace about {WPM} words a minute: calm, friendly, like explaining to a colleague.\n")
        fh.write("Each line starts at the time shown. Keep each line within its time so it does not run into the next.\n\n")
        fh.write("| # | Starts | Max | Line |\n|---|---|---|---|\n")
        for v in vo:
            fh.write(f"| {v['id']} | {int(v['start'] // 60)}:{v['start'] % 60:04.1f} | {v['max_seconds']:.1f}s | {v['text']} |\n")
        fh.write("\n## Full script (paste into ElevenLabs as one piece if you prefer)\n\n")
        cur = None
        for v in vo:
            if v["scene"] != cur:
                fh.write("\n")
                cur = v["scene"]
            fh.write(v["text"] + " ")
        fh.write("\n")
    print(f"total {total:.1f}s -> {capd}")


if __name__ == "__main__":
    main()
