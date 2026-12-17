/* Screen-records the real MedSpa App (apps/medspa running locally) at iPhone size.
 *
 *   npm run medspa:dev                       (repo root, http://localhost:3100)
 *   node record.cjs <outDir> [take ...]      all takes, or just the named ones
 *
 * Each take drives the app with real touch events (taps, swipes, a finger scratching the gift)
 * through Chrome DevTools, signed in as the example clinic's demo patient. Frames come from the
 * DevTools screencast (every repaint, timestamped) at 2x: 780×1594 for a 390×797 viewport, which
 * is an iPhone screen minus its status bar. frames.cjs turns them into a steady 30 fps sequence.
 *
 * Needs playwright-core and a Chromium (CHROMIUM=<path to chrome>).
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright-core");

const BASE = process.env.BASE || "http://localhost:3100";
const W = 390, H = 797, DPR = 2;
const OUT = path.resolve(process.argv[2] || "recordings");
const wanted = process.argv.slice(3);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* In the page: look like the installed app (no "get the app" card), keep links in place, and
 * show each touch as a soft grey dot, like a phone's screen recording with touches shown. */
const INIT = () => {
  try { Object.defineProperty(navigator, "standalone", { get: () => true }); } catch {}
  window.open = () => null;
  const css = `nextjs-portal{display:none!important}
    #__touch{position:fixed;left:0;top:0;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;pointer-events:none;z-index:2147483647;
      background:rgba(40,40,46,.26);box-shadow:0 0 0 2px rgba(255,255,255,.85),0 4px 14px rgba(0,0,0,.18);opacity:0;transform:scale(.6);transition:opacity .22s ease,transform .22s ease}
    #__touch.on{opacity:1;transform:scale(1);transition:opacity .08s ease,transform .12s ease}`;
  const boot = () => {
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    const dot = document.createElement("div"); dot.id = "__touch"; document.body.appendChild(dot);
    let downAt = 0, off = 0;
    const at = (e) => { dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px"; };
    addEventListener("pointerdown", (e) => { if (e.pointerType !== "touch") return; clearTimeout(off); at(e); downAt = Date.now(); dot.classList.add("on"); }, true);
    addEventListener("pointermove", (e) => { if (e.pointerType === "touch") at(e); }, true);
    const up = (e) => { if (e.pointerType !== "touch") return; off = setTimeout(() => dot.classList.remove("on"), Math.max(0, 200 - (Date.now() - downAt))); };
    addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true);
    window.__dot = { at: (x, y) => at({ clientX: x, clientY: y }), on: () => dot.classList.add("on"), off: () => dot.classList.remove("on") };
  };
  /* A swipe: the finger drags the page for a moment, lifts, and the page coasts to a stop,
   * on whichever element actually scrolls under the finger. */
  window.__swipe = (dy, x, y) => new Promise((done) => {
    let el = document.elementFromPoint(x, y);
    while (el && el !== document.body && !(/(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 4)) el = el.parentElement;
    if (!el || el === document.body) el = document.scrollingElement;
    const y0 = el.scrollTop, drag = 0.35 * dy, DRAG = 220, FLING = 1200;
    const t0 = performance.now();
    __dot.at(x, y); __dot.on();
    const step = (now) => {
      const t = now - t0;
      if (t < DRAG) { const k = t / DRAG; el.scrollTop = y0 + drag * k; __dot.at(x, y - drag * k); }
      else {
        if (!step.lifted) { step.lifted = true; __dot.at(x, y - drag); __dot.off(); }
        const k = Math.min(1, (t - DRAG) / FLING), e = 1 - Math.pow(1 - k, 3);
        el.scrollTop = y0 + drag + (dy - drag) * e;
        if (k >= 1) return done();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", boot); else boot();
};

class Rec {
  constructor(page, cdp) { this.page = page; this.cdp = cdp; this.frames = []; this.n = 0; this.marks = {}; }
  async start(dir) {
    this.dir = dir; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    this.frames = []; this.n = 0; this.t0 = null;
    this.cdp.on("Page.screencastFrame", this.onFrame = async (f) => {
      const ts = f.metadata.timestamp; if (this.t0 == null) this.t0 = ts;
      const file = `f${String(this.n++).padStart(5, "0")}.jpg`;
      this.frames.push({ file, t: ts - this.t0 });
      fs.writeFileSync(path.join(dir, file), Buffer.from(f.data, "base64"));
      this.cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    });
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: W * DPR, maxHeight: H * DPR, everyNthFrame: 1 });
    // a tiny repaint so the first frame lands now
    await this.page.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;width:1px;height:1px;left:0;top:0;opacity:.01"; document.body.appendChild(d); requestAnimationFrame(() => d.remove()); });
    this.wall0 = Date.now();
  }
  mark(name) { this.marks[name] = (Date.now() - this.wall0) / 1000; }
  async stop(meta = {}) {
    await this.cdp.send("Page.stopScreencast"); this.cdp.off("Page.screencastFrame", this.onFrame);
    await sleep(200);
    fs.writeFileSync(path.join(this.dir, "frames.json"), JSON.stringify({ frames: this.frames, marks: this.marks, ...meta }, null, 1));
    return this.frames.length;
  }
  touch(type, x, y) { return this.cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, radiusX: 11, radiusY: 11, force: 1 }] }); }
  async tap(x, y, hold = 110) { await this.touch("touchStart", x, y); await sleep(hold); await this.touch("touchEnd"); }
  /** Finger along a path of points over `ms`. */
  async drag(pts, ms) {
    const seg = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); total += d; }
    await this.touch("touchStart", ...pts[0]);
    const t0 = Date.now();
    for (;;) {
      const k = Math.min(1, (Date.now() - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      let d = e * total, i = 0; while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
      const r = seg[i] ? Math.min(1, d / seg[i]) : 1;
      await this.touch("touchMove", pts[i][0] + (pts[i + 1][0] - pts[i][0]) * r, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * r);
      if (k >= 1) break; await sleep(14);
    }
    await this.touch("touchEnd");
  }
  /** A swipe with momentum (see __swipe in INIT). dy > 0 scrolls the page down. */
  async swipe(dy, { x = W * 0.62, y } = {}) {
    await this.page.evaluate(([dy, x, y]) => window.__swipe(dy, x, y), [dy, x, y ?? (dy > 0 ? H * 0.7 : H * 0.35)]);
  }
  async box(locator) { const l = typeof locator === "string" ? this.page.locator(locator).first() : locator; try { await l.waitFor({ state: "visible", timeout: 15000 }); } catch (e) { throw new Error(`${l} not visible`); } return l.boundingBox(); }
  async tapOn(locator, dx = 0.5, dy = 0.5) { const b = await this.box(locator); await this.tap(b.x + b.width * dx, b.y + b.height * dy); return b; }
  /** Swipe until the element's centre sits near `frac` of the screen height. */
  async bring(locator, frac = 0.55) {
    const b = await this.box(locator); const dy = b.y + b.height / 2 - H * frac;
    if (Math.abs(dy) > 8) { await this.swipe(dy); await sleep(450); }
  }
}

