"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { contractText, renderContractTemplate } from "@/lib/contract";
import { FORMAS, n2 } from "@/lib/gestao";
import { filtrarListaCompras, resumoEscolha } from "@/lib/opcoes";
import { hojeLocal } from "@/lib/prazos";
import BaixaEstoque from "./BaixaEstoque";
import { useToast } from "./ui";
type Ev = (k: string, t: string) => any;
const hoje = () => new Date().toISOString().slice(0, 10);
const addDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const dataBR = (d?: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");

// Contrato e cronograma de pagamentos do projeto: quanto já entrou,
// quanto é adiantamento (sinal), quanto falta e o que está vencido — tudo
// dos pagamentos reais, com a forma de pagamento de cada parcela.
export function Contrato({ org, p, ev }: { org: string; p: any; ev: Ev }) {
  const toast = useToast();
  const [q, setQ] = useState<any>(null); const [c, setC] = useState<any>(null); const [body, setBody] = useState(""); const [pay, setPay] = useState<any[]>([]);
  const [formaCron, setFormaCron] = useState("Pix");
  const [gerandoCron, setGerandoCron] = useState(false);
  const [tpl, setTpl] = useState<any>(null); const [orgD, setOrgD] = useState<any>(null); const [cliD, setCliD] = useState<any>(null);
  const load = async () => {
    const a = (await db().from("quotes").select("id,total,data").eq("project_id", p.id).eq("status", "aprovada").order("version", { ascending: false }).limit(1)).data?.[0] ?? null; setQ(a);
    const b = (await db().from("contracts").select("*").eq("project_id", p.id).order("created_at", { ascending: false }).limit(1)).data?.[0] ?? null; setC(b); setBody(b?.body ?? "");
    setPay((await db().from("payments").select("*").eq("project_id", p.id).order("vencimento")).data ?? []);
    setTpl((await db().from("contract_templates").select("id,name,body").eq("org_id", org).eq("active", true).order("created_at", { ascending: false }).limit(1)).data?.[0] ?? null);
    setOrgD((await db().from("orgs").select("*").eq("id", org).single()).data ?? null);
    if (p.contact_id) setCliD((await db().from("contacts").select("*").eq("id", p.contact_id).single()).data ?? null);
  };
  useEffect(() => { load(); }, [p.id]);
  async function gen() {
    if (!q) return;
    const rows = q.data.rows ?? [];
    const total = Number(q.total), dias = q.data.params.dias;
    let body: string;
    if (tpl) {
      // Modelo da empresa (Configurações): marcadores substituídos pelos dados
      // do cliente e do projeto; sem o modelo, cai no texto padrão.
      const itens = rows.map((r: any) => `- ${r.n} (${r.ml} m lineares): ${brl(r.price)}`).join("\n");
      body = renderContractTemplate(tpl.body, {
        empresa_nome: orgD?.name ?? "", empresa_razao_social: orgD?.razao_social ?? orgD?.name ?? "", empresa_cnpj: orgD?.cnpj ?? "",
        empresa_endereco: orgD?.endereco ?? "", empresa_telefone: orgD?.telefone ?? "", empresa_email: orgD?.email ?? "",
        cliente_nome: cliD?.name ?? p.contacts?.name ?? "", cliente_doc: cliD?.doc ?? "", cliente_endereco: cliD?.endereco ?? "",
        cliente_cidade: cliD?.cidade ?? "", cliente_telefone: cliD?.phone ?? "", cliente_email: cliD?.email ?? "",
        projeto_titulo: p.name ?? p.title, valor: brl(total), entrada: brl(total / 2), parcelas: brl(total / 8), prazo_dias: dias,
        itens, data_hoje: new Date().toLocaleDateString("pt-BR"),
      });
    } else {
      body = contractText({ org: orgD?.name ?? "", cliente: cliD?.name ?? p.contacts?.name ?? "", title: p.name ?? p.title, rows, total, dias });
    }
    const r = await db().from("contracts").insert({ org_id: org, project_id: p.id, quote_id: q.id, body });
    if (r.error) return toast(r.error.message, "err"); await ev("contrato", "Contrato gerado"); load(); toast(tpl ? `Contrato gerado a partir do modelo “${tpl.name}”` : "Contrato gerado");
  }
  async function parcelas() {
    if (!q || gerandoCron) return; setGerandoCron(true);
    try {
      // Idempotência: o cronograma já foi gerado 3 vezes para o mesmo
      // projeto (teste de 6 dez 2026: 15 linhas em payments, 3 cópias
      // idênticas do mesmo cronograma) — o botão some quando há parcelas,
      // mas um duplo clique antes do reload inseria de novo, e a Agenda
      // de hoje mostrava a mesma entrada 3 vezes. Reconsulta antes de
      // inserir e não gera duas vezes. As cópias antigas continuam no
      // banco (não se apaga dado do usuário); a Agenda as deduplica.
      const existentes = (await db().from("payments").select("id").eq("project_id", p.id).limit(1)).data ?? [];
      if (existentes.length) { toast("O cronograma de pagamentos já existe para este projeto."); return; }
      const t = Number(q.total);
      const rows = [{ descricao: "Entrada (50%)", valor: t / 2, vencimento: hoje() }, ...[1, 2, 3, 4].map(i => ({ descricao: `Parcela ${i}/4`, valor: t / 8, vencimento: addDias(30 * i) }))]
        .map(x => ({ ...x, org_id: org, project_id: p.id, contract_id: c?.id ?? null, forma: formaCron }));
      const r = await db().from("payments").insert(rows); if (r.error) return toast(r.error.message, "err"); await ev("financeiro", "Cronograma de pagamentos gerado"); load(); toast("Cronograma de pagamentos gerado");
    } finally { setGerandoCron(false); }
  }
  async function pago(x: any) { await db().from("payments").update({ status: "pago", pago_em: new Date().toISOString() }).eq("id", x.id); await ev("pagamento", `Pago: ${x.descricao} (${brl(Number(x.valor))})`); load(); toast(`Pago: ${x.descricao} (${brl(Number(x.valor))})`); }
  async function estornar(x: any) { await db().from("payments").update({ status: "pendente", pago_em: null }).eq("id", x.id); await ev("pagamento", `Estornado: ${x.descricao} (${brl(Number(x.valor))})`); load(); toast(`Estornado: ${x.descricao}`); }
  async function setForma(x: any, forma: string) { const r = await db().from("payments").update({ forma: forma || null }).eq("id", x.id); if (r.error) toast(r.error.message, "err"); else load(); }
  const rec = pay.filter(x => x.status === "pago").reduce((s, x) => s + Number(x.valor), 0), tot = pay.reduce((s, x) => s + Number(x.valor), 0);
  const entrada = pay.find(x => /^entrada/i.test(x.descricao ?? ""));
  const entradaPaga = entrada && entrada.status === "pago" ? Number(entrada.valor) : 0;
  const vencido = pay.filter(x => x.status !== "pago" && x.vencimento < hoje()).reduce((s, x) => s + Number(x.valor), 0);
  return <div>
    {!q ? <div className="locked"><b>Contrato disponível após a aprovação.</b><p className="m" style={{ margin: "6px 0 0" }}>Quando o cliente aprovar a proposta pelo link, o contrato e o cronograma de pagamentos aparecem aqui.</p></div> : <>
      {!c ? <p><button onClick={gen}>Gerar contrato</button>{tpl && <span className="m"> · modelo “{tpl.name}” (Configurações)</span>}</p> : <>
        <textarea rows={10} value={body} disabled={c.status === "assinado"} onChange={e => setBody(e.target.value)} />
        <p className="m">{tpl ? `Modelo da empresa: “${tpl.name}”. ` : "Modelo inicial: "}revise com um advogado e preencha garantia e multa.</p>
        <p>{c.status !== "assinado" && <button className="s" onClick={async () => { const r = await db().from("contracts").update({ body }).eq("id", c.id); toast(r.error ? r.error.message : "Texto salvo", r.error ? "err" : "ok"); }}>Salvar texto</button>} <span className="m">{c.status === "assinado" ? `Assinado por ${c.signed_by}` : <>Link para assinatura: <a href={`/c/${c.share_token}`} target="_blank">{`/c/${c.share_token}`}</a></>}</span></p></>}
      {!pay.length ? <div className="f" style={{ alignItems: "end" }}>
        <label>Forma de pagamento do cronograma<select value={formaCron} onChange={e => setFormaCron(e.target.value)}>{FORMAS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
        <p><button className="s" onClick={parcelas} disabled={gerandoCron}>Gerar cronograma de pagamentos (entrada 50% + 4 parcelas)</button></p>
      </div> : <>
        <div className="stats">
          <div className="stat"><div className="l">Valor do projeto</div><div className="v">{brl(tot)}</div></div>
          <div className="stat"><div className="l">Já entrou</div><div className="v">{brl(rec)}</div></div>
          <div className="stat"><div className="l">Adiantamento (sinal)</div><div className="v">{entrada ? `${brl(entradaPaga)} de ${brl(Number(entrada.valor))}` : "—"}</div></div>
          <div className="stat"><div className="l">Falta receber</div><div className="v">{brl(tot - rec)}</div></div>
          {vencido > 0 && <div className="stat"><div className="l">Vencido</div><div className="v" style={{ color: "var(--bad)" }}>{brl(vencido)}</div></div>}
        </div>
        {pay.map(x => <p key={x.id} className="m">{x.descricao}: {brl(Number(x.valor))} · vence {dataBR(x.vencimento)}{x.pago_em ? ` · pago ${dataBR(x.pago_em)}` : ""} · <b>{x.status === "pago" ? "pago" : x.vencimento < hoje() ? "vencido" : "a receber"}</b>{" "}
          <select value={x.forma ?? ""} onChange={e => setForma(x, e.target.value)} aria-label="Forma de pagamento" style={{ maxWidth: 130, display: "inline-block", verticalAlign: "middle" }}><option value="">forma…</option>{FORMAS.map(k => <option key={k} value={k}>{k}</option>)}</select>{" "}
          {x.status === "pendente" ? <button className="s" onClick={() => pago(x)}>Marcar pago</button> : <button className="s" onClick={() => estornar(x)}>Estornar</button>}</p>)}</>}</>}</div>;
}

export function Compras({ org, p, ev }: { org: string; p: any; ev: Ev }) {
  const toast = useToast();
  const [l, setL] = useState<any[]>([]); const [f, setF] = useState({ item: "", fornecedor: "", qtd: "", custo: "", prazo: "" });
  // Escolha do cliente na proposta aceita: o aviso diz para comprar só os
  // materiais da opção escolhida (a importação já filtra na geração).
  const [escolha, setEscolha] = useState<any>(null);
  const load = async () => setL((await db().from("purchase_orders").select("*").eq("project_id", p.id).order("created_at")).data ?? []);
  useEffect(() => {
    load();
    db().from("quotes").select("data").eq("project_id", p.id).eq("status", "aprovada").order("version", { ascending: false }).limit(1).then(r => { const d = r.data?.[0]?.data; setEscolha(d?.escolha ? { ...d.escolha, opcoes: d.opcoes ?? [] } : null); });
  }, [p.id]);
  const patch = async (id: string, o: any) => { await db().from("purchase_orders").update(o).eq("id", id); load(); };
  // Troca de status da compra: ao marcar "Pedido feito", registra a
  // data do pedido (se ainda não houver) — é ela que alimenta o prazo
  // médio real do fornecedor. Fallback da migration 0017, como nas
  // outras telas (o insert sem a coluna funciona sem a migration).
  const mudarStatusCompra = async (x: any, s: string) => {
    const o: any = { status: s, recebido_em: s === "recebido" ? new Date().toISOString() : null };
    if (s === "pedido" && !x.pedido_em) o.pedido_em = hojeLocal();
    let r = await db().from("purchase_orders").update(o).eq("id", x.id);
    if (r.error && /pedido_em/i.test(r.error.message)) { const { pedido_em: _omit, ...sem } = o; r = await db().from("purchase_orders").update(sem).eq("id", x.id); }
    if (!r.error) load();
    return r;
  };
  async function fromPlan() {
    const cp = (await db().from("cutting_plans").select("data").eq("project_id", p.id).order("created_at", { ascending: false }).limit(1)).data?.[0];
    if (!cp) return toast("Importe a lista de peças primeiro.", "err");
    // A escolha do cliente filtra aqui também: a chave do plano de corte
    // é "material | espessura", e só entram as chapas da família de
    // acabamento da opção escolhida — o aviso acima já diz para comprar
    // só os materiais dessa opção. Sem escolha, entra tudo como antes.
    const grupos = (cp.data as any[]).map(g => ({ ...g, materialName: String(g.key ?? "").split(" | ")[0], type: "chapa" }));
    const { dentro, fora } = filtrarListaCompras(grupos, escolha);
    const rows = dentro.map(g => ({ org_id: org, project_id: p.id, item: `Chapa ${g.key}`, qtd: g.count, unidade: "chapa" }));
    if (!rows.length) return toast("Nada para comprar: todas as chapas são de outra opção.", "err");
    await db().from("purchase_orders").insert(rows); await ev("compras", `Compras geradas do plano de corte: ${rows.length} itens`); load(); toast(`Compras geradas do plano de corte: ${rows.length} itens${fora.length ? ` · fora da opção escolhida: ${fora.map(f => f.item.materialName).join(", ")}` : ""}`);
  }
  async function add() {
    if (!f.item) return;
    // Fornecedor é obrigatório em toda compra — sem ele, o custo não tem
    // origem e a memória de preços por fornecedor não funciona.
    if (!f.fornecedor.trim()) return toast("Informe o fornecedor da compra.", "err");
    const r = await db().from("purchase_orders").insert({ org_id: org, project_id: p.id, item: f.item, fornecedor: f.fornecedor, qtd: n2(f.qtd) || 1, custo: n2(f.custo) || null, prazo: f.prazo || null });
    if (r.error) return toast(r.error.message, "err"); setF({ item: "", fornecedor: "", qtd: "", custo: "", prazo: "" }); load(); toast("Compra adicionada");
  }
  const total = l.reduce((s, x) => s + Number(x.custo ?? 0), 0);
  return <div>
    <p><b>Compras</b> <span className="m">{l.length} itens, {brl(total)}</span></p>
    {escolha && <p className="m">Proposta aceita: <b>{resumoEscolha(escolha, escolha.opcoes)}</b> — compre só os materiais dessa opção.</p>}
    <p><button className="s" onClick={fromPlan}>Gerar chapas do plano de corte</button></p>
    <BaixaEstoque org={org} projectId={p.id} />
    <div className="g"><input placeholder="Item (ex.: corrediça soft 45 cm)" value={f.item} onChange={e => setF({ ...f, item: e.target.value })} /><input placeholder="Fornecedor" value={f.fornecedor} onChange={e => setF({ ...f, fornecedor: e.target.value })} />
      <input placeholder="Qtd" value={f.qtd} onChange={e => setF({ ...f, qtd: e.target.value })} /><input placeholder="Custo total R$" value={f.custo} onChange={e => setF({ ...f, custo: e.target.value })} />
      <input type="date" value={f.prazo} onChange={e => setF({ ...f, prazo: e.target.value })} /><button onClick={add}>Adicionar</button></div>
    {l.map(x => <div key={x.id} className="g" style={{ marginTop: 6, alignItems: "center" }}>
      <span>{x.item} <span className="m">({x.qtd} {x.unidade ?? "un"})</span>{x.prazo && x.prazo < hoje() && x.status !== "recebido" && <b style={{ color: "#b3392b" }}> atrasado</b>}</span>
      <input placeholder="Fornecedor" defaultValue={x.fornecedor ?? ""} onBlur={e => e.target.value !== (x.fornecedor ?? "") && patch(x.id, { fornecedor: e.target.value })} />
      <input placeholder="Custo R$" defaultValue={x.custo ?? ""} onBlur={e => patch(x.id, { custo: n2(e.target.value) || null })} />
      <input type="date" defaultValue={x.prazo ?? ""} onBlur={e => patch(x.id, { prazo: e.target.value || null })} />
      <select value={x.status} onChange={async e => { const s = e.target.value; const r = await mudarStatusCompra(x, s); if (!r.error && s === "recebido") ev("compras", `Recebido: ${x.item}`); }}>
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
