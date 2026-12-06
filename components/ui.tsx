"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { Status } from "@/lib/data";

export const LOGO = "./logo.png";

const paths: Record<string, ReactNode> = {
  inventory: (<><path d="M4 7l8-4 8 4-8 4-8-4z" /><path d="M4 12l8 4 8-4" /><path d="M4 17l8 4 8-4" /></>),
  suppliers: (<><path d="M3 7h11v9H3z" /><path d="M14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="1.6" /><circle cx="17" cy="18" r="1.6" /></>),
  orders: (<><path d="M6 3h9l3 3v15H6z" /><path d="M9 10h6M9 14h6M9 18h4" /></>),
  team: (<><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14.2c2.8.2 5 2.6 5 5.8" /></>),
  plus: <path d="M12 5v14M5 12h14" />,
  search: (<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>),
  check: <path d="M5 12l5 5 9-10" />,
  pen: <path d="M4 20h4L19 9l-4-4L4 16v4z" />,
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
  return <span className={`pill ${s}`}>{statusText[s]}</span>;
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input,select,button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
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
