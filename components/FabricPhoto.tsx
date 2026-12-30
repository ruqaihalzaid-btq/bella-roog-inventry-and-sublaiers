"use client";

import { useEffect, useRef, useState } from "react";
import type { Fabric } from "@/lib/data";
import { shrinkPhoto } from "@/lib/photo";
import { Dialog, Icon, Swatch } from "./ui";
import { useT } from "@/lib/i18n";

/** The fabric's photo, or its colour swatch when there is none (or it can't load). */
export function FabricPic({ f }: { f: Pick<Fabric, "photo" | "hex"> }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [f.photo]);
  if (!f.photo || bad) return <Swatch hex={f.hex} />;
  return <img className="fpic" src={f.photo} alt="" loading="lazy" onError={() => setBad(true)} />;
}

/** The photo in the list; tap to see it large. */
export function FabricPicButton({ f }: { f: Fabric }) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  if (!f.photo) return <Swatch hex={f.hex} />;
  const name = tr.short(f);
  return (
    <>
      <button type="button" className="fpic-btn" onClick={() => setOpen(true)} aria-label={tr("See photo of {0}", name)}>
        <FabricPic f={f} />
      </button>
      {open && (
        <Dialog title={name} onClose={() => setOpen(false)}>
          <img className="fpic-big" src={f.photo} alt={tr("Photo of {0}", name)} />
          <button type="button" className="btn ghost" onClick={() => setOpen(false)}>{tr("Close")}</button>
        </Dialog>
      )}
    </>
  );
}

/** Take, choose, change or remove a fabric's photo. The value is what to show; "" is no photo. */
export function PhotoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const tr = useT();
  const input = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");
  return (
    <div role="group" aria-label={tr("Fabric photo")}>
      <span className="label">{tr("Fabric photo (optional)")}</span>
      <div className="photo-row">
        {value && <img className="fpic-form" src={value} alt={tr("Fabric photo")} />}
        <div className="photo-acts">
          <button type="button" className="btn ghost sm" onClick={() => input.current?.click()}>
            <Icon name="camera" size={16} /> {value ? tr("Change photo") : tr("Add photo")}
          </button>
          {value && (
            <button type="button" className="btn ghost sm" onClick={() => onChange("")}>
              <Icon name="trash" size={16} /> {tr("Remove photo")}
            </button>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={tr("Fabric photo")}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            setErr("");
            onChange(await shrinkPhoto(file));
          } catch {
            setErr(tr("This photo can't be opened. Try a JPG or PNG."));
          }
        }}
      />
      {err && <div className="err" role="alert">{tr(err)}</div>}
    </div>
  );
}
