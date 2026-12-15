import { RfxProvider } from "@/components/store";
import { Shell } from "@/components/Shell";

export default async function RfxLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RfxProvider id={id}>
      <Shell>{children}</Shell>
    </RfxProvider>
  );
}
