"use client";

import { useEffect, useRef, useState } from "react";
import {
  BRANCHES, changedFields, checkFields, checkMoney, fmtMoney, fmtQty, fmtWhen, statusOf, unitFor,
  type Fabric, type FabricFields, type Person, type Unit,
} from "@/lib/data";
import { useStore } from "@/lib/store";
import { Icon, Price, Swatch } from "./ui";
import { barcode13 } from "@/lib/barcode";
import { ScanField } from "./Barcode";
import { ReturnForm, noteText, saleTitle } from "./Return";
import { useT } from "@/lib/i18n";
import { FabricPic } from "./FabricPhoto";
import { PhotoReader } from "./PhotoReader";
import { fillForm, labelForm, readLabel } from "@/lib/photoText";

const T = {
  en: {
    hello: "Hello,", badge: "Input only", title: "New entry", sub: "إدخال جديد",
    scan: "Scan or type barcode", scanEg: "13-digit number", camera: "Scan with camera",
    scanFound: (n: string) => `Found: ${n}`, scanNone: (c: string) => `No fabric with barcode ${c} in your branch`,
    tabRecord: "Fabric", tabSale: "Sale", tabAdd: "New fabric", tabEdit: "Edit fabric",
    branch: (n: string) => `${n} branch`, perUnit: (u: string) => `per ${u}`,
    saleAmount: (c: string) => `Sale amount (${c})`, saleNote: "Note (optional)", saleNoteEg: "Invoice number or customer",
    saveSale: "Save sale", saleSaved: (m: string) => `Sale of ${m} saved`, saleItem: "Sale",
    saleHelp: (c: string) => `Enter the amount in ${c}, up to 3 decimals (fils).`,
    moneyErrs: {
      "Enter an amount above 0": "Enter an amount above 0",
      "That amount is too large": "That amount is too large",
      "Use at most 3 decimals (fils)": "Use at most 3 decimals (fils)",
    } as Record<string, string>,
    used: "Fabric used", received: "Fabric received", which: "Which fabric",
    left: (n: string, u: string) => `${n} ${u} left`, none: "None left",
    ok: "In stock", low: "Running low", out: "Out of stock", order: "On order",
    how: (u: string) => `How much (${u})`, eg: "e.g. 2.5", note: "Note (optional)", noteEg: "Order number or customer",
    save: "Save entry", help: "An admin checks every entry. Stock updates once it's approved.",
    pickErr: "Choose a fabric", qtyErr: "Enter an amount above 0", tooMuch: (n: string, u: string) => `Only ${n} ${u} in stock`,
    saved: "Saved. Waiting for the admin to check it.", recent: "My recent entries", empty: "Your entries will show here.",
    waiting: "Waiting", approved: "Approved", rejected: "Rejected", m: "m", yd: "yd", spools: "spools", spool: "spool", fUnit: "Stock counted in", unitNames: { m: "Metres (m)", yd: "Yards (yd)", spools: "Spools" }, other: "العربية",
    fName: "Fabric", fNameEg: "e.g. Organza", fColour: "Colour name", fColourEg: "e.g. Blush", fNameAr: "Arabic fabric name (optional)",
    fColourAr: "Arabic colour name (optional)", fType: "Type", fSwatch: "Swatch colour", fStock: (u: string) => `Stock now (${u})`,
    fStockEdit: (u: string) => `Counted stock (${u})`,
    send: "Send to admin for approval", sent: "Sent. The admin will check it.",
    addHelp: "The admin approves new fabrics and sets the supplier and reorder level.",
    editPick: "Which fabric needs changing?", editHelp: "Only what you change is sent. Nothing changes until the admin approves.",
    cancel: "Choose another fabric", waitingEdit: "A change to this fabric is already waiting for the admin.",
    photo: "Read fabric label", photoHint: "Take a photo of the label. It fills in the type, name, colour and metres.",
    photoType: "The type wasn't on the label: choose it below.", photoWords: { type: "type", name: "name", colour: "colour", stock: "stock" },
    reqAdd: "New fabric", reqEdit: "Change",
    errs: {
      "Fabric and colour names are needed": "Fabric and colour names are needed",
      "Change at least one detail first": "Change at least one detail first",
    } as Record<string, string>,
  },
  ar: {
    hello: "مرحباً،", badge: "إدخال فقط", title: "إدخال جديد", sub: "New entry",
    scan: "امسحي أو اكتبي الباركود", scanEg: "رقم من 13 خانة", camera: "المسح بالكاميرا",
    scanFound: (n: string) => `تم العثور على: ${n}`, scanNone: (c: string) => `لا يوجد قماش بالباركود ${c} في فرعك`,
    tabRecord: "قماش", tabSale: "بيع", tabAdd: "قماش جديد", tabEdit: "تعديل قماش",
    branch: (n: string) => `فرع ${n}`, perUnit: (u: string) => `لكل ${u}`,
    saleAmount: (c: string) => `مبلغ البيع (${c})`, saleNote: "ملاحظة (اختياري)", saleNoteEg: "رقم الفاتورة أو اسم الزبونة",
    saveSale: "حفظ البيع", saleSaved: (m: string) => `تم حفظ بيع بقيمة ${m}`, saleItem: "بيع",
    saleHelp: (c: string) => `أدخلي المبلغ بـ${c}، حتى 3 خانات عشرية (فلس).`,
    moneyErrs: {
      "Enter an amount above 0": "أدخلي مبلغاً أكبر من صفر",
      "That amount is too large": "المبلغ كبير جداً",
      "Use at most 3 decimals (fils)": "استخدمي 3 خانات عشرية كحد أقصى",
    } as Record<string, string>,
    used: "قماش مستخدم", received: "قماش مستلم", which: "أي قماش؟",
    left: (n: string, u: string) => `متبقي ${n} ${u}`, none: "نفد",
    ok: "متوفر", low: "كمية قليلة", out: "غير متوفر", order: "قيد الطلب",
    how: (u: string) => `الكمية (${u})`, eg: "مثال: 2.5", note: "ملاحظة (اختياري)", noteEg: "رقم الطلب أو اسم الزبونة",
    save: "حفظ الإدخال", help: "يراجع المسؤول كل إدخال، ويتحدّث المخزون بعد الموافقة.",
    pickErr: "اختاري القماش", qtyErr: "أدخلي كمية أكبر من صفر", tooMuch: (n: string, u: string) => `المتوفر ${n} ${u} فقط`,
    saved: "تم الحفظ، بانتظار مراجعة المسؤول.", recent: "إدخالاتي الأخيرة", empty: "ستظهر إدخالاتك هنا.",
    waiting: "بانتظار المراجعة", approved: "تمت الموافقة", rejected: "مرفوض", m: "م", yd: "ياردة", spools: "بكرة", spool: "بكرة", fUnit: "وحدة القياس", unitNames: { m: "متر", yd: "ياردة", spools: "بكرة" }, other: "English",
    fName: "اسم القماش (بالإنجليزية)", fNameEg: "مثال: Organza", fColour: "اسم اللون (بالإنجليزية)", fColourEg: "مثال: Blush",
    fNameAr: "اسم القماش بالعربية (اختياري)", fColourAr: "اسم اللون بالعربية (اختياري)", fType: "النوع", fSwatch: "لون العينة",
    fStock: (u: string) => `الكمية الحالية (${u})`, fStockEdit: (u: string) => `الكمية بعد العد (${u})`,
    send: "إرسال للمسؤول للموافقة", sent: "تم الإرسال، سيراجعه المسؤول.",
    addHelp: "يوافق المسؤول على الأقمشة الجديدة ويحدد المورد وحد إعادة الطلب.",
    editPick: "أي قماش يحتاج تعديل؟", editHelp: "يُرسل فقط ما تغيّرينه. لا يتغير شيء قبل موافقة المسؤول.",
    cancel: "اختيار قماش آخر", waitingEdit: "يوجد تعديل على هذا القماش بانتظار المسؤول.",
    photo: "قراءة ملصق القماش", photoHint: "صوّري الملصق ليتم تعبئة النوع والاسم واللون والكمية.",
    photoType: "النوع غير مكتوب على الملصق، اختاريه من الأسفل.", photoWords: { type: "النوع", name: "الاسم", colour: "اللون", stock: "الكمية" },
    reqAdd: "قماش جديد", reqEdit: "تعديل",
    errs: {
      "Fabric and colour names are needed": "اسم القماش واسم اللون مطلوبان",
      "Change at least one detail first": "غيّري تفصيلاً واحداً على الأقل",
      "Fabric name must be 1 to 60 characters": "اسم القماش من 1 إلى 60 حرفاً",
      "Colour name must be 1 to 60 characters": "اسم اللون من 1 إلى 60 حرفاً",
      "Stock must be 0 or more": "الكمية يجب أن تكون صفراً أو أكثر",
      "Choose a swatch colour": "اختاري لون العينة",
    } as Record<string, string>,
  },
};
type Tx = (typeof T)["en"];
type Tab = "record" | "sale" | "add" | "edit";

