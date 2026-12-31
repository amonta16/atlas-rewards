# MedSpa App feature loops

Short, seamless loops of the real MedSpa App for the Atlas Engine website. Each loop is the app
itself, screen-recorded at iPhone size and played on a 3D phone rendered in Blender, on the
champagne backdrop of the store feature graphic.

Open `index.html` to see them all playing. They are not on the live site yet.

| Loop | What it shows |
| --- | --- |
| `gift` | Scratch-to-unwrap welcome gift (brand-colour ribbon, name tag, $25 off), then Claim |
| `review` | Review on Google → "Did you post your review?" → "Hurray! You just earned 20" |
| `paylater` | Package → Add to cart → cart with Klarna and Affirm |
| `giftcard` | Gift card: $250, who it's for, a note, then the cart |
| `membership` | Memberships → the Glow Club page |
| `redeem` | Reward → Redeem → code for the front desk |
| `book` | Home → Book your next visit → text or call the clinic |
| `checkin` | Profile → My check-in code |
| `scan` | AI skin scan start screen (the analysis calls the paid AI service, so it isn't recorded) |
| `brand` | The same app as two clinics: Glow Aesthetics (example), then Med Spa SLO |

Each loop has `loops/<name>.mp4` (H.264), `loops/<name>.webm` (VP9) and `loops/<name>.png`
(poster), all 1200×900 at 30 fps, with no sound.

```html
<video autoplay muted loop playsinline poster="gift.png">
  <source src="gift.webm" type="video/webm">
  <source src="gift.mp4" type="video/mp4">
</video>
```

## Making them again

You need Node with `playwright-core` and a Chromium, Python 3 with Pillow, Blender 4.2 or later,
and ffmpeg.

1. Start the app from the repo root: `npm run medspa:dev` (http://localhost:3100). The example
   clinics `/demo` and `/medspa-slo` need no database.
2. Record: `CHROMIUM=<chrome.exe> node tools/record.cjs <work>/recordings [take ...]`.
   This signs in as the demo patient, hides the install-app prompt, and plays each take with
   real touch taps. Swipes are drawn with a touch dot and scroll the page with momentum.
   Recording is at 2x (780×1594).
3. Build: `WORK=<work> BLENDER=<blender.exe> bash tools/build.sh [loop ...]`. For each loop:
   - `frames.py` resamples to 30 fps, adds a 9:41 status bar and dissolves the end into the start.
   - `join.py` builds the two-clinic loop.
   - `phone_loop.py` renders the phone in Blender (EEVEE). The phone sways once per loop, so the
     first and last frames match.
   - ffmpeg encodes the MP4 and WebM.
4. `node tools/build-index.cjs` rewrites `index.html`.

Each take is a short script in `record.cjs` (`TAKES`). Its start, holds and poster frame are set
in the table at the top of `build.sh`.

## Notes

- The `brand` loop shows Med Spa SLO, a real clinic, with its photos. Check that they're happy
  to be on the Atlas site before using it.
- `gift` uses `--hold` to cover a brief blank frame. When the first touch lands, the app clears
  and repaints the gift wrap (`scratch-gift.tsx`, the paint effect depends on `started`).
