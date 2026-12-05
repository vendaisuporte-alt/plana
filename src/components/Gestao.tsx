"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { contractText } from "@/lib/contract";
import { useToast } from "./ui";
type Ev = (k: string, t: string) => any;
const hoje = () => new Date().toISOString().slice(0, 10);
const addDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const n2 = (s: string) => parseFloat(s.replace(",", ".")) || 0;

export function Contrato({ org, p, ev }: { org: string; p: any; ev: Ev }) {
  const toast = useToast();
  const [q, setQ] = useState<any>(null); const [c, setC] = useState<any>(null); const [body, setBody] = useState(""); const [pay, setPay] = useState<any[]>([]);
  const load = async () => {
    const a = (await db().from("quotes").select("id,total,data").eq("project_id", p.id).eq("status", "aprovada").order("version", { ascending: false }).limit(1)).data?.[0] ?? null; setQ(a);
    const b = (await db().from("contracts").select("*").eq("project_id", p.id).order("created_at", { ascending: false }).limit(1)).data?.[0] ?? null; setC(b); setBody(b?.body ?? "");
    setPay((await db().from("payments").select("*").eq("project_id", p.id).order("vencimento")).data ?? []);
  };
  useEffect(() => { load(); }, [p.id]);
  async function gen() {
    if (!q) return; const o = (await db().from("orgs").select("name").eq("id", org).single()).data;
    const r = await db().from("contracts").insert({ org_id: org, project_id: p.id, quote_id: q.id, body: contractText({ org: o?.name ?? "", cliente: p.contacts?.name ?? "", title: p.title, rows: q.data.rows, total: Number(q.total), dias: q.data.params.dias }) });
    if (r.error) return toast(r.error.message, "err"); await ev("contrato", "Contrato gerado"); load(); toast("Contrato gerado");
  }
  async function parcelas() {
    if (!q) return; const t = Number(q.total);
    const rows = [{ descricao: "Entrada (50%)", valor: t / 2, vencimento: hoje() }, ...[1, 2, 3, 4].map(i => ({ descricao: `Parcela ${i}/4`, valor: t / 8, vencimento: addDias(30 * i) }))]
      .map(x => ({ ...x, org_id: org, project_id: p.id, contract_id: c?.id ?? null }));
    const r = await db().from("payments").insert(rows); if (r.error) return toast(r.error.message, "err"); await ev("financeiro", "Cronograma de pagamentos gerado"); load(); toast("Cronograma de pagamentos gerado");
  }
  async function pago(x: any) { await db().from("payments").update({ status: "pago", pago_em: new Date().toISOString() }).eq("id", x.id); await ev("pagamento", `Pago: ${x.descricao} (${brl(Number(x.valor))})`); load(); toast(`Pago: ${x.descricao} (${brl(Number(x.valor))})`); }
  const rec = pay.filter(x => x.status === "pago").reduce((s, x) => s + Number(x.valor), 0), tot = pay.reduce((s, x) => s + Number(x.valor), 0);
  return <div>
    {!q ? <div className="locked"><b>Contrato disponível após a aprovação.</b><p className="m" style={{ margin: "6px 0 0" }}>Quando o cliente aprovar a proposta pelo link, o contrato e o cronograma de pagamentos aparecem aqui.</p></div> : <>
      {!c ? <p><button onClick={gen}>Gerar contrato</button></p> : <>
        <textarea rows={10} value={body} disabled={c.status === "assinado"} onChange={e => setBody(e.target.value)} />
        <p className="m">Modelo inicial: revise com um advogado e preencha garantia e multa.</p>
        <p>{c.status !== "assinado" && <button className="s" onClick={async () => { const r = await db().from("contracts").update({ body }).eq("id", c.id); toast(r.error ? r.error.message : "Texto salvo", r.error ? "err" : "ok"); }}>Salvar texto</button>} <span className="m">{c.status === "assinado" ? `Assinado por ${c.signed_by}` : <>Link para assinatura: <a href={`/c/${c.share_token}`} target="_blank">{`/c/${c.share_token}`}</a></>}</span></p></>}
      {!pay.length ? <p><button className="s" onClick={parcelas}>Gerar cronograma de pagamentos (entrada 50% + 4 parcelas)</button></p> : <>
        <p className="m">Recebido {brl(rec)} de {brl(tot)}</p>
        {pay.map(x => <p key={x.id} className="m">{x.descricao}: {brl(Number(x.valor))}, vence {new Date(x.vencimento + "T12:00").toLocaleDateString("pt-BR")}, <b>{x.status}</b>
          {x.status === "pendente" && x.vencimento < hoje() && " (atrasado)"} {x.status === "pendente" && <button className="s" onClick={() => pago(x)}>Marcar pago</button>}</p>)}</>}</>}</div>;
}

