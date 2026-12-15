import sys, os, json
from PIL import Image, ImageDraw
scene, n = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 8
d = f"demo/build/frames/{scene}"; tl = json.load(open(f"{d}/timeline.json"))
fr = tl["frames"]; pick = [fr[int(i * (len(fr) - 1) / (n - 1))] for i in range(n)]
W = 640; tiles = []
for f in pick:
    im = Image.open(f"{d}/{f['file']}").convert("RGB"); im = im.resize((W, int(im.height * W / im.width)))
    ImageDraw.Draw(im).text((8, 8), f"{(f['ts'] - tl['t0']) / 1000:.1f}s", fill="red"); tiles.append(im)
H = tiles[0].height; sheet = Image.new("RGB", (W * 2, H * ((n + 1) // 2)), "white")
for i, t in enumerate(tiles): sheet.paste(t, ((i % 2) * W, (i // 2) * H))
sheet.save(f"demo/build/{scene}_sheet.jpg", quality=80); print(f"demo/build/{scene}_sheet.jpg", len(fr), "frames", (tl["end"] - tl["t0"]) / 1000, "s")
