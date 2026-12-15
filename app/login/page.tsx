"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { Wordmark } from "@/components/AppShell";
import { Button, Field, Input } from "@/components/ui";

export default function LoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}

function Login() {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/events";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!username.trim() || !password) return setError("Enter your username and password.");
    setBusy(true);
    const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
    if (r.ok) {
      router.replace(next.startsWith("/") ? next : "/events");
      router.refresh();
      return;
    }
    const j = await r.json().catch(() => ({}));
    setError(j.error || "Sign in failed. Try again.");
    setBusy(false);
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_520px]">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-navy to-navy-2 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(60%_60%_at_30%_30%,rgba(155,56,252,0.35),transparent_70%)]" />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <Wordmark light />
          <div className="max-w-[460px]">
            <h1 className="text-[30px] font-bold leading-[38px]">Sourcing workspace</h1>
            <p className="mt-3 text-[15px] leading-6 text-white/75">Create RFQs, compare supplier responses on a single basis and prepare award recommendations.</p>
          </div>
          <p className="text-[12px] text-white/50">Prototype environment. All companies and data are fictional.</p>
        </div>
      </div>
      <div className="flex items-center justify-center bg-white px-6">
        <form onSubmit={submit} className="w-full max-w-[360px]" noValidate>
          <div className="mb-8 lg:hidden"><Wordmark /></div>
          <h2 className="text-[22px] font-bold leading-[30px] text-fg">Sign in</h2>
          <p className="mt-1 text-[14px] text-fg-3">Use your Aerchain account to continue.</p>
          <div className="mt-7 space-y-4">
            <Field label="Username" htmlFor="username">
              <Input id="username" name="username" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} className="h-10" />
            </Field>
            <Field label="Password" htmlFor="password">
              <div className="relative">
                <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-10 pr-10" />
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-1 top-1 grid size-8 place-items-center rounded-[6px] text-fg-3 hover:bg-muted hover:text-fg">
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>
            {error && <div role="alert" className="rounded-[8px] border border-danger-bd bg-danger-bg px-3 py-2 text-[13px] text-danger">{error}</div>}
            <Button type="submit" variant="primary" loading={busy} className="h-10 w-full">Sign in</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
