#!/usr/bin/env python3
"""
Edits chunk 2 of the demo: app footage framed as a window on the same background,
with smooth zooms, sped-up AI waits (badged), burned-in captions from the voice-over's word timings, and the voice-over.

  python3 demo/v2/edit_chunk2.py   -> demo/v2/out/chunk2.mp4
"""
import json, math, os, re, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FR = os.path.join(HERE, "frames", "chunk2")
CARDS = os.path.join(HERE, "build", "cards")      # background
CARDS2 = os.path.join(HERE, "build", "cards2")   # the "AI reads, code calculates" card
VO = os.path.join(HERE, "..", "vo", "chunk2_v4.mp3")
WORDS = json.load(open(os.path.join(HERE, "..", "vo", "chunk2_words.json")))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
FPS, W, H = 30, 1920, 1080
FONT = "/usr/share/fonts/opentype/inter/InterDisplay-SemiBold.otf"
TAIL = 0.9
AUDIO_LEN = 60.48
D = AUDIO_LEN + TAIL
CARD_A, CARD_B = 21.6, 26.6   # the card sits over this span
XF = 0.45             # cards -> app crossfade

# ------------------------------------------------------------ recording timeline (seconds from the recording start)
tl = json.load(open(os.path.join(FR, "timeline.json")))
T0 = tl["t0"]
FRAMES = [(f["ts"] - T0) / 1000 for f in tl["frames"]]
FILES = [os.path.join(FR, f["file"]) for f in tl["frames"]]
M = {m["name"]: (m["ts"] - T0) / 1000 for m in tl["marks"]}


# window placement: the app sits in a rounded window on the card background, captions below it
WIN = (160, 36, 1760, 936)   # x0, y0, x1, y1 -> 1600 x 900
WW, WH = WIN[2] - WIN[0], WIN[3] - WIN[1]

# zoom rectangles in source pixels (16:9)
def R(cx, cy, w):
    h = w * 9 / 16
    x0 = min(max(cx - w / 2, 0), 1920 - w); y0 = min(max(cy - h / 2, 0), 1080 - h)
    return (x0, y0, x0 + w, y0 + h)
