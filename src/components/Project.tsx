"use client";
import { useEffect, useState } from "react";
import { db, bearer } from "@/lib/browser";
import { Visita, Aditivos } from "./Extras";
import { Contrato, Compras, Producao } from "./Gestao";
import { Rentabilidade } from "./Rent";
import { Room, Table, Params, DEFAULT_TABLE, DEFAULT_PARAMS, calc, brl, STAGES } from "@/lib/pricing";
import { useToast } from "./ui";

// Fase UX: a página do projeto deixa de ser uma rolagem única e passa a ser
// stepper + cartão de próximo passo + abas guiadas pela etapa. Nenhuma
// regra de negócio mudou: orçamento, visita, contrato, compras, produção
// e rentabilidade usam os mesmos componentes e as mesmas tabelas.
const TABS: [string, string][] = [
  ["visao", "Visão geral"], ["orcamento", "Orçamento"], ["visita", "Visita técnica"],
  ["contrato", "Contrato e pagamentos"], ["producao", "Produção"], ["financeiro", "Financeiro"],
];
const TAB_POR_ETAPA: Record<string, string> = {
  lead: "visao", visita: "visita", orcamento: "orcamento", aprovado: "contrato",
  producao: "producao", instalacao: "producao", posvenda: "financeiro",
};
const NEXT: Record<string, { t: string; d: string; tab: string; cta: string }> = {
  lead: { t: "Agendar a visita técnica", d: "Combine dia e hora com o cliente e confirme o endereço.", tab: "visita", cta: "Ir para a visita" },
  visita: { t: "Fazer a visita e validar a medição", d: "Checklist, medidas e ao menos uma foto.", tab: "visita", cta: "Validar a medição" },
  orcamento: { t: "Enviar a proposta para aprovação", d: "A proposta fica pronta para o cliente aprovar pelo link.", tab: "orcamento", cta: "Ir para o orçamento" },
  aprovado: { t: "Gerar o contrato", d: "Contrato por link e cronograma de pagamentos.", tab: "contrato", cta: "Ir para o contrato" },
  producao: { t: "Acompanhar a produção", d: "Corte, fita, furação, pré-montagem, acabamento e expedição.", tab: "producao", cta: "Ir para a produção" },
  instalacao: { t: "Confirmar a instalação", d: "Checklist de entrega com fotos e aceite do cliente.", tab: "producao", cta: "Ir para a produção" },
  posvenda: { t: "Agendar a revisão de pós-venda", d: "Garantia, satisfação e pedido de indicação.", tab: "financeiro", cta: "Ver o financeiro" },
};

