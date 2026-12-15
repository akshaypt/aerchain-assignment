/** A spreadsheet described as plain data, built on the client or server and rendered by lib/xlsx.ts. */
export type Fmt = "text" | "int" | "num" | "inr" | "inr0" | "pct";
export type Tone = "good" | "bad" | "warn" | "muted";
export type Cellv = string | number | null;
export type SheetSpec = {
  name: string;
  title?: string;
  notes?: string[];
  columns: { header: string; width?: number; fmt?: Fmt }[];
  rows: Cellv[][];
  tones?: { r: number; c: number; tone: Tone }[]; // r, c are 0-based within rows
  groupRows?: number[]; // rows rendered as section headers
  totalRow?: Cellv[];
};
export type WorkbookSpec = { filename: string; sheets: SheetSpec[] };