export default function Entry({ me, notify }: { me: Person; notify: (m: string) => void }) {
  const { s, d } = useStore();
  const lang = s.lang;
  const t = T[lang] as Tx;
  const tr = useT();
  const [saleKind, setSaleKind] = useState<"sale" | "return">("sale");
  const [tab, setTab] = useState<Tab>("record");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(i);
  }, []);
  useEffect(() => setTab("record"), [me.id]);

  const unit = (u: Unit) => t[u];
  const label = (x: Fabric) => (lang === "ar" && x.nameAr ? { a: x.colourAr || x.colour, b: x.nameAr } : { a: x.colour, b: x.name });
  const statusPill = (st: "waiting" | "approved" | "rejected") => (
    <span className={`pill ${st === "approved" ? "dark" : st === "rejected" ? "rejected" : ""}`} style={{ marginInlineStart: "auto" }}>
      {t[st]}
    </span>
  );

  // My entries, requests and sales together, newest first.
  const recent = [
    ...s.entries.filter((e) => e.by === me.id).map((e) => ({ at: e.at, key: e.id, e, r: null, x: null })),
    ...s.requests.filter((r) => r.by === me.id).map((r) => ({ at: r.at, key: r.id, e: null, r, x: null })),
    ...s.sales.filter((x) => x.by === me.id).map((x) => ({ at: x.at, key: x.id, e: null, r: null, x })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 6);

  return (
    <div className="entry" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
      <div className="hello">
        <div>
          <div style={{ fontSize: 13, color: "var(--muted)" }}>{t.hello}</div>
          <b>{lang === "ar" ? me.nameAr : me.name}</b>
        </div>
        <div className="lang">
          <span className="pill">{BRANCHES[me.branch].flag} {t.branch(lang === "ar" ? BRANCHES[me.branch].nameAr : BRANCHES[me.branch].name)}</span>
          <button type="button" className="btn ghost sm" onClick={() => d({ type: "setLang", lang: lang === "ar" ? "en" : "ar" })} lang={lang === "ar" ? "en" : "ar"}>
            {t.other}
          </button>
        </div>
      </div>

      <div>
        <h1 style={{ fontFamily: lang === "ar" ? "var(--ar)" : "var(--display)", fontSize: 38, fontWeight: 600, lineHeight: 1.1 }}>{t.title}</h1>
        <div className="ar" style={{ fontFamily: lang === "ar" ? "var(--ui)" : "var(--ar)" }}>{t.sub}</div>
      </div>

      <div className="tabs" role="tablist" aria-label={t.title}>
        {(["record", "sale", "add", "edit"] as Tab[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {k === "record" ? t.tabRecord : k === "sale" ? t.tabSale : k === "add" ? t.tabAdd : t.tabEdit}
          </button>
        ))}
      </div>

      {tab === "record" && <Record me={me} t={t} unit={unit} label={label} notify={notify} />}
      {tab === "sale" && (
        <div className="seg" role="group" aria-label={t.tabSale}>
          <button type="button" aria-pressed={saleKind === "sale"} onClick={() => setSaleKind("sale")}>{t.tabSale}</button>
          <button type="button" aria-pressed={saleKind === "return"} onClick={() => setSaleKind("return")}>{tr("Refund or exchange")}</button>
        </div>
      )}
      {tab === "sale" && saleKind === "return" && <ReturnForm branch={me.branch} by={me.id} approved={false} notify={notify} />}
      {tab === "sale" && saleKind === "sale" && <SaleForm me={me} t={t} lang={lang} notify={notify} />}
      {tab === "add" && <FabricForm key="add" kind="add" me={me} t={t} lang={lang} notify={notify} onDone={() => setTab("record")} />}
      {tab === "edit" && <EditFabric me={me} t={t} lang={lang} unit={unit} label={label} notify={notify} onDone={() => setTab("record")} />}

      <section aria-label={t.recent} style={{ display: "grid", gap: 8 }}>
        <h2 className="sec" style={lang === "ar" ? { fontFamily: "var(--ar)", fontSize: 22 } : { fontSize: 24 }}>{t.recent}</h2>
        {recent.length === 0 && <div className="empty" style={{ padding: 12 }}>{t.empty}</div>}
        {recent.map(({ key, e, r, x: sale }) => {
          if (sale) {
            return (
              <div key={key} className="pick" style={{ cursor: "default" }}>
                <span className="sale-ic" aria-hidden="true"><Icon name={(sale.kind ?? "sale") === "sale" ? "sales" : "swap"} size={16} /></span>
                <span className="nm">
                  <b>{(sale.kind ?? "sale") === "sale" ? `${t.saleItem} · ${fmtMoney(sale.amount, sale.branch, lang)}` : saleTitle(tr, sale)}</b>
                  <span>{fmtWhen(sale.at, now, lang)}{sale.note ? ` · ${sale.note}` : ""}</span>
                </span>
              </div>
            );
          }
          if (e) {
            const x = s.fabrics.find((y) => y.id === e.fabricId);
            const l = x ? label(x) : { a: "—", b: "" };
            return (
              <div key={key} className="pick" style={{ cursor: "default" }}>
                <Swatch hex={x?.hex ?? "#ccc"} small />
                <span className="nm">
                  <b>{e.kind === "used" ? t.used : t.received} · {l.a} · {fmtQty(e.qty)} {x ? unit(x.unit) : ""}</b>
                  <span>{fmtWhen(e.at, now, lang)}{e.note ? ` · ${noteText(tr, e.note)}` : ""}</span>
                </span>
                {statusPill(e.status)}
              </div>
            );
          }
          const rq = r!;
          const x = rq.fabricId ? s.fabrics.find((y) => y.id === rq.fabricId) : undefined;
          const title =
            rq.kind === "add"
              ? `${t.reqAdd} · ${(lang === "ar" && rq.data.colourAr) || rq.data.colour} ${(lang === "ar" && rq.data.nameAr) || rq.data.name}`
              : `${t.reqEdit} · ${x ? `${label(x).a} ${label(x).b}` : "—"}`;
          return (
            <div key={key} className="pick" style={{ cursor: "default" }}>
              <Swatch hex={rq.data.hex ?? x?.hex ?? "#ccc"} small />
              <span className="nm">
                <b>{title}</b>
                <span>{fmtWhen(rq.at, now, lang)}</span>
              </span>
              {statusPill(rq.status)}
            </div>
          );
        })}
      </section>
    </div>
  );
}