export function Compras({ org, p, ev }: { org: string; p: any; ev: Ev }) {
  const toast = useToast();
  const [l, setL] = useState<any[]>([]); const [f, setF] = useState({ item: "", fornecedor: "", qtd: "", custo: "", prazo: "" });
  const load = async () => setL((await db().from("purchase_orders").select("*").eq("project_id", p.id).order("created_at")).data ?? []);
  useEffect(() => { load(); }, [p.id]);
  const patch = async (id: string, o: any) => { await db().from("purchase_orders").update(o).eq("id", id); load(); };
  async function fromPlan() {
    const cp = (await db().from("cutting_plans").select("data").eq("project_id", p.id).order("created_at", { ascending: false }).limit(1)).data?.[0];
    if (!cp) return toast("Importe a lista de peças primeiro.", "err");
    const rows = (cp.data as any[]).map(g => ({ org_id: org, project_id: p.id, item: `Chapa ${g.key}`, qtd: g.count, unidade: "chapa" }));
    await db().from("purchase_orders").insert(rows); await ev("compras", `Compras geradas do plano de corte: ${rows.length} itens`); load(); toast(`Compras geradas do plano de corte: ${rows.length} itens`);
  }
  async function add() {
    if (!f.item) return; const r = await db().from("purchase_orders").insert({ org_id: org, project_id: p.id, item: f.item, fornecedor: f.fornecedor, qtd: n2(f.qtd) || 1, custo: n2(f.custo) || null, prazo: f.prazo || null });
    if (r.error) return toast(r.error.message, "err"); setF({ item: "", fornecedor: "", qtd: "", custo: "", prazo: "" }); load(); toast("Compra adicionada");
  }
  const total = l.reduce((s, x) => s + Number(x.custo ?? 0), 0);
  return <div>
    <p><b>Compras</b> <span className="m">{l.length} itens, {brl(total)}</span></p>
    <p><button className="s" onClick={fromPlan}>Gerar chapas do plano de corte</button></p>
    <div className="g"><input placeholder="Item (ex.: corrediça soft 45 cm)" value={f.item} onChange={e => setF({ ...f, item: e.target.value })} /><input placeholder="Fornecedor" value={f.fornecedor} onChange={e => setF({ ...f, fornecedor: e.target.value })} />
      <input placeholder="Qtd" value={f.qtd} onChange={e => setF({ ...f, qtd: e.target.value })} /><input placeholder="Custo total R$" value={f.custo} onChange={e => setF({ ...f, custo: e.target.value })} />
      <input type="date" value={f.prazo} onChange={e => setF({ ...f, prazo: e.target.value })} /><button onClick={add}>Adicionar</button></div>
    {l.map(x => <div key={x.id} className="g" style={{ marginTop: 6, alignItems: "center" }}>
      <span>{x.item} <span className="m">({x.qtd} {x.unidade ?? "un"})</span>{x.prazo && x.prazo < hoje() && x.status !== "recebido" && <b style={{ color: "#b3392b" }}> atrasado</b>}</span>
      <input placeholder="Fornecedor" defaultValue={x.fornecedor ?? ""} onBlur={e => e.target.value !== (x.fornecedor ?? "") && patch(x.id, { fornecedor: e.target.value })} />
      <input placeholder="Custo R$" defaultValue={x.custo ?? ""} onBlur={e => patch(x.id, { custo: n2(e.target.value) || null })} />
      <input type="date" defaultValue={x.prazo ?? ""} onBlur={e => patch(x.id, { prazo: e.target.value || null })} />
      <select value={x.status} onChange={async e => { const s = e.target.value; await patch(x.id, { status: s, recebido_em: s === "recebido" ? new Date().toISOString() : null }); if (s === "recebido") ev("compras", `Recebido: ${x.item}`); }}>
        <option value="a_comprar">A comprar</option><option value="pedido">Pedido feito</option><option value="recebido">Recebido</option></select></div>)}</div>;
}

const ETAPAS = ["Corte", "Fita de borda", "Furação", "Pré-montagem", "Acabamento e embalagem", "Expedição"];
export function Producao({ org, p, ev }: { org: string; p: any; ev: Ev }) {
  const toast = useToast();
  const [t, setT] = useState<any[]>([]);
  const load = async () => setT((await db().from("production_tasks").select("*").eq("project_id", p.id).order("ordem")).data ?? []);
  useEffect(() => { load(); }, [p.id]);
  async function start() { await db().from("production_tasks").insert(ETAPAS.map((etapa, ordem) => ({ org_id: org, project_id: p.id, etapa, ordem }))); await ev("producao", "Produção iniciada"); load(); toast("Produção iniciada"); }
  async function set(x: any, o: any) { await db().from("production_tasks").update({ ...o, updated_at: new Date().toISOString() }).eq("id", x.id); if (o.status) await ev("producao", `${x.etapa}: ${o.status}`); load(); }
  const feitas = t.filter(x => x.status === "feito").length, horas = t.reduce((s, x) => s + Number(x.horas ?? 0), 0);
  return <div>
    <p><b>Produção</b> <span className="m">{t.length ? `${feitas}/${t.length} etapas, ${horas} h` : "não iniciada"}</span></p>
    {!t.length ? <p><button onClick={start}>Iniciar produção</button></p> : t.map(x => <div key={x.id} className="g" style={{ marginTop: 6, alignItems: "center" }}>
      <b>{x.etapa}</b>
      <select value={x.status} onChange={e => set(x, { status: e.target.value })}><option value="pendente">Pendente</option><option value="andamento">Em andamento</option><option value="feito">Feito</option></select>
      <input placeholder="Horas" defaultValue={x.horas ?? 0} onBlur={e => set(x, { horas: n2(e.target.value) })} /></div>)}
    {!!t.length && feitas === t.length && <p className="m">Produção concluída. Mova o projeto para Instalação.</p>}</div>;
}
