"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { Status } from "@/lib/data";
import { useT } from "@/lib/i18n";

export const LOGO = "./logo.png";

const paths: Record<string, ReactNode> = {
  inventory: (<><path d="M4 7l8-4 8 4-8 4-8-4z" /><path d="M4 12l8 4 8-4" /><path d="M4 17l8 4 8-4" /></>),
  suppliers: (<><path d="M3 7h11v9H3z" /><path d="M14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="1.6" /><circle cx="17" cy="18" r="1.6" /></>),
  orders: (<><path d="M6 3h9l3 3v15H6z" /><path d="M9 10h6M9 14h6M9 18h4" /></>),
  calendar: (<><path d="M4 6h16v14H4z" /><path d="M4 10.5h16M8 3.5v4M16 3.5v4" /></>),
  team: (<><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14.2c2.8.2 5 2.6 5 5.8" /></>),
  plus: <path d="M12 5v14M5 12h14" />,
  search: (<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>),
  check: <path d="M5 12l5 5 9-10" />,
  pen: <path d="M4 20h4L19 9l-4-4L4 16v4z" />,
  tag: (<><path d="M3 12.5V4h8.5L21 13.5 13.5 21 3 12.5z" /><circle cx="7.6" cy="8" r="1.4" /></>),
  sales: (<><ellipse cx="12" cy="6" rx="7" ry="2.8" /><path d="M5 6v6c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6" /><path d="M5 12v6c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-6" /></>),
  clients: (<><path d="M4 20V9l8-5 8 5v11" /><path d="M9 20v-6h6v6M4 20h16" /></>),
  swap: (<><path d="M4 8h13M13 4l4 4-4 4" /><path d="M20 16H7M11 12l-4 4 4 4" /></>),
  trash: (<><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></>),
  barcode: (<><path d="M4 5v14M7 5v14M10 5v14M14 5v14M16 5v14M20 5v14" /></>),
  camera: (<><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>),
  print: (<><path d="M7 9V4h10v5" /><path d="M7 17H4v-8h16v8h-3" /><path d="M7 14h10v6H7z" /></>),
  export: (<><path d="M12 4v11M8 11l4 4 4-4" /><path d="M4 17v3h16v-3" /></>),
  mail: (<><path d="M3 6h18v12H3z" /><path d="M3 7l9 6 9-6" /></>),
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" />,
};

export function Icon({ name, size = 20, stroke = 1.6 }: { name: keyof typeof paths | string; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export function Swatch({ hex, small }: { hex: string; small?: boolean }) {
  return <span className={small ? "sw s" : "sw"} style={{ background: hex }} aria-hidden="true" />;
}

const statusText: Record<Status, string> = { ok: "In stock", low: "Low stock", out: "Out of stock", order: "On order" };
export function StatusPill({ s }: { s: Status }) {
  const tr = useT();
  return <span className={`pill ${s}`}>{tr(statusText[s])}</span>;
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Kept in a ref: new data arriving must not move the cursor back to the first field.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input,select,button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, []);
  // Tapping outside closes a window, but never one with a form: what was typed would be lost.
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && !ref.current?.querySelector("form") && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Toast({ msg, onDone, bad }: { msg: string; onDone: () => void; bad?: boolean }) {
  useEffect(() => {
    const t = setTimeout(onDone, bad ? 5000 : 2600);
    return () => clearTimeout(t);
  }, [msg, onDone, bad]);
  return (
    <div className={bad ? "toast bad" : "toast"} role={bad ? "alert" : "status"}>
      {msg}
    </div>
  );
}

/** A price with a tag icon: "sale" in ink, "supplier" in muted text. */
export function Price({ kind, text }: { kind: "sale" | "supplier"; text: string }) {
  const tr = useT();
  return (
    <span className={`price ${kind}`}>
      <Icon name="tag" size={14} stroke={1.8} />
      <span className="sr">{kind === "sale" ? tr("Sale price") : tr("Supplier price")}</span>
      {text}
    </span>
  );
}