const by = (page, role, name) => page.getByRole(role, { name, exact: false });

/* Each take: where it starts, what it does. Keep every take ending close to how it began,
 * so the loop's closing dissolve (frames.cjs) is short and quiet. */
const TAKES = {
  async gift(r, p) {
    await p.goto(`${BASE}/demo`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("gift")); await sleep(900);
    const c = await r.box('canvas[aria-label^="Gift wrapped"]');
    const P = (fx, fy) => [c.x + c.width * fx, c.y + c.height * fy];
    r.mark("scratch");
    await r.drag([P(0.1, 0.22), P(0.88, 0.3), P(0.14, 0.5), P(0.9, 0.56), P(0.12, 0.78), P(0.86, 0.82), P(0.5, 0.62)], 2300);
    await sleep(1700);
    await r.tapOn(by(p, "button", "Claim my gift")); r.mark("claim"); await sleep(2300);
    await r.tapOn(by(p, "button", "Close")).catch(() => {}); await sleep(1100);
    r.mark("end"); return r.stop();
  },
  async review(r, p, ctx) {
    await ctx.clearCookies({ name: "ms_demo_review" });
    await p.goto(`${BASE}/demo/rewards`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("review")); await sleep(800);
    const row = p.getByText("Review on Google").first();
    await r.bring(row); await sleep(500);
    await r.tapOn(row); await sleep(1300);
    await r.tapOn(by(p, "button", "Yes, I posted it")); r.mark("earned"); await sleep(3000);
    await r.tapOn(by(p, "button", "See my points")); await sleep(900);
    await r.swipe(-600); await sleep(1400);
    r.mark("end"); return r.stop();
  },
  async paylater(r, p) {
    await p.goto(`${BASE}/demo/shop/item/sh_1`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("paylater")); await sleep(900);
    await r.swipe(260); await sleep(800);
    await r.tapOn(p.getByRole("button", { name: /Add to cart/ })); await sleep(1400);
    r.mark("cart"); await sleep(3800); // long enough to read both lender rows
    await r.tapOn(p.getByRole("button", { name: "Back", exact: true }).last()); await sleep(700);
    await r.swipe(-260); await sleep(1000);
    r.mark("end"); return r.stop();
  },
  async giftcard(r, p) {
    await p.goto(`${BASE}/demo/shop/item/sh_6`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("giftcard")); await sleep(800);
    await r.bring(p.getByRole("button", { name: "$250" })); await sleep(300);
    await r.tapOn(p.getByRole("button", { name: "$250" })); await sleep(600);
    await r.tapOn(p.getByPlaceholder("Their name")); await sleep(300);
    await p.keyboard.type("Mom", { delay: 140 }); await sleep(300);
    await r.tapOn(p.getByPlaceholder("Add a note")); await sleep(200);
    await p.keyboard.type("Happy birthday! Treat yourself.", { delay: 55 }); await sleep(500);
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await r.tapOn(p.getByRole("button", { name: /Add to cart/ })); r.mark("bought"); await sleep(3500);
    r.mark("end"); return r.stop();
  },
  async membership(r, p) {
    await p.goto(`${BASE}/demo/shop?tab=memberships`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("membership")); await sleep(900);
    await r.tapOn('a[href="/demo/shop/membership/pl_glow"]'); await sleep(1500);
    await r.swipe(420); await sleep(1300);
    await r.swipe(420); await sleep(1500);
    await r.swipe(-900); await sleep(700);
    await p.goBack({ waitUntil: "networkidle" }).catch(() => {}); await sleep(1100);
    r.mark("end"); return r.stop();
  },
  async redeem(r, p) {
    await p.goto(`${BASE}/demo/rewards`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("redeem")); await sleep(900);
    await r.tapOn(p.getByRole("button", { name: "Redeem" }).first()); await sleep(1500);
    await r.tapOn(p.getByRole("button", { name: "Redeem Reward now" })); await sleep(1300);
    await r.tapOn(p.getByRole("button", { name: "Redeem now", exact: true })); await sleep(3000);
    r.mark("code");
    for (let i = 0; i < 3; i++) {
      const c = p.getByRole("button", { name: "Close" }).last();
      if (!(await c.isVisible().catch(() => false))) break;
      await r.tapOn(c); await sleep(700);
    }
    await sleep(600);
    r.mark("end"); return r.stop();
  },
  async checkin(r, p) {
    await p.goto(`${BASE}/demo/profile`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("checkin")); await sleep(900);
    await r.tapOn(by(p, "button", "My check-in code")); await sleep(3000);
    await r.tapOn(by(p, "button", "Close")); await sleep(1200);
    r.mark("end"); return r.stop();
  },
  async book(r, p) {
    await p.goto(`${BASE}/demo`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("book")); await sleep(700);
    await r.bring(p.getByText("Book your next visit").first()); await sleep(400);
    await r.tapOn(p.getByText("Book your next visit").first()); await sleep(2800);
    await r.tap(W / 2, 90); await sleep(800);
    await r.swipe(-1200); await sleep(1200);
    r.mark("end"); return r.stop();
  },
  async scan(r, p) {
    await p.goto(`${BASE}/demo/skin-scan`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("scan")); await sleep(6500);
    r.mark("end"); return r.stop();
  },
  async home_demo(r, p) {
    await p.goto(`${BASE}/demo`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("home_demo")); await sleep(600);
    await r.swipe(700); await sleep(900);
    await r.swipe(-700); await sleep(800);
    r.mark("end"); return r.stop();
  },
  async home_slo(r, p) {
    await p.goto(`${BASE}/medspa-slo`, { waitUntil: "networkidle" }); await sleep(1500);
    await r.start(r.out("home_slo")); await sleep(600);
    await r.swipe(700); await sleep(900);
    await r.swipe(-700); await sleep(800);
    r.mark("end"); return r.stop();
  },
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--disable-lcd-text", `--force-device-scale-factor=${DPR}`] });
  for (const [name, take] of Object.entries(TAKES)) {
    if (wanted.length && !wanted.includes(name)) continue;
    const ctx = await browser.newContext({
      viewport: { width: W, height: H }, deviceScaleFactor: DPR, isMobile: true, hasTouch: true, locale: "en-US", timezoneId: "America/Los_Angeles",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    });
    await ctx.addInitScript(INIT);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/demo`, { waitUntil: "networkidle", timeout: 180000 });
    await page.evaluate(() => fetch("/api/demo-login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Sophia Martin", phone: "+18055550142" }) }));
    const cdp = await ctx.newCDPSession(page);
    const r = new Rec(page, cdp); r.out = (n) => path.join(OUT, n);
    try { const n = await take(r, page, ctx); console.log(`${name}: ${n} frames`); }
    catch (e) { console.log(`${name}: FAILED ${e.message.split("\n")[0]}`); await page.screenshot({ path: path.join(OUT, `${name}-failed.png`) }).catch(() => {}); await r.stop().catch(() => {}); }
    await ctx.close();
  }
  await browser.close();
})();
