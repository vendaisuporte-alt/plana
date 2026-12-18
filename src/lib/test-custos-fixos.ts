// Teste das regras puras de custos fixos (src/lib/custos-fixos.ts) —
// roda em Node puro.
// Compilar: npx tsc src/lib/gestao.ts src/lib/prazos.ts src/lib/pricing.ts src/lib/prazos-fornecedor.ts src/lib/lembretes.ts src/lib/financeiro-inteligente.ts src/lib/custos-fixos.ts src/lib/test-custos-fixos.ts --outDir /tmp/custos-fixos-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/custos-fixos-teste/test-custos-fixos.js
import {
  diaNoMes, ocorrenciasNoPeriodo, ocorrenciasVencidas, pagamentoDaOcorrencia,
  ocorrenciaParaFluxo, LIMITE_ATRASO_CUSTO_FIXO_DIAS,
  type CustoFixo, type PagamentoCustoFixo,
} from "./custos-fixos";
import { aPagar, resumoSaude } from "./financeiro-inteligente";
import { type Fluxo } from "./gestao";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// "Hoje" fixo nos testes: 06/12/2026 (domingo).
const HOJE = "2026-12-06";

const fixo = (over: Partial<CustoFixo> & { id: string }): CustoFixo => ({
  nome: "Energia elétrica", valor: 350, categoria: "Energia elétrica",
  dia_vencimento: 10, data_inicio: "2026-11-01", ativo: true, ...over,
});
const pgto = (over: Partial<PagamentoCustoFixo> & { id: string }): PagamentoCustoFixo => ({
  descricao: "Energia elétrica", vencimento: "2026-12-10", pago_em: "2026-12-05T12:00:00Z", ...over,
});

// 1 · diaNoMes: o dia é limitado ao último dia do mês, nunca some.
{
  check("dia 31 em jan", diaNoMes("2027-01", 31) === "2027-01-31", diaNoMes("2027-01", 31));
  check("dia 31 em fev 2027 vira 28", diaNoMes("2027-02", 31) === "2027-02-28", diaNoMes("2027-02", 31));
  check("dia 31 em fev 2028 (bissexto) vira 29", diaNoMes("2028-02", 31) === "2028-02-29", diaNoMes("2028-02", 31));
  check("dia 10 normal", diaNoMes("2026-12", 10) === "2026-12-10");
  check("dia 0 vira 1", diaNoMes("2026-12", 0) === "2026-12-01");
  check("dia 32 vira 31", diaNoMes("2026-12", 32) === "2026-12-31");
}

// 2 · ocorrenciasNoPeriodo: uma por mês, a partir da data de início.
{
  const oc = ocorrenciasNoPeriodo([fixo({ id: "e1" })], "2026-12-01", "2027-01-31", []);
  check("dez + jan = 2 ocorrências", oc.length === 2, oc.map(o => o.vencimento));
  check("vencimentos nos dias 10", oc[0].vencimento === "2026-12-10" && oc[1].vencimento === "2027-01-10", oc);
  check("valores certos", oc[0].valor === 350 && oc[1].valor === 350, oc);
  check("não pagas", oc.every(o => o.pago === null));
  check("id estável", oc[0].id === "e1|2026-12-10", oc[0].id);
  const inativo = ocorrenciasNoPeriodo([fixo({ id: "e2", ativo: false })], "2026-12-01", "2027-01-31", []);
  check("inativo não gera ocorrência", inativo.length === 0, inativo);
  const semValor = ocorrenciasNoPeriodo([fixo({ id: "e3", valor: 0 })], "2026-12-01", "2027-01-31", []);
  check("valor zero não gera ocorrência", semValor.length === 0, semValor);
  // Data de início dia 20 com vencimento dia 10: a primeira ocorrência
  // é no mês seguinte — nunca antes do início.
  const tarde = ocorrenciasNoPeriodo([fixo({ id: "e4", data_inicio: "2026-12-20" })], "2026-12-01", "2027-01-31", []);
  check("início dia 20 + vencimento dia 10 -> só jan", tarde.length === 1 && tarde[0].vencimento === "2027-01-10", tarde.map(o => o.vencimento));
  // Fora da janela não entra.
  const fora = ocorrenciasNoPeriodo([fixo({ id: "e5" })], "2027-03-01", "2027-03-31", []);
  check("só o mês da janela", fora.length === 1 && fora[0].vencimento === "2027-03-10", fora);
}