function FabricPicks({ t, unit, label, value, onPick }: {
  t: Tx; unit: (u: Unit) => string; label: (x: Fabric) => { a: string; b: string }; value: string; onPick: (id: string) => void;
}) {
  const { s } = useStore();
  const [scanMsg, setScanMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div style={{ display: "grid", gap: 10 }}>
    <ScanField
      label={t.scan}
      placeholder={t.scanEg}
      cameraLabel={t.camera}
      onCode={(code) => {
        const hit = s.fabrics.find((x) => x.barcode === (barcode13(code) || code));
        if (hit) {
          onPick(hit.id);
          setScanMsg({ ok: true, text: t.scanFound(`${label(hit).a} · ${label(hit).b}`) });
        } else setScanMsg({ ok: false, text: t.scanNone(code) });
      }}
    />
    {scanMsg && <div className={scanMsg.ok ? "note" : "err"} role={scanMsg.ok ? "status" : "alert"}>{scanMsg.text}</div>}
    <div className="picks">
      {s.fabrics.map((x) => {
        const low = x.qty < x.reorder;
        const l = label(x);
        return (
          <button type="button" key={x.id} className="pick" aria-pressed={value === x.id} onClick={() => onPick(x.id)}>
            <FabricPic f={x} />
            <span className="nm">
              <b>{l.a}</b>
              <span>{l.b}</span>
              {x.price > 0 && <Price kind="sale" text={`${fmtMoney(x.price, x.branch, s.lang)} ${t.perUnit(x.unit === "spools" ? t.spool : t[x.unit])}`} />}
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
  );
}

function SaleForm({ me, t, lang, notify }: { me: Person; t: Tx; lang: "en" | "ar"; notify: (m: string) => void }) {
  const { d } = useStore();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const B = BRANCHES[me.branch];
  const cur = lang === "ar" ? B.curAr : B.cur;
  const n = Number(amount);
  const raw = amount.trim() === "" ? "Enter an amount above 0" : checkMoney(n);
  const err = raw ? t.moneyErrs[raw] ?? raw : "";
  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 20 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (err) return;
        d({ type: "addSale", sale: { branch: me.branch, amount: n, note: note.trim(), by: me.id } });
        notify(t.saleSaved(fmtMoney(n, me.branch, lang)));
        setAmount(""); setNote(""); setTried(false);
      }}
    >
      <label>
        <span className="label">{t.saleAmount(cur)}</span>
        <div className="money" dir="ltr">
          <span>{B.cur}</span>
          <input className="fld" type="number" min="0" step="0.001" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.000" />
        </div>
      </label>
      <label>
        <span className="label">{t.saleNote}</span>
        <input className="fld" type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.saleNoteEg} maxLength={120} />
      </label>
      <div>
        <button className="btn" style={{ width: "100%", minHeight: 52, fontSize: 15 }}>{t.saveSale}</button>
        {tried && err && <div className="err" role="alert">{err}</div>}
        <p style={{ margin: "10px 0 0", textAlign: "center", fontSize: 13, color: "var(--muted)" }}>{t.saleHelp(cur)}</p>
      </div>
    </form>
  );
}

