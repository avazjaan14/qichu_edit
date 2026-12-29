"""Renders the panel's looping background (original artwork, no stock footage).
Needs Python with numpy, and ffmpeg.  Usage: python tools/make_background.py ext/client/bg.webm"""
import subprocess
import sys

import numpy as np

W, H, FPS, SECONDS = 960, 540, 30, 12
N = FPS * SECONDS
TAU = 2 * np.pi
rng = np.random.default_rng(7)

# base height, swing, waves across, width, twist, phase, brightness
RIBBONS = [
    (0.70, 0.15, 0.80, 0.34, 0.55, 0.00, 0.55),
    (0.50, 0.17, 0.65, 0.20, 0.90, 0.35, 0.95),
    (0.34, 0.10, 1.05, 0.12, 0.70, 0.62, 0.45),
]
VIOLET, MAGENTA, PINK = np.array([86, 48, 255.0]), np.array([196, 58, 226.0]), np.array([255, 150, 214.0])
yy, xx = np.mgrid[0:H, 0:W]
gx, gy = xx / W, yy / H
base = (np.array([13, 5, 38.0]) + np.exp(-((gx - 0.1) ** 2 / 0.25 + gy ** 2 / 0.35))[..., None] * np.array([38, 14, 120.0])
        + np.exp(-((gx - 1) ** 2 / 0.2 + (gy - 1) ** 2 / 0.3))[..., None] * np.array([70, 8, 78.0]))
u, v = np.meshgrid(np.linspace(-0.08, 1.08, 560), np.linspace(0, 1, 70))
u, v = u.ravel(), v.ravel()
dust = rng.random((70, 5))


def splat(img, x, y, rgb, w):
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    for dx, dy, k in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        X, Y = x0 + dx, y0 + dy
        ok = (X >= 0) & (X < W) & (Y >= 0) & (Y < H)
        at = Y[ok] * W + X[ok]
        for c in range(3):
            img[..., c] += np.bincount(at, (w * k * rgb[:, c])[ok], W * H).reshape(H, W)


out = subprocess.Popen(
    ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
     "-vf", "gblur=sigma=2.6:steps=2", "-an", "-c:v", "libvpx", "-b:v", "1300k", "-crf", "8", "-pix_fmt", "yuv420p", "-g", "30", sys.argv[1]],
    stdin=subprocess.PIPE)
for n in range(N):
    p = n / N  # every motion below repeats a whole number of times, so the loop has no seam
    img = base.copy()
    for y, a, f, width, twist, ph, light in RIBBONS:
        mid = y - 0.28 * (u - 0.5) + a * np.sin(TAU * (f * u + ph + p)) + 0.05 * np.sin(TAU * (1.7 * u - ph - p))
        turn = np.cos(TAU * (twist * u + ph - p))
        py = mid + (v - 0.5) * width * turn
        edge = np.exp(-((v - 0.04) / 0.05) ** 2)
        t = np.clip(0.5 + 0.5 * np.sin(TAU * (0.7 * u + ph + 0.3 * v)), 0, 1)[:, None]
        rgb = VIOLET * (1 - t) + MAGENTA * t
        rgb = rgb * (1 - edge[:, None] * 0.7) + PINK * edge[:, None] * 0.7
        splat(img, u * W, py * H, rgb, light * (0.34 + 1.5 * edge) * (0.45 + 0.55 * np.abs(turn)) * np.where(np.arange(u.size) % 2, 1, 0.35))
    for x, y, r, ph, k in dust:
        cx = (x + 0.03 * np.sin(TAU * (p + ph))) * W
        cy = ((y - p * (1.1 if k > 0.5 else 0)) % 1.1 - 0.05) * H
        rad = 1.5 + r * 4
        x0, x1, y0, y1 = int(max(0, cx - 16)), int(min(W, cx + 17)), int(max(0, cy - 16)), int(min(H, cy + 17))
        if x0 < x1 and y0 < y1:
            d = (xx[y0:y1, x0:x1] - cx) ** 2 + (yy[y0:y1, x0:x1] - cy) ** 2
            img[y0:y1, x0:x1] += (np.exp(-d / (2 * rad * rad)) * (0.35 + 0.35 * np.sin(TAU * (2 * p + ph))))[..., None] * np.array([226, 90, 240.0])
    img = 255 * (1 - np.exp(-img / 170))
    out.stdin.write(np.clip(img, 0, 255).astype(np.uint8).tobytes())
out.stdin.close()
sys.exit(out.wait())
