// the record of what the app's pages asked for (security.rs in the core): posting videos, files outside Linnea's
// folders, settings, imports, exports and renders, with who asked (the app or a film page) and what happened.
import { useState } from "react";
import { tx } from "./i18n";
import { Json, tool, useLoad } from "./api";

const OUTCOME: Record<string, string> = { ok: "Done", failed: "Failed", blocked: "Blocked", declined: "Declined", "allowed after asking": "Allowed after asking" };

export function SecurityLog() {
  const [flagged, setFlagged] = useState(false);
  const r = useLoad<Json>(() => tool("security_log", { limit: 150, flagged }), [flagged]);
  const d = r.data;
  return (
    <section>
      <h2>{tx("Security")}</h2>
      <p className="sec" style={{ marginBottom: 10 }}>{tx("What the app's pages asked for: posting videos, files outside Linnea's folders, settings, imports, exports and renders. Posting a video, and a file outside Linnea's folders that was not chosen in a file window, are asked about in a system window first.")}</p>
      <div className="rowx" style={{ gap: 8, marginBottom: 8 }}>
        <button className={`btn sm ${flagged ? "primary" : "ghost"}`} onClick={() => setFlagged(!flagged)}>{tx("Only what was blocked, declined or came from a film")}</button>
        <button className="btn sm ghost" onClick={() => r.reload()}>{tx("Refresh")}</button>
        {d && <span className="muted">{tx("{0} entries", d.total)}</span>}
      </div>
      <div className="card box list-rows" style={{ maxHeight: 320, overflow: "auto" }}>
        {!d?.entries?.length ? <div className="muted" style={{ padding: 10 }}>{tx("Nothing yet")}</div> : d.entries.map((e: Json, i: number) => (
          <div className="line" key={i} title={e.detail}>
            <div className="num muted" style={{ fontSize: 11 }}>{new Date(e.t).toLocaleString()}</div>
            <div>{e.tool} <small className="muted">{e.caller}</small></div>
            <span style={{ fontSize: 12, color: e.outcome === "ok" ? "var(--text-3)" : e.outcome === "allowed after asking" ? "var(--text)" : "var(--bad)" }}>{tx(OUTCOME[e.outcome] || e.outcome)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
