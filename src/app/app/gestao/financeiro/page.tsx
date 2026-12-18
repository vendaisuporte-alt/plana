"use client";
import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { Fluxo, hoje, num, round2, dataCaixa, dataBR, atrasado, diasEntre, FORMAS, brl2 } from "@/lib/gestao";
import { hojeLocal, meioDiaISO } from "@/lib/prazos";
import { somarDias } from "@/lib/prazos-fornecedor";
import { rotuloProjeto } from "@/lib/lembretes";
import {
  ocorrenciasNoPeriodo, ocorrenciaParaFluxo, LIMITE_ATRASO_CUSTO_FIXO_DIAS,
  type CustoFixo, type PagamentoCustoFixo,
} from "@/lib/custos-fixos";
import {
  faixaDoPeriodo, emFaixaCaixa, somarValores, mesDaData, resumoPeriodo, aReceber, aPagar, previsaoFaturamento,
  resumoSaude, type PeriodoFiltro,
} from "@/lib/financeiro-inteligente";

export default function Financeiro() {
  const toast = useToast();
  const { org } = useGestaoOrg(); const [l, setL] = useState<Fluxo[] | null>(null);
  const [f, setF] = useState({ descricao: "", kind: "entrada" as "entrada" | "saida", valor: "", vencimento: hoje(), project_id: "", forma: "", categoria: "" });
  const [open, setOpen] = useState(false); const [tab, setTab] = useState<"todos" | "atrasados" | "a_receber" | "a_pagar">("todos"); const [prj, setPrj] = useState<any[]>([]);
  // Custos fixos (migration 0020): null = ainda carregando; fixosErro =
  // a tabela não existe (migration não aplicada) — nesse caso a seção
  // avisa e o resto do Financeiro continua funcionando.
  const [fixos, setFixos] = useState<CustoFixo[] | null>(null);
  const [fixosErro, setFixosErro] = useState(false);
  const [pagosFixos, setPagosFixos] = useState<PagamentoCustoFixo[]>([]);
  const [fixoOpen, setFixoOpen] = useState(false);
  const [fixo, setFixo] = useState({ id: "", nome: "", valor: "", categoria: "", dia: "10", data_inicio: "", ativo: true });
  // Filtro único do Financeiro: vale para o histórico, para o a receber
  // e para o a pagar — não um filtro diferente em cada seção.
  const [periodo, setPeriodo] = useState<PeriodoFiltro>("mes");
  const [perIni, setPerIni] = useState(() => hojeLocal().slice(0, 7) + "-01");
  const [perFim, setPerFim] = useState(() => hojeLocal());
  const load = () => {
    db().from("v_fluxo").select("*").eq("org_id", org!).order("data", { ascending: false }).then(r => setL((r.data ?? []) as Fluxo[]));
    // Custos fixos: se a tabela não existe (migration 0020 ainda não
    // aplicada), a seção avisa em vez de quebrar a tela. Os pagamentos
    // de custos fixos servem para saber qual ocorrência mensal já foi
    // paga — sem a coluna custo_fixo_id, casa-se por nome + vencimento.
    db().from("custos_fixos").select("*").eq("org_id", org!).order("nome").then(r => {
      if (r.error) { setFixosErro(true); setFixos([]); }
      else { setFixosErro(false); setFixos((r.data ?? []) as CustoFixo[]); }
    });
    const carregarPagos = async (comColuna: boolean): Promise<void> => {
      const r = await db().from("fin_entries").select(comColuna ? "id,descricao,vencimento,pago_em,custo_fixo_id,forma" : "id,descricao,vencimento,pago_em,forma").eq("org_id", org!).eq("kind", "saida").not("pago_em", "is", null);
      if (r.error && comColuna && /custo_fixo_id/i.test(r.error.message)) { await carregarPagos(false); return; }
      if (!r.error) setPagosFixos((r.data ?? []) as unknown as PagamentoCustoFixo[]);
    };
    void carregarPagos(true);
  };
  useEffect(() => { if (!org) return; load(); db().from("projects").select("id,title,name").eq("org_id", org).order("created_at", { ascending: false }).then(r => setPrj(r.data ?? [])); }, [org]);
  const hLocal = hojeLocal();
  const faixa = useMemo(() => faixaDoPeriodo(periodo, hLocal, { inicio: perIni, fim: perFim }), [periodo, hLocal, perIni, perFim]);
  // O fluxo do Financeiro é o v_fluxo MAIS as ocorrências de custos
  // fixos ainda não pagas no período relevante (a paga já está no
  // v_fluxo como o lançamento pago — somar as duas contaria duas
  // vezes). A janela cobre o período exibido, o atraso do último ano
  // e os próximos 90 dias (saúde de 30 dias + próximo vencimento).
  const fluxo = useMemo(() => {
    const base = l ?? [];
    const templates = (fixos ?? []).filter(t => t.ativo);
    if (!templates.length) return base;
    const inicio = faixa.inicio < somarDias(hLocal, -LIMITE_ATRASO_CUSTO_FIXO_DIAS) ? faixa.inicio : somarDias(hLocal, -LIMITE_ATRASO_CUSTO_FIXO_DIAS);
    const fim = faixa.fim > somarDias(hLocal, 90) ? faixa.fim : somarDias(hLocal, 90);
    const ocorrencias = ocorrenciasNoPeriodo(templates, inicio, fim, pagosFixos).filter(o => !o.pago);
    return [...base, ...ocorrencias.map(ocorrenciaParaFluxo)];
  }, [l, fixos, pagosFixos, faixa, hLocal]);
  const lista = useMemo(() => fluxo.filter(x =>
    // O livro-razão respeita o período selecionado — a mesma faixa do
    // filtro único (achado do teste de 6 dez 2026: em "Dia" ele
    // listava as 20 linhas, incluindo parcelas de abril/2027). A data
    // usada é a de caixa (pago_em quando pago, vencimento quando a
    // vencer); as abas continuam valendo dentro do período.
    emFaixaCaixa(x, faixa) && (tab === "todos" ? true : tab === "atrasados" ? !x.pago_em && atrasado(x) : tab === "a_receber" ? x.kind === "entrada" && !x.pago_em : x.kind === "saida" && !x.pago_em)), [l, tab, faixa]);
  const saude = useMemo(() => resumoSaude(fluxo, hLocal), [fluxo, hLocal]);
  const hist = useMemo(() => resumoPeriodo(fluxo, faixa), [fluxo, faixa]);
  const prev30 = useMemo(() => previsaoFaturamento(fluxo, hLocal, 30), [fluxo, hLocal]);
  const prev90 = useMemo(() => previsaoFaturamento(fluxo, hLocal, 90), [fluxo, hLocal]);
  const rec = useMemo(() => aReceber(fluxo, faixa, hLocal), [fluxo, faixa, hLocal]);
  const pag = useMemo(() => aPagar(fluxo, faixa, hLocal), [fluxo, faixa, hLocal]);
  const saldoCaixa = useMemo(() => somarValores(fluxo.filter(x => x.pago_em).map(x => x.kind === "entrada" ? num(x.valor) : -num(x.valor))), [fluxo]);
  const nomeProjeto = (id: string | null) => { const p = prj.find(x => x.id === id); return p ? rotuloProjeto(p) : "Avulso"; };
  const nomeOrigem = (x: { origem: Fluxo["origem"]; project_id: string | null }) =>
    x.origem === "custo-fixo" ? "Custo fixo" : nomeProjeto(x.project_id);
  async function save() {
    const r = await db().from("fin_entries").insert({ org_id: org, descricao: f.descricao, kind: f.kind, valor: num(f.valor), vencimento: f.vencimento || null, project_id: f.project_id || null, pago_em: null, forma: f.forma || null, categoria: f.categoria.trim() || null });
    if (r.error) return toast(r.error.message, "err");
    setF({ descricao: "", kind: "entrada", valor: "", vencimento: hoje(), project_id: "", forma: "", categoria: "" }); setOpen(false); load(); toast("Lançamento salvo");
  }
  // Data do pagamento em America/Sao_Paulo, nunca UTC (mesmo bug da
  // nota no teste do PR #47: toISOString() às 22h19 -03 virava 07/12).
  const pago = async (x: Fluxo) => { if (x.origem !== "lancamento") return toast("Lançamentos de projetos são marcados como pagos na página do projeto.", "err");
    const r = await db().from("fin_entries").update({ pago_em: meioDiaISO(hLocal) }).eq("id", x.id); if (r.error) toast(r.error.message, "err"); else { load(); toast("Baixado como pago"); } };
  // Pagar uma ocorrência de custo fixo: grava a fin_entries que quita
  // a ocorrência (vencimento = data da ocorrência, custo_fixo_id
  // quando a migration 0020 foi aplicada). O estorno é o mesmo dos
  // outros lançamentos (pago_em = null na fin_entries).
  const pagarCustoFixo = async (x: Fluxo) => {
    if (x.origem !== "custo-fixo" || !x.vencimento) return;
    const base: any = { org_id: org, descricao: x.descricao, kind: "saida", valor: num(x.valor), vencimento: x.vencimento, pago_em: meioDiaISO(hLocal), forma: null, categoria: x.categoria || "Custo fixo", custo_fixo_id: x.custo_fixo_id ?? null };
    let r = await db().from("fin_entries").insert(base);
    if (r.error && /custo_fixo_id/i.test(r.error.message)) {
      const { custo_fixo_id: _omit, ...semColuna } = base;
      r = await db().from("fin_entries").insert(semColuna);
    }
    if (r.error) toast(r.error.message, "err"); else { load(); toast(`Custo fixo pago: ${x.descricao} (${brl2(num(x.valor))})`); }
  };
  async function saveFixo() {
    if (!fixo.nome.trim() || !num(fixo.valor)) return toast("Informe o nome e o valor do custo fixo.", "err");
    const dia = Math.max(1, Math.min(31, Math.floor(Number(fixo.dia)) || 1));
    const dados: any = { org_id: org, nome: fixo.nome.trim(), valor: num(fixo.valor), categoria: fixo.categoria.trim() || null, dia_vencimento: dia, data_inicio: fixo.data_inicio || hLocal, ativo: fixo.ativo };
    const r = fixo.id
      ? await db().from("custos_fixos").update(dados).eq("id", fixo.id)
      : await db().from("custos_fixos").insert(dados);
    if (r.error) return toast(r.error.message, "err");
    setFixo({ id: "", nome: "", valor: "", categoria: "", dia: "10", data_inicio: "", ativo: true }); setFixoOpen(false); load();
    toast(fixo.id ? "Custo fixo atualizado" : "Custo fixo cadastrado — ele aparece todo mês no A pagar");
  }
  const alternarFixo = async (c: CustoFixo) => {
    const r = await db().from("custos_fixos").update({ ativo: !c.ativo }).eq("id", c.id);
    if (r.error) toast(r.error.message, "err"); else { load(); toast(c.ativo ? `Custo fixo desativado: ${c.nome}` : `Custo fixo ativado: ${c.nome}`); }
  };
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
      {pag.atraso.qtd === 0 && pag.noPrazo.qtd === 0 && pag.semVencimento.qtd === 0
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
              <span className="m">{nomeOrigem(x)} · venceu em {dataBR(x.vencimento)}</span>
              <span style={{ color: "#a83a2e", fontWeight: 600 }}>− {brl2(x.valor * x.repeticoes)}</span>
              <span><span className="tag r">em atraso</span></span>
            </div>)}</div>
          </>}
          {pag.noPrazo.qtd > 0 && <>
            <p>No prazo: <b>{brl2(pag.noPrazo.total)}</b> · {pag.noPrazo.qtd === 1 ? "1 conta" : `${pag.noPrazo.qtd} contas`}</p>
            <div className="cards">{pag.noPrazo.itens.map(x => <div key={x.id + x.vencimento} className="card">
              <b>{x.descricao}{x.repeticoes > 1 ? ` · ${x.repeticoes} lançamentos idênticos` : ""}</b>
              <span className="m">{nomeOrigem(x)} · vence em {dataBR(x.vencimento)}</span>
              <span style={{ color: "#a83a2e", fontWeight: 600 }}>− {brl2(x.valor * x.repeticoes)}</span>
              <span><span className="tag y">a vencer</span></span>
            </div>)}</div>
          </>}
          {pag.semVencimento.qtd > 0 && <>
            <p>Sem vencimento: <b>{brl2(pag.semVencimento.total)}</b> · {pag.semVencimento.qtd === 1 ? "1 conta" : `${pag.semVencimento.qtd} contas`}</p>
            <p className="m">Sem data de vencimento — não entram no atraso nem no prazo do período. Compras vindas de NF sem vencimento ganham a data em Compras.</p>
            <div className="cards">{pag.semVencimento.itens.map(x => <div key={x.id} className="card">
              <b>{x.descricao}{x.repeticoes > 1 ? ` · ${x.repeticoes} lançamentos idênticos` : ""}</b>
              <span className="m">{nomeOrigem(x)} · sem vencimento</span>
              <span style={{ color: "#a83a2e", fontWeight: 600 }}>− {brl2(x.valor * x.repeticoes)}</span>
              <span><span className="tag y">sem vencimento</span>{x.origem === "compra" && <> <a className="lnk" href="/app/gestao/compras">definir em Compras →</a></>}</span>
            </div>)}</div>
          </>}
        </>}
    </>}
    <div className="sec">Custos fixos · todo mês</div>
    <p className="m">Energia, internet, aluguel e outros custos mensais — não são compras, não entram no estoque nem no custo de projetos. Cada um aparece todo mês no A pagar, no dia de vencimento.</p>
    {fixosErro
      ? <p className="m">Custos fixos precisam da migration supabase/0020_custos_fixos.sql aplicada no Supabase — sem ela, esta seção fica indisponível e o resto do Financeiro continua igual.</p>
      : !fixos
        ? <Skeleton lines={2} />
        : <>
          {!fixos.length && <p className="m">Nenhum custo fixo cadastrado.</p>}
          <div className="cards">{fixos.map(c => <div key={c.id} className="card">
            <b>{c.nome}</b>
            <span className="m">{c.categoria ?? "Custo fixo"} · dia {c.dia_vencimento} · desde {dataBR(c.data_inicio)}</span>
            <span style={{ fontWeight: 600 }}>{brl2(num(c.valor))}/mês</span>
            <span><span className={`tag ${c.ativo ? "g" : "y"}`}>{c.ativo ? "ativo" : "inativo"}</span>{" "}
              <button className="s" onClick={() => { setFixo({ id: c.id, nome: c.nome, valor: String(c.valor), categoria: c.categoria ?? "", dia: String(c.dia_vencimento), data_inicio: c.data_inicio, ativo: c.ativo }); setFixoOpen(true); }}>Editar</button>{" "}
              <button className="s" onClick={() => alternarFixo(c)}>{c.ativo ? "Desativar" : "Ativar"}</button></span>
          </div>)}</div>
          <button className="s" onClick={() => { setFixo({ id: "", nome: "", valor: "", categoria: "", dia: "10", data_inicio: hLocal, ativo: true }); setFixoOpen(true); }}>+ Novo custo fixo</button>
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
      <span className="m">{x.kind === "entrada" ? "Entrada" : "Saída"} · {x.pago_em || x.vencimento ? dataBR(dataCaixa(x)) : "sem vencimento"}{x.forma ? ` · ${x.forma}` : ""} · {x.origem === "lancamento" ? "Avulso" : x.origem === "recebimento" ? "Parcela de contrato" : x.origem === "custo-fixo" ? "Custo fixo" : "Compra"}</span>
      <span style={{ color: x.kind === "entrada" ? "#33604a" : "#a83a2e", fontWeight: 600 }}>{x.kind === "entrada" ? "+" : "−"} {brl2(round2(num(x.valor)))}</span>
      <span>{x.pago_em ? <span className="tag g">pago {dataBR(x.pago_em.slice(0, 10))}</span> : atrasado(x) ? <span className="tag r">{diasEntre(dataCaixa(x) ?? hLocal, hoje())} dias</span> : !x.vencimento ? <span className="tag y">sem vencimento</span> : <span className="tag y">a vencer</span>}</span>
      {!x.pago_em && x.origem === "lancamento" && <button className="s" onClick={() => pago(x)}>Marcar pago</button>}
      {!x.pago_em && x.origem === "custo-fixo" && <button className="s" onClick={() => pagarCustoFixo(x)}>Marcar pago</button>}
      {x.origem === "lancamento" && <button className="s" onClick={() => exclui(x)}>Excluir</button>}
    </div>)}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Novo lançamento" subtitle="Lançamento avulso — os dos projetos nascem sozinhos, do contrato."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save} disabled={!f.descricao.trim() || !num(f.valor)}>Salvar</button></>}>
      <label>Descrição<input value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} placeholder="Ex.: Aluguel do galpão" /></label>
      <label>Tipo<select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as "entrada" | "saida" })}><option value="entrada">Entrada</option><option value="saida">Saída</option></select></label>
      <label>Categoria<input value={f.categoria} onChange={e => setF({ ...f, categoria: e.target.value })} placeholder="Ex.: Material de escritório, Aluguel" /></label>
      <label>Valor (R$)<input value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} inputMode="decimal" /></label>
      <label>Vencimento<input type="date" value={f.vencimento} onChange={e => setF({ ...f, vencimento: e.target.value })} /></label>
      <label>Forma de pagamento<select value={f.forma} onChange={e => setF({ ...f, forma: e.target.value })}><option value="">—</option>{FORMAS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
      <label>Projeto (opcional)<select value={f.project_id} onChange={e => setF({ ...f, project_id: e.target.value })}><option value="">—</option>{prj.map(p => <option key={p.id} value={p.id}>{p.name ?? p.title}</option>)}</select></label>
    </Drawer>
    <Drawer open={fixoOpen} onClose={() => setFixoOpen(false)} title={fixo.id ? "Editar custo fixo" : "Novo custo fixo"} subtitle="Custo mensal da empresa — aparece todo mês no A pagar, no dia de vencimento. Não é compra: não entra no estoque nem no custo de projetos."
      footer={<><button className="s" onClick={() => setFixoOpen(false)}>Cancelar</button><button onClick={saveFixo} disabled={!fixo.nome.trim() || !num(fixo.valor)}>Salvar</button></>}>
      <label>Nome<input value={fixo.nome} onChange={e => setFixo({ ...fixo, nome: e.target.value })} placeholder="Ex.: Energia elétrica" /></label>
      <label>Valor por mês (R$)<input value={fixo.valor} onChange={e => setFixo({ ...fixo, valor: e.target.value })} inputMode="decimal" /></label>
      <label>Categoria<input value={fixo.categoria} onChange={e => setFixo({ ...fixo, categoria: e.target.value })} placeholder="Ex.: Energia elétrica, Internet, Aluguel" /></label>
      <label>Dia do vencimento no mês<input type="number" min={1} max={31} value={fixo.dia} onChange={e => setFixo({ ...fixo, dia: e.target.value })} /></label>
      <label>A partir de<input type="date" value={fixo.data_inicio} onChange={e => setFixo({ ...fixo, data_inicio: e.target.value })} /></label>
      {fixo.id && <label className="m" style={{ display: "flex", flexDirection: "row", gap: 8, alignItems: "center" }}>
        <input type="checkbox" checked={fixo.ativo} onChange={e => setFixo({ ...fixo, ativo: e.target.checked })} /> Ativo (desativado não gera mais ocorrências)
      </label>}
    </Drawer>
  </div>;
}
