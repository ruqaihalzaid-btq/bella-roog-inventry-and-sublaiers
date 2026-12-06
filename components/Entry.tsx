"use client";

import { useEffect, useState } from "react";
import { fmtQty, fmtWhen, statusOf, type Person } from "@/lib/data";
import { useStore } from "@/lib/store";
import { Icon, Swatch } from "./ui";

const T = {
  en: {
    hello: "Hello,", badge: "Input only", title: "New entry", sub: "إدخال جديد",
    used: "Fabric used", received: "Fabric received", which: "Which fabric",
    left: (n: string, u: string) => `${n} ${u} left`, none: "None left",
    ok: "In stock", low: "Running low", out: "Out of stock", order: "On order",
    how: (u: string) => `How much (${u})`, eg: "e.g. 2.5", note: "Note (optional)", noteEg: "Order number or customer",
    save: "Save entry", help: "An admin checks every entry. Stock updates once it's approved.",
    pickErr: "Choose a fabric", qtyErr: "Enter an amount above 0", tooMuch: (n: string, u: string) => `Only ${n} ${u} in stock`,
    saved: "Saved. Waiting for the admin to check it.", recent: "My recent entries", empty: "Your entries will show here.",
    waiting: "Waiting", approved: "Approved", rejected: "Rejected", m: "m", spools: "spools", other: "العربية",
  },
  ar: {
    hello: "مرحباً،", badge: "إدخال فقط", title: "إدخال جديد", sub: "New entry",
    used: "قماش مستخدم", received: "قماش مستلم", which: "أي قماش؟",
    left: (n: string, u: string) => `متبقي ${n} ${u}`, none: "نفد",
    ok: "متوفر", low: "كمية قليلة", out: "غير متوفر", order: "قيد الطلب",
    how: (u: string) => `الكمية (${u})`, eg: "مثال: 2.5", note: "ملاحظة (اختياري)", noteEg: "رقم الطلب أو اسم الزبونة",
    save: "حفظ الإدخال", help: "يراجع المسؤول كل إدخال، ويتحدّث المخزون بعد الموافقة.",
    pickErr: "اختاري القماش", qtyErr: "أدخلي كمية أكبر من صفر", tooMuch: (n: string, u: string) => `المتوفر ${n} ${u} فقط`,
    saved: "تم الحفظ، بانتظار مراجعة المسؤول.", recent: "إدخالاتي الأخيرة", empty: "ستظهر إدخالاتك هنا.",
    waiting: "بانتظار المراجعة", approved: "تمت الموافقة", rejected: "مرفوض", m: "م", spools: "بكرة", other: "English",
  },
};

