"use client";

import { useCallback, useEffect, useState } from "react";
import type { Person } from "@/lib/data";
import { checkShow, dayOf, daysAway, monthAfter, monthDays, overlaps, sayDay, sayMonth, startingSoon, weekLetters, type Show, type ShowFields, type Task } from "@/lib/calendar";
import { calendar, fetchCalendar } from "@/lib/remote";
import { supabase } from "@/lib/supabase";
import { Dialog, Icon } from "./ui";
import { useT } from "@/lib/i18n";

const BLANK: ShowFields = { name: "", starts: "", ends: "", place: "", booth: "", staff: "", notes: "" };

/** Exhibitions: everyone sees them and shares the tasks; `canEdit` (admin and sub-admins) changes them. */
export default function Calendar({ notify, me, canEdit }: { notify: (m: string) => void; me: Person; canEdit: boolean }) {
  const tr = useT();
  const [shows, setShows] = useState<Show[] | null>(supabase ? null : []);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [month, setMonth] = useState(0);
  const [editing, setEditing] = useState<Show | "new" | null>(null);
  const [open, setOpen] = useState("");

  const load = useCallback(async () => {
    if (!supabase) return;
    try {
      const x = await fetchCalendar();
      setShows(x.shows);
      setTasks(x.tasks);
      setErr("");
    } catch (e) {
      console.error(e);
      setErr("The calendar could not be loaded. Check the internet connection.");
    }
  }, []);
  useEffect(() => {
    load();
    const clock = setInterval(() => setNow(Date.now()), 60000);
    let t: ReturnType<typeof setTimeout> | undefined;
    const later = () => { clearTimeout(t); t = setTimeout(load, 300); };
    const ch = supabase
      ?.channel("bella-roog-calendar")
      .on("postgres_changes", { event: "*", schema: "public", table: "exhibitions" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "exhibition_tasks" }, later)
      .subscribe();
    window.addEventListener("focus", load);
    return () => {
      clearInterval(clock);
      clearTimeout(t);
      window.removeEventListener("focus", load);
      if (ch) supabase?.removeChannel(ch);
    };
  }, [load]);

  /** Saves, then shows what the database now has. False if it was not saved. */
  const save = async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (e) {
      console.error(e);
      setErr("Not saved. Check the internet connection and try again.");
      return false;
    }
    await load();
    return true;
  };

  const today = dayOf(now);
  const list = [...(shows ?? [])].sort((a, b) => a.starts.localeCompare(b.starts));
  const ahead = list.filter((x) => x.ends >= today);
  const past = list.filter((x) => x.ends < today).reverse();
  const next = ahead[0];
  const first = monthAfter(today, month);
  const row = (x: Show) => (
    <ShowRow key={x.id} x={x} today={today} tasks={tasks.filter((t) => t.showId === x.id)} me={me} canEdit={canEdit} save={save}
      open={open === x.id} onOpen={() => setOpen(open === x.id ? "" : x.id)} onEdit={() => setEditing(x)} />
  );

  return (
    <>
      <header className="head">
        <div>
          <h1>{tr("Calendar")}</h1>
          <div className="ar">{tr.other("Calendar")}</div>
        </div>
        {canEdit && shows && (
          <div className="acts">
            <button className="btn" onClick={() => setEditing("new")}><Icon name="plus" size={18} /> {tr("Add exhibition")}</button>
          </div>
        )}
      </header>
      {err && <div className="err" role="alert">{tr(err)}</div>}
      {!shows ? !err && <p className="hint">{tr("Loading…")}</p> : (
        <>
          {next && (
            <section className="tile dark" aria-label={tr("Next exhibition")}>
              <span className="lbl">{tr("Next exhibition")}</span>
              <span className="big"><bdi>{next.name}</bdi></span>
              <span className="sub">{next.starts <= today ? tr("On now") : daysAway(next.starts, today, tr.lang)} · {tr("{0} to {1}", sayDay(next.starts, tr.lang), sayDay(next.ends, tr.lang))}</span>
            </section>
          )}
          {overlaps(ahead).map(([a, b]) => (
            <div className="note" key={a.id + b.id}>
              <b>{tr("Same days:")}</b> {tr("{0} and {1}", a.name, b.name)} ({tr("{0} to {1}", sayDay(a.starts > b.starts ? a.starts : b.starts, tr.lang), sayDay(a.ends < b.ends ? a.ends : b.ends, tr.lang))})
            </div>
          ))}
          <div className="cal-cols">
            <section className="panel cal" aria-label={sayMonth(first, tr.lang)}>
              <div className="cal-h">
                <button type="button" className="btn ghost sm" aria-label={tr("Earlier month")} onClick={() => setMonth(month - 1)}>{tr.lang === "ar" ? "›" : "‹"}</button>
                <h2 className="sec">{sayMonth(first, tr.lang)}</h2>
                <button type="button" className="btn ghost sm" aria-label={tr("Later month")} onClick={() => setMonth(month + 1)}>{tr.lang === "ar" ? "‹" : "›"}</button>
              </div>
              <div className="cal-grid">
                {weekLetters(tr.lang).map((w, i) => <span className="wd" key={i} aria-hidden="true">{w}</span>)}
                {monthDays(first).map((day, i) => {
                  if (!day) return <span key={i} />;
                  const on = list.filter((x) => x.starts <= day && day <= x.ends);
                  return (
                    <span key={day} className={`${on.length ? "on" : ""} ${day === today ? "today" : ""}`} aria-current={day === today ? "date" : undefined} title={on.map((x) => x.name).join(" · ") || undefined}>
                      {Number(day.slice(8))}
                    </span>
                  );
                })}
              </div>
            </section>
            <section className="panel" aria-label={tr("Coming up")}>
              <div className="panel-h"><h2 className="sec">{tr("Coming up")}</h2></div>
              {ahead.length === 0 && <div className="empty">{tr("No exhibitions coming up.")}</div>}
              {ahead.map(row)}
            </section>
          </div>
          {past.length > 0 && (
            <section className="panel" aria-label={tr("Finished")}>
              <div className="panel-h"><h2 className="sec">{tr("Finished")}</h2></div>
              {past.map(row)}
            </section>
          )}
        </>
      )}
      {editing && <ShowForm show={editing === "new" ? null : editing} save={save} notify={notify} onClose={() => setEditing(null)} />}
    </>
  );
}