// 3 · pagamentoDaOcorrencia: casa por id, ou por nome + vencimento.
{
  const pagos: PagamentoCustoFixo[] = [
    pgto({ id: "p1", custo_fixo_id: "e1", vencimento: "2026-11-10" }),
    pgto({ id: "p2", descricao: "Internet", vencimento: "2026-12-15", pago_em: "2026-12-14T12:00:00Z" }),
    pgto({ id: "p3", custo_fixo_id: "e1", vencimento: "2026-12-10", pago_em: null }),
  ];
  check("casa por custo_fixo_id", pagamentoDaOcorrencia(pagos, "e1", "Energia elétrica", "2026-11-10")?.id === "p1");
  check("casa por nome + vencimento sem id", pagamentoDaOcorrencia(pagos, "i9", "Internet", "2026-12-15")?.id === "p2");
  check("sem pago_em não quita", pagamentoDaOcorrencia(pagos, "e1", "Energia elétrica", "2026-12-10") === null);
  check("vencimento diferente não casa", pagamentoDaOcorrencia(pagos, "e1", "Energia elétrica", "2026-10-10") === null);
  check("nome diferente não casa", pagamentoDaOcorrencia(pagos, "i9", "Aluguel", "2026-12-15") === null);
  // A ocorrência paga vem marcada — a tela a exclui do a pagar (o
  // lançamento pago já está no v_fluxo).
  const oc = ocorrenciasNoPeriodo([fixo({ id: "e1" })], "2026-11-01", "2026-12-31", pagos);
  check("nov paga, dez não", oc.length === 2 && oc[0].pago?.finEntryId === "p1" && oc[1].pago === null, oc);
}

// 4 · ocorrenciasVencidas: só vencidas e não pagas, com limite de 1 ano.
{
  // Template desde 01/11, dia 10, hoje 06/12: só 10/11 venceu (10/12
  // ainda não chegou).
  const oc = ocorrenciasVencidas([fixo({ id: "e1" })], [], HOJE);
  check("só 10/11 vencida", oc.length === 1 && oc[0].vencimento === "2026-11-10", oc.map(o => o.vencimento));
  const comPago = ocorrenciasVencidas([fixo({ id: "e1" })], [pgto({ id: "p1", custo_fixo_id: "e1", vencimento: "2026-11-10" })], HOJE);
  check("a paga some das vencidas", comPago.length === 0, comPago.map(o => o.vencimento));
  // Custo parado há 2 anos: só os últimos 365 dias contam (06/12/2025
  // a 05/12/2026 = dez/2025 + jan..nov/2026 = 12 ocorrências).
  const antigo = ocorrenciasVencidas([fixo({ id: "e9", data_inicio: "2024-01-01" })], [], HOJE);
  check("limite de 1 ano para trás", antigo.length === 12, antigo.length);
  check("a mais antiga é de dez/2025", antigo[0].vencimento === "2025-12-10", antigo.map(o => o.vencimento));
}

// 5 · ocorrenciaParaFluxo: vira linha do fluxo do Financeiro.
{
  const oc = ocorrenciasNoPeriodo([fixo({ id: "e1" })], "2026-12-01", "2026-12-31", [])[0];
  const fl = ocorrenciaParaFluxo(oc);
  check("origem custo-fixo", fl.origem === "custo-fixo", fl);
  check("saída, não paga, com vencimento", fl.kind === "saida" && fl.pago_em === null && fl.vencimento === "2026-12-10", fl);
  check("data = vencimento (para o livro-razão)", fl.data === "2026-12-10", fl);
  check("carrega o id do custo fixo", fl.custo_fixo_id === "e1", fl);
  check("sem projeto nem fornecedor", fl.project_id === null && fl.supplier_id === null, fl);
}

// 6 · Integração com o Financeiro: a ocorrência entra no a pagar e na
// saúde como qualquer conta — e a paga não conta duas vezes.
{
  const fx = { inicio: "2026-12-01", fim: "2026-12-31" };
  const templates = [
    fixo({ id: "e1", nome: "Energia elétrica", valor: 350, dia_vencimento: 1, data_inicio: "2026-11-01" }), // vence 01/12 -> atraso
    fixo({ id: "i1", nome: "Internet", valor: 200, dia_vencimento: 15, data_inicio: "2026-11-01" }), // vence 15/12 -> no prazo
  ];
  const pagos: PagamentoCustoFixo[] = [pgto({ id: "p9", custo_fixo_id: "e1", descricao: "Energia elétrica", vencimento: "2026-11-01", pago_em: "2026-11-01T12:00:00Z" })];
  const fluxo: Fluxo[] = ocorrenciasNoPeriodo(templates, "2026-11-01", "2026-12-31", pagos)
    .filter(o => !o.pago).map(ocorrenciaParaFluxo);
  // Não pagas: internet 15/11, energia 01/12 e internet 15/12 — 3. A de
  // energia de novembro, paga, não vira fluxo (já está no v_fluxo).
  check("só as não pagas viram fluxo", fluxo.length === 3, fluxo.map(x => x.vencimento));
  const pag = aPagar(fluxo, fx, HOJE);
  check("energia 01/12 + internet 15/11 em atraso", pag.atraso.qtd === 2 && pag.atraso.total === 550, pag.atraso);
  check("internet no prazo", pag.noPrazo.qtd === 1 && pag.noPrazo.total === 200, pag.noPrazo);
  const saude = resumoSaude(fluxo, HOJE);
  check("saúde: vencido 550", saude.vencido === 550, saude);
  check("saúde: a pagar 30d só a internet", saude.aPagar30 === 200, saude);
  check("saúde: saldo previsto -200", saude.saldoPrevisto === -200, saude);
  // A ocorrência de novembro paga não aparece em lugar nenhum: nem no
  // atraso nem no a pagar 30d — ela já está no v_fluxo como lançamento.
  check("a de nov paga não volta", !fluxo.some(x => x.vencimento === "2026-11-01"), fluxo.map(x => x.vencimento));
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