FULL = (0, 0, 1920, 1080)
LIST = R(940, 470, 1400)
R_FILES = R(820, 470, 1150)
SHEET = R(1480, 520, 1150)
GRID = R(1110, 620, 1620)
DRAWER = R(1510, 540, 1150)
CALC = R(1510, 470, 1000)
P = 0.3  # the cursor reaches a row this long after its mark
SHOTS = [
    (0.0, 4.4, [(M["list"], M["fmt_Deccan"] + P, None)], LIST, None),
    (4.4, 5.6, [(M["fmt_Deccan"] + P, M["fmt_Zentrix"] + P, None)], R_FILES, None),
    (5.6, 6.7, [(M["fmt_Zentrix"] + P, M["fmt_Mekong"] + P, None)], R_FILES, None),
    (6.7, 8.3, [(M["fmt_Mekong"] + P, M["fmt_Kesarwadi"] + P, None)], R_FILES, None),
    (8.3, 10.1, [(M["fmt_Kesarwadi"] + P, M["fmt_Indrayani"] + P, None)], R_FILES, None),
    (10.1, 13.45, [(M["fmt_Indrayani"] + P, M["open"], None)], R_FILES, None),
    (13.45, 15.6, [(M["open"], M["extracted"], None)], SHEET, None),
    (15.6, 18.9, [(M["extracted"], M["ex_terms"], None)], SHEET, None),
    (18.9, 21.6, [(M["ex_questions"], M["close"], None)], SHEET, None),
    (21.6, 26.6, [(M["close"] - 0.4, M["close"] - 0.3, None)], SHEET, None),
    (26.6, 29.1, [(M["as_quoted"] - 0.3, M["q_Deccan"] + P, None)], GRID, None),
    (29.1, 30.7, [(M["q_Deccan"] + P, M["q_Mekong"] + P, None)], R(1000, 620, 1100), None),
    (30.7, 31.75, [(M["q_Mekong"] + P, M["q_Indrayani"], None)], R(1310, 620, 1100), None),
    (31.75, 33.0, [(M["q_Indrayani"], M["q_Indrayani"] + 1.7, None)], R(1400, 620, 1100), None),
    (33.0, 37.2, [(M["normalized"] - 0.2, M["normalized"] + 1.6, None)], GRID, None),
    (37.2, 41.7, [(M["normalized"] + 1.6, M["click_kg"], None)], R(1000, 450, 1300), None),
    (41.7, 44.3, [(M["click_kg"], M["kg_calc"], None)], DRAWER, None),
    (44.3, 47.7, [(M["kg_calc"], M["kg_assume"], None)], CALC, None),
    (47.7, 51.1, [(M["kg_assume"], M["close_kg"] - 0.2, None)], CALC, None),
    (51.1, 55.0, [(M["click_photo"] + 0.2, M["photo_img"], None)], DRAWER, None),
    (55.0, 56.5, [(M["photo_img"], M["photo_flag"], None)], DRAWER, None),
    (56.5, D, [(M["photo_flag"], M["end"], None)], R(1510, 470, 1050), None),
]
ZOOM_S = 0.7   # time to move between two rectangles of the same continuous shot
JUMP = {10, 19}  # shots that start with a cut: crossfade instead of a zoom move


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
    k = min(max(int(round((t - CARD_A) * FPS)), 0), len(os.listdir(CARDS2)) - 1)
    return Image.open(os.path.join(CARDS2, f"{k:05d}.jpg")).convert("RGB")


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
    fix = {"question I answers": "questionnaire answers", "word letter": "Word letter", "says same as last year.": "says, same as last year.", "one basis.": "one basis:", "Rupees per piece without GST delivered": "rupees per piece, without GST, delivered", "twice separately": "twice, separately", "terms and the": "terms, and the", "estimate and it": "estimate, and it", "price and you": "price, and you"}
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
    p = os.path.join(OUT, "chunk2.ass"); open(p, "w").write("\n".join(ass) + "\n")
    srt = []
    for k, (a, b, text) in enumerate(ev, 1):
        f = lambda t: f"{int(t // 3600):02d}:{int(t % 3600 // 60):02d}:{int(t % 60):02d},{int(round((t % 1) * 1000)):03d}"
        srt += [str(k), f"{f(a)} --> {f(b)}", text, ""]
    open(os.path.join(OUT, "chunk2.srt"), "w").write("\n".join(srt))
    return p


def main():
    ass = captions()
    n = int(round(D * FPS))
    silent = os.path.join(OUT, "chunk2_silent.mp4")
    enc = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", silent], stdin=subprocess.PIPE)
    for k in range(n):
        t = k / FPS
        if CARD_A <= t < CARD_A + XF:
            img = Image.blend(app_frame(t), card_frame(t), ease((t - CARD_A) / XF))
        elif CARD_A + XF <= t < CARD_B:
            img = card_frame(t)
        elif CARD_B <= t < CARD_B + XF:
            img = Image.blend(card_frame(t), app_frame(t), ease((t - CARD_B) / XF))
        else:
            img = app_frame(t)
        if t < 0.5:   # open from the background, where chunk 1 ended
            img = Image.blend(Image.new("RGB", (W, H), (246, 245, 251)), img, ease(t / 0.5))
        if t > D - 0.5:   # fade out at the end of the chunk
            img = Image.blend(img, Image.new("RGB", (W, H), (246, 245, 251)), ease((t - (D - 0.5)) / 0.5))
        enc.stdin.write(img.tobytes())
        if k % 300 == 0:
            print("frame", k, "of", n, flush=True)
    enc.stdin.close(); enc.wait()
    final = os.path.join(OUT, "chunk2.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", silent, "-i", VO, "-filter_complex",
                    f"[0:v]ass={ass}[v];[1:a]apad=pad_dur={TAIL},afade=t=out:st={D - 0.4:.2f}:d=0.4[a]", "-map", "[v]", "-map", "[a]",
                    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-c:a", "aac", "-b:a", "192k", "-t", f"{D:.2f}", "-movflags", "+faststart", final], check=True)
    print("wrote", final)


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1 and sys.argv[1] == "--stills":
        for t in map(float, sys.argv[2].split(",")):
            (card_frame(t) if CARD_A <= t < CARD_B else app_frame(t)).save(os.path.join(OUT, f"still_{t}.png"))
    else:
        main()
