#!/usr/bin/env python3
"""
Edits chunk 1 of the demo: animated cards, then the app footage framed as a window on the same background,
with smooth zooms, sped-up AI waits (badged), burned-in captions from the voice-over's word timings, and the voice-over.

  python3 demo/v2/edit_chunk1.py   -> demo/v2/out/chunk1.mp4
"""
import json, math, os, re, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FR = os.path.join(HERE, "frames", "chunk1")
CARDS = os.path.join(HERE, "build", "cards")
VO = os.path.join(HERE, "..", "vo", "chunk1_v4.mp3")
WORDS = json.load(open(os.path.join(HERE, "..", "vo", "chunk1_words.json")))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
FPS, W, H = 30, 1920, 1080
FONT = "/usr/share/fonts/opentype/inter/InterDisplay-SemiBold.otf"
TAIL = 0.9
AUDIO_LEN = 71.84
D = AUDIO_LEN + TAIL
APP_T = 32.3          # the app section starts here (with a crossfade from the cards)
XF = 0.45             # cards -> app crossfade

# ------------------------------------------------------------ recording timeline (seconds from the recording start)
tl = json.load(open(os.path.join(FR, "timeline.json")))
T0 = tl["t0"]
FRAMES = [(f["ts"] - T0) / 1000 for f in tl["frames"]]
FILES = [os.path.join(FR, f["file"]) for f in tl["frames"]]
M = {m["name"]: (m["ts"] - T0) / 1000 for m in tl["marks"]}
CUT = [((c["start"] - T0) / 1000, (c["end"] - T0) / 1000) for c in tl["cuts"]][0]

# window placement: the app sits in a rounded window on the card background, captions below it
WIN = (160, 36, 1760, 936)   # x0, y0, x1, y1 -> 1600 x 900
WW, WH = WIN[2] - WIN[0], WIN[3] - WIN[1]

# zoom rectangles in source pixels (16:9)
def R(cx, cy, w):
    h = w * 9 / 16
    x0 = min(max(cx - w / 2, 0), 1920 - w); y0 = min(max(cy - h / 2, 0), 1080 - h)
    return (x0, y0, x0 + w, y0 + h)
FULL = (0, 0, 1920, 1080)
R_DESC = R(1420, 500, 1150)
R_UPLOAD = R(720, 480, 1150)
R_NOTSTATED = R(1400, 860, 1080)
R_ASK = R(640, 700, 1080)
R_INPUT = R(640, 800, 1150)
R_QMODE = R(640, 740, 1080)
R_KO = R(640, 620, 1080)
R_TABLE = R(1400, 520, 1080)
R_LOCKED = R(1400, 330, 1060)

# shots: (out_start, out_end, [(src_a, src_b, out_len_or_None)], rect, badge)  -- pieces split the shot's time; None shares the rest
# out times are the voice-over's word times
SHOTS = [
    (32.30, 34.30, [(M["empty"], M["type_start"], None)], FULL, None),
    (34.30, 36.80, [(M["type_start"], M["type_end"] + 0.3, None)], R_DESC, None),
    (36.80, 39.40, [(M["upload"], M["upload"] + 2.6, None)], R_UPLOAD, None),
    (39.40, 43.70, [(M["send"] - 0.2, CUT[0], 0.7), (CUT[0], CUT[1], 1.0), (CUT[1], M["pan_top"] + 0.8, None)], FULL, ("AI drafting", (39.40 + 0.55, 39.40 + 1.85), round((CUT[1] - CUT[0]) / 1.0))),
    (43.70, 45.95, [(M["pan_top"] + 0.8, M["ask_payment"], None)], R_NOTSTATED, None),
    (45.95, 50.55, [(M["ask_payment"], M["ask_payment"] + 1.2, None)], R_ASK, None),
    (50.55, 52.55, [(M["ask_payment"] + 1.2, M["click_payment"] + 0.2, None)], R_ASK, None),
    (52.55, 53.95, [(M["hover_input"], M["hover_input"] + 1.1, None)], R_INPUT, None),
    (53.95, 60.40, [(M["hover_input"] + 1.2, M["click_qmode"] - 1.1, 4.95), (M["click_qmode"] - 1.1, M["click_qmode"] + 0.4, None)], R_QMODE, None),
    (60.40, 62.30, [(M["ask_knockout"], M["click_knockout"], None)], R_KO, None),
    (62.30, 64.60, [(M["table"] + 1.4, M["locked"], None)], R_TABLE, None),
    (64.60, D, [(M["locked"], M["end"], None)], R_LOCKED, None),
]
ZOOM_S = 0.7   # time to move between two rectangles of the same continuous shot
JUMP = {9, 10}  # shots that start with a cut (non-contiguous source): crossfade instead of a zoom move


