import fs from "fs";
import path from "path";
import { loadDocs, extractMessage, groundingCheck } from "../lib/extract";

const world = JSON.parse(fs.readFileSync("dataset/out/world.json", "utf8"));
const keys = process.argv.slice(2).length ? process.argv.slice(2) : ["A", "B", "C", "D", "E"];
const OUT = process.env.OUT || "/tmp/claude-0/s/639152577142/scratchpad/extract";
fs.mkdirSync(OUT, { recursive: true });
const mime = (n: string) => (n.endsWith(".pdf") ? "application/pdf" : n.endsWith(".jpg") ? "image/jpeg" : "application/octet-stream");

await Promise.all(keys.map(async (k) => {
  const dir = path.join("dataset/out/vendors", k);
  const em = JSON.parse(fs.readFileSync(path.join(dir, "email.json"), "utf8"));
  const files = em.attachments.map((n: string) => ({ name: n, mime: mime(n), data: fs.readFileSync(path.join(dir, n)) }));
  const docs = await loadDocs({ subject: em.subject, body: em.body, from_addr: em.from, sent_at: em.date }, files);
  const v = world.vendors.find((x: { key: string }) => x.key === k);
  const t0 = Date.now();
  const r = await extractMessage({ rfxRef: world.rfx.ref, lines: world.rfx.lines, questions: world.rfx.questionnaire, vendorName: v.name, docs });
  const ground = r.extraction.items.map((it) => groundingCheck(it, docs)).filter(Boolean);
  fs.writeFileSync(path.join(OUT, `${k}.json`), JSON.stringify({ ...r, ground, ms: Date.now() - t0 }, null, 2));
  console.log(k, "items", r.extraction.items.length, "ms", Date.now() - t0, "usage", JSON.stringify(r.usage), "checks", r.checks.length);
}));
