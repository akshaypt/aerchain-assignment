"""Turns the flat rate-card render into a believable phone photo: card lying on a desk,
shot at an angle, uneven light, slight blur and sensor noise, JPEG compressed."""
import os, random
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

random.seed(7); np.random.seed(7)
BASE = os.path.join(os.path.dirname(__file__), "..")
src = Image.open(os.path.join(BASE, "html", "D_ratecard_flat.png")).convert("RGB")
w, h = src.size

# desk background
W, H = int(w * 1.25), int(h * 1.18)
desk = np.zeros((H, W, 3), dtype=np.float32)
base = np.array([118, 88, 62], dtype=np.float32)
grain = np.sin(np.linspace(0, 60, W))[None, :] * 9 + np.random.normal(0, 6, (H, W))
desk[:] = base
desk += grain[..., None]
bg = Image.fromarray(np.clip(desk, 0, 255).astype(np.uint8))


def find_coeffs(pa, pb):
    m = []
    for p1, p2 in zip(pa, pb):
        m.append([p1[0], p1[1], 1, 0, 0, 0, -p2[0] * p1[0], -p2[0] * p1[1]])
        m.append([0, 0, 0, p1[0], p1[1], 1, -p2[1] * p1[0], -p2[1] * p1[1]])
    A = np.array(m, dtype=np.float64); B = np.array(pb).reshape(8)
    return np.linalg.solve(A, B).tolist()


# destination quad (where the card corners land in the photo): angled, foreshortened
ox, oy = (W - w) // 2, (H - h) // 2
dst = [(ox + 90, oy + 30), (ox + w - 30, oy + 75), (ox + w + 30, oy + h - 20), (ox - 10, oy + h - 85)]
srcq = [(0, 0), (w, 0), (w, h), (0, h)]
coeffs = find_coeffs(dst, srcq)
warped = src.transform((W, H), Image.PERSPECTIVE, coeffs, Image.BICUBIC)
mask = Image.new("L", (w, h), 255).transform((W, H), Image.PERSPECTIVE, coeffs, Image.BICUBIC)
# soft shadow
shadow = Image.new("L", (W, H), 0)
ImageDraw.Draw(shadow).polygon([(x + 25, y + 30) for x, y in dst], fill=150)
shadow = shadow.filter(ImageFilter.GaussianBlur(30))
bgn = np.array(bg, dtype=np.float32) * (1 - np.array(shadow, dtype=np.float32)[..., None] / 255 * 0.6)
bg = Image.fromarray(np.clip(bgn, 0, 255).astype(np.uint8))
bg.paste(warped, (0, 0), mask)

# uneven lighting: warm light from top-left, darker bottom-right, slight phone shadow blob
img = np.array(bg, dtype=np.float32)
yy, xx = np.mgrid[0:H, 0:W]
light = 1.08 - 0.30 * ((xx / W) * 0.6 + (yy / H) * 0.7)
blob = np.exp(-(((xx - W * 0.7) ** 2) / (2 * (W * 0.18) ** 2) + ((yy - H * 0.82) ** 2) / (2 * (H * 0.12) ** 2)))
light -= 0.22 * blob
img *= light[..., None]
img[..., 0] *= 1.03; img[..., 2] *= 0.94  # warm cast
img += np.random.normal(0, 5.5, img.shape)
out = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1))
out = out.rotate(-1.4, resample=Image.BICUBIC, expand=False, fillcolor=(90, 66, 46))
out = out.resize((int(W * 0.72), int(H * 0.72)), Image.LANCZOS)
dst_path = os.path.join(BASE, "out", "vendors", "D", "IMG_20261210_210832.jpg")
out.save(dst_path, quality=68)
print(dst_path, out.size)