def ease(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def src_at(t):
    """Output time -> (source time, rect, badge text or None, shot index, local t)."""
    for i, (a, b, pieces, rect, badge) in enumerate(SHOTS):
        if a <= t < b or (i == len(SHOTS) - 1 and t >= a):
            fixed = sum(p[2] for p in pieces if p[2])
            free = [p for p in pieces if not p[2]]
            share = ((b - a) - fixed) / max(len(free), 1)
            u = t - a
            for (sa, sb, L) in pieces:
                L = L or share
                if u <= L or (sa, sb, L) == pieces[-1]:
                    s = sa + (sb - sa) * min(u / L, 1.0)
                    break
                u -= L
            # rect: ease from the previous shot's rect unless this shot starts with a jump
            prev = SHOTS[i - 1][3] if i > 0 and i not in JUMP else rect
            k = ease((t - a) / ZOOM_S)
            r = tuple(p + (q - p) * k for p, q in zip(prev, rect))
            label = None
            if badge and badge[1][0] <= t < badge[1][1]:
                label = f"{badge[0]}  ·  sped up {badge[2]}×"
            return s, r, label, i, t - a
    return SHOTS[-1][2][-1][1], SHOTS[-1][3], None, len(SHOTS) - 1, 0


def frame_at(s):
    j = max(0, np.searchsorted(FRAMES, s, side="right") - 1)
    return FILES[j]


_cache = {}
def load(path):
    if path not in _cache:
        if len(_cache) > 40:
            _cache.clear()
        _cache[path] = Image.open(path).convert("RGB")
    return _cache[path]


# background and window chrome (same look as the cards)
BG = Image.open(os.path.join(CARDS, "00000.jpg")).convert("RGB")
bgclean = np.array(BG).astype(np.float32)
# the first card frame is the bare background (nothing has faded in at t=0)
BG = Image.fromarray(bgclean.astype(np.uint8))
RAD = 22
mask = Image.new("L", (WW, WH), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, WW - 1, WH - 1), RAD, fill=255)
shadow = Image.new("L", (W, H), 0); ImageDraw.Draw(shadow).rounded_rectangle((WIN[0], WIN[1] + 14, WIN[2], WIN[3] + 14), RAD, fill=90)
shadow = shadow.filter(ImageFilter.GaussianBlur(28))
BASE = Image.composite(Image.new("RGB", (W, H), (40, 30, 90)), BG, shadow)
border = Image.new("RGBA", (WW, WH), (0, 0, 0, 0)); ImageDraw.Draw(border).rounded_rectangle((0, 0, WW - 1, WH - 1), RAD, outline=(225, 221, 240, 255), width=2)
BADGE_FONT = ImageFont.truetype(FONT, 26)


def app_frame(t):
    s, r, label, i, lt = src_at(t)
    img = load(frame_at(s)).crop(tuple(int(round(v)) for v in r)).resize((WW, WH), Image.LANCZOS)
    if i in JUMP and lt < 0.3:   # short crossfade across a cut
        s0, r0, *_ = src_at(SHOTS[i][0] - 1 / FPS)
        prev = load(frame_at(s0)).crop(tuple(int(round(v)) for v in r0)).resize((WW, WH), Image.LANCZOS)
        img = Image.blend(prev, img, ease(lt / 0.3))
    out = BASE.copy()
    out.paste(img, (WIN[0], WIN[1]), mask)
    out.paste(border, (WIN[0], WIN[1]), border)
    if label:
        d = ImageDraw.Draw(out)
        tw = d.textlength(label, font=BADGE_FONT)
        x1 = WIN[2] - 28; x0 = x1 - tw - 56; y0 = WIN[1] + 26
        d.rounded_rectangle((x0, y0, x1, y0 + 52), 26, fill=(20, 17, 43))
        d.ellipse((x0 + 20, y0 + 20, x0 + 32, y0 + 32), fill=(155, 56, 252))
        d.text((x0 + 42, y0 + 11), label, font=BADGE_FONT, fill=(255, 255, 255))
    return out


def card_frame(t):
    k = min(int(round(t * FPS)), len(os.listdir(CARDS)) - 1)
    return Image.open(os.path.join(CARDS, f"{k:05d}.jpg")).convert("RGB")


# ------------------------------------------------------------ captions (ASS) from the word timings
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
    fix = {"air change assignment,": "Aerchain's assignment,", "kill the code spreadsheet.": "Kill the Quote Spreadsheet.", "copilot": "co-pilot", "knock out,": "knockout,", "excel": "Excel", "30 items,": "thirty items,", "4 crore": "four crore", "5 suppliers": "Five suppliers", "in 5 different": "in five different", "publish": "Publish"}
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
    p = os.path.join(OUT, "chunk1.ass"); open(p, "w").write("\n".join(ass) + "\n")
    srt = []
    for k, (a, b, text) in enumerate(ev, 1):
        f = lambda t: f"{int(t // 3600):02d}:{int(t % 3600 // 60):02d}:{int(t % 60):02d},{int(round((t % 1) * 1000)):03d}"
        srt += [str(k), f"{f(a)} --> {f(b)}", text, ""]
    open(os.path.join(OUT, "chunk1.srt"), "w").write("\n".join(srt))
    return p


def main():
    ass = captions()
    n = int(round(D * FPS))
    silent = os.path.join(OUT, "chunk1_silent.mp4")
    enc = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", silent], stdin=subprocess.PIPE)
    for k in range(n):
        t = k / FPS
        if t < APP_T:
            img = card_frame(t)
        elif t < APP_T + XF:
            img = Image.blend(card_frame(t), app_frame(t), ease((t - APP_T) / XF))
        else:
            img = app_frame(t)
        if t > D - 0.5:   # fade out at the end of the chunk
            img = Image.blend(img, Image.new("RGB", (W, H), (246, 245, 251)), ease((t - (D - 0.5)) / 0.5))
        enc.stdin.write(img.tobytes())
        if k % 300 == 0:
            print("frame", k, "of", n, flush=True)
    enc.stdin.close(); enc.wait()
    final = os.path.join(OUT, "chunk1.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", silent, "-i", VO, "-filter_complex",
                    f"[0:v]ass={ass}[v];[1:a]apad=pad_dur={TAIL},afade=t=out:st={D - 0.4:.2f}:d=0.4[a]", "-map", "[v]", "-map", "[a]",
                    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-c:a", "aac", "-b:a", "192k", "-t", f"{D:.2f}", "-movflags", "+faststart", final], check=True)
    print("wrote", final)


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1 and sys.argv[1] == "--stills":
        for t in map(float, sys.argv[2].split(",")):
            (card_frame(t) if t < APP_T else app_frame(t)).save(os.path.join(OUT, f"still_{t}.png"))
    else:
        main()
