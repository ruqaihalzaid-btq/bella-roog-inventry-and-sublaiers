"use client";

import { useEffect, useRef, useState } from "react";
import type { Fabric } from "@/lib/data";
import { shrinkPhoto } from "@/lib/photo";
import { Dialog, Icon, Swatch } from "./ui";

/** The fabric's photo, or its colour swatch when there is none (or it can't load). */
export function FabricPic({ f }: { f: Pick<Fabric, "photo" | "hex"> }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [f.photo]);
  if (!f.photo || bad) return <Swatch hex={f.hex} />;
  return <img className="fpic" src={f.photo} alt="" loading="lazy" onError={() => setBad(true)} />;
}

/** The photo in the list; tap to see it large. */
export function FabricPicButton({ f }: { f: Fabric }) {
  const [open, setOpen] = useState(false);
  if (!f.photo) return <Swatch hex={f.hex} />;
  const name = `${f.colour} ${f.name.toLowerCase()}`;
  return (
    <>
      <button type="button" className="fpic-btn" onClick={() => setOpen(true)} aria-label={`See photo of ${name}`}>
        <FabricPic f={f} />
      </button>
      {open && (
        <Dialog title={name} onClose={() => setOpen(false)}>
          <img className="fpic-big" src={f.photo} alt={`Photo of ${name}`} />
          <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Close</button>
        </Dialog>
      )}
    </>
  );
}

/** Take, choose, change or remove a fabric's photo. The value is what to show; "" is no photo. */
export function PhotoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");
  return (
    <div role="group" aria-label="Fabric photo">
      <span className="label">Fabric photo (optional)</span>
      <div className="photo-row">
        {value && <img className="fpic-form" src={value} alt="Fabric photo" />}
        <div className="photo-acts">
          <button type="button" className="btn ghost sm" onClick={() => input.current?.click()}>
            <Icon name="camera" size={16} /> {value ? "Change photo" : "Add photo"}
          </button>
          {value && (
            <button type="button" className="btn ghost sm" onClick={() => onChange("")}>
              <Icon name="trash" size={16} /> Remove photo
            </button>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label="Fabric photo"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            setErr("");
            onChange(await shrinkPhoto(file));
          } catch {
            setErr("This photo can't be opened. Try a JPG or PNG.");
          }
        }}
      />
      {err && <div className="err" role="alert">{err}</div>}
    </div>
  );
}
