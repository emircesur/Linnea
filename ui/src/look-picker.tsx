// The look picker of the "new film" and "new design" forms: one of the looks (main visual presets) or none,
// searched by words and filtered by family, each with its palette. The chosen look is passed as `look` to
// hub_new_film / design_new, which bring its drawing kit and fonts into the new folder.
import { tx } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { Json, tool, useLoad } from "./api";

export function LookPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const looks = useLoad(() => tool("looks"), []);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [fam, setFam] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", away); window.removeEventListener("keydown", esc); };
  }, [open]);
  const all: Json[] = looks.data?.looks || [];
  const families: Json[] = looks.data?.families || [];
  const words = q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const shown = all.filter((l) => (!fam || l.family === fam) && words.every((w) => `${l.id} ${l.name} ${l.about} ${l.best_for} ${l.family}`.toLocaleLowerCase().includes(w)));
  const cur = all.find((l) => l.id === value);
  const pick = (id: string) => { onChange(id); setOpen(false); };
  return (
    <div ref={box} style={{ position: "relative" }}>
      <button type="button" className="select" style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 200, maxWidth: 260, cursor: "pointer", textAlign: "left" }} onClick={() => setOpen(!open)} title={cur?.about || tx("Optional: a visual language Claude keeps to")}>
        {cur ? <Swatches colors={cur.palette} bg={cur.bg} /> : null}
        <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cur ? cur.name : tx("No look")}</span>
        <ChevronDown style={{ width: 14, height: 14, flex: "0 0 14px" }} />
      </button>
      {open && (
        <div className="card" style={{ position: "absolute", right: 0, top: 38, width: "min(520px, 90vw)", maxHeight: 440, display: "flex", flexDirection: "column", zIndex: 30, boxShadow: "0 12px 32px rgba(0,0,0,.35)" }}>
          <div className="stack" style={{ gap: 8, padding: 10, borderBottom: "1px solid var(--line)" }}>
            <div className="rowx" style={{ gap: 6 }}>
              <Search style={{ width: 14, height: 14 }} />
              <input autoFocus className="input grow" placeholder={tx("Search looks: chalk, pixel, paper, noir…")} value={q} onChange={(e) => setQ(e.target.value)} />
              {value && <button className="btn sm ghost" onClick={() => pick("")}><X />{tx("No look")}</button>}
            </div>
            <div className="rowx" style={{ gap: 4, flexWrap: "wrap" }}>
              <button className={`chip ${fam === "" ? "on" : ""}`} onClick={() => setFam("")}>{tx("All")}</button>
              {families.map((f) => <button key={f.id} className={`chip ${fam === f.id ? "on" : ""}`} title={f.about} onClick={() => setFam(fam === f.id ? "" : f.id)}>{f.id}</button>)}
            </div>
          </div>
          <div style={{ overflow: "auto", padding: 4 }}>
            {!shown.length && <div className="muted" style={{ padding: 12, fontSize: 12 }}>{looks.data ? tx("Nothing matches") : tx("Loading")}</div>}
            {shown.map((l) => (
              <button key={l.id} className={`opt ${value === l.id ? "on" : ""}`} style={{ alignItems: "flex-start", gap: 10, padding: 8 }} onClick={() => pick(l.id)}>
                <Swatches colors={l.palette} bg={l.bg} />
                <span style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 12 }}>{l.name} <span className="muted num" style={{ fontWeight: 400 }}>· {l.family}</span></b>
                  <span style={{ fontSize: 12 }}>{l.about}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Swatches({ colors, bg }: { colors?: string[]; bg?: string }) {
  const list = (colors?.length ? colors : bg ? [bg] : []).slice(0, 5);
  return (
    <span style={{ display: "inline-flex", flex: "0 0 auto", borderRadius: 4, overflow: "hidden", boxShadow: "0 0 0 1px var(--line-2)", marginTop: 2 }}>
      {list.map((c, i) => <i key={i} style={{ display: "block", width: 8, height: 16, background: c }} />)}
    </span>
  );
}