export default function Project({ org, p, onSaved }: { org: string; p: any; onSaved: () => void }) {
  const toast = useToast();
  const [tab, setTab] = useState(TAB_POR_ETAPA[p.stage ?? "lead"] ?? "visao");
  const [tl, setTl] = useState<any[]>([]); const [note, setNote] = useState("");
  const [rooms, setRooms] = useState<Room[]>([{ n: "Cozinha", ml: 6, ac: Object.keys(DEFAULT_TABLE.ac)[0], fp: false, led: false, gav: 4 }]);
  const [t, setT] = useState<Table>(DEFAULT_TABLE); const [tid, setTid] = useState<string>(); const [pr, setPr] = useState<Params>(DEFAULT_PARAMS);
  const [link, setLink] = useState(""); const [file, setFile] = useState<File | null>(null); const [prev, setPrev] = useState<any>(null);
  const [src, setSrc] = useState("promob"); const [unit, setUnit] = useState("mm");
  const loadTl = async () => setTl((await db().from("timeline_events").select("*").eq("project_id", p.id).order("created_at", { ascending: false })).data ?? []);
  const ev = (kind: string, title: string) => db().from("timeline_events").insert({ org_id: org, project_id: p.id, kind, title });
  useEffect(() => { loadTl(); (async () => {
    const a = await db().from("price_tables").select("id,data").eq("org_id", org).eq("active", true).limit(1); if (a.data?.[0]) { setT(a.data[0].data); setTid(a.data[0].id); }
    const q = await db().from("quotes").select("data,share_token").eq("project_id", p.id).order("version", { ascending: false }).limit(1);
    if (q.data?.[0]) { const d = q.data[0].data; setRooms(d.rooms); setPr(d.params); setLink(`${location.origin}/p/${q.data[0].share_token}`); }
  })(); }, [p.id]);

  const c = calc(rooms, t, pr);
  const upd = (i: number, k: keyof Room, v: any) => setRooms(rooms.map((r, j) => j === i ? { ...r, [k]: v } : r));
  async function saveQuote() {
    if (!c) return toast("Os percentuais somam mais de 95%.", "err");
    const v = (await db().from("quotes").select("version").eq("project_id", p.id).order("version", { ascending: false }).limit(1)).data?.[0]?.version ?? 0;
    const r = await db().from("quotes").insert({ org_id: org, project_id: p.id, version: v + 1, status: "enviada", total: c.price, margin_pct: pr.mg, data: { rooms, params: pr, rows: c.rows } }).select("share_token").single();
    if (r.error) return toast(r.error.message, "err");
    setLink(`${location.origin}/p/${r.data.share_token}`); await db().from("projects").update({ value: c.price }).eq("id", p.id);
    await ev("orcamento", `Proposta v${v + 1} gerada: ${brl(c.price)}`); loadTl(); onSaved(); toast(`Proposta v${v + 1} gerada: ${brl(c.price)}`);
  }
  async function saveTable() { const r = tid ? await db().from("price_tables").update({ data: t }).eq("id", tid) : await db().from("price_tables").insert({ org_id: org, name: "Padrão", data: t }); toast(r.error ? r.error.message : "Tabela salva", r.error ? "err" : "ok"); }
  async function imp(dry: boolean) {
    const fd = new FormData(); fd.set("file", file!); fd.set("org_id", org); fd.set("project_id", p.id); fd.set("source", src); fd.set("unit", unit); if (dry) fd.set("dry", "1");
    const r = await fetch("/api/import", { method: "POST", headers: { Authorization: `Bearer ${await bearer()}` }, body: fd }); setPrev(await r.json()); if (!dry) loadTl();
  }
  const num = (v: string) => parseFloat(v.replace(",", ".")) || 0;
  const stageIdx = STAGES.findIndex(s => s[0] === (p.stage ?? "lead"));
  const nx = NEXT[p.stage ?? "lead"] ?? NEXT.lead;
  const stageLabel = STAGES.find(s => s[0] === (p.stage ?? "lead"))?.[1] ?? p.stage;

  return <div>
    <div className="stepper" aria-label="Etapas do projeto">{STAGES.map(([k, l], i) => <div key={k} className={`st ${i < stageIdx ? "done" : i === stageIdx ? "now" : ""}`}>{i < stageIdx ? "✓ " : ""}{l}</div>)}</div>
    <div className="nextstep"><div><span className="m">Próximo passo · {stageLabel}</span><b>{nx.t}</b><span className="m">{nx.d}</span></div>
      <button onClick={() => setTab(nx.tab)}>{nx.cta}</button></div>
    <div className="tabs" role="tablist" aria-label="Seções do projeto">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>

    {tab === "visao" && <div className="card">
      <div className="stats">
        <div className="stat"><div className="l">Valor</div><div className="v">{p.value ? brl(Number(p.value)) : "—"}</div></div>
        <div className="stat"><div className="l">Etapa</div><div className="v" style={{ fontSize: 20 }}>{stageLabel}</div></div>
        <div className="stat"><div className="l">Prazo</div><div className="v" style={{ fontSize: 20 }}>{pr.dias} dias úteis</div></div>
      </div>
      <Aditivos org={org} p={p} ev={ev} onSaved={onSaved} />
      <h3 style={{ marginTop: 16 }}>Linha do tempo</h3>
      <div className="g" style={{ gridTemplateColumns: "1fr auto" }}><input placeholder="Anotação (combinado com o cliente, medição…)" value={note} onChange={e => setNote(e.target.value)} />
        <button onClick={async () => { if (note) { await ev("nota", note); setNote(""); loadTl(); toast("Anotação registrada"); } }}>Registrar</button></div>
      {tl.map(e => <p key={e.id} className="m"><b>{new Date(e.created_at).toLocaleString("pt-BR")}</b> {e.title}</p>)}
    </div>}

    {tab === "orcamento" && <div className="card">
      <p><a href={`/app/projetista?project=${p.id}`}>Calculadora de custos e importação do projeto</a></p>
      <h3>Orçamento por metro linear</h3><div className="sc"><table><tbody>
        <tr><th>Ambiente</th><th>Metros lineares</th><th>Acabamento</th><th>Ferragem premium</th><th>LED</th><th>Gavetas</th><th>Preço</th></tr>
        {rooms.map((r, i) => <tr key={i}>
          <td><input value={r.n} onChange={e => upd(i, "n", e.target.value)} /></td>
          <td><input value={r.ml} onChange={e => upd(i, "ml", num(e.target.value))} /></td>
          <td><select value={r.ac} onChange={e => upd(i, "ac", e.target.value)}>{Object.keys(t.ac).map(k => <option key={k}>{k}</option>)}</select></td>
          <td><input type="checkbox" checked={r.fp} onChange={e => upd(i, "fp", e.target.checked)} /></td>
          <td><input type="checkbox" checked={r.led} onChange={e => upd(i, "led", e.target.checked)} /></td>
          <td><input value={r.gav} onChange={e => upd(i, "gav", num(e.target.value))} /></td>
          <td>{c ? brl(c.rows[i].price) : "-"}</td></tr>)}</tbody></table></div>
      <p><button className="s" onClick={() => setRooms([...rooms, { n: "Novo ambiente", ml: 2, ac: Object.keys(t.ac)[0], fp: false, led: false, gav: 0 }])}>Adicionar ambiente</button></p>
      <div className="g">{([["mg", "Margem %"], ["rt", "RT arquiteto %"], ["im", "Impostos %"], ["vd", "Vendedor %"], ["dias", "Prazo (dias úteis)"]] as const).map(([k, l]) =>
        <label key={k} className="m">{l}<input value={pr[k]} onChange={e => setPr({ ...pr, [k]: num(e.target.value) })} /></label>)}</div>
      {c && <p><b>Preço final: {brl(c.price)}</b> <span className="m">custo {brl(c.cost)}, margem {brl(c.margem)}, {c.ml.toFixed(1)} m, {brl(c.price / (c.ml || 1))}/m</span></p>}
      <button onClick={saveQuote}>Gerar proposta com link</button> {link && <span className="m"> <a href={link} target="_blank">{link}</a></span>}
      <details style={{ marginTop: 10 }}><summary>Tabela de custos da empresa</summary><div className="g">
        {Object.entries(t.ac).map(([k, v]) => <label key={k} className="m">{k} (R$/m)<input value={v} onChange={e => setT({ ...t, ac: { ...t.ac, [k]: num(e.target.value) } })} /></label>)}
        {(["fp", "led", "gav", "mo"] as const).map(k => <label key={k} className="m">{{ fp: "Ferragem premium R$/m", led: "LED R$/m", gav: "Gaveta R$/un", mo: "Fábrica e montagem R$/m" }[k]}<input value={t[k]} onChange={e => setT({ ...t, [k]: num(e.target.value) })} /></label>)}
      </div><p><button className="s" onClick={saveTable}>Salvar tabela</button></p></details>
      <h3 style={{ marginTop: 16 }}>Lista de peças (Promob, Mobuss, SketchUp)</h3>
      <div className="g"><input type="file" accept=".csv,.txt" onChange={e => { setFile(e.target.files?.[0] ?? null); setPrev(null); }} />
        <select value={src} onChange={e => setSrc(e.target.value)}>{["promob", "mobuss", "sketchup", "generic"].map(s => <option key={s}>{s}</option>)}</select>
        <select value={unit} onChange={e => setUnit(e.target.value)}>{["mm", "cm", "m", "in"].map(s => <option key={s}>{s}</option>)}</select>
        <button className="s" disabled={!file} onClick={() => imp(true)}>Prévia</button></div>
      {prev && <p className="m">{prev.error ?? `${prev.parts} peças, ${prev.sheets} chapas, aproveitamento ${(prev.utilization * 100).toFixed(0)}%. ${(prev.warnings ?? []).join(" ")}`} {prev.dry && !prev.error && <button onClick={() => imp(false)}>Confirmar importação</button>}</p>}
    </div>}

    {tab === "visita" && <div className="card"><Visita org={org} p={p} ev={ev} /></div>}

    {tab === "contrato" && <div className="card"><Contrato org={org} p={p} ev={ev} /></div>}

    {tab === "producao" && <div>
      {stageIdx < 3 && <div className="locked"><b>Produção começa na etapa Aprovado.</b><p className="m" style={{ margin: "6px 0 0" }}>Antes disso, finalize a visita, o orçamento e o contrato. As compras e a produção abaixo já podem ser consultadas, mas só fazem sentido depois da aprovação.</p></div>}
      <div className="card"><Compras org={org} p={p} ev={ev} /></div>
      <div className="card"><Producao org={org} p={p} ev={ev} /></div>
    </div>}

    {tab === "financeiro" && <div className="card"><Rentabilidade org={org} p={p} /></div>}
  </div>;
}
