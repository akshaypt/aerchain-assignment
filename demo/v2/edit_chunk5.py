#!/usr/bin/env python3
"""
Edits chunk 5 of the demo (cards only): how it was tested, and the close.
  python3 demo/v2/edit_chunk5.py   -> demo/v2/out/chunk5.mp4
"""
import json, os, re, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
CARDS = os.path.join(HERE, "build", "cards5")
VO = os.path.join(HERE, "..", "vo", "chunk5_v4.mp3")
WORDS = json.load(open(os.path.join(HERE, "..", "vo", "chunk5_words.json")))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
FPS, W, H = 30, 1920, 1080
D = 45.62

def captions():
    words = [w for w in WORDS if w["w"]]
    sents, cur = [], []
    for w in words:
        cur.append(w)
        if re.search(r"[.?!]$", w["w"]):
            sents.append(cur); cur = []
    if cur:
        sents.append(cur)
    MAXC = 54
    def split(ws):
        text = " ".join(x["w"] for x in ws)
        if len(text) <= MAXC or len(ws) < 4:
            return [ws]
        # break at the comma nearest the middle, else at the word nearest the middle
        mid = len(text) / 2; pos = 0; best = None
        for k, x in enumerate(ws[:-1]):
            pos += len(x["w"]) + 1
            score = abs(pos - mid) - (14 if re.search(r"[,:;]$", x["w"]) else 0) + (12 if x["w"].lower() in ("a", "an", "the", "is", "to", "of", "it", "in", "and", "or", "with") else 0)
            if best is None or score < best[0]:
                best = (score, k)
        k = best[1]
        return split(ws[:k + 1]) + split(ws[k + 1:])
    lines = [part for sw in sents for part in split(sw)]
    fix = {"201": "201", "out of 205": "out of 205", "8 real gaps": "eight real gaps", "all 8": "all eight", "50 quotes": "Fifty quotes", "5 formats": "five formats", "PDF's": "PDFs", "4 crore": "four crore", "Blurred and": "blurred and"}
    ev = []
    for k, ln in enumerate(lines):
        a = ln[0]["s"]; b = (lines[k + 1][0]["s"] - 0.05) if k + 1 < len(lines) else ln[-1]["e"] + 0.6
        b = min(b, ln[-1]["e"] + 0.8)
        text = " ".join(x["w"] for x in ln)
        for x, y in fix.items():
            text = text.replace(x, y)
        text = re.sub(r"\bair change\b", "Aerchain's", text)
        ev.append((a, b, text))
    def ts(t):
        return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"
    ass = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "", "[V4+ Styles]",
           "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
           "Style: Cap,Inter Display,44,&H00FFFFFF,&H00FFFFFF,&H6E2B1114,&H00000000,-1,0,0,0,100,100,0,0,3,14,0,2,200,200,46,1",
           "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    for a, b, text in ev:
        ass.append(f"Dialogue: 0,{ts(a)},{ts(b)},Cap,,0,0,0,,{{\\fad(120,120)}}{text}")
    p = os.path.join(OUT, "chunk5.ass"); open(p, "w").write("\n".join(ass) + "\n")
    srt = []
    for k, (a, b, text) in enumerate(ev, 1):
        f = lambda t: f"{int(t // 3600):02d}:{int(t % 3600 // 60):02d}:{int(t % 60):02d},{int(round((t % 1) * 1000)):03d}"
        srt += [str(k), f"{f(a)} --> {f(b)}", text, ""]
    open(os.path.join(OUT, "chunk5.srt"), "w").write("\n".join(srt))
    return p



def main():
    ass = captions()
    final = os.path.join(OUT, "chunk5.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", os.path.join(CARDS, "%05d.jpg"), "-i", VO, "-filter_complex",
                    f"[0:v]format=yuv420p,ass={ass},fade=t=out:st={D - 0.6:.2f}:d=0.6:color=0xf6f5fb,format=yuv420p[v];[1:a]apad=pad_dur=1.0,afade=t=out:st={D - 0.4:.2f}:d=0.4[a]", "-map", "[v]", "-map", "[a]",
                    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", str(FPS), "-c:a", "aac", "-b:a", "192k", "-t", f"{D:.2f}", "-movflags", "+faststart", final], check=True)
    print("wrote", final)


if __name__ == "__main__":
    main()
