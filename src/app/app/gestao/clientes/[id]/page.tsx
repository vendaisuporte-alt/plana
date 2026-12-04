"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { db } from "@/lib/browser";
import { brl, STAGES } from "@/lib/pricing";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { KINDS_INTERACAO, num, soma, dataBR, hoje, diasEntre } from "@/lib/gestao";

const CAMPOS: [string, string, string?][] = [["name", "Nome"], ["phone", "Telefone"], ["email", "E-mail"], ["source", "Como chegou"], ["cidade", "Cidade"], ["endereco", "Endereço"], ["doc", "CPF/CNPJ"], ["aniversario", "Aniversário", "date"]];

export default function Cliente() {
  const { id } = useParams<{ id: string }>(); const { org, ready } = useGestaoOrg();
  const [c, setC] = useState<any>(null); const [ps, setPs] = useState<any[]>([]); const [pg, setPg] = useState<any[]>([]); const [it, setIt] = useState<any[]>([]); const [tl, setTl] = useState<any[]>([]);
  const [nota, setNota] = useState({ kind: "nota", body: "", project_id: "" }); const [novo, setNovo] = useState(""); const [erro, setErro] = useState("");
  const load = async () => {
    if (!org || !id) return;
    const a = await db().from("contacts").select("*").eq("id", id).eq("org_id", org).maybeSingle(); setC(a.data); if (a.error) setErro(a.error.message);
    const p = (await db().from("projects").select("id,title,stage,value,due_date,created_at").eq("contact_id", id).order("created_at", { ascending: false })).data ?? []; setPs(p);
    const ids = p.map((x: any) => x.id);
    if (ids.length) {
      setPg((await db().from("payments").select("project_id,descricao,valor,vencimento,status,pago_em").in("project_id", ids)).data ?? []);
      setTl((await db().from("timeline_events").select("project_id,kind,title,created_at").in("project_id", ids).order("created_at", { ascending: false }).limit(60)).data ?? []);
    } else { setPg([]); setTl([]); }
    setIt((await db().from("interactions").select("*").eq("contact_id", id).order("created_at", { ascending: false })).data ?? []);
  };
  useEffect(() => { load(); }, [org, id]);
  const patch = async (o: any) => { const r = await db().from("contacts").update(o).eq("id", id); if (r.error) return alert(r.error.message); setC({ ...c, ...o }); };
  async function addNota() {
    if (!org || !nota.body.trim()) return;
    const r = await db().from("interactions").insert({ org_id: org, contact_id: id, project_id: nota.project_id || null, kind: nota.kind, body: nota.body.trim() });
    if (r.error) return alert(r.error.message); setNota({ ...nota, body: "" }); load();
  }
  async function addProjeto() {
    if (!org || !novo.trim()) return;
    const r = await db().from("projects").insert({ org_id: org, contact_id: id, title: novo.trim() }).select("id").single(); if (r.error) return alert(r.error.message);
    await db().from("timeline_events").insert({ org_id: org, project_id: r.data.id, kind: "lead", title: "Projeto criado a partir da ficha do cliente" }); setNovo(""); load();
  }
  if (!ready) return <div>Carregando…</div>;
  if (!c) return <div className="card">{erro || "Cliente não encontrado."} <Link className="lnk" href="/app/gestao/clientes">Voltar</Link></div>;

  const contratado = soma(ps, p => num(p.value)), recebido = soma(pg.filter(x => x.status === "pago"), x => num(x.valor)), aberto = soma(pg.filter(x => x.status !== "pago"), x => num(x.valor));
  const vencido = pg.filter(x => x.status !== "pago" && x.vencimento < hoje());
  const comValor = ps.filter(p => num(p.value) > 0), ticket = comValor.length ? soma(comValor, p => num(p.value)) / comValor.length : 0;
  const atrasos = pg.filter(x => x.status === "pago" && x.pago_em && x.vencimento).map(x => diasEntre(x.vencimento, x.pago_em));
  const atrasoMedio = atrasos.length ? soma(atrasos, x => x) / atrasos.length : null;
  const ult = it[0]?.created_at as string | undefined;
  const hist = [
    ...it.map(i => ({ d: i.created_at as string, t: (KINDS_INTERACAO.find(k => k[0] === i.kind)?.[1] ?? i.kind) as string, x: i.body as string, proj: i.project_id as string | null })),
    ...tl.map(e => ({ d: e.created_at as string, t: "Projeto", x: e.title as string, proj: e.project_id as string | null })),
  ].sort((a, b) => b.d.localeCompare(a.d));
  const nomeProj = (pid: string | null) => ps.find(p => p.id === pid)?.title;

  return <div>
    <p><Link className="lnk" href="/app/gestao/clientes">← Clientes</Link></p>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <h1>{c.name} {ps.length > 1 && <span className="tag g">cliente recorrente</span>}</h1>
      <select style={{ width: "auto" }} value={c.kind ?? "lead"} onChange={e => patch({ kind: e.target.value })}><option value="lead">Lead</option><option value="cliente">Cliente</option><option value="inativo">Inativo</option></select>
    </div>

    <div className="g" style={{ marginBottom: 12 }}>
      <div className="kpi"><span>Projetos</span><b>{ps.length}</b></div><div className="kpi"><span>Contratado</span><b>{brl(contratado)}</b></div>
      <div className="kpi"><span>Recebido</span><b className="ok">{brl(recebido)}</b></div>
      <div className="kpi"><span>Em aberto</span><b>{brl(aberto)}</b><span className={vencido.length ? "bad" : ""}>{vencido.length ? `${vencido.length} vencido(s)` : "em dia"}</span></div>
      <div className="kpi"><span>Ticket médio</span><b>{ticket ? brl(ticket) : "-"}</b></div>
    </div>

    <div className="card"><h3>Padrão deste cliente</h3>
      <p className="m" style={{ margin: 0 }}>Calculado do histórico real, atualiza sozinho.</p>
      <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
        <li>Cliente desde {dataBR(ps.at(-1)?.created_at ?? c.created_at)}{c.source ? `, chegou por ${c.source}` : ""}.</li>
        <li>{atrasoMedio === null ? "Ainda sem pagamentos para medir pontualidade." : atrasoMedio <= 0 ? `Paga em dia ou antes (média de ${Math.abs(atrasoMedio).toFixed(0)} dia(s) de antecedência).` : `Costuma pagar ${atrasoMedio.toFixed(0)} dia(s) depois do vencimento. Considere ajustar prazos ou lembrar antes.`}</li>
        <li>{ps.length > 1 ? `Já fechou ${ps.length} projetos: bom candidato a indicação e a novos ambientes.` : "Primeiro projeto. Registre o contato pós-entrega para abrir recompra e indicação."}</li>
        <li>{ult ? `Último contato registrado há ${diasEntre(ult, hoje())} dia(s).` : "Nenhum contato registrado ainda."}</li>
      </ul>
    </div>

    <div className="card"><h3>Dados</h3>
      <div className="row">{CAMPOS.map(([k, l, t]) => <label key={k}>{l}<input type={t ?? "text"} defaultValue={c[k] ?? ""} onBlur={e => e.target.value !== (c[k] ?? "") && patch({ [k]: e.target.value || null })} /></label>)}</div>
      <label className="m">Observações<textarea rows={2} defaultValue={c.notes ?? ""} onBlur={e => e.target.value !== (c.notes ?? "") && patch({ notes: e.target.value || null })} /></label>
    </div>

    <div className="card sc"><h3>Projetos deste cliente</h3>
      <table><thead><tr><th>Projeto</th><th>Etapa</th><th className="n">Valor</th><th className="n">Recebido</th><th>Prazo</th></tr></thead><tbody>
        {ps.map(p => <tr key={p.id}><td><Link className="lnk" href={`/app/projetos/${p.id}`}>{p.title}</Link></td><td><span className="tag">{STAGES.find(s => s[0] === (p.stage ?? "lead"))?.[1] ?? p.stage}</span></td>
          <td className="n">{brl(num(p.value))}</td><td className="n">{brl(soma(pg.filter(x => x.project_id === p.id && x.status === "pago"), x => num(x.valor)))}</td><td>{dataBR(p.due_date)}</td></tr>)}
        {!ps.length && <tr><td colSpan={5} className="m">Nenhum projeto ainda.</td></tr>}
      </tbody></table>
      <div className="row" style={{ marginTop: 8 }}><label>Novo projeto para este cliente<input placeholder="Ex.: Cozinha planejada" value={novo} onChange={e => setNovo(e.target.value)} /></label><button onClick={addProjeto}>Criar projeto</button></div>
    </div>

    <div className="card"><h3>Histórico e relacionamento</h3>
      <div className="row">
        <label style={{ maxWidth: 150 }}>Tipo<select value={nota.kind} onChange={e => setNota({ ...nota, kind: e.target.value })}>{KINDS_INTERACAO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label style={{ maxWidth: 220 }}>Projeto (opcional)<select value={nota.project_id} onChange={e => setNota({ ...nota, project_id: e.target.value })}><option value="">Geral</option>{ps.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
        <label style={{ flex: 3 }}>O que aconteceu<input value={nota.body} onChange={e => setNota({ ...nota, body: e.target.value })} placeholder="Ex.: pediu para trocar o puxador, retorno na sexta" /></label>
        <button onClick={addNota}>Registrar</button>
      </div>
      {hist.map((h, i) => <p key={i} style={{ margin: "6px 0" }}><span className="m">{dataBR(h.d)}</span> <span className="tag">{h.t}</span> {h.x}{h.proj && nomeProj(h.proj) ? <span className="m"> ({nomeProj(h.proj)})</span> : null}</p>)}
      {!hist.length && <p className="m">Sem histórico ainda.</p>}
    </div>
  </div>;
}
