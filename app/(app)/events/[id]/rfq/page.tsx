"use client";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { useRfx } from "@/components/store";
import { Badge, Card, KV } from "@/components/ui";
import { lintDraft, type Draft } from "@/lib/draft";

export default function RfqPage() {
  const { state } = useRfx();
  const cmp = state!.cmp;
  const r = cmp.rfx;
  const d = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const asDraft: Draft = {
    title: r.title, category: r.category, plant: "Chakan", due_on: r.due_on, currency: r.currency, price_basis: r.terms.price_basis, delivery_terms: r.terms.delivery,
    freight: "Included in delivered price", payment_terms: r.terms.payment, validity: r.terms.validity, quote_unit: "Per piece / per set", other_terms: [],
    lines: cmp.lines.map((l) => ({ line_no: l.line_no, description: l.description, item_type: l.spec.type, ply: l.spec.ply, L_mm: l.spec.L_mm ?? null, W_mm: l.spec.W_mm ?? null, H_mm: l.spec.H_mm ?? null, board_gsm: l.spec.board_build_gsm || null, annual_qty: l.annual_qty, uom: l.uom })),
    questionnaire: [{ q_no: 1, text: "", type: "yes_no_doc", knockout: true, weight: 0 }],
  };
  const lint = lintDraft(asDraft);
  const questions = state!.cmp.vendors.length ? null : null;
  void questions;
  return (
    <div className="grid gap-6 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-6">
        <Card title="General information">
          <KV cols={3} items={[
            ["Event ID", r.ref], ["Category", r.category], ["Event type", "Request for quotation"],
            ["Issued", d(r.issued_on)], ["Responses due", d(r.due_on)], ["Currency", r.currency],
            ["Buyer", "Priya Kulkarni, Category Manager"], ["Approver", "Rajesh Menon, VP Procurement"], ["Invited suppliers", String(cmp.vendors.length)],
          ]} />
        </Card>
        <Card title="Commercial terms">
          <KV cols={2} items={[["Price basis", r.terms.price_basis], ["Delivery", r.terms.delivery], ["Payment terms", r.terms.payment], ["Contract period", r.terms.validity], ["Quality", r.terms.quality], ["Quote unit", "Per piece; per set for partitions"]]} />
        </Card>
        <Card title="Line items" description={`${cmp.lines.length} items. Board construction is liner and flute GSM.`} flush>
          <div className="scroll-thin max-h-[560px] overflow-auto">
            <table className="dt">
              <thead><tr><th className="num">#</th><th>Item code</th><th>Description</th><th className="num">Ply</th><th>Board (GSM)</th><th className="num">Annual qty</th><th>Unit</th></tr></thead>
              <tbody>
                {cmp.lines.map((l) => (
                  <tr key={l.line_no}>
                    <td className="num text-fg-3">{l.line_no}</td>
                    <td className="text-fg-2">{l.code}</td>
                    <td className="text-fg">{l.description}</td>
                    <td className="num">{l.spec.ply}</td>
                    <td className="text-fg-2">{l.spec.board_build_gsm}</td>
                    <td className="num">{l.annual_qty.toLocaleString("en-IN")}</td>
                    <td className="text-fg-2">{l.uom === "set" ? "Set" : "Piece"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Questionnaire />
      </div>
      <div className="space-y-6">
        <Card title="Comparability check" description="Terms that keep supplier quotes comparable.">
          <ul className="space-y-3">
            {lint.filter((x) => x.key !== "questionnaire" || true).map((x) => (
              <li key={x.key} className="flex gap-2.5 text-[13px]">
                {x.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />}
                <span className={x.ok ? "text-fg" : "font-medium text-warning"}>{x.label.replace(/ \(\d+\/\d+\)/, "")}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Questionnaire() {
  const { state } = useRfx();
  const qs = state!.cmp.vendors[0]?.questionnaire.answers.map((a) => a.q_no) || [];
  void qs;
  const QUESTIONS = [
    ["ISO 9001:2015 certificate (attach copy)", true, "Pass / fail"],
    ["In-house BCT, ECT and burst testing", true, "Pass / fail"],
    ["GST registration and regular filing", true, "Pass / fail"],
    ["Monthly converting capacity (tonnes)", false, "15 points"],
    ["Lead time to Chakan (days)", false, "20 points"],
    ["Defect rate, last 12 months (PPM)", false, "20 points"],
    ["Backup plant or business continuity plan", false, "15 points"],
    ["Maximum flexo printing colours", false, "10 points"],
    ["Recycled fibre content or FSC certification", false, "10 points"],
    ["MSME (Udyam) registration", false, "10 points"],
  ] as const;
  return (
    <Card title="Supplier questionnaire" description="Pass mark 60 of 100. All pass/fail questions must be met and verified. Scored answers are self-declared." flush>
      <table className="dt">
        <thead><tr><th className="num">#</th><th>Question</th><th>Type</th><th>Scoring</th></tr></thead>
        <tbody>
          {QUESTIONS.map(([q, ko, s], i) => (
            <tr key={i}>
              <td className="num text-fg-3">{i + 1}</td>
              <td className="text-fg">{q}</td>
              <td>{ko ? <Badge tone="danger">Pass/fail</Badge> : <Badge tone="neutral">Scored</Badge>}</td>
              <td className="text-fg-2">{s}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
