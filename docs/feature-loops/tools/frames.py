"""Turns one screen recording (record.cjs) into the phone screen for a loop.

    python frames.py <recordingDir> <outDir> [--start S] [--dur D] [--fade F]

- Resamples the screencast (one frame per repaint, timestamped) to a steady 30 fps.
- Adds an iPhone status bar on top (9:41, signal, wifi, full battery), coloured like the
  top of the app, so the screen is 780x1688: an iPhone screen at 2x.
- --hold a:b covers a glitch by keeping the frame from just before it.
- Makes it loop: it takes D + F seconds and, over the first F seconds, dissolves the last
  F seconds into the opening, so the end runs straight on into the start.

Writes s0000.jpg ... and screen.json (frame count, fps).
"""
import json, os, sys, argparse
from PIL import Image, ImageDraw, ImageFont

FPS = 30
W, BAR = 780, 94
FONT = os.environ.get("STATUS_FONT", r"C:\Windows\Fonts\seguisb.ttf")


def status_bar(bg):
    bar = Image.new("RGB", (W, BAR), bg)
    d = ImageDraw.Draw(bar)
    dark = 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2] < 140
    fg = (255, 255, 255) if dark else (12, 12, 14)
    f = ImageFont.truetype(FONT, 34)
    tw = d.textlength("9:41", font=f)
    d.text((150 - tw / 2, 47), "9:41", font=f, fill=fg, anchor="lm")
    # battery
    x, y = 668, 36
    d.rounded_rectangle([x, y, x + 50, y + 23], radius=7, outline=fg, width=2)
    d.rounded_rectangle([x + 4, y + 4, x + 46, y + 19], radius=4, fill=fg)
    d.rounded_rectangle([x + 52, y + 8, x + 55, y + 15], radius=1, fill=fg)
    # wifi
    cx, cy = 632, 58
    for r in (24, 16, 8):
        d.arc([cx - r, cy - r, cx + r, cy + r], 225, 315, fill=fg, width=5)
    d.ellipse([cx - 3, cy - 4, cx + 3, cy + 2], fill=fg)
    # signal
    for i, h in enumerate((8, 12, 17, 22)):
        bx = 560 + i * 10
        d.rounded_rectangle([bx, 58 - h, bx + 6, 58], radius=2, fill=fg)
    return bar


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("rec"); ap.add_argument("out")
    ap.add_argument("--start", type=float, default=0.25)
    ap.add_argument("--dur", type=float, default=0)
    ap.add_argument("--fade", type=float, default=0.6)
    ap.add_argument("--hold", action="append", default=[], help="a:b  keep showing the frame from just before a, until b (recording seconds)")
    a = ap.parse_args()

    meta = json.load(open(os.path.join(a.rec, "frames.json")))
    # the screencast can deliver frames slightly out of order; hold the one painted last
    frames = sorted(meta["frames"], key=lambda f: f["t"])
    # Frames only arrive when the screen repaints, so a still ending leaves no frames: the
    # recording runs until the "end" mark, which can be well after the last repaint.
    end = max(frames[-1]["t"], meta.get("marks", {}).get("end", 0) - 0.05)
    dur = a.dur or (end - a.start - a.fade)
    n, nf = round(dur * FPS), round(a.fade * FPS)
    os.makedirs(a.out, exist_ok=True)
    for f in os.listdir(a.out):
        if f.endswith(".jpg"): os.remove(os.path.join(a.out, f))

    cache = {}
    holds = [tuple(map(float, h.split(":"))) for h in a.hold]

    def shot(t):
        for h0, h1 in holds:
            if h0 <= t <= h1: t = h0 - 1e-3
        # the frame on screen at time t: the last repaint at or before t
        i = max((k for k, fr in enumerate(frames) if fr["t"] <= t), default=0)
        if i not in cache:
            if len(cache) > 64: cache.clear()
            im = Image.open(os.path.join(a.rec, frames[i]["file"])).convert("RGB")
            top = im.getpixel((W // 2, 2))
            full = Image.new("RGB", (W, BAR + im.height))
            full.paste(status_bar(top), (0, 0)); full.paste(im, (0, BAR))
            cache[i] = full
        return cache[i]

    for k in range(n):
        im = shot(a.start + k / FPS)
        if k < nf:
            tail = shot(a.start + (n + k) / FPS)
            im = Image.blend(tail, im, k / nf)
        im.save(os.path.join(a.out, f"s{k:04d}.jpg"), quality=94)
    json.dump({"frames": n, "fps": FPS, "width": W, "height": shot(0).height}, open(os.path.join(a.out, "screen.json"), "w"))
    print(f"{a.rec}: {n} frames ({n / FPS:.1f}s), fade {nf}")


if __name__ == "__main__":
    main()
