/** Screencast recorder with a visible cursor, click ripples and named marks (shared by the v2 chunk recorders). */
const fs = require("fs");
const path = require("path");
const W = 1920, H = 1080;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (t) => t.trim().split(/\s+/).length;
const WPM = 140;
const sayMs = (t) => (words(t) / WPM) * 60000 + 500;
const OUT = path.join(__dirname, "frames");
// ---------------------------------------------------------------- overlay: cursor + click ripple
const OVERLAY = `(() => {
  if (window.__cur) return;
  const c = document.createElement('div');
  c.id = '__cur';
  c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: 'fixed', left: '720px', top: '405px', zIndex: 2147483647, pointerEvents: 'none', transition: 'left .55s cubic-bezier(.3,.7,.2,1), top .55s cubic-bezier(.3,.7,.2,1)', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.35))' });
  document.documentElement.appendChild(c);
  window.__cur = c;
  window.__ripple = (x, y) => {
    const r = document.createElement('div');
    Object.assign(r.style, { position: 'fixed', left: (x - 18) + 'px', top: (y - 18) + 'px', width: '36px', height: '36px', borderRadius: '50%', border: '3px solid #4316d8', zIndex: 2147483646, pointerEvents: 'none', transition: 'transform .5s ease-out, opacity .5s ease-out', opacity: '0.9' });
    document.documentElement.appendChild(r);
    requestAnimationFrame(() => { r.style.transform = 'scale(1.8)'; r.style.opacity = '0'; });
    setTimeout(() => r.remove(), 600);
  };
})()`;

class Rec {
  mark(name) { this.marks.push({ name, ts: Date.now() }); console.log("mark", name); }
  constructor(page, cdp, scene) { this.page = page; this.cdp = cdp; this.scene = scene; this.cuts = []; this.beats = []; this.marks = []; this.n = 0; this.cur = { x: 720, y: 405 }; }
  async start() {
    this.dir = path.join(OUT, this.scene); fs.rmSync(this.dir, { recursive: true, force: true }); fs.mkdirSync(this.dir, { recursive: true });
    this.frames = [];
    this.onFrame = async (f) => {
      const ts = f.metadata.timestamp * 1000;
      const file = path.join(this.dir, `${String(this.n++).padStart(6, "0")}.jpg`);
      fs.writeFileSync(file, Buffer.from(f.data, "base64"));
      this.frames.push({ file, ts });
      try { await this.cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch {}
    };
    this.cdp.on("Page.screencastFrame", this.onFrame);
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
    this.t0 = Date.now();
    await this.overlay();
  }
  async overlay() { await this.page.evaluate(OVERLAY).catch(() => {}); await this.page.evaluate(([x, y]) => { if (window.__cur) { window.__cur.style.transition = 'none'; window.__cur.style.left = x + 'px'; window.__cur.style.top = y + 'px'; requestAnimationFrame(() => (window.__cur.style.transition = 'left .55s cubic-bezier(.3,.7,.2,1), top .55s cubic-bezier(.3,.7,.2,1)')); } }, [this.cur.x, this.cur.y]).catch(() => {}); }
  async stop() {
    await sleep(400);
    await this.cdp.send("Page.stopScreencast");
    this.cdp.off("Page.screencastFrame", this.onFrame);
    const end = Date.now();
    fs.writeFileSync(path.join(this.dir, "timeline.json"), JSON.stringify({ scene: this.scene, t0: this.t0, end, frames: this.frames.map((f) => ({ file: path.basename(f.file), ts: f.ts })), cuts: this.cuts, beats: this.beats, marks: this.marks }, null, 1));
  }
  // a beat: run the action, then hold until the narration for it has had time
  async beat(say, act) {
    const b = { say, start: Date.now(), cutMs: 0 };
    const cuts0 = this.cuts.length;
    if (act) await act();
    b.cutMs = this.cuts.slice(cuts0).reduce((s, c) => s + (c.end - c.start), 0);
    const spent = Date.now() - b.start - b.cutMs;
    const need = sayMs(say);
    if (spent < need) await sleep(need - spent);
    b.end = Date.now();
    this.beats.push(b);
  }
  async moveTo(x, y) { this.cur = { x, y }; await this.overlay(); await this.page.evaluate(([x, y]) => { window.__cur.style.left = x + 'px'; window.__cur.style.top = y + 'px'; }, [x, y]); await sleep(650); }
  async point(loc) { const el = typeof loc === "string" ? this.page.locator(loc).first() : loc; await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); await this.moveTo(b.x + Math.min(b.width / 2, 60), b.y + b.height / 2); return b; }
  async click(loc, opts = {}) {
    const el = typeof loc === "string" ? this.page.locator(loc).first() : loc;
    const b = await this.point(el);
    await this.page.evaluate(([x, y]) => window.__ripple && window.__ripple(x, y), [this.cur.x, this.cur.y]);
    await sleep(180);
    await el.click(opts);
    await sleep(300);
    await this.overlay();
    return b;
  }
  async type(loc, text, delay = 28) { await this.click(loc); await this.page.keyboard.type(text, { delay }); }
  // wait for something slow (an AI answer); the wait is cut down in editing and marked as sped up
  async aiWait(fn, label = "AI working") { const c = { start: Date.now(), label }; await fn(); c.end = Date.now(); this.cuts.push(c); }
  async scroll(y, smooth = true) { await this.page.evaluate(([y, s]) => window.scrollTo({ top: y, behavior: s ? 'smooth' : 'auto' }), [y, smooth]); await sleep(900); }
  async scrollBy(dy) { await this.page.evaluate((dy) => window.scrollBy({ top: dy, behavior: 'smooth' }), dy); await sleep(900); }
  async scrollTo(loc, offset = 120) { const el = this.page.locator(loc).first(); const top = await el.evaluate((e, o) => e.getBoundingClientRect().top + window.scrollY - o, offset); await this.scroll(top); }
}


module.exports = { Rec, OVERLAY, sleep, W, H };
