"use client";

import { useCallback, useEffect, useState } from "react";
import { StoreProvider, useStore } from "@/lib/store";
import { Icon, LOGO, Toast } from "./ui";
import { useT } from "@/lib/i18n";
import Inventory from "./Inventory";
import Suppliers from "./Suppliers";
import Orders from "./Orders";
import Team from "./Team";
import Entry from "./Entry";
import Sales from "./Sales";
import Calendar, { Reminder } from "./Calendar";
import Clients from "./Clients";
import { BRANCHES, BRANCH_IDS } from "@/lib/data";
import { RecoveryButton, RecoveryNotice } from "./Recovery";
import { Loading, Login, Waiting } from "./Login";

const VIEWS = ["entry", "inventory", "sales", "clients", "suppliers", "orders", "calendar", "team"] as const;
type View = (typeof VIEWS)[number];
/** A sub-admin records entries like an input user, and manages their own branch. */
const ADMIN_VIEWS: View[] = ["inventory", "sales", "clients", "suppliers", "orders", "calendar", "team"];
const SUB_VIEWS: View[] = ["entry", "inventory", "suppliers", "orders", "calendar", "team"];
const INPUT_VIEWS: View[] = ["entry", "calendar"];
const LABELS: Record<View, string> = { entry: "New entry", inventory: "Inventory", sales: "Sales", clients: "Clients", suppliers: "Suppliers", orders: "Orders", calendar: "Calendar", team: "Team" };

function readHash(): View | "" {
  const h = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return (VIEWS as readonly string[]).includes(h) ? (h as View) : "";
}

