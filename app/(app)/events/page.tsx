"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileStack, Plus } from "lucide-react";
import { TableSkeleton } from "@/components/loading";
import { todayIST } from "@/lib/dates";
import { AppShell } from "@/components/AppShell";
import { Badge, ButtonLink, Card, Empty, Skeleton } from "@/components/ui";

type Ev = { id: string; ref: string; title: string; category: string; status: string; due_on: string; issued_on: string; suppliers: number; responded: number };

export default function EventsPage() {
  const [events, setEvents] = useState<Ev[] | null>(null);
  const router = useRouter();
  useEffect(() => { fetch("/api/events").then((r) => r.json()).then((j) => setEvents(j.events || [])); }, []);
  const d = (s: string) => new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return (
    <AppShell crumbs={[{ label: "Sourcing events" }]}>
      <main className="px-8 py-6">
        <div className="mb-5 flex items-end justify-between">
          <div>
            <h1 className="t-page">Sourcing events</h1>
            <p className="mt-1 text-[13.5px] text-fg-3">RFQs you own, with supplier responses and award status.</p>
          </div>
          <ButtonLink href="/events/new" variant="primary" icon={<Plus className="size-4" />}>New sourcing event</ButtonLink>
        </div>
        <Card flush>
          {!events ? (
            <div className="[&>div]:rounded-none [&>div]:border-0"><TableSkeleton rows={3} cols={7} /></div>
          ) : !events.length ? (
            <Empty icon={<FileStack className="size-5" />} title="No sourcing events yet" description="Create an RFQ with the AI assistant to get started." action={<ButtonLink href="/events/new" variant="primary">New sourcing event</ButtonLink>} />
          ) : (
            <table className="dt">
              <thead><tr><th>Event</th><th>Event ID</th><th>Category</th><th>Issued</th><th>Responses due</th><th className="num">Responses</th><th>Status</th></tr></thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} className="row-link" onClick={() => router.push(`/events/${e.id}`)}>
                    <td className="font-semibold text-fg">{e.title}</td>
                    <td className="whitespace-nowrap text-fg-2">{e.ref}</td>
                    <td className="whitespace-nowrap text-fg-2">{e.category}</td>
                    <td className="whitespace-nowrap text-fg-2">{e.issued_on ? d(e.issued_on) : "Draft"}</td>
                    <td className="whitespace-nowrap text-fg-2">{e.due_on ? d(e.due_on) : ""}</td>
                    <td className="num whitespace-nowrap">{e.responded} of {e.suppliers}</td>
                    <td className="whitespace-nowrap">{e.responded ? <Badge tone="brand">Evaluation</Badge> : e.due_on && e.due_on < todayIST() ? <Badge tone="warning">Past due</Badge> : <Badge tone="info">Awaiting responses</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </main>
    </AppShell>
  );
}
