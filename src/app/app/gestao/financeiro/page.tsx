"use client";
import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { Fluxo, hoje, num, round2, dataCaixa, dataBR, atrasado, diasEntre, FORMAS, brl2 } from "@/lib/gestao";
import { hojeLocal } from "@/lib/prazos";
import { rotuloProjeto } from "@/lib/lembretes";
import {
  faixaDoPeriodo, emFaixaCaixa, somarValores, mesDaData, resumoPeriodo, aReceber, aPagar, previsaoFaturamento,
  resumoSaude, type PeriodoFiltro,
} from "@/lib/financeiro-inteligente";

export default function Financeiro() {
  const toast = useToast();
  const { org } = useGestaoOrg(); const [l, setL] = useState<Fluxo[] | null>(null);
  const [f, setF] = useState({ descricao: "", kind: "entrada" as "entrada" | "saida", valor: "", vencimento: hoje(), project_id: "", forma: "" });
  const [open, setOpen] = useState(false); const [tab, setTab] = useState<"todos" | "atrasados" | "a_receber" | "a_pagar">("todos"); const [prj, setPrj] = useState<any[]>([]);
  // Filtro único do Financeiro: vale para o histórico, para o a receber
  // e para o a pagar — não um filtro diferente em cada seção.
  const [periodo, setPeriodo] = useState<PeriodoFiltro>("mes");
  const [perIni, setPerIni] = useState(() => hojeLocal().slice(0, 7) + "-01");
  const [perFim, setPerFim] = useState(() => hojeLocal());
  const load = () => db().from("v_fluxo").select("*").eq("org_id", org!).order("data", { ascending: false }).then(r => setL((r.data ?? []) as Fluxo[]));
  useEffect(() => { if (!org) return; load(); db().from("projects").select("id,title,name").eq("org_id", org).order("created_at", { ascending: false }).then(r => setPrj(r.data ?? [])); }, [org]);
  const hLocal = hojeLocal();
  const faixa = useMemo(() => faixaDoPeriodo(periodo, hLocal, { inicio: perIni, fim: perFim }), [periodo, hLocal, perIni, perFim]);
  const lista = useMemo(() => (l ?? []).filter(x =>
    // O livro-razão respeita o período selecionado — a mesma faixa do
    // filtro único (achado do teste de 6 dez 2026: em "Dia" ele
    // listava as 20 linhas, incluindo parcelas de abril/2027). A data
    // usada é a de caixa (pago_em quando pago, vencimento quando a
    // vencer); as abas continuam valendo dentro do período.
    emFaixaCaixa(x, faixa) && (tab === "todos" ? true : tab === "atrasados" ? !x.pago_em && atrasado(x) : tab === "a_receber" ? x.kind === "entrada" && !x.pago_em : x.kind === "saida" && !x.pago_em)), [l, tab, faixa]);
  const fluxo = l ?? [];
  const saude = useMemo(() => resumoSaude(fluxo, hLocal), [l, hLocal]);
  const hist = useMemo(() => resumoPeriodo(fluxo, faixa), [l, faixa]);
  const prev30 = useMemo(() => previsaoFaturamento(fluxo, hLocal, 30), [l, hLocal]);
  const prev90 = useMemo(() => previsaoFaturamento(fluxo, hLocal, 90), [l, hLocal]);
  const rec = useMemo(() => aReceber(fluxo, faixa, hLocal), [l, faixa, hLocal]);
  const pag = useMemo(() => aPagar(fluxo, faixa, hLocal), [l, faixa, hLocal]);
  const saldoCaixa = useMemo(() => somarValores(fluxo.filter(x => x.pago_em).map(x => x.kind === "entrada" ? num(x.valor) : -num(x.valor))), [l]);
  const nomeProjeto = (id: string | null) => { const p = prj.find(x => x.id === id); return p ? rotuloProjeto(p) : "Avulso"; };
  async function save() {
    const r = await db().from("fin_entries").insert({ org_id: org, descricao: f.descricao, kind: f.kind, valor: num(f.valor), vencimento: f.vencimento || null, project_id: f.project_id || null, pago_em: null, forma: f.forma || null });
    if (r.error) return toast(r.error.message, "err");
    setF({ descricao: "", kind: "entrada", valor: "", vencimento: hoje(), project_id: "", forma: "" }); setOpen(false); load(); toast("Lançamento salvo");
  }
  const pago = async (x: Fluxo) => { if (x.origem !== "lancamento") return toast("Lançamentos de projetos são marcados como pagos na página do projeto.", "err");
    const r = await db().from("fin_entries").update({ pago_em: new Date().toISOString() }).eq("id", x.id); if (r.error) toast(r.error.message, "err"); else { load(); toast("Baixado como pago"); } };
  const exclui = async (x: Fluxo) => { if (x.origem !== "lancamento") return toast("Lançamentos de projetos só podem ser alterados na página do projeto.", "err");
    const r = await db().from("fin_entries").delete().eq("id", x.id); if (r.error) toast(r.error.message, "err"); else { load(); toast("Lançamento excluído"); } };
  return <div>
    <div className="ph"><div><h1>Financeiro</h1><p>Receitas e despesas da empresa.</p></div>
      <button onClick={() => setOpen(true)}>+ Novo lançamento</button></div>
    {!l ? <Skeleton lines={4} /> : <>
      <div className="sec">Saúde do negócio</div>
      <div className="stats">
        <div className="stat"><div className="l">A receber · 30 dias</div><div className="v">{brl2(saude.aReceber30)}</div></div>
        <div className="stat"><div className="l">A pagar · 30 dias</div><div className="v">{brl2(saude.aPagar30)}</div></div>
        <div className="stat"><div className="l">Vencido</div><div className="v">{brl2(saude.vencido)}</div></div>
        <div className="stat"><div className="l">Saldo previsto · 30 dias</div><div className="v" style={saude.saldoPrevisto < 0 ? { color: "#a83a2e" } : undefined}>{brl2(saude.saldoPrevisto)}</div></div>
      </div>
      <div className="filtros" role="group" aria-label="Período">
        {(["dia", "semana", "mes", "periodo"] as const).map(k => <button key={k} className={periodo === k ? "on" : ""} onClick={() => setPeriodo(k)}>{k === "dia" ? "Dia" : k === "semana" ? "Semana" : k === "mes" ? "Mês" : "Período"}</button>)}
      </div>
      {periodo === "periodo" && <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "4px 0 10px" }}>
        <label className="filtro" style={{ margin: 0 }}>De<input type="date" value={perIni} onChange={e => setPerIni(e.target.value)} /></label>
        <label className="filtro" style={{ margin: 0 }}>Até<input type="date" value={perFim} onChange={e => setPerFim(e.target.value)} /></label>
      </div>}
      <p className="m">Período: {dataBR(faixa.inicio)} a {dataBR(faixa.fim)}</p>
      <div className="sec">Histórico do período · só o realizado</div>
      <div className="stats">
        <div className="stat"><div className="l">Recebido</div><div className="v">{brl2(hist.recebido)}</div></div>
        <div className="stat"><div className="l">Pago</div><div className="v">{brl2(hist.pago)}</div></div>
        <div className="stat"><div className="l">Saldo do período</div><div className="v">{brl2(hist.saldo)}</div></div>
      </div>
      {hist.nRecebido === 0 && hist.nPago === 0
        ? <p className="m">Nada recebido nem pago neste período.</p>
        : <p className="m">Saldo em caixa (acumulado): {brl2(saldoCaixa)}</p>}
      <div className="sec">Previsão de faturamento · previsão, não é dinheiro em caixa</div>
      {prev30.qtd === 0
        ? <p className="m">Sem previsão registrada para os próximos 30 dias.</p>
        : <p>Próximos 30 dias: <b>{brl2(prev30.total)}</b> · {prev30.qtd === 1 ? "1 parcela" : `${prev30.qtd} parcelas`}{prev30.proximoVencimento ? ` · a primeira vence em ${dataBR(prev30.proximoVencimento)}` : ""}</p>}
      {prev90.qtd === 0
        ? <p className="m">Sem previsão registrada para os próximos 90 dias.</p>
        : <p>Próximos 90 dias: <b>{brl2(prev90.total)}</b> · {prev90.qtd === 1 ? "1 parcela" : `${prev90.qtd} parcelas`}</p>}
      <div className="sec">A receber · {dataBR(faixa.inicio)} a {dataBR(faixa.fim)}</div>
      {rec.itens.length === 0
        ? <p className="m">Nada a receber neste período.</p>
        : <><p>Total a receber no período: <b>{brl2(rec.total)}</b>{rec.proximo ? ` · próximo: ${rec.proximo.descricao} em ${dataBR(rec.proximo.vencimento)}` : ""}</p>
          <div className="cards">{rec.itens.map(x => <div key={x.id + x.vencimento} className="card">
            <b>{x.descricao}{x.repeticoes > 1 ? ` · ${x.repeticoes} lançamentos idênticos` : ""}</b>
            <span className="m">{nomeProjeto(x.project_id)} · vence em {dataBR(x.vencimento)}</span>
            <span style={{ color: "#33604a", fontWeight: 600 }}>+ {brl2(x.valor * x.repeticoes)}</span>
            <span>{x.vencimento < hLocal ? <span className="tag r">vencido</span> : <span className="tag y">a vencer</span>}</span>
          </div>)}</div></>}
      <div className="sec">A pagar · no prazo e em atraso</div>
      {pag.atraso.qtd === 0 && pag.noPrazo.qtd === 0
        ? <>
          <p>Em atraso: <b>{brl2(0)}</b> · 0 contas</p>
          <p>No prazo neste período: <b>{brl2(0)}</b> · 0 contas</p>
          {pag.proximo
            ? <p>Próximo vencimento: <b>{dataBR(pag.proximo.vencimento)}</b> — <b>{brl2(pag.proximo.total)}</b> · {pag.proximo.qtd === 1 ? "1 conta" : `${pag.proximo.qtd} contas`} <button className="s" onClick={() => { const m = mesDaData(pag.proximo!.vencimento); setPerIni(m.inicio); setPerFim(m.fim); setPeriodo("periodo"); }}>Ver em {pag.proximo.vencimento.slice(5, 7)}/{pag.proximo.vencimento.slice(0, 4)}</button></p>
            : <p className="m">Nada a pagar.</p>}
        </>
        : <>
          {pag.atraso.qtd > 0 && <>
            <p>Em atraso: <b>{brl2(pag.atraso.total)}</b> · {pag.atraso.qtd === 1 ? "1 conta" : `${pag.atraso.qtd} contas`} · maior atraso: {pag.atraso.maiorAtraso === 1 ? "1 dia" : `${pag.atraso.maiorAtraso} dias`}</p>
            <div className="cards">{pag.atraso.itens.map(x => <div key={x.id + x.vencimento} className="card">
              <b>{x.descricao}{x.repeticoes > 1 ? ` · ${x.repeticoes} lançamentos idênticos` : ""}</b>
              <span className="m">{nomeProjeto(x.project_id)} · venceu em {dataBR(x.vencimento)}</span>
              <span style={{ color: "#a83a2e", fontWeight: 600 }}>− {brl2(x.valor * x.repeticoes)}</span>
              <span><span className="tag r">em atraso</span></span>
            </div>)}</div>
          </>}
          {pag.noPrazo.qtd > 0 && <>
            <p>No prazo: <b>{brl2(pag.noPrazo.total)}</b> · {pag.noPrazo.qtd === 1 ? "1 conta" : `${pag.noPrazo.qtd} contas`}</p>
            <div className="cards">{pag.noPrazo.itens.map(x => <div key={x.id + x.vencimento} className="card">
              <b>{x.descricao}{x.repeticoes > 1 ? ` · ${x.repeticoes} lançamentos idênticos` : ""}</b>
              <span className="m">{nomeProjeto(x.project_id)} · vence em {dataBR(x.vencimento)}</span>
              <span style={{ color: "#a83a2e", fontWeight: 600 }}>− {brl2(x.valor * x.repeticoes)}</span>
              <span><span className="tag y">a vencer</span></span>
            </div>)}</div>
          </>}
        </>}
    </>}
    <div className="sec">Lançamentos</div>
    <p className="m">Do período selecionado ({dataBR(faixa.inicio)} a {dataBR(faixa.fim)}) · parcelas de contrato, lançamentos avulsos e compras.</p>
    <label className="filtro">Mostrar
      <select value={tab} onChange={e => setTab(e.target.value as typeof tab)} aria-label="Filtrar lançamentos">
        {([["todos", "Todos"], ["atrasados", "Atrasados"], ["a_receber", "A receber"], ["a_pagar", "A pagar"]] as const).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
    {!l && <Skeleton lines={4} />}
    {l && !lista.length && <p className="m">Nada por aqui.</p>}
    <div className="cards">{lista.map(x => <div key={x.origem + x.id} className="card">
      <b>{x.descricao}</b>
      <span className="m">{x.kind === "entrada" ? "Entrada" : "Saída"} · {dataBR(dataCaixa(x))}{x.forma ? ` · ${x.forma}` : ""} · {x.origem === "lancamento" ? "Avulso" : x.origem === "recebimento" ? "Parcela de contrato" : "Compra"}</span>
      <span style={{ color: x.kind === "entrada" ? "#33604a" : "#a83a2e", fontWeight: 600 }}>{x.kind === "entrada" ? "+" : "−"} {brl2(round2(num(x.valor)))}</span>
      <span>{x.pago_em ? <span className="tag g">pago {dataBR(x.pago_em.slice(0, 10))}</span> : atrasado(x) ? <span className="tag r">{diasEntre(dataCaixa(x), hoje())} dias</span> : <span className="tag y">a vencer</span>}</span>
      {!x.pago_em && x.origem === "lancamento" && <button className="s" onClick={() => pago(x)}>Marcar pago</button>}
      {x.origem === "lancamento" && <button className="s" onClick={() => exclui(x)}>Excluir</button>}
    </div>)}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Novo lançamento" subtitle="Lançamento avulso — os dos projetos nascem sozinhos, do contrato."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save} disabled={!f.descricao.trim() || !num(f.valor)}>Salvar</button></>}>
      <label>Descrição<input value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} placeholder="Ex.: Aluguel do galpão" /></label>
      <label>Tipo<select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as "entrada" | "saida" })}><option value="entrada">Entrada</option><option value="saida">Saída</option></select></label>
      <label>Valor (R$)<input value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} inputMode="decimal" /></label>
      <label>Vencimento<input type="date" value={f.vencimento} onChange={e => setF({ ...f, vencimento: e.target.value })} /></label>
      <label>Forma de pagamento<select value={f.forma} onChange={e => setF({ ...f, forma: e.target.value })}><option value="">—</option>{FORMAS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
      <label>Projeto (opcional)<select value={f.project_id} onChange={e => setF({ ...f, project_id: e.target.value })}><option value="">—</option>{prj.map(p => <option key={p.id} value={p.id}>{p.name ?? p.title}</option>)}</select></label>
    </Drawer>
  </div>;
}