function Record({ me, t, unit, label, notify }: {
  me: Person; t: Tx; unit: (u: Unit) => string; label: (x: Fabric) => { a: string; b: string }; notify: (m: string) => void;
}) {
  const { s, d } = useStore();
  const [kind, setKind] = useState<"used" | "received">("used");
  const [fabricId, setFabricId] = useState("");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const f = s.fabrics.find((x) => x.id === fabricId);
  const n = Number(qty);
  const err = !f ? t.pickErr : !(n > 0) ? t.qtyErr : kind === "used" && n > f.qty ? t.tooMuch(fmtQty(f.qty), unit(f.unit)) : "";

  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 20 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (err || !f) return;
        d({ type: "saveEntry", entry: { kind, fabricId: f.id, qty: n, note: note.trim(), by: me.id } });
        notify(t.saved);
        setFabricId(""); setQty(""); setNote(""); setTried(false);
      }}
    >
      <div className="seg" role="group" aria-label={t.tabRecord}>
        <button type="button" aria-pressed={kind === "used"} onClick={() => setKind("used")}>{t.used}</button>
        <button type="button" aria-pressed={kind === "received"} onClick={() => setKind("received")}>{t.received}</button>
      </div>
      <div role="group" aria-label={t.which}>
        <span className="label">{t.which}</span>
        <FabricPicks t={t} unit={unit} label={label} value={fabricId} onPick={setFabricId} />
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
    </form>
  );
}