/** On every other page: a reminder from 2 days before an exhibition starts. */
export function Reminder() {
  const tr = useT();
  const [soon, setSoon] = useState<Show[]>([]);
  useEffect(() => {
    if (!supabase) return;
    // A reminder that can't load says nothing: the page itself must still work.
    const look = () => fetchCalendar().then((x) => setSoon(startingSoon(x.shows, dayOf(Date.now())))).catch(console.error);
    look();
    const t = setInterval(look, 1_800_000);
    window.addEventListener("focus", look);
    return () => { clearInterval(t); window.removeEventListener("focus", look); };
  }, []);
  const today = dayOf(Date.now());
  return soon.map((x) => (
    <a className="todo dark" href="#calendar" key={x.id}>
      <span><b>{tr("Exhibition reminder:")}</b> <bdi>{x.name}</bdi> · {daysAway(x.starts, today, tr.lang)}{x.place && <> · <bdi>{x.place}</bdi></>}</span>
      <span className="go">{tr("Calendar")}</span>
    </a>
  ));
}

function ShowRow({ x, today, tasks, me, canEdit, open, onOpen, onEdit, save }: {
  x: Show; today: string; tasks: Task[]; me: Person; canEdit: boolean; open: boolean; onOpen: () => void; onEdit: () => void; save: (work: () => Promise<unknown>) => Promise<boolean>;
}) {
  const tr = useT();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>) => { setBusy(true); const ok = await save(work); setBusy(false); return ok; };
  const left = tasks.filter((t) => !t.done).length;
  return (
    <div className="show">
      <button type="button" className="list-row" aria-expanded={open} onClick={onOpen}>
        <span className="what">
          <b><bdi>{x.name}</bdi></b>
          <span>{tr("{0} to {1}", sayDay(x.starts, tr.lang), sayDay(x.ends, tr.lang))}{x.ends >= today && ` · ${x.starts <= today ? tr("On now") : daysAway(x.starts, today, tr.lang)}`}</span>
          {x.place && <span><bdi>{x.place}</bdi></span>}
          {left > 0 && <span>{tr("Tasks left: {0}", left)}</span>}
        </span>
        <span className={x.booth ? "pill dark" : "pill"}>{x.booth ? tr("Booth {0}", x.booth) : tr("No booth yet")}</span>
      </button>
      {open && (
        <div className="show-in">
          {x.staff && <p><b>{tr("Staff working")}</b><span dir="auto">{x.staff}</span></p>}
          {x.notes && <p><b>{tr("Notes")}</b><span dir="auto">{x.notes}</span></p>}
          <b>{tr("Tasks")}</b>
          {tasks.map((t) => (
            <div className="task" key={t.id}>
              <label><input type="checkbox" checked={t.done} disabled={busy} onChange={() => run(() => calendar.tick(t.id, !t.done))} /><span dir="auto">{t.text}</span></label>
              {(canEdit || t.by === me.id) && (
                <button type="button" disabled={busy} aria-label={tr("Delete {0}", t.text)} onClick={() => run(() => calendar.deleteTask(t.id))}><Icon name="trash" size={17} /></button>
              )}
            </div>
          ))}
          <form
            className="task-add"
            onSubmit={async (e) => {
              e.preventDefault();
              if (text.trim() && (await run(() => calendar.addTask(x.id, text.trim())))) setText("");
            }}
          >
            <input className="fld" value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("New task")} aria-label={tr("New task")} maxLength={200} />
            <button className="btn" disabled={busy}>{tr("Add")}</button>
          </form>
          {canEdit && <button type="button" className="btn ghost sm" onClick={onEdit}><Icon name="pen" size={16} /> {tr("Edit")}</button>}
        </div>
      )}
    </div>
  );
}

