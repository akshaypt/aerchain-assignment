export const inr = (n: number | null | undefined, d = 2) =>
  n == null ? "—" : "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
export const cr = (n: number | null | undefined) => (n == null ? "—" : `₹${(n / 1e7).toFixed(2)} Cr`);
export const lakh = (n: number | null | undefined) => (n == null ? "—" : `₹${(n / 1e5).toFixed(1)} L`);
export const money = (n: number | null | undefined) => (n == null ? "—" : Math.abs(n) >= 1e7 ? cr(n) : Math.abs(n) >= 1e5 ? lakh(n) : inr(n, 0));
export const pct = (n: number | null | undefined, d = 1) => (n == null ? "—" : `${n > 0 ? "+" : ""}${n.toFixed(d)}%`);
export const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
