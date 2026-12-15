"""Turns flat renders into phone photos (angle, light, blur, noise, JPEG) and scanned PDFs (image only, no text layer)."""
import json, os, random, sys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

def coeffs(pa, pb):
    m = []
    for p1, p2 in zip(pa, pb):
        m.append([p1[0], p1[1], 1, 0, 0, 0, -p2[0] * p1[0], -p2[0] * p1[1]]); m.append([0, 0, 0, p1[0], p1[1], 1, -p2[1] * p1[0], -p2[1] * p1[1]])
    return np.linalg.solve(np.array(m, dtype=np.float64), np.array(pb).reshape(8)).tolist()

def photo(src_path, dst_path, seed, fx="angled"):
    rnd = random.Random(seed); rs = np.random.RandomState(seed)
    if fx == "screen":
        # a photo of a monitor: RGB sub-pixel grid, slight moire, bluish cast, no paper edge
        src = Image.open(src_path).convert("RGB"); w, h = src.size
        a = np.array(src.resize((w, h)), np.float32)
        yy, xx = np.mgrid[0:h, 0:w]
        a *= (0.86 + 0.14 * (np.sin(xx * 0.9) * np.sin(yy * 0.9) > 0))[..., None]
        a += 18 * np.sin((xx + yy) / 7.0)[..., None]
        a[..., 2] *= 1.08; a[..., 0] *= 0.93
        img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).rotate(3, resample=Image.BICUBIC, fillcolor=(20, 22, 30)).filter(ImageFilter.GaussianBlur(0.8))
        img.resize((int(w * 0.75), int(h * 0.75)), Image.LANCZOS).save(dst_path, quality=72); return
    src = Image.open(src_path).convert("RGB"); w, h = src.size
    W, H = int(w * 1.22), int(h * 1.16)
    desk = np.zeros((H, W, 3), np.float32) + np.array([118, 88, 62], np.float32)
    desk += (np.sin(np.linspace(0, 60, W))[None, :] * 9 + rs.normal(0, 6, (H, W)))[..., None]
    bg = Image.fromarray(np.clip(desk, 0, 255).astype(np.uint8))
    ox, oy = (W - w) // 2, (H - h) // 2
    j = (lambda: rnd.randint(-140, 140)) if fx == "steep_angle" else (lambda: rnd.randint(-60, 60))
    dst = [(ox + 60 + j(), oy + 20 + j() // 2), (ox + w - 20 + j(), oy + 50 + j() // 2), (ox + w + 20 + j() // 2, oy + h - 20 + j() // 2), (ox - 10 + j() // 2, oy + h - 60 + j() // 2)]
    c = coeffs(dst, [(0, 0), (w, 0), (w, h), (0, h)])
    warped = src.transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC)
    mask = Image.new("L", (w, h), 255).transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC)
    bg.paste(warped, (0, 0), mask)
    img = np.array(bg, np.float32); yy, xx = np.mgrid[0:H, 0:W]
    img *= (1.08 - 0.28 * ((xx / W) * 0.6 + (yy / H) * 0.7))[..., None]
    if fx == "dark_noisy": img *= 0.42; img += rs.normal(0, 14, img.shape)
    elif fx == "glare":
        g = np.exp(-(((xx - W * 0.55) ** 2) / (2 * (W * 0.12) ** 2))) * 150
        img += g[..., None] * np.exp(-(((yy - H * 0.45) ** 2) / (2 * (H * 0.35) ** 2)))[..., None]
    img += rs.normal(0, 5, img.shape)
    out = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.0)).rotate(rnd.uniform(-2.5, 2.5), resample=Image.BICUBIC, fillcolor=(90, 66, 46))
    if fx == "motion":
        k = 9; arr = np.array(out, np.float32); acc = np.zeros_like(arr)
        for i in range(k): acc += np.roll(arr, i - k // 2, axis=1)
        out = Image.fromarray(np.clip(acc / k, 0, 255).astype(np.uint8))
    if fx == "rot90": out = out.rotate(90, expand=True)
    if fx == "crumple_lowres":
        arr = np.array(out, np.float32); hh, ww = arr.shape[:2]; yy2, xx2 = np.mgrid[0:hh, 0:ww]
        arr *= (1 + 0.10 * np.sin(xx2 / 37.0) * np.cos(yy2 / 23.0))[..., None]
        out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).crop((0, 0, int(ww * 0.97), hh))
        out = out.resize((int(W * 0.38), int(H * 0.38)), Image.LANCZOS); out.save(dst_path, quality=55); return
    out = out.resize((int(out.width * 0.7), int(out.height * 0.7)), Image.LANCZOS)
    out.save(dst_path, quality=70)

def scanned_pdf(src_path, dst_path):
    im = Image.open(src_path).convert("L").filter(ImageFilter.GaussianBlur(0.6)).rotate(0.8, fillcolor=255, expand=False).convert("RGB")
    im.save(dst_path, "PDF", resolution=150)

jobs = json.load(open(sys.argv[1]))
def docx_image(jb):
    from docx import Document
    from docx.shared import Mm
    d = Document(); d.add_heading(jb["before"][0], 1)
    for t in jb["before"][1:]: d.add_paragraph(t)
    d.add_picture(jb["image"], width=Mm(165))
    for t in jb["after"]: d.add_paragraph(t)
    d.save(jb["out"])

for jb in jobs:
    if jb.get("kind") == "docx_image": docx_image(jb)
    if "then_photo" in jb: photo(jb["out"], jb["then_photo"], jb.get("seed", 1), jb.get("fx", "angled"))
    if "then_pdf_image" in jb: scanned_pdf(jb["out"], jb["then_pdf_image"])
# remove intermediate renders so each vendor folder holds only what a supplier would send
root = os.path.dirname(sys.argv[1])
for dp, dn, fn in os.walk(root):
    for f in fn:
        if f.startswith("_") and dp != root: os.remove(os.path.join(dp, f))
print("post-processed")
