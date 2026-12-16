"use client";
/* Aerchain product UI kit. Built on Radix primitives for keyboard and screen-reader behaviour. */
import { forwardRef, useEffect, useRef } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Checkbox as RCheckbox, Dialog as RDialog, DropdownMenu as RMenu, Switch as RSwitch, ToggleGroup, Tooltip as RTooltip, Select as RSelect } from "radix-ui";
import { ArrowUp, Check, ChevronDown, Info, X } from "lucide-react";
import { Sk, Spinner } from "./loading";

// ------------------------------------------------------------------ Button
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md"; loading?: boolean; icon?: React.ReactNode };
const btnBase = "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 select-none";
const btnVariant = {
  primary: "bg-brand text-white hover:bg-brand-hover shadow-[0_1px_2px_rgba(67,22,216,0.25)]",
  secondary: "bg-white text-fg border border-border-strong hover:bg-subtle hover:border-fg-4",
  ghost: "text-fg-2 hover:bg-muted hover:text-fg",
  danger: "bg-white text-danger border border-danger-bd hover:bg-danger-bg",
};
const btnSize = { sm: "h-8 px-3 text-[13px]", md: "h-9 px-3.5 text-[14px]" };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = "secondary", size = "md", loading, icon, className, children, disabled, ...p }, ref) {
  return (
    <button ref={ref} className={clsx(btnBase, btnVariant[variant], btnSize[size], className)} disabled={disabled || loading} {...p}>
      {loading ? <Spinner light={variant === "primary"} /> : icon}
      {children}
    </button>
  );
});
export function ButtonLink({ href, variant = "secondary", size = "md", icon, className, children }: { href: string; variant?: BtnProps["variant"]; size?: BtnProps["size"]; icon?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return <Link href={href} className={clsx(btnBase, btnVariant[variant!], btnSize[size!], className)}>{icon}{children}</Link>;
}
export const IconButton = forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }>(function IconButton({ label, className, children, ...p }, ref) {
  return <button ref={ref} aria-label={label} title={label} className={clsx("inline-grid size-8 place-items-center rounded-[8px] text-fg-3 hover:bg-muted hover:text-fg", className)} {...p}>{children}</button>;
});

/** Square icon-only primary action, e.g. send in a message composer. */
export const SendButton = forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }>(function SendButton({ busy, className, disabled, ...p }, ref) {
  return (
    <button ref={ref} type="submit" aria-label="Send" title="Send" disabled={disabled || busy}
      className={clsx("grid size-9 shrink-0 place-items-center rounded-[8px] bg-brand text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:bg-border-strong disabled:text-white", className)} {...p}>
      {busy ? <Spinner light className="size-[18px]" /> : <ArrowUp className="size-[18px]" strokeWidth={2.25} />}
    </button>
  );
});

/** Message composer: a card with an auto-growing textarea and a toolbar (actions left, send right). Focus glow on the card only. */
export function Composer({ value, onChange, onSubmit, placeholder, busy, rows = 1, leading, hint = "Enter to send, Shift + Enter for a new line" }: { value: string; onChange: (v: string) => void; onSubmit: () => void; placeholder: string; busy?: boolean; rows?: number; leading?: React.ReactNode; hint?: string | null }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  // grow with the text up to ~8 lines, then scroll
  useEffect(() => { const t = ta.current; if (!t) return; t.style.height = "auto"; t.style.height = `${Math.min(t.scrollHeight, 200)}px`; }, [value]);
  const ready = !!value.trim() && !busy;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ready) onSubmit(); }}
      className="group rounded-[14px] border border-border bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_6px_20px_-10px_rgba(67,22,216,0.18)] transition-[border-color,box-shadow] focus-within:border-brand/50 focus-within:shadow-[0_0_0_4px_var(--color-brand-100),0_10px_28px_-12px_rgba(67,22,216,0.35)]">
      <textarea ref={ta} rows={rows} value={value} aria-label={placeholder} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (ready) onSubmit(); } }}
        className="block max-h-[200px] w-full resize-none bg-transparent px-3.5 pb-1 pt-3 text-[14px] leading-[21px] text-fg outline-none focus-visible:outline-none placeholder:text-fg-4" />
      <div className="flex items-center gap-1 px-2 pb-2">
        {leading}
        {hint && <span className="ml-1 hidden truncate text-[11.5px] text-fg-4 opacity-0 transition-opacity group-focus-within:opacity-100 sm:block">{hint}</span>}
        <button type="submit" aria-label="Send" title="Send" disabled={!ready}
          className={clsx("ml-auto grid size-8 shrink-0 place-items-center rounded-full transition-all", ready ? "bg-brand text-white shadow-[0_4px_12px_-4px_rgba(67,22,216,0.6)] hover:bg-brand-hover hover:scale-105" : busy ? "bg-brand-50 text-brand" : "bg-muted text-fg-4")}>
          {busy ? <Spinner className="size-4" /> : <ArrowUp className="size-4" strokeWidth={2.5} />}
        </button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ Badge