function Shell() {
  const tr = useT();
  const { s, all, branch, d, auth, error, clearError, loaded } = useStore();
  const [hash, setView] = useState<View | "">("");
  const [toast, setToast] = useState("");
  const notify = useCallback((m: string) => { clearError(); setToast(m); }, [clearError]); // good news replaces an old error
  const clear = useCallback(() => setToast(""), []);

  useEffect(() => {
    const on = () => setView(readHash());
    on();
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  // The whole page reads in the chosen direction, windows included.
  useEffect(() => {
    document.documentElement.lang = tr.lang;
    document.documentElement.dir = tr.lang === "ar" ? "rtl" : "ltr";
  }, [tr.lang]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [hash, s.userId]);

  if (auth.shared) {
    if (!auth.ready) return <Loading />;
    if (!auth.session) return <Login />;
    if (!loaded) return <Loading />;
  }

  const me = s.people.find((p) => p.id === s.userId);
  if (auth.shared && (!me || me.role === "pending" || me.role === "rejected")) {
    return <Waiting name={me?.name ?? ""} rejected={me?.role === "rejected"} />;
  }
  if (!me) return <Loading />;

  const isAdmin = me.role === "admin";
  const isSub = me.role === "sub";
  const manages = isAdmin || isSub;
  const views = isSub ? SUB_VIEWS : isAdmin ? ADMIN_VIEWS : INPUT_VIEWS;
  const view = hash && views.includes(hash) ? hash : views[0];
  // Nobody but the admin checks their own entries; suggestions are for the admin only.
  const waiting = all.entries.filter((e) => e.status === "waiting" && (isAdmin || e.by !== me.id)).length + (isAdmin ? all.requests.filter((r) => r.status === "waiting").length : 0);
  const openOrders = s.orders.filter((o) => o.status === "open").length;
  const pendingPeople = s.people.filter((p) => p.role === "pending").length;

  // Staff change the language on their own page; here is the same button for the other pages.
  const language = view !== "entry" && (
    <button type="button" className="btn ghost sm" lang={tr.lang === "ar" ? "en" : "ar"} onClick={() => d({ type: "setLang", lang: tr.lang === "ar" ? "en" : "ar" })}>
      {tr.lang === "ar" ? "English" : "العربية"}
    </button>
  );
  const who = auth.shared ? (
    <div className="me">
      <span>
        <b>{me.name}</b> · {isAdmin ? tr("Admin") : `${isSub ? `${tr("Sub-admin")} · ` : ""}${BRANCHES[me.branch].flag} ${tr.branch(me.branch)}`}
      </span>
      {language}
      <RecoveryButton />
      <button className="btn ghost sm" onClick={auth.signOut}>
        {tr("Sign out")}
      </button>
    </div>
  ) : (
    <div className="who" role="group" aria-label={tr("Signed in as")}>
      <span>{tr("Demo · signed in as")}</span>
      <div className="whos">
        {s.people.map((p) => (
          <button key={p.id} type="button" aria-pressed={s.userId === p.id} onClick={() => d({ type: "setUser", userId: p.id })} title={p.name}>
            {p.role === "admin" ? tr("Admin") : `${p.name.replace(/[[\]]/g, "")} ${BRANCHES[p.branch].flag}`}
          </button>
        ))}
      </div>
      {language}
    </div>
  );

  const teamCount = waiting + pendingPeople;
  const newUsers = pendingPeople === 1 ? tr("1 new user") : tr("{0} new users", pendingPeople);
  const fromStaff = waiting === 1 ? tr("1 entry from staff") : tr("{0} entries from staff", waiting);

  return (
    <div className="shell">
      {manages && (
        <nav className="nav" aria-label={tr("Main")}>
          <div className="brand">
            <img src={LOGO} alt="Bella Roog — reflect who you are" width={140} height={140} />
            <span>بيلا روج بوتيك</span>
          </div>
          <div className="links">
            {views.map((v) => (
              <a key={v} href={`#${v}`} aria-current={view === v ? "page" : undefined}>
                <Icon name={v === "entry" ? "pen" : v} />
                {tr(LABELS[v])}
                {v === "team" && teamCount > 0 && <span className="count" aria-label={tr("{0} things to check", teamCount)}>{teamCount}</span>}
                {v === "orders" && openOrders > 0 && <span className="count" aria-label={tr("{0} open orders", openOrders)}>{openOrders}</span>}
              </a>
            ))}
          </div>
        </nav>
      )}
      <main className="main" style={manages ? undefined : { maxWidth: "none" }}>
        <div className="topbar">
          <div className="mlogo" style={manages ? undefined : { display: "flex" }}>
            <img src={LOGO} alt="Bella Roog" width={48} height={48} />
            <span>بيلا روج بوتيك</span>
          </div>
          {who}
        </div>
        {isAdmin && (
          <div className="branches" role="group" aria-label={tr("Branch")}>
            {BRANCH_IDS.map((b) => (
              <button key={b} type="button" aria-pressed={branch === b} onClick={() => d({ type: "viewBranch", branch: b })}>
                <span aria-hidden="true">{BRANCHES[b].flag}</span> {tr.branch(b)} <small>{tr.cur(b)}</small>
              </button>
            ))}
          </div>
        )}
        {manages && view !== "team" && teamCount > 0 && (
          <a className="todo" href="#team">
            <span>
              <b>{tr("Waiting for your approval:")}</b>{" "}
              {pendingPeople && waiting ? tr("{0} and {1}", newUsers, fromStaff) : pendingPeople ? newUsers : fromStaff}
            </span>
            <span className="go">{tr("Review")}</span>
          </a>
        )}
        {!manages && (
          <nav className="seg two-pages" aria-label={tr("Main")}>
            {views.map((v) => (
              <a key={v} href={`#${v}`} aria-current={view === v ? "page" : undefined}>{tr(LABELS[v])}</a>
            ))}
          </nav>
        )}
        {view !== "calendar" && <Reminder />}
        {view === "calendar" ? (
          <Calendar notify={notify} me={me} canEdit={manages} />
        ) : view === "entry" ? (
          <Entry me={me} notify={notify} />
        ) : view === "inventory" ? (
          <Inventory notify={notify} full={isAdmin} />
        ) : view === "sales" ? (
          <Sales notify={notify} />
        ) : view === "clients" ? (
          <Clients notify={notify} />
        ) : view === "suppliers" ? (
          <Suppliers notify={notify} full={isAdmin} />
        ) : view === "orders" ? (
          <Orders notify={notify} />
        ) : (
          <Team notify={notify} me={me} />
        )}
      </main>
      {error ? <Toast msg={tr.err(error)} onDone={clearError} bad /> : toast && <Toast msg={toast} onDone={clear} />}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
      <RecoveryNotice />
    </StoreProvider>
  );
}
