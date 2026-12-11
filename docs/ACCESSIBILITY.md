# Accessibility rules (WCAG 2.2 AA)

California's Unruh Act adds $4,000 per violation to ADA website claims, so every public page and every customer/patient app screen has to stay accessible. These rules hold for all new work.

## Already built in (don't undo)
- **Zoom stays on.** No `maximumScale` / `userScalable` in `app/layout.tsx` viewports. The native shells lock themselves at 1x (`lockNativeZoom` in `lib/native.ts`), and text fields are 16px+ on touch screens (`globals.css`), so iOS never auto-zooms.
- **Focus outline** on every link/button for keyboard users (`globals.css`, "Accessibility baseline"). Never add `outline-none` without a visible focus style.
- **Skip to content** link (`components/skip-link.tsx`) in both root layouts.
- **Reduced motion**: CSS animations collapse to instant when the device asks. JS/GSAP animations must check `prefers-reduced-motion` themselves.
- **Accessibility statement** at `/legal/accessibility`, linked from every footer and the app Profile tabs. Update "Last reviewed" after each audit.

## When you build something
- **Text contrast ≥ 4.5:1** (3:1 for 24px+ or 19px+ bold). Safe grays on white: `#5B6878` (site), `#5F6470` (med spa `text-sub`), `#6B7079` (`text-faint`), Tailwind `slate-500` / `gray-500` or darker. Not OK for text: `slate-400`, `gray-400`, `#9AA5B1`, `#A3A7B0`, `#C3CEDB`.
- **Every image** has `alt` (empty `alt=""` only if purely decorative). Icons inside buttons: `aria-hidden` + the button gets a label.
- **Every input** has a visible `<label>` (placeholder is not a label).
- **Anything you drag** (sliders, scratch cards, signatures, wheels) also works with a tap or button and the keyboard: see `before-after-reveal.tsx`, `scratch-gift.tsx` ("Reveal without scratching"), `signature-pad.tsx` ("Type your name instead").
- **Videos with speech need captions** (`<track kind="captions" src="….vtt" srcLang="en" default>`). No autoplay with sound.
- **Scrollable boxes** that hold no buttons/links get `tabIndex={0}` + `role="region"` + `aria-label`.
- One `<h1>` per page, headings in order, page content inside `<main>`.
- Status messages (toasts, "saved", errors) use `role="status"` or `aria-live="polite"`.

## How to check
Run axe on the page (DevTools → axe, or inject `axe-core` and `axe.run()`), then do a keyboard pass: Tab through everything, use it without a mouse, check the focus is always visible. Spot-check with VoiceOver (iPhone) or NVDA (Windows).
