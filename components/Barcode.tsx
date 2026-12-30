"use client";

import { useEffect, useRef, useState } from "react";
import { cleanCode, ean13Modules, isEan13 } from "@/lib/barcode";
import { BRANCHES, fmtMoney, perUnit, type Fabric } from "@/lib/data";
import { Dialog, Icon } from "./ui";
import { useT } from "@/lib/i18n";

const QUIET_L = 11;
const QUIET_R = 7;

/** An EAN-13 barcode drawn as SVG, with its number underneath. */
export function Barcode({ code, height = 56, label }: { code: string; height?: number; label?: string }) {
  const tr = useT();
  if (!isEan13(code)) return <span className="meta">{tr("No barcode yet")}</span>;
  const { bits, guard } = ean13Modules(code);
  const w = QUIET_L + 95 + QUIET_R;
  const bar = 50;
  const rects: React.ReactNode[] = [];
  for (let i = 0; i < 95; ) {
    if (bits[i] !== "1") { i++; continue; }
    let j = i;
    while (j < 95 && bits[j] === "1" && guard[j] === guard[i]) j++;
    rects.push(<rect key={i} x={QUIET_L + i} y={0} width={j - i} height={guard[i] ? bar + 5 : bar} />);
    i = j;
  }
  const text = (t: string, x: number) => (
    <text x={x} y={bar + 10} textAnchor="middle" fontSize="10" fontFamily="ui-monospace, Menlo, monospace" letterSpacing="1.6">{t}</text>
  );
  return (
    <svg className="barcode" viewBox={`0 0 ${w} ${bar + 12}`} height={height} role="img" aria-label={label ?? tr("Barcode {0}", code)} preserveAspectRatio="xMidYMid meet">
      <rect x="0" y="0" width={w} height={bar + 12} fill="#fff" />
      <g fill="#000">{rects}</g>
      <g fill="#000">
        {text(code[0], 5)}
        {text(code.slice(1, 7), QUIET_L + 3 + 21)}
        {text(code.slice(7), QUIET_L + 50 + 21)}
      </g>
    </svg>
  );
}

/** A sheet of labels (one per fabric) that opens the print dialog, then closes itself. */
export function PrintLabels({ fabrics, onDone }: { fabrics: Fabric[]; onDone: () => void }) {
  useEffect(() => {
    document.body.classList.add("printing");
    const done = () => {
      document.body.classList.remove("printing");
      onDone();
    };
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 150);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
      document.body.classList.remove("printing");
    };
  }, [onDone]);
  return (
    <div className="labels" aria-hidden="true">
      {fabrics.map((f) => (
        <div className="label-card" key={f.id}>
          <div className="label-top">
            <b>{f.name} · {f.colour}</b>
            <span>{f.nameAr} {f.colourAr}</span>
          </div>
          <Barcode code={f.barcode} height={64} />
          <div className="label-bottom">
            <span>{BRANCHES[f.branch].flag} {BRANCHES[f.branch].name}</span>
            {f.price > 0 && <b>{fmtMoney(f.price, f.branch)} / {perUnit(f.unit)}</b>}
          </div>
        </div>
      ))}
    </div>
  );
}

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (o: { formats: string[] }) => Detector;
const getDetector = (): DetectorCtor | null =>
  typeof window !== "undefined" && "BarcodeDetector" in window ? (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector : null;

/** True where the phone's camera can read barcodes (Chrome on Android, Edge, etc.). */
export const canUseCamera = () => !!getDetector() && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/** Opens the back camera and calls onCode with the first barcode it reads. */
export function CameraScan({ onCode, onClose, title }: { onCode: (code: string) => void; onClose: () => void; title?: string }) {
  const tr = useT();
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onCode);
  found.current = onCode;
  const [err, setErr] = useState("");
  useEffect(() => {
    const Ctor = getDetector();
    if (!Ctor) return setErr(tr("This browser can't read barcodes with the camera. Type the number instead."));
    let stream: MediaStream | null = null;
    let stop = false;
    const detector = new Ctor({ formats: ["ean_13", "code_128", "ean_8", "upc_a"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stop || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        while (!stop) {
          const hits = await detector.detect(video.current).catch(() => []);
          const code = hits.map((x) => cleanCode(x.rawValue)).find(Boolean);
          if (code) {
            found.current(code);
            return;
          }
          await new Promise((r) => setTimeout(r, 200));
        }
      } catch {
        setErr(tr("Camera not available. Allow camera access, or type the number instead."));
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <Dialog title={title ?? tr("Scan barcode")} onClose={onClose}>
      {err ? <div className="err" role="alert">{tr(err)}</div> : <video ref={video} className="scan-video" muted playsInline />}
      <p className="meta" style={{ margin: 0 }}>{tr("Hold the barcode inside the frame. It reads by itself.")}</p>
      <button type="button" className="btn ghost" onClick={onClose}>{tr("Close")}</button>
    </Dialog>
  );
}

/** A field for a USB/Bluetooth scanner or typing, with a camera button where supported. */
export function ScanField({ onCode, label, placeholder, cameraLabel }: {
  onCode: (code: string) => void; label: string; placeholder: string; cameraLabel: string;
}) {
  const [v, setV] = useState("");
  const [cam, setCam] = useState(false);
  const [camOk, setCamOk] = useState(false);
  useEffect(() => setCamOk(canUseCamera()), []);
  const submit = (raw: string) => {
    const c = cleanCode(raw);
    if (c) onCode(c);
    setV("");
  };
  return (
    <div className="scan">
      <label style={{ flex: 1 }}>
        <span className="label"><Icon name="barcode" size={13} /> {label}</span>
        <input
          className="fld"
          inputMode="numeric"
          dir="ltr"
          value={v}
          placeholder={placeholder}
          onChange={(e) => {
            setV(e.target.value);
            if (cleanCode(e.target.value).length === 13) submit(e.target.value); // scanners type all 13 digits at once
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit(v);
            }
          }}
        />
      </label>
      {camOk && (
        <button type="button" className="btn ghost" onClick={() => setCam(true)} aria-label={cameraLabel}>
          <Icon name="camera" size={18} />
        </button>
      )}
      {cam && <CameraScan title={cameraLabel} onClose={() => setCam(false)} onCode={(c) => { setCam(false); onCode(c); }} />}
    </div>
  );
}
