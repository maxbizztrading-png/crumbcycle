import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/bricolage-grotesque/index.css";
import "./ui/style.css";
import { useStore } from "./ui/store.js";
import { Today } from "./ui/Today.js";
import { Record } from "./ui/Record.js";
import { PlanPage } from "./ui/Plan.js";
import { LotPage } from "./ui/Lot.js";
import { JobPage } from "./ui/Job.js";
import { Records } from "./ui/Records.js";
import { Method } from "./ui/Method.js";
import { History } from "./ui/History.js";
import { About } from "./ui/About.js";
import { DemoBar, startDemo, useActive } from "./ui/Demo.js";

const NAV = [["today", "Today"], ["record", "Record"], ["plan", "Plan"], ["records", "Records"], ["history", "History"], ["method", "My bakery"]] as const;
const read = () => { const [a, b] = location.hash.replace(/^#\/?/, "").split("/"); return { page: a || "today", id: b ? decodeURIComponent(b) : "" }; };

function App() {
  const store = useStore();
  const view = useActive(store);
  const [at, setAt] = useState(read);
  useEffect(() => { const f = () => { setAt(read()); window.scrollTo(0, 0); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  // A shareable link straight into the judge demo.
  useEffect(() => { if (at.page === "demo") startDemo(store); }, [at.page]);
  useEffect(() => { document.title = `${{ today: "Today", record: "Record crumbs", plan: "Plan", records: "Records", history: "History", method: "My bakery", about: "How it is built", lot: "Lot", job: "Job" }[at.page] ?? "CrumbCycle"} · CrumbCycle`; }, [at.page]);
  const active = at.page === "about" ? "method" : at.page === "lot" ? "records" : at.page === "job" ? "plan" : at.page;
  return <div className="app">
    <a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
    <nav aria-label="Main"><a className="brand" href="#/today"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 7a9 9 0 1 1-8.3 5.5" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" /><circle cx="16" cy="16" r="2.6" /></svg>CrumbCycle</a>
      <ul>{NAV.map(([k, t]) => <li key={k}><a href={`#/${k}`} aria-current={active === k ? "page" : undefined}>{t}</a></li>)}</ul>
      <p className="mode">{store.server.ai ? `AI on: ${store.server.ai.model}` : "AI off"}<br />{store.server.cloud ? { off: "Cloud on", saving: "Saving…", saved: "Saved to cloud", failed: "Cloud copy failed" }[store.sync] : "Saved on this device"}</p></nav>
    <main id="main" tabIndex={-1}>
      <DemoBar store={store} />
      {view.simulated && view.lots.length > 0 ? <div className="sample noprint" role="note"><b>Simulated records.</b> Invented for the demo, not any bakery's results. <button className="link" onClick={store.startFresh}>Start with my own bakery</button></div>
        : store.lots.some(l => l.sample) && <div className="sample noprint" role="note">Simulated demo records are kept apart and never added to your totals. <button className="link" onClick={store.startFresh}>Remove them</button></div>}
      {!store.storageOk && <div className="msg bad" role="alert">This browser is not saving records. Download the CSV before you close the page.</div>}
      {at.page === "record" ? <Record store={store} /> : at.page === "plan" ? <PlanPage store={store} /> : at.page === "lot" ? <LotPage key={at.id} store={store} id={at.id} />
        : at.page === "job" ? <JobPage key={at.id} store={store} id={at.id} /> : at.page === "records" ? <Records store={store} /> : at.page === "method" ? <Method key={store.simulated ? "simulated" : "own"} store={store} /> : at.page === "history" ? <History store={store} /> : at.page === "about" ? <About /> : <Today store={store} />}
    </main></div>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
