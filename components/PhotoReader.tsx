"use client";

import { useEffect, useRef, useState } from "react";
import { readPhoto } from "@/lib/ocr";
import type { Line } from "@/lib/photoText";
import { Icon } from "./ui";

const T = {
  en: {
    again: "Try another photo", take: "Open the camera", choose: "Choose a saved photo", loading: "Getting the photo reader ready…", reading: "Reading the photo…",
    filled: (x: string) => `Filled in: ${x}. Check it before saving.`,
    none: "Couldn't find these details in the photo. Try closer, in good light, with the text straight, or type them.",
    badPhoto: "This photo can't be opened. Try a JPG or PNG.",
    failed: "The photo reader couldn't start. Check your internet and try again, or type the details.",
    text: "Show the text it read", alt: "Your photo", sep: ", ",
  },
  ar: {
    again: "تجربة صورة أخرى", take: "فتح الكاميرا", choose: "اختيار صورة محفوظة", loading: "جارٍ تجهيز قارئ الصور…", reading: "جارٍ قراءة الصورة…",
    filled: (x: string) => `تمت تعبئة: ${x}. راجعيها قبل الإرسال.`,
    none: "لم نجد هذه التفاصيل في الصورة. قرّبي الكاميرا في إضاءة جيدة والنص مستقيم، أو اكتبيها.",
    badPhoto: "تعذّر فتح الصورة. جرّبي صورة JPG أو PNG.",
    failed: "تعذّر تشغيل قارئ الصور. تأكدي من الإنترنت وحاولي مجدداً، أو اكتبي التفاصيل.",
    text: "عرض النص المقروء", alt: "صورتك", sep: "، ",
  },
};

type State =
  | { at: "idle" }
  | { at: "busy"; share: number }
  | { at: "done"; found: string[]; text: string }
  | { at: "error"; msg: string };

/** Take or choose a photo; the text in it is read on this device and handed to the form. */
export function PhotoReader({ what, hint, onLines, missing, rows, lang = "en" }: {
  what: string;
  hint: string;
  /** Fills the form; returns the names of the details it filled. */
  onLines: (lines: Line[]) => string[];
  /** An extra message about something that wasn't found. */
  missing?: (found: string[]) => string;
  /** Read whole rows, for a receipt. */
  rows?: boolean;
  lang?: "en" | "ar";
}) {
  const t = T[lang];
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const [st, setSt] = useState<State>({ at: "idle" });
  const [photo, setPhoto] = useState("");
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const read = async (file: File) => {
    setPhoto(URL.createObjectURL(file));
    setSt({ at: "busy", share: 0 });
    try {
      const lines = await readPhoto(file, (share) => alive.current && setSt({ at: "busy", share }), rows);
      if (!alive.current) return;
      setSt({ at: "done", found: onLines(lines), text: lines.map((l) => l.text).join("\n") });
    } catch (e) {
      if (alive.current) setSt({ at: "error", msg: e instanceof Error && e.message === "photo" ? t.badPhoto : t.failed });
    }
  };

  const extra = st.at === "done" ? missing?.(st.found) : "";
  return (
    <div className={rows ? "photo big" : "photo"}>
      {rows && (
        <button type="button" className="btn" disabled={st.at === "busy"} onClick={() => camera.current?.click()}>
          <Icon name="camera" size={18} /> {t.take}
        </button>
      )}
      <button type="button" className="btn ghost" disabled={st.at === "busy"} onClick={() => input.current?.click()}>
        <Icon name="camera" size={18} /> {rows ? t.choose : st.at === "idle" || st.at === "busy" ? what : t.again}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={rows ? t.choose : what}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // the same photo can be chosen again
          if (file) read(file);
        }}
      />
      {rows && (
        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          aria-label={what}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) read(file);
          }}
        />
      )}
      {st.at === "idle" ? <p className="hint">{hint}</p> : (
        <div className="photo-row">
          {st.at !== "error" && photo && <img src={photo} alt={t.alt} />}
          <div>
            {st.at === "busy" && (
              <div role="status">
                {st.share > 0 ? t.reading : t.loading}
                <progress value={st.share || undefined} max={1} />
              </div>
            )}
            {st.at === "error" && <div className="err" role="alert" style={{ margin: 0 }}>{st.msg}</div>}
            {st.at === "done" && (
              <>
                <div role="status">{st.found.length ? t.filled(st.found.join(t.sep)) : t.none}{extra ? ` ${extra}` : ""}</div>
                {st.text && <details><summary>{t.text}</summary><pre dir="auto">{st.text}</pre></details>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