export type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "brand";
const toneCls: Record<Tone, string> = {
  neutral: "bg-muted text-fg-2 border-border",
  success: "bg-success-bg text-success border-success-bd",
  warning: "bg-warning-bg text-warning border-warning-bd",
  danger: "bg-danger-bg text-danger border-danger-bd",
  info: "bg-info-bg text-info border-info-bd",
  brand: "bg-brand-50 text-brand border-brand-100",
};
export function Badge({ tone = "neutral", children, dot, className }: { tone?: Tone; children: React.ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={clsx("inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-[12px] font-semibold leading-none", toneCls[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ Card
export function Card({ title, description, actions, children, className, bodyClass, flush }: { title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode; className?: string; bodyClass?: string; flush?: boolean }) {
  return (
    <section className={clsx("min-w-0 rounded-[12px] border border-border bg-surface shadow-sm", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 border-b border-border px-5 py-3.5">
          <div className="min-w-[min(100%,260px)] flex-1 basis-[260px]">
            {title && <h2 className="text-[15px] font-bold leading-6 text-fg">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-fg-3">{description}</p>}
          </div>
          {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={clsx(flush ? "overflow-x-auto overflow-y-hidden" : "p-5", bodyClass)}>{children}</div>
    </section>
  );
}

// ------------------------------------------------------------------ Form controls
export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[13px] font-semibold text-fg">{label}</label>
      {children}
      {error ? <p className="text-[12px] text-danger">{error}</p> : hint ? <p className="text-[12px] text-fg-3">{hint}</p> : null}
    </div>
  );
}
const inputCls = "w-full rounded-[8px] border border-border-strong bg-white px-3 text-[14px] text-fg placeholder:text-fg-4 transition-colors hover:border-fg-4 focus:border-brand focus:outline-none focus-visible:outline-none focus:ring-3 focus:ring-brand-100 disabled:bg-muted";
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={clsx(inputCls, "h-9", className)} {...p} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={clsx(inputCls, "py-2 leading-[20px]", className)} {...p} />;
});

export function Checkbox({ checked, onChange, label, id, disabled }: { checked: boolean | "indeterminate"; onChange: (v: boolean) => void; label?: string; id?: string; disabled?: boolean }) {
  return (
    <RCheckbox.Root id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} aria-label={label}
      className="grid size-4 shrink-0 place-items-center rounded-[4px] border border-border-strong bg-white transition-colors hover:border-brand data-[state=checked]:border-brand data-[state=checked]:bg-brand data-[state=indeterminate]:border-brand data-[state=indeterminate]:bg-brand disabled:opacity-50">
      <RCheckbox.Indicator className="text-white">{checked === "indeterminate" ? <span className="block h-0.5 w-2 rounded bg-white" /> : <Check className="size-3" strokeWidth={3} />}</RCheckbox.Indicator>
    </RCheckbox.Root>
  );
}

export function Switch({ checked, onChange, label, id, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; id: string; disabled?: boolean }) {
  return (
    <div className={clsx("inline-flex items-center gap-2", disabled && "opacity-50")}>
      <RSwitch.Root id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} className="relative h-5 w-9 shrink-0 rounded-full bg-border-strong transition-colors disabled:cursor-not-allowed data-[state=checked]:bg-brand">
        <RSwitch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
      </RSwitch.Root>
      <label htmlFor={id} className={clsx("text-[13px] font-medium text-fg-2", disabled ? "cursor-not-allowed" : "cursor-pointer")}>{label}</label>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <ToggleGroup.Root type="single" value={value} onValueChange={(v) => v && onChange(v as T)} aria-label={label} className="inline-flex h-9 items-center rounded-[8px] border border-border-strong bg-muted p-0.5">
      {options.map((o) => (
        <ToggleGroup.Item key={o.value} value={o.value} className="inline-flex h-full items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-semibold text-fg-2 transition-colors hover:text-fg data-[state=on]:bg-white data-[state=on]:text-fg data-[state=on]:shadow-sm">
          {o.label}
          {o.count != null && <span className="tnum rounded-full bg-border px-1.5 text-[11px] text-fg-2">{o.count}</span>}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

export function Select({ value, onChange, options, placeholder, label, className }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; placeholder?: string; label: string; className?: string }) {
  return (
    <RSelect.Root value={value || undefined} onValueChange={onChange}>
      <RSelect.Trigger aria-label={label} className={clsx(inputCls, "inline-flex h-9 items-center justify-between gap-2 whitespace-nowrap text-left data-[placeholder]:text-fg-4", className)}>
        <span className="min-w-0 truncate"><RSelect.Value placeholder={placeholder || "Select"} /></span>
        <RSelect.Icon><ChevronDown className="size-4 text-fg-3" /></RSelect.Icon>
      </RSelect.Trigger>
      <RSelect.Portal>
        <RSelect.Content position="popper" sideOffset={4} className="fade-in z-50 max-h-80 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[8px] border border-border bg-white shadow-md">
          <RSelect.Viewport className="p-1">
            {options.map((o) => (
              <RSelect.Item key={o.value} value={o.value} className="relative flex h-8 cursor-pointer select-none items-center rounded-[6px] pl-7 pr-3 text-[13.5px] text-fg outline-none data-[highlighted]:bg-muted">
                <RSelect.ItemIndicator className="absolute left-2"><Check className="size-3.5 text-brand" /></RSelect.ItemIndicator>
                <RSelect.ItemText>{o.label}</RSelect.ItemText>
              </RSelect.Item>
            ))}
          </RSelect.Viewport>
        </RSelect.Content>
      </RSelect.Portal>
    </RSelect.Root>
  );
}

// ------------------------------------------------------------------ Overlays
export function Tip({ content, children, side = "top" }: { content: React.ReactNode; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <RTooltip.Provider delayDuration={250}>
      <RTooltip.Root>
        <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
        <RTooltip.Portal>
          <RTooltip.Content side={side} sideOffset={6} className="fade-in z-[60] max-w-[280px] rounded-[6px] bg-fg px-2.5 py-1.5 text-[12px] leading-[17px] text-white shadow-md">
            {content}
            <RTooltip.Arrow className="fill-fg" />
          </RTooltip.Content>
        </RTooltip.Portal>
      </RTooltip.Root>
    </RTooltip.Provider>
  );
}

export function Dialog({ open, onOpenChange, title, description, children, footer, width = 520 }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: string; children: React.ReactNode; footer?: React.ReactNode; width?: number }) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fade-in fixed inset-0 z-50 bg-navy/30" />
        <RDialog.Content style={{ width }} onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }} className="outline-none fade-in fixed left-1/2 top-[12vh] z-50 max-h-[76vh] max-w-[calc(100vw-32px)] -translate-x-1/2 overflow-hidden rounded-[12px] bg-white shadow-lg flex flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <RDialog.Title className="text-[16px] font-bold text-fg">{title}</RDialog.Title>
              {description ? <RDialog.Description className="mt-0.5 text-[13px] text-fg-3">{description}</RDialog.Description> : <RDialog.Description className="sr-only">{title}</RDialog.Description>}
            </div>
            <RDialog.Close asChild><IconButton label="Close"><X className="size-4" /></IconButton></RDialog.Close>
          </div>
          <div className="scroll-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-border bg-subtle px-5 py-3">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export function Sheet({ open, onOpenChange, title, subtitle, children, width = 560, headerExtra }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; subtitle?: React.ReactNode; children: React.ReactNode; width?: number; headerExtra?: React.ReactNode }) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fade-in fixed inset-0 z-40 bg-navy/20" />
        <RDialog.Content style={{ width }} onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }} className="outline-none sheet-in fixed right-0 top-0 z-50 flex h-screen max-w-full flex-col border-l border-border bg-white shadow-lg">
          <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
            <div className="min-w-0">
              {subtitle && <div className="text-[12px] font-medium text-fg-3">{subtitle}</div>}
              <RDialog.Title className="text-[17px] font-bold leading-6 text-fg">{title}</RDialog.Title>
              <RDialog.Description className="sr-only">{title}</RDialog.Description>
            </div>
            <RDialog.Close asChild><IconButton label="Close"><X className="size-4" /></IconButton></RDialog.Close>
          </div>
          {headerExtra}
          <div className="scroll-thin flex-1 overflow-y-auto">{children}</div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export function Menu({ trigger, items }: { trigger: React.ReactNode; items: { label: string; onSelect: () => void; danger?: boolean; icon?: React.ReactNode }[] }) {
  return (
    <RMenu.Root>
      <RMenu.Trigger asChild>{trigger}</RMenu.Trigger>
      <RMenu.Portal>
        <RMenu.Content align="end" sideOffset={4} className="fade-in z-50 min-w-[180px] rounded-[8px] border border-border bg-white p-1 shadow-md">
          {items.map((it) => (
            <RMenu.Item key={it.label} onSelect={it.onSelect} className={clsx("flex h-8 cursor-pointer select-none items-center gap-2 rounded-[6px] px-2.5 text-[13.5px] outline-none data-[highlighted]:bg-muted", it.danger ? "text-danger" : "text-fg")}>
              {it.icon}{it.label}
            </RMenu.Item>
          ))}
        </RMenu.Content>
      </RMenu.Portal>
    </RMenu.Root>
  );
}

// ------------------------------------------------------------------ Display helpers
export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "success" | "warning" | "danger" }) {
  return (
    <div className="rounded-[12px] border border-border bg-surface px-5 py-4 shadow-sm">
      <div className="text-[13px] font-medium text-fg-3">{label}</div>
      <div className="tnum mt-1 text-[24px] font-bold leading-8 text-fg">{value}</div>
      {sub && <div className={clsx("mt-0.5 text-[12.5px]", tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : tone === "danger" ? "text-danger" : "text-fg-3")}>{sub}</div>}
    </div>
  );
}

export function KV({ items, cols = 2 }: { items: [string, React.ReactNode][]; cols?: number }) {
  return (
    <dl className="grid gap-x-6 gap-y-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-[12px] font-medium text-fg-3">{k}</dt>
          <dd className="mt-0.5 text-[13.5px] text-fg">{v ?? <span className="text-fg-4">Not stated</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Empty({ title, description, action, icon }: { title: string; description?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {icon && <div className="mb-3 grid size-10 place-items-center rounded-full bg-muted text-fg-3">{icon}</div>}
      <div className="text-[14px] font-semibold text-fg">{title}</div>
      {description && <p className="mt-1 max-w-[380px] text-[13px] text-fg-3">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Callout({ tone = "info", title, children, action }: { tone?: Tone; title?: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className={clsx("flex items-start gap-3 rounded-[10px] border px-4 py-3 text-[13px]", toneCls[tone])}>
      <Info className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1 text-fg">
        {title && <div className="font-semibold">{title}</div>}
        {children && <div className="text-fg-2">{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <Sk className={className} />;
}

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return <span style={{ width: size, height: size, fontSize: size * 0.4 }} className="inline-grid shrink-0 place-items-center rounded-full bg-brand-100 font-bold text-brand">{initials}</span>;
}