export default function Entry({ me, notify }: { me: Person; notify: (m: string) => void }) {
  const { s, d } = useStore();
  const lang = s.lang;
  const t = T[lang];
  const [kind, setKind] = useState<"used" | "received">("used");
  const [fabricId, setFabricId] = useState("");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(i);
  }, []);
  useEffect(() => {
    setFabricId(""); setQty(""); setNote(""); setTried(false);
  }, [me.id]);

  const f = s.fabrics.find((x) => x.id === fabricId);
  const unit = (u: "m" | "spools") => (u === "m" ? t.m : t.spools);
  const n = Number(qty);
  const err = !f ? t.pickErr : !(n > 0) ? t.qtyErr : kind === "used" && n > f.qty ? t.tooMuch(fmtQty(f.qty), unit(f.unit)) : "";
  const mine = s.entries.filter((e) => e.by === me.id).slice(0, 5);
  const label = (x: (typeof s.fabrics)[number]) =>
    lang === "ar" && x.nameAr ? { a: x.colourAr, b: x.nameAr } : { a: x.colour, b: x.name };

  return (
    <form
      className="entry"
      dir={lang === "ar" ? "rtl" : "ltr"}
      lang={lang}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (err || !f) return;
        d({ type: "saveEntry", entry: { kind, fabricId: f.id, qty: n, note: note.trim(), by: me.id } });
        notify(t.saved);
        setFabricId(""); setQty(""); setNote(""); setTried(false);
      }}
    >
      <div className="hello">
        <div>
          <div style={{ fontSize: 13, color: "var(--muted)" }}>{t.hello}</div>
          <b>{lang === "ar" ? me.nameAr : me.name}</b>
        </div>
        <div className="lang">
          <span className="pill">{t.badge}</span>
          <button type="button" className="btn ghost sm" onClick={() => d({ type: "setLang", lang: lang === "ar" ? "en" : "ar" })} lang={lang === "ar" ? "en" : "ar"}>
            {t.other}
          </button>
        </div>
      </div>

      <div>
        <h1 style={{ fontFamily: lang === "ar" ? "var(--ar)" : "var(--display)", fontSize: 38, fontWeight: 600, lineHeight: 1.1 }}>{t.title}</h1>
        <div className="ar" style={{ fontFamily: lang === "ar" ? "var(--ui)" : "var(--ar)" }}>{t.sub}</div>
      </div>

      <div className="seg" role="group" aria-label={t.title}>
        <button type="button" aria-pressed={kind === "used"} onClick={() => setKind("used")}>{t.used}</button>
        <button type="button" aria-pressed={kind === "received"} onClick={() => setKind("received")}>{t.received}</button>
      </div>

      <div role="group" aria-label={t.which}>
        <span className="label">{t.which}</span>
        <div className="picks">
          {s.fabrics.map((x) => {
            const low = x.qty < x.reorder;
            const l = label(x);
            return (
              <button type="button" key={x.id} className="pick" aria-pressed={fabricId === x.id} onClick={() => setFabricId(x.id)}>
                <Swatch hex={x.hex} />
                <span className="nm">
                  <b>{l.a}</b>
                  <span>{l.b}</span>
                </span>
                <span className={low ? "left low" : "left"}>
                  <b>{x.qty <= 0 ? t.none : t.left(fmtQty(x.qty), unit(x.unit))}</b>
                  <span>{t[statusOf(x, s.orders)]}</span>
                </span>
                <span className="tick" aria-hidden="true"><Icon name="check" size={12} stroke={3} /></span>
              </button>
            );
          })}
        </div>
      </div>

      <label>
        <span className="label">{t.how(f ? unit(f.unit) : t.m)}</span>
        <input className="fld" type="number" inputMode="decimal" min="0" step="0.5" value={qty} onChange={(e) => setQty(e.target.value)} placeholder={t.eg} />
      </label>
      <label>
        <span className="label">{t.note}</span>
        <input className="fld" type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.noteEg} maxLength={120} />
      </label>

      <div>
        <button className="btn" style={{ width: "100%", minHeight: 52, fontSize: 15 }}>{t.save}</button>
        {tried && err && <div className="err" role="alert">{err}</div>}
        <p style={{ margin: "10px 0 0", textAlign: "center", fontSize: 13, color: "var(--muted)" }}>{t.help}</p>
      </div>

      <section aria-label={t.recent} style={{ display: "grid", gap: 8 }}>
        <h2 className="sec" style={lang === "ar" ? { fontFamily: "var(--ar)", fontSize: 22 } : { fontSize: 24 }}>{t.recent}</h2>
        {mine.length === 0 && <div className="empty" style={{ padding: 12 }}>{t.empty}</div>}
        {mine.map((e) => {
          const x = s.fabrics.find((y) => y.id === e.fabricId);
          const l = x ? label(x) : { a: "—", b: "" };
          return (
            <div key={e.id} className="pick" style={{ cursor: "default" }}>
              <Swatch hex={x?.hex ?? "#ccc"} small />
              <span className="nm">
                <b>{e.kind === "used" ? t.used : t.received} · {l.a} · {fmtQty(e.qty)} {x ? unit(x.unit) : ""}</b>
                <span>{fmtWhen(e.at, now, lang)}{e.note ? ` · ${e.note}` : ""}</span>
              </span>
              <span className={`pill ${e.status === "approved" ? "dark" : e.status === "rejected" ? "rejected" : ""}`} style={{ marginInlineStart: "auto" }}>
                {t[e.status]}
              </span>
            </div>
          );
        })}
      </section>
    </form>
  );
}
