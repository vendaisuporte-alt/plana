"use client";
import { useEffect, useRef, useState } from "react";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { contractText, renderContractTemplate } from "@/lib/contract";
import { FORMAS, n2, brl2, dataBR } from "@/lib/gestao";
import { montarCronograma, agruparPagamentos, deveGerarCronograma, totaisCronograma } from "@/lib/cronograma";
import { valorProjeto } from "@/lib/valor-projeto";
import { filtrarListaCompras, resumoEscolha } from "@/lib/opcoes";
import { hojeLocal } from "@/lib/prazos";
import BaixaEstoque from "./BaixaEstoque";
import { useToast } from "./ui";
type Ev = (k: string, t: string) => any;
// Datas sempre no fuso LOCAL (America/Sao_Paulo): `toISOString()` é UTC
// e mudava o dia do vencimento conforme a hora da geração (achado do
// teste de 6 dez 2026: Parcela 1/4 em 05/01 num lugar e 06/01 no
// outro). Vencimento de parcela é mensal, no mesmo dia — ver
// src/lib/cronograma.ts, a única regra de cronograma do app.

// Contrato e cronograma de pagamentos do projeto: quanto já entrou,
// quanto é adiantamento (sinal), quanto falta e o que está vencido — tudo
// dos pagamentos reais, com a forma de pagamento de cada parcela.
export function Contrato({ org, p, ev }: { org: string; p: any; ev: Ev }) {
  const toast = useToast();
  const [q, setQ] = useState<any>(null); const [c, setC] = useState<any>(null); const [body, setBody] = useState(""); const [pay, setPay] = useState<any[]>([]);
  const [formaCron, setFormaCron] = useState("Pix");
  const [gerandoCron, setGerandoCron] = useState(false);
  const [tpl, setTpl] = useState<any>(null); const [orgD, setOrgD] = useState<any>(null); const [cliD, setCliD] = useState<any>(null);
  // Soma dos aditivos aprovados: entra no valor calculado do projeto.
  const [adit, setAdit] = useState(0);
  // O cronograma passa a ser gerado no aceite (migration 0018, dentro
  // das funções de aceite). Enquanto a migration não for aplicada, a
  // aba gera sozinha na primeira abertura, quando há proposta aceita
  // e ainda não há cronograma — é o mesmo guarda idempotente do botão
  // manual, então nunca gera duas vezes. payLoaded evita gerar sobre
  // o estado inicial vazio, antes de a consulta voltar.
  const [payLoaded, setPayLoaded] = useState(false);
  const autoCronRef = useRef(false);
  const load = async () => {
    const a = (await db().from("quotes").select("id,total,data").eq("project_id", p.id).eq("status", "aprovada").order("version", { ascending: false }).limit(1)).data?.[0] ?? null; setQ(a);
    const b = (await db().from("contracts").select("*").eq("project_id", p.id).order("created_at", { ascending: false }).limit(1)).data?.[0] ?? null; setC(b); setBody(b?.body ?? "");
    setPay((await db().from("payments").select("*").eq("project_id", p.id).order("vencimento")).data ?? []); setPayLoaded(true);
    setTpl((await db().from("contract_templates").select("id,name,body").eq("org_id", org).eq("active", true).order("created_at", { ascending: false }).limit(1)).data?.[0] ?? null);
    setOrgD((await db().from("orgs").select("*").eq("id", org).single()).data ?? null);
    if (p.contact_id) setCliD((await db().from("contacts").select("*").eq("id", p.contact_id).single()).data ?? null);
    setAdit((await db().from("change_orders").select("amount").eq("project_id", p.id).eq("status", "aprovado")).data?.reduce((s: number, x: any) => s + Number(x.amount ?? 0), 0) ?? 0);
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
      // Uma só regra de cronograma (src/lib/cronograma.ts): entrada de
      // 50% hoje (data local), 4 parcelas mensais no mesmo dia, cada
      // linha arredondada para 2 casas e a última absorvendo os
      // centavos, para somar exatamente o total da proposta aceita.
      const linhas = montarCronograma(Number(q.total), hojeLocal(), formaCron);
      if (!linhas.length) { toast("Não dá para gerar o cronograma sem o total da proposta aceita.", "err"); return; }
      const rows = linhas.map(x => ({ ...x, org_id: org, project_id: p.id, contract_id: c?.id ?? null }));
      const r = await db().from("payments").insert(rows); if (r.error) return toast(r.error.message, "err"); await ev("financeiro", "Cronograma de pagamentos gerado"); load(); toast("Cronograma de pagamentos gerado");
    } finally { setGerandoCron(false); }
  }
  // Geração automática na abertura da aba (enquanto a migration 0018
  // não gera o cronograma dentro do aceite): proposta aceita + nenhum
  // pagamento = gera uma vez, com o mesmo guarda de parcelas().
  useEffect(() => {
    if (!payLoaded || !q || !deveGerarCronograma(pay) || autoCronRef.current) return;
    autoCronRef.current = true;
    parcelas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payLoaded, q, pay]);
  async function pago(x: any) { await db().from("payments").update({ status: "pago", pago_em: new Date().toISOString() }).eq("id", x.id); await ev("pagamento", `Pago: ${x.descricao} (${brl(Number(x.valor))})`); load(); toast(`Pago: ${x.descricao} (${brl(Number(x.valor))})`); }
  async function estornar(x: any) { await db().from("payments").update({ status: "pendente", pago_em: null }).eq("id", x.id); await ev("pagamento", `Estornado: ${x.descricao} (${brl(Number(x.valor))})`); load(); toast(`Estornado: ${x.descricao}`); }
  async function setForma(x: any, forma: string) { const r = await db().from("payments").update({ forma: forma || null }).eq("id", x.id); if (r.error) toast(r.error.message, "err"); else load(); }
  // Valor do projeto: total da proposta ACEITA + aditivos aprovados —
  // NUNCA a soma das parcelas. A soma inflava o valor para 3× no
  // projeto com o cronograma triplicado (R$ 80.564 em vez de
  // R$ 26.854,55). As parcelas são agrupadas (cópias idênticas contam
  // uma só vez) e cada linha é arredondada para 2 casas antes de somar
  // (regra do PR #41): entrada + parcelas somam exatamente o total.
  const valor = valorProjeto({ quote: q, aditivosAprovados: adit });
  const grupos = agruparPagamentos(pay);
  const tot = totaisCronograma(grupos, { valorProjeto: valor.valor, hoje: hojeLocal() });
  const rec = tot.recebido, vencido = tot.vencido;
  const entrada = grupos.find(x => /^entrada/i.test(x.descricao ?? ""));
  const entradaPaga = entrada && entrada.status === "pago" ? entrada.valor : 0;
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
          <div className="stat"><div className="l">Valor do projeto · proposta aceita</div><div className="v">{valor.valor != null ? brl2(valor.valor) : "Sem orçamento"}</div></div>
          <div className="stat"><div className="l">Já entrou</div><div className="v">{brl2(rec)}</div></div>
          <div className="stat"><div className="l">Adiantamento (sinal)</div><div className="v">{entrada ? `${brl2(entradaPaga)} de ${brl2(entrada.valor)}` : "—"}</div></div>
          <div className="stat"><div className="l">Falta receber</div><div className="v">{tot.falta != null ? brl2(tot.falta) : "—"}</div></div>
          {vencido > 0 && <div className="stat"><div className="l">Vencido</div><div className="v" style={{ color: "var(--bad)" }}>{brl2(vencido)}</div></div>}
        </div>
        {adit > 0 && <p className="m">Inclui {brl2(adit)} de aditivos aprovados.</p>}
        {tot.copiasAMais > 0 && <p className="m">O cronograma foi gerado mais de uma vez — há {tot.copiasAMais} lançamentos idênticos a mais no banco. Cada parcela aparece uma só vez abaixo e conta uma só vez nos totais; as cópias não foram apagadas.</p>}
        {grupos.map(g => { const rep = { id: g.representanteId, descricao: g.descricao, valor: g.valor }; const isVencido = g.status !== "pago" && g.vencimento < hojeLocal(); return <p key={g.chave} className="m">{g.descricao}{g.copias > 1 ? ` · ${g.copias} lançamentos idênticos` : ""}: {brl2(g.valor)} · vence {dataBR(g.vencimento)}{g.pagoEm ? ` · pago ${dataBR(g.pagoEm)}` : ""} · <b>{g.status === "pago" ? "pago" : isVencido ? "vencido" : "a receber"}</b>{" "}
          <select value={g.forma ?? ""} onChange={e => setForma(rep, e.target.value)} aria-label="Forma de pagamento" style={{ maxWidth: 130, display: "inline-block", verticalAlign: "middle" }}><option value="">forma…</option>{FORMAS.map(k => <option key={k} value={k}>{k}</option>)}</select>{" "}
          {g.status === "pendente" ? <button className="s" onClick={() => pago(rep)}>Marcar pago</button> : <button className="s" onClick={() => estornar(rep)}>Estornar</button>}</p>; })}</>}</>}</div>;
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
      <span>{x.item} <span className="m">({x.qtd} {x.unidade ?? "un"})</span>{x.prazo && x.prazo < hojeLocal() && x.status !== "recebido" && <b style={{ color: "#b3392b" }}> atrasado</b>}</span>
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
    <p><b>Produção</b> <span className="m">{t.length ? `${feitas}/${t.length} etapas, ${horas} h` : ["instalacao", "posvenda"].includes(p.stage) ? "etapas não registradas — o projeto já está em Instalação" : "não iniciada"}</span></p>
    {!t.length ? <p><button onClick={start}>{["instalacao", "posvenda"].includes(p.stage) ? "Registrar etapas de produção" : "Iniciar produção"}</button></p> : t.map(x => <div key={x.id} className="g" style={{ marginTop: 6, alignItems: "center" }}>
      <b>{x.etapa}</b>
      <select value={x.status} onChange={e => set(x, { status: e.target.value })}><option value="pendente">Pendente</option><option value="andamento">Em andamento</option><option value="feito">Feito</option></select>
      <input placeholder="Horas" defaultValue={x.horas ?? 0} onBlur={e => set(x, { horas: n2(e.target.value) })} /></div>)}
    {!!t.length && feitas === t.length && <p className="m">Produção concluída. Mova o projeto para Instalação.</p>}</div>;
}