function EditFabric({ me, t, lang, unit, label, notify, onDone }: {
  me: Person; t: Tx; lang: "en" | "ar"; unit: (u: Unit) => string; label: (x: Fabric) => { a: string; b: string };
  notify: (m: string) => void; onDone: () => void;
}) {
  const { s } = useStore();
  const [fabricId, setFabricId] = useState("");
  const f = s.fabrics.find((x) => x.id === fabricId);
  if (!f) {
    return (
      <div role="group" aria-label={t.editPick}>
        <span className="label">{t.editPick}</span>
        <FabricPicks t={t} unit={unit} label={label} value="" onPick={setFabricId} />
      </div>
    );
  }
  const pending = s.requests.some((r) => r.fabricId === f.id && r.status === "waiting" && r.by === me.id);
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div className="pick" style={{ cursor: "default" }}>
        <FabricPic f={f} />
        <span className="nm">
          <b>{label(f).a}</b>
          <span>{label(f).b}</span>
        </span>
        <button type="button" className="btn ghost sm" style={{ marginInlineStart: "auto" }} onClick={() => setFabricId("")}>
          {t.cancel}
        </button>
      </div>
      {pending && <div className="note">{t.waitingEdit}</div>}
      <FabricForm key={f.id} kind="edit" fabric={f} me={me} t={t} lang={lang} notify={notify} onDone={onDone} />
    </div>
  );
}

