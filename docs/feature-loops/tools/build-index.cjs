/* Writes docs/feature-loops/index.html: every loop playing in a scrolling card layout.
 *   node build-index.cjs        (after build.sh)
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");

// Order, titles and the line under each clip. Every clip is the real app, screen-recorded.
const LOOPS = [
  ["gift", "Scratch-to-unwrap welcome gift", "A parcel tied in the clinic's colour, with the patient's name on the tag. They scratch it open to find $25 off, then claim it."],
  ["review", "Google reviews that earn points", "They tap Review on Google, say they posted it, and 20 points land with confetti."],
  ["paylater", "Pay later with Klarna or Affirm", "A package goes in the cart, and Klarna and Affirm sit right under Checkout."],
  ["giftcard", "Gift cards", "Pick $250, add who it's for and a note, and it's in the cart."],
  ["membership", "Memberships", "The Glow Club page: price, benefits and the treatments included each month."],
  ["redeem", "Redeem rewards", "Points turn into $25 off, with a code to show at the front desk."],
  ["book", "Book the next visit", "One tap from home: text the clinic or call."],
  ["checkin", "Check-in code", "The patient's code, for the front desk to scan and add visit points."],
  ["scan", "AI skin scan", "The skin-scan start screen. The analysis itself isn't shown, because it calls the paid AI service."],
  ["brand", "Your brand, your app", "The same app for two clinics: Glow Aesthetics, then Med Spa SLO, each with its own name, photos and colour."],
];

const kb = (f) => { try { return Math.round(fs.statSync(path.join(ROOT, "loops", f)).size / 1024); } catch { return "?"; } };
const have = LOOPS.filter(([n]) => fs.existsSync(path.join(ROOT, "loops", n + ".mp4")));
const cards = have.map(([n, title, line], i) => `
    <article class="card${i % 3 === 0 ? " wide" : ""}">
      <div class="media"><video autoplay muted loop playsinline preload="auto" poster="loops/${n}.png" aria-label="${title}"><source src="loops/${n}.webm" type="video/webm"><source src="loops/${n}.mp4" type="video/mp4"></video></div>
      <div class="cap"><span class="num">${String(i + 1).padStart(2, "0")}</span><div><h2>${title}</h2><p>${line}</p>
        <small>${n}.mp4 ${kb(n + ".mp4")} KB · ${n}.webm ${kb(n + ".webm")} KB · ${n}.png ${kb(n + ".png")} KB</small></div></div>
    </article>`).join("");

fs.writeFileSync(path.join(ROOT, "index.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>MedSpa App feature loops (preview)</title>
<style>
  * { box-sizing: border-box; margin: 0; }
  body { background: #f8f7f5; color: #14161c; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; -webkit-font-smoothing: antialiased; }
  header { max-width: 1180px; margin: 0 auto; padding: 72px 24px 40px; }
  header .eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #6b7080; }
  header h1 { margin-top: 12px; font-size: clamp(36px, 5vw, 60px); line-height: 1.02; letter-spacing: -.035em; font-weight: 650; max-width: 14ch; }
  header p { margin-top: 18px; max-width: 62ch; font-size: 18px; line-height: 1.5; color: #4b505c; }
  main { max-width: 1180px; margin: 0 auto; padding: 0 24px 96px; display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
  .card { background: #fff; border-radius: 32px; overflow: hidden; box-shadow: 0 1px 0 rgba(20,24,40,.04), 0 30px 60px -40px rgba(20,24,40,.25); opacity: 0; transform: translateY(24px); transition: opacity .7s ease, transform .7s cubic-bezier(.2,.8,.2,1); }
  .card.in { opacity: 1; transform: none; }
  .card.wide { grid-column: 1 / -1; display: grid; grid-template-columns: 1.35fr 1fr; align-items: end; }
  .media { aspect-ratio: 4 / 3; background: #e9e0d3; }
  .media video { width: 100%; height: 100%; display: block; object-fit: cover; }
  .cap { display: flex; gap: 16px; padding: 24px 28px 28px; }
  .card.wide .cap { padding: 40px; flex-direction: column; }
  .num { font-size: 13px; font-weight: 700; color: #9aa0ab; padding-top: 6px; }
  h2 { font-size: 24px; letter-spacing: -.02em; font-weight: 650; line-height: 1.15; }
  .card.wide h2 { font-size: clamp(26px, 3vw, 38px); letter-spacing: -.03em; }
  .cap p { margin-top: 8px; font-size: 16px; line-height: 1.45; color: #4b505c; max-width: 46ch; }
  .cap small { display: block; margin-top: 14px; font-size: 12px; color: #9aa0ab; }
  footer { max-width: 1180px; margin: 0 auto; padding: 0 24px 80px; font-size: 14px; color: #6b7080; line-height: 1.6; }
  code { font-size: 13px; background: #eef0f2; padding: 1px 6px; border-radius: 6px; }
  @media (max-width: 860px) { main { grid-template-columns: 1fr; } .card.wide { grid-template-columns: 1fr; } .card.wide .cap { padding: 24px 28px 28px; } }
  @media (prefers-reduced-motion: reduce) { .card { transition: none; opacity: 1; transform: none; } }
</style></head>
<body>
<header>
  <div class="eyebrow">Atlas Engine · internal preview</div>
  <h1>MedSpa App feature loops</h1>
  <p>${have.length} loops of the real MedSpa App, screen-recorded and played on a 3D phone rendered in Blender. Each is 1200×900 (4:3) and loops with no jump. Every clip has an H.264 MP4, a VP9 WebM and a poster PNG.</p>
</header>
<main>${cards}
</main>
<footer>How they're made: <code>tools/record.cjs</code> drives the app (the example clinic, signed in as its demo patient) with touch taps and swipes and records the screen. <code>tools/frames.py</code> adds the status bar and the loop dissolve. <code>tools/phone_loop.py</code> renders the phone in Blender. <code>tools/build.sh</code> runs it all and encodes. See <code>README.md</code>.</footer>
<script>
  // Cards rise in as you scroll; videos only play while on screen.
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    const v = e.target.querySelector("video");
    if (e.isIntersecting) { e.target.classList.add("in"); v.play().catch(() => {}); } else v.pause();
  }), { threshold: 0.15 });
  document.querySelectorAll(".card").forEach((c) => io.observe(c));
</script>
</body></html>
`);
console.log("wrote index.html with", have.length, "loops");
