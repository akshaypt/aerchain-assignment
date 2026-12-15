import { RfxProvider } from "@/components/store";
import { EventShell } from "@/components/EventShell";

export default async function EventLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RfxProvider id={id}>
      <EventShell>{children}</EventShell>
    </RfxProvider>
  );
}
