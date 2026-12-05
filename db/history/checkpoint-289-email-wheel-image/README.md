# CP-289 · a picture of the prize wheel in the Spin from home email

No SQL. Code only.

Email apps can't draw the app's CSS wheel, so the Spin from home email (and its desk preview and
"Send me a test") now shows a PNG of the venue's real wheel above the prize chips:

- `GET /api/email/wheel/<business id>?v=<version>` (`apps/venues/app/api/email/wheel/[id]/route.ts`)
  draws it with `next/og` (`lib/automations/wheel-image.tsx`): same wedges as the app
  (`mystery_wheel_segments`, at least 8, dark / brand colour), gold rim + pointer, the venue's logo
  in the hub, prize photo + name or coin + points on each wedge, Lilita One labels. Photos and the
  logo are re-encoded to PNG with sharp first (uploads are often WebP).
- Public (email apps load images without a session); it only shows what the app's wheel already shows.
- `?v=` comes from `lib/automations/wheel-url.ts` and changes whenever the wheel would look
  different, so the CDN keeps each version for a day without ever showing an old wheel.
- The chips stay under the picture for email apps that block images; the image's alt text lists the prizes.

`flippos-wheel.png` is the picture as drawn for Flippo's on 2026-12-05.

Local rendering note: `next/og` can't load its font/wasm files outside Next on Windows (a path bug in
its compiled node build); it works inside Next and on Vercel.