function ShowForm({ show, onClose, save, notify }: { show: Show | null; onClose: () => void; save: (work: () => Promise<unknown>) => Promise<boolean>; notify: (m: string) => void }) {
  const tr = useT();
  const [f, setF] = useState<ShowFields>(() => (show ? { ...show } : BLANK));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const set = (k: keyof ShowFields) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    const ok = await save(work);
    setBusy(false);
    if (!ok) return setMsg("Not saved. Check the internet connection and try again.");
    notify(done);
    onClose();
  };
  return (
    <Dialog title={show ? tr("Edit exhibition") : tr("Add exhibition")} onClose={onClose}>
      <form
        style={{ display: "grid", gap: 12 }}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const bad = checkShow(f);
          setMsg(bad);
          if (!bad) run(() => calendar.save(show?.id ?? null, f), tr("Exhibition saved"));
        }}
      >
        <label><span className="label">{tr("Exhibition name")}</span><input className="fld" dir="auto" value={f.name} onChange={set("name")} maxLength={120} /></label>
        <div className="grid2">
          <label><span className="label">{tr("First day")}</span><input className="fld" type="date" value={f.starts} onChange={set("starts")} /></label>
          <label><span className="label">{tr("Last day")}</span><input className="fld" type="date" value={f.ends} onChange={set("ends")} /></label>
        </div>
        <div className="grid2">
          <label><span className="label">{tr("Place")}</span><input className="fld" dir="auto" value={f.place} onChange={set("place")} maxLength={120} /></label>
          <label><span className="label">{tr("Booth number")}</span><input className="fld" value={f.booth} onChange={set("booth")} maxLength={30} /></label>
        </div>
        <label><span className="label">{tr("Staff working")}</span><input className="fld" dir="auto" value={f.staff} onChange={set("staff")} maxLength={300} /></label>
        <label><span className="label">{tr("Notes")}</span><textarea className="fld" dir="auto" rows={4} value={f.notes} onChange={set("notes")} maxLength={2000} /></label>
        {msg && <div className="err" role="alert">{tr(msg)}</div>}
        <div className="row2">
          <button type="button" className="btn ghost" onClick={onClose}>{tr("Cancel")}</button>
          <button className="btn" disabled={busy}>{busy ? tr("Saving…") : tr("Save")}</button>
        </div>
        {show && (
          <button type="button" className={sure ? "btn red" : "btn ghost"} disabled={busy} onClick={() => (sure ? run(() => calendar.remove(show.id), tr("Exhibition deleted")) : setSure(true))}>
            <Icon name="trash" size={16} /> {sure ? tr("Tap again to delete {0}", show.name) : tr("Delete")}
          </button>
        )}
      </form>
    </Dialog>
  );
}