function FabricForm({ kind, fabric, me, t, lang, notify, onDone }: {
  kind: "add" | "edit"; fabric?: Fabric; me: Person; t: Tx; lang: "en" | "ar"; notify: (m: string) => void; onDone: () => void;
}) {
  const { s, d } = useStore();
  const lastPhoto = useRef<ReturnType<typeof labelForm>>({});
  const start = {
    name: fabric?.name ?? "", colour: fabric?.colour ?? "", nameAr: fabric?.nameAr ?? "", colourAr: fabric?.colourAr ?? "",
    type: fabric?.type ?? s.types[0]?.name ?? "", unit: (fabric?.unit ?? unitFor(s.types[0]?.name ?? "")) as Unit, hex: fabric?.hex ?? "#c9a7a0", qty: fabric ? String(fabric.qty) : "",
  };
  const [v, setV] = useState(start);
  const [tried, setTried] = useState(false);
  const unitWord = t[v.unit];
  const qtyNum = v.qty.trim() === "" ? (kind === "add" ? 0 : NaN) : Number(v.qty);
  const full: FabricFields = {
    name: v.name.trim(), colour: v.colour.trim(), nameAr: v.nameAr.trim(), colourAr: v.colourAr.trim(), type: v.type, hex: v.hex,
    qty: qtyNum, unit: v.unit,
  };
  const data: Partial<FabricFields> = kind === "add" ? full : fabric ? changedFields(fabric, full) : {};
  const raw = checkFields(data, kind);
  const err = raw ? t.errs[raw] ?? raw : "";
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });

  return (
    <form
      style={{ display: "grid", gap: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (err) return;
        d({ type: "requestFabric", kind, fabricId: fabric?.id ?? null, data, by: me.id });
        notify(t.sent);
        onDone();
      }}
    >
      {kind === "add" && (
        <PhotoReader
          lang={lang}
          what={t.photo}
          hint={t.photoHint}
          onLines={(lines) => {
            const r = readLabel(lines, s.types);
            const last = lastPhoto.current;
            const found = labelForm(r);
            lastPhoto.current = found;
            setV((o) => fillForm(o, start, last, found));
            const w = t.photoWords;
            return [r.type && w.type, r.name && w.name, r.colour && w.colour, r.qty !== undefined && w.stock].filter((x): x is string => !!x);
          }}
          missing={(found) => (found.length && !found.includes(t.photoWords.type) ? t.photoType : "")}
        />
      )}
      <label>
        <span className="label">{t.fName}</span>
        <input className="fld" dir="ltr" value={v.name} onChange={set("name")} placeholder={t.fNameEg} maxLength={60} />
      </label>
      <label>
        <span className="label">{t.fColour}</span>
        <input className="fld" dir="ltr" value={v.colour} onChange={set("colour")} placeholder={t.fColourEg} maxLength={60} />
      </label>
      <div className="row2">
        <label>
          <span className="label">{t.fNameAr}</span>
          <input className="fld" dir="rtl" lang="ar" value={v.nameAr} onChange={set("nameAr")} maxLength={60} />
        </label>
        <label>
          <span className="label">{t.fColourAr}</span>
          <input className="fld" dir="rtl" lang="ar" value={v.colourAr} onChange={set("colourAr")} maxLength={60} />
        </label>
      </div>
      <div role="group" aria-label={t.fType}>
        <span className="label">{t.fType}</span>
        <div className="chips wrap">
          {s.types.map(({ name: ty, nameAr }) => (
            <button key={ty} type="button" className="chip" aria-pressed={v.type === ty} onClick={() => setV({ ...v, type: ty, unit: unitFor(v.type) === v.unit ? unitFor(ty) : v.unit })}>
              {(lang === "ar" && nameAr) || ty}
            </button>
          ))}
        </div>
      </div>
      <div role="group" aria-label={t.fUnit}>
        <span className="label">{t.fUnit}</span>
        <div className="seg three">
          {(["m", "yd", "spools"] as Unit[]).map((u) => (
            <button key={u} type="button" aria-pressed={v.unit === u} onClick={() => setV({ ...v, unit: u })}>{t.unitNames[u]}</button>
          ))}
        </div>
      </div>
      <div className="row2">
        <label>
          <span className="label">{t.fSwatch}</span>
          <span className="swatch-in">
            <input type="color" value={v.hex} onChange={set("hex")} aria-label={t.fSwatch} />
            <Swatch hex={v.hex} small />
          </span>
        </label>
        <label>
          <span className="label">{kind === "add" ? t.fStock(unitWord) : t.fStockEdit(unitWord)}</span>
          <input className="fld" type="number" inputMode="decimal" min="0" step="0.5" value={v.qty} onChange={set("qty")} placeholder="0" />
        </label>
      </div>
      <div>
        <button className="btn" style={{ width: "100%", minHeight: 52, fontSize: 15 }}>{t.send}</button>
        {tried && err && <div className="err" role="alert">{err}</div>}
        <p style={{ margin: "10px 0 0", textAlign: "center", fontSize: 13, color: "var(--muted)" }}>{kind === "add" ? t.addHelp : t.editHelp}</p>
      </div>
    </form>
  );
}
