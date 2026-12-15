import fs from "fs";
const key = JSON.parse(fs.readFileSync("dataset/out/answer_key.json", "utf8"));
const DIR = process.env.OUT || "/tmp/claude-0/s/639152577142/scratchpad/extract";
for (const k of ["A", "B", "C", "D", "E"]) {
  const r = JSON.parse(fs.readFileSync(`${DIR}/${k}.json`, "utf8"));
  const e = r.extraction;
  let ok = 0, bad: string[] = [];
  for (let n = 1; n <= 30; n++) {
    const truth = key.prices[k][n];
    const items = e.items.filter((i: any) => i.rfx_line_no === n);
    const it = items[0];
    const want = truth.status;
    let got = it ? it.status : "absent";
    let good = false;
    if (want === "quoted") good = !!it && it.status === "quoted" && Math.abs((it.price_value ?? -1) - truth.quoted_value) < 0.006;
    else if (want === "not_quoted") good = !it || ["regret", "not_quoted"].includes(it.status);
    else if (want === "included") good = !!it && it.status === "included_free";
    else if (want === "inferred_last_year") good = !it || it.status === "refer_previous";
    if (items.length > 1) bad.push(`L${n}: ${items.length} items`);
    if (good) ok++; else bad.push(`L${n}: want ${want} ${truth.quoted_value ?? ""} got ${got} ${it?.price_value ?? ""} (${it?.vendor_description ?? ""})`);
  }
  console.log(`\n${k}: ${ok}/30 correct`, bad.join("; "));
  console.log(" discounts:", JSON.stringify(e.discounts.map((d: any) => [d.kind, d.percent, d.condition_type, d.threshold_value])));
  console.log(" freight:", JSON.stringify(e.freight), " tax:", JSON.stringify(e.tax.basis), " prevref:", JSON.stringify(e.previous_contract_reference));
  console.log(" commercial:", JSON.stringify(e.commercial));
  console.log(" identity:", JSON.stringify(e.vendor_identity));
  console.log(" docs:", JSON.stringify(e.documents.map((d: any) => [d.holder, d.valid_until, d.issued_on])));
  console.log(" questionnaire:", e.questionnaire.length, " weights:", e.weights.length, " unresolved:", JSON.stringify(e.unresolved));
  const lowg = (r.ground || []).filter((g: any) => !g.ok); if (lowg.length) console.log(" grounding fails:", JSON.stringify(lowg));
  const sr = (r.checks || []).filter((g: any) => !g.ok); if (sr.length) console.log(" second-read disagreements:", JSON.stringify(sr));
  const leg = e.items.filter((i: any) => i.legibility !== "clear" && i.legibility !== "not_applicable"); if (leg.length) console.log(" legibility:", JSON.stringify(leg.map((i: any) => [i.rfx_line_no, i.legibility, i.price_value, i.notes])));
}
