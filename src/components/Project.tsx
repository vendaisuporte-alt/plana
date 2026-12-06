"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { Visita, Aditivos } from "./Extras";
import { Contrato, Compras, Producao } from "./Gestao";
import { OrcadoReal } from "./OrcadoReal";
import { Room, Table, Params, DEFAULT_TABLE, DEFAULT_PARAMS, calc, brl, STAGES } from "@/lib/pricing";
import { round2 } from "@/lib/gestao";
import { statusProposta } from "@/lib/proposta";
import { useToast, DecimalInput } from "./ui";
import ImportWizard from "./ImportWizard";

// Fase UX: a página do projeto deixa de ser uma rolagem única e passa a ser
// stepper + cartão de próximo passo + abas guiadas pela etapa. Nenhuma
// regra de negócio mudou: orçamento, visita, contrato, compras, produção
// e rentabilidade usam os mesmos componentes e as mesmas tabelas.
const TABS: [string, string][] = [
  ["visao", "Visão geral"], ["orcamento", "Orçamento"], ["visita", "Visita técnica"],
  ["contrato", "Contrato e pagamentos"], ["producao", "Produção"], ["financeiro", "Financeiro"],
  ["importar", "Importar projeto"],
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
  const [link, setLink] = useState("");
  const [quote, setQuote] = useState<any>(null);
  // Última proposta do projeto, com o status de abertura/aceite. Sem a
  // migration 0014 as colunas viewed_at/view_count não existem: a consulta
  // com elas falha e cai para a consulta antiga (viewsTracked: false) — a
  // tela continua funcionando e só não mostra a abertura.
  const loadQuote = async () => {
    const cols = "data,share_token,status,viewed_at,view_count,total,version,created_at";
    let tracked = true;
    let q: any = await db().from("quotes").select(cols).eq("project_id", p.id).order("version", { ascending: false }).limit(1);
    if (q.error) { tracked = false; q = await db().from("quotes").select("data,share_token,status,total,version,created_at").eq("project_id", p.id).order("version", { ascending: false }).limit(1); }
    const row = q.data?.[0] ?? null;
    setQuote(row ? { ...row, viewsTracked: tracked } : null);
    if (row) { const d = row.data; setRooms(d.rooms); setPr(d.params); setLink(`${location.origin}/p/${row.share_token}`); }
  };
  const loadTl = async () => setTl((await db().from("timeline_events").select("*").eq("project_id", p.id).order("created_at", { ascending: false })).data ?? []);
  const ev = (kind: string, title: string) => db().from("timeline_events").insert({ org_id: org, project_id: p.id, kind, title });
  useEffect(() => { loadTl(); (async () => {
    const a = await db().from("price_tables").select("id,data").eq("org_id", org).eq("active", true).limit(1); if (a.data?.[0]) { setT(a.data[0].data); setTid(a.data[0].id); }
    loadQuote();
  })(); }, [p.id]);

  const c = calc(rooms, t, pr);
  const upd = (i: number, k: keyof Room, v: any) => setRooms(rooms.map((r, j) => j === i ? { ...r, [k]: v } : r));
  async function saveQuote() {
    if (!c) return toast("Os percentuais somam mais de 95%.", "err");
    const v = (await db().from("quotes").select("version").eq("project_id", p.id).order("version", { ascending: false }).limit(1)).data?.[0]?.version ?? 0;
    const r = await db().from("quotes").insert({ org_id: org, project_id: p.id, version: v + 1, status: "enviada", total: round2(c.price), margin_pct: pr.mg, data: { rooms, params: pr, rows: c.rows } }).select("share_token").single();
    if (r.error) return toast(r.error.message, "err");
    setLink(`${location.origin}/p/${r.data.share_token}`); await db().from("projects").update({ value: round2(c.price) }).eq("id", p.id);
    loadQuote(); await ev("orcamento", `Proposta v${v + 1} gerada: ${brl(c.price)}`); loadTl(); onSaved(); toast(`Proposta v${v + 1} gerada: ${brl(c.price)}`);
  }
  async function saveTable() { const r = tid ? await db().from("price_tables").update({ data: t }).eq("id", tid) : await db().from("price_tables").insert({ org_id: org, name: "Padrão", data: t }); toast(r.error ? r.error.message : "Tabela salva", r.error ? "err" : "ok"); }
  // Os campos numéricos usam DecimalInput (texto enquanto se digita,
  // confirmação ao sair do campo): o parse direto com estado numérico
  // engolia a vírgula/o ponto — "2,5" virava "25" e o preço ia a 10×.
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
          <td><DecimalInput value={r.ml} onChange={v => upd(i, "ml", v ?? 0)} ariaLabel="Metros lineares" /></td>
          <td><select value={r.ac} onChange={e => upd(i, "ac", e.target.value)}>{Object.keys(t.ac).map(k => <option key={k}>{k}</option>)}</select></td>
          <td><input type="checkbox" checked={r.fp} onChange={e => upd(i, "fp", e.target.checked)} /></td>
          <td><input type="checkbox" checked={r.led} onChange={e => upd(i, "led", e.target.checked)} /></td>
          <td><DecimalInput value={r.gav} onChange={v => upd(i, "gav", v ?? 0)} ariaLabel="Gavetas" /></td>
          <td>{c ? brl(c.rows[i].price) : "-"}</td></tr>)}</tbody></table></div>
      <p><button className="s" onClick={() => setRooms([...rooms, { n: "Novo ambiente", ml: 2, ac: Object.keys(t.ac)[0], fp: false, led: false, gav: 0 }])}>Adicionar ambiente</button></p>
      <div className="g">{([["mg", "Margem %"], ["rt", "RT arquiteto %"], ["im", "Impostos %"], ["vd", "Vendedor %"], ["dias", "Prazo (dias úteis)"]] as const).map(([k, l]) =>
        <label key={k} className="m">{l}<DecimalInput value={pr[k]} onChange={v => setPr({ ...pr, [k]: v ?? 0 })} ariaLabel={l} /></label>)}</div>
      {c && <p><b>Preço final: {brl(c.price)}</b> <span className="m">custo {brl(c.cost)}, margem {brl(c.margem)}, {c.ml.toFixed(1)} m, {brl(c.price / (c.ml || 1))}/m</span></p>}
      <button onClick={saveQuote}>Gerar proposta com link</button> {link && <span className="m"> <a href={link} target="_blank">{link}</a></span>}
      {quote && <p className="m" style={{ marginTop: 6 }}>Proposta v{quote.version} · {brl(Number(quote.total))} · {statusProposta(quote).texto} <button className="s" onClick={loadQuote}>Atualizar</button></p>}
      <details style={{ marginTop: 10 }}><summary>Tabela de custos da empresa</summary><div className="g">
        {Object.entries(t.ac).map(([k, v]) => <label key={k} className="m">{k} (R$/m)<DecimalInput value={v} onChange={n => setT({ ...t, ac: { ...t.ac, [k]: n ?? 0 } })} ariaLabel={`${k} em reais por metro`} /></label>)}
        {(["fp", "led", "gav", "mo"] as const).map(k => <label key={k} className="m">{{ fp: "Ferragem premium R$/m", led: "LED R$/m", gav: "Gaveta R$/un", mo: "Fábrica e montagem R$/m" }[k]}<DecimalInput value={t[k]} onChange={n => setT({ ...t, [k]: n ?? 0 })} ariaLabel={{ fp: "Ferragem premium em reais por metro", led: "LED em reais por metro", gav: "Gaveta em reais por unidade", mo: "Fábrica e montagem em reais por metro" }[k]} /></label>)}
      </div><p><button className="s" onClick={saveTable}>Salvar tabela</button></p></details>
      <p className="m">Projeto feito no Promob ou no SketchUp? <button className="s" onClick={() => setTab("importar")}>Importar projeto →</button> O sistema lê as peças, concilia os materiais e calcula o custo com os preços reais.</p>
    </div>}

    {tab === "importar" && <div className="card"><ImportWizard org={org} projectId={p.id} /></div>}

    {tab === "visita" && <div className="card"><Visita org={org} p={p} ev={ev} /></div>}

    {tab === "contrato" && <div className="card"><Contrato org={org} p={p} ev={ev} /></div>}

    {tab === "producao" && <div>
      {stageIdx < 3 && <div className="locked"><b>Produção começa na etapa Aprovado.</b><p className="m" style={{ margin: "6px 0 0" }}>Antes disso, finalize a visita, o orçamento e o contrato. As compras e a produção abaixo já podem ser consultadas, mas só fazem sentido depois da aprovação.</p></div>}
      <div className="card"><Compras org={org} p={p} ev={ev} /></div>
      <div className="card"><Producao org={org} p={p} ev={ev} /></div>
    </div>}

    {tab === "financeiro" && <div className="card"><OrcadoReal org={org} p={p} /></div>}
  </div>;
}
