/** Prints what the extraction model receives for one test quotation: catalog, questionnaire and parsed documents. */
import fs from "fs";
import path from "path";
import { loadDocs, catalogText } from "../lib/extract";

const [ev, vk] = process.argv.slice(2);
const base = path.join("testsuite/out", ev);
const world = JSON.parse(fs.readFileSync(path.join(base, "world.json"), "utf8"));
const dir = path.join(base, "vendors", vk);
const em = JSON.parse(fs.readFileSync(path.join(dir, "email.json"), "utf8"));
const mime = (n: string) => (n.endsWith(".pdf") ? "application/pdf" : n.endsWith(".jpg") ? "image/jpeg" : "application/octet-stream");
const files = em.attachments.map((n: string) => ({ name: n, mime: mime(n), data: fs.readFileSync(path.join(dir, n)) }));
const docs = await loadDocs({ subject: em.subject, body: em.body, from_addr: em.from, sent_at: em.date }, files);
const v = world.vendors.find((x: { key: string }) => x.key === vk);
if (process.argv[4] !== "--docs") console.log(`RFx ${world.rfx.ref} | supplier ${v.name}\n${catalogText(world.rfx.lines.map((l: any) => ({ ...l, annual_qty: Number(l.annual_qty) })))}\n`);
for (const d of docs) {
  if (d.name === "ISO_9001_2015_Certificate.pdf") { console.log(`=== ${d.name} (${d.kind}) ===\n${(d.text || "").replace(/\s+/g, " ").slice(0, 300)}`); continue; }
  console.log(`=== ${d.name} (${d.kind}) ===\n${d.text ?? "[NO TEXT LAYER: needs vision]"}\n`);
}
