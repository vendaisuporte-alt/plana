// Financeiro inteligente — regras puras.
//
// O Financeiro mostra só o relevante: o que há a receber e quando, o
// histórico por período, a previsão de faturamento e o a pagar
// dividido em no prazo / em atraso — tudo com UM só padrão de filtro
// (Dia / Semana / Mês / Período), que vale para o histórico, para o
// a receber e para o a pagar. Sem dados, a tela diz isso — nunca se
// inventa número, e previsão é previsão: nunca é dinheiro em caixa.
//
// Previsto NÃO é realizado: "a receber" e "a pagar" usam o vencimento
// de lançamentos ainda não pagos; o histórico usa a data de pagamento
// (pago_em). Pagamento NÃO é entrega e entrega NÃO é pagamento.
//
// Fuso horário: as datas são strings "YYYY-MM-DD" e a diferença é em
// dias corridos por Date.UTC, sem passar por fuso nenhum — mesmo
// cuidado do PR #36 (src/lib/prazos.ts). A data de hoje vem de
// hojeLocal(). Valores em R$ sempre com round2 (o bug do total com 3
// decimais do PR #21 não pode voltar).
import { num, round2, dataCaixa, type Fluxo } from "./gestao";
import { hojeLocal } from "./prazos";
import { somarDias } from "./prazos-fornecedor";
import { resumoFinanceiro, vencidoFluxo } from "./lembretes";

/**
 * Soma em centavos: cada linha é arredondada para 2 casas ANTES de
 * somar, para o total exibido ser exatamente a soma dos valores
 * exibidos (achado do teste de 6 dez 2026: 3 × 13.427,275 dava
 * R$ 40.281,82 no total e R$ 40.281,84 nas linhas — o total somava os
 * valores crus e arredondava só no fim; dinheiro não pode divergir
 * nem 2 centavos).
 */
export function somarValores(valores: number[]): number {
  return round2(valores.reduce((s, v) => s + round2(v), 0));
}

/** O filtro único do Financeiro. */
export type PeriodoFiltro = "dia" | "semana" | "mes" | "periodo";

export type FaixaPeriodo = { inicio: string; fim: string };

/** Último dia de um mês "YYYY-MM" (cruza ano sem erro). */
function ultimoDiaMes(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const ult = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(ult).padStart(2, "0")}`;
}

function ehData(s: string | undefined | null): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/**
 * Resolve o filtro para uma faixa de datas "YYYY-MM-DD" (inclusiva).
 * - dia: só hoje.
 * - semana: segunda a domingo da semana de hoje.
 * - mes: primeiro ao último dia do mês de hoje.
 * - periodo: as datas escolhidas pelo usuário (trocadas se vierem
 *   invertidas); sem datas válidas, cai para o mês.
 */
export function faixaDoPeriodo(
  filtro: PeriodoFiltro,
  hoje: string = hojeLocal(),
  custom?: { inicio?: string; fim?: string },
): FaixaPeriodo {
  if (filtro === "dia") return { inicio: hoje, fim: hoje };
  if (filtro === "periodo" && ehData(custom?.inicio) && ehData(custom?.fim)) {
    const a = custom!.inicio as string, b = custom!.fim as string;
    return a <= b ? { inicio: a, fim: b } : { inicio: b, fim: a };
  }
  if (filtro === "semana") {
    const [y, m, d] = hoje.split("-").map(Number);
    const diaSemana = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
    const ateSegunda = (diaSemana + 6) % 7;
    const inicio = somarDias(hoje, -ateSegunda);
    return { inicio, fim: somarDias(inicio, 6) };
  }
  const ym = hoje.slice(0, 7);
  return { inicio: `${ym}-01`, fim: ultimoDiaMes(ym) };
}

/** Uma data "YYYY-MM-DD" está dentro da faixa (inclusiva)? */
export function emFaixa(data: string | null | undefined, faixa: FaixaPeriodo): boolean {
  if (!ehData(data)) return false;
  return (data as string) >= faixa.inicio && (data as string) <= faixa.fim;
}

/**
 * Lançamento do livro-razão dentro da faixa? Usa a data de caixa
 * (pago_em quando pago, vencimento quando a vencer) — a mesma faixa
 * do filtro único, para o livro-razão respeitar o período selecionado
 * (achado do teste de 6 dez 2026: em "Dia" ele listava as 20 linhas,
 * incluindo parcelas de abril/2027).
 */
export function emFaixaCaixa(f: Fluxo, faixa: FaixaPeriodo): boolean {
  return emFaixa(dataCaixa(f), faixa);
}

/** Faixa do mês que contém a data (para o botão "Ver período" do
 *  próximo vencimento do a pagar). */
export function mesDaData(data: string): FaixaPeriodo {
  const ym = data.slice(0, 7);
  return { inicio: `${ym}-01`, fim: ultimoDiaMes(ym) };
}

/**
 * Histórico do período: só o REALIZADO — recebimento com pago_em
 * dentro da faixa (entrada) e pagamento com pago_em dentro da faixa
 * (saída). Lançamento ainda não pago não entra aqui (ele está no
 * a receber / a pagar, não no histórico).
 */
export function resumoPeriodo(
  fluxo: Fluxo[],
  faixa: FaixaPeriodo,
): { recebido: number; pago: number; saldo: number; nRecebido: number; nPago: number } {
  let nRecebido = 0, nPago = 0;
  const recebidos: number[] = [], pagos: number[] = [];
  for (const f of fluxo) {
    if (!f.pago_em || !emFaixa(f.pago_em.slice(0, 10), faixa)) continue;
    if (f.kind === "entrada") { recebidos.push(num(f.valor)); nRecebido++; }
    else { pagos.push(num(f.valor)); nPago++; }
  }
  const recebido = somarValores(recebidos);
  const pago = somarValores(pagos);
  return { recebido, pago, saldo: round2(recebido - pago), nRecebido, nPago };
}

export type ItemFinanceiro = {
  id: string;
  origem: Fluxo["origem"];
  descricao: string;
  valor: number;
  vencimento: string;
  project_id: string | null;
  /** Quantas linhas idênticas (mesma descrição, valor, vencimento e
   *  projeto) este item resume — o cronograma duplicado do projeto
   *  de84ea44 aparece 3 vezes no banco (achado do teste do PR #37);
   *  a tela mostra 1 linha com o aviso, em vez de parecer um erro. */
  repeticoes: number;
};

function chaveItem(f: Fluxo): string {
  return [f.descricao, num(f.valor), f.vencimento ?? "", f.project_id ?? "", f.origem].join("|");
}

/** Agrupa linhas idênticas (1 item por recebimento/pagamento real),
 *  somando o total sobre TODAS as linhas — o valor total nunca
 *  esconde as cópias, só a lista não as repete. Ordena por vencimento
 *  e, em empate, por descrição. */
function agrupar(itens: Fluxo[]): ItemFinanceiro[] {
  const mapa = new Map<string, ItemFinanceiro>();
  for (const f of itens) {
    const k = chaveItem(f);
    const ex = mapa.get(k);
    if (ex) { ex.repeticoes++; continue; }
    mapa.set(k, {
      id: f.id, origem: f.origem, descricao: f.descricao,
      valor: round2(num(f.valor)), vencimento: f.vencimento ?? "",
      project_id: f.project_id, repeticoes: 1,
    });
  }
  return [...mapa.values()].sort((a, b) =>
    a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao));
}

/**
 * Total de uma lista já agrupada: soma dos valores EXIBIDOS em cada
 * linha (valor da linha × repetições), já arredondados — nunca a soma
 * dos valores crus (ver somarValores).
 */
function totalItens(itens: ItemFinanceiro[]): number {
  return somarValores(itens.map(i => i.valor * i.repeticoes));
}

/**
 * A receber: entradas ainda não pagas com vencimento dentro da faixa,
 * ordenadas por vencimento. `total` é a soma dos valores EXIBIDOS nas
 * linhas agrupadas (ver somarValores) — inclui as cópias agrupadas;
 * `proximo` é o recebimento mais próximo com vencimento hoje ou no
 * futuro (null quando só há vencidos ou nada).
 */
export function aReceber(
  fluxo: Fluxo[],
  faixa: FaixaPeriodo,
  hoje: string = hojeLocal(),
): { itens: ItemFinanceiro[]; total: number; proximo: ItemFinanceiro | null } {
  const pendentes = fluxo.filter(f => f.kind === "entrada" && !f.pago_em && emFaixa(f.vencimento, faixa));
  const itens = agrupar(pendentes);
  const total = totalItens(itens);
  const proximo = itens.find(i => i.vencimento >= hoje) ?? null;
  return { itens, total, proximo };
}

/**
 * A pagar estruturado: em atraso (vencimento passado e não pago —
 * mesma regra do lembrete de contas do PR #37, reutilizada via
 * resumoFinanceiro/vencidoFluxo, não duplicada aqui) e no prazo
 * (vencimento dentro da faixa e ainda não vencido). O atraso não é
 * cortado pela faixa: conta vencida é relevante em qualquer período.
 * `maiorAtraso` vem do resumoFinanceiro (PR #37). `proximo` é o
 * próximo vencimento FORA da faixa (a saída não paga com o menor
 * vencimento depois do fim da faixa, sem contar as vencidas, que já
 * estão em atraso) — é o que a tela mostra quando o período não tem
 * vencimentos, para nunca dizer "Nada a pagar." havendo conta
 * chegando (achado do teste de 6 dez 2026: R$ 1.448,10 de 15/01/2027
 * escondidos atrás do "Nada a pagar." de dezembro).
 * `semVencimento`: saídas não pagas SEM vencimento (compra vinda de
 * NF sem vencimento — migration 0020). Não são vencidas nem "no
 * prazo" de um período: ficam num grupo próprio, com o total, para
 * nunca sumirem e nunca herdarem a data de criação como vencimento
 * (o que a view antiga fazia: coalesce com created_at::date).
 */
export function aPagar(
  fluxo: Fluxo[],
  faixa: FaixaPeriodo,
  hoje: string = hojeLocal(),
): {
  atraso: { itens: ItemFinanceiro[]; total: number; qtd: number; maiorAtraso: number };
  noPrazo: { itens: ItemFinanceiro[]; total: number; qtd: number };
  semVencimento: { itens: ItemFinanceiro[]; total: number; qtd: number };
  proximo: { vencimento: string; total: number; qtd: number } | null;
} {
  const fin = resumoFinanceiro(fluxo, hoje);
  const atrasados = fluxo.filter(f => f.kind === "saida" && vencidoFluxo(f, hoje));
  const noPrazoLinhas = fluxo.filter(f =>
    f.kind === "saida" && !f.pago_em && !!f.vencimento && f.vencimento >= hoje && emFaixa(f.vencimento, faixa));
  const noPrazoItens = agrupar(noPrazoLinhas);
  const semVencLinhas = fluxo.filter(f => f.kind === "saida" && !f.pago_em && !f.vencimento);
  const semVencItens = agrupar(semVencLinhas);
  const fora = fluxo.filter(f =>
    f.kind === "saida" && !f.pago_em && !!f.vencimento && f.vencimento > faixa.fim && !vencidoFluxo(f, hoje));
  const proxVenc = fora.length ? (fora.map(f => f.vencimento as string).sort())[0] : null;
  const proxLinhas = proxVenc ? fora.filter(f => f.vencimento === proxVenc) : [];
  return {
    atraso: {
      itens: agrupar(atrasados),
      total: round2(fin.contas.total),
      qtd: fin.contas.qtd,
      maiorAtraso: fin.contas.maiorAtraso,
    },
    noPrazo: {
      itens: noPrazoItens,
      total: totalItens(noPrazoItens),
      qtd: noPrazoLinhas.length,
    },
    semVencimento: {
      itens: semVencItens,
      total: totalItens(semVencItens),
      qtd: semVencLinhas.length,
    },
    proximo: proxVenc
      ? { vencimento: proxVenc, total: somarValores(proxLinhas.map(f => num(f.valor))), qtd: proxLinhas.length }
      : null,
  };
}

/**
 * Previsão de faturamento: soma das entradas ainda não pagas com
 * vencimento entre hoje e hoje + `dias` (inclusivo). É PREVISÃO, não
 * dinheiro em caixa — e vencido não entra aqui (vencido já aparece
 * no "Vencido" da saúde). `qtd` 0 = sem previsão registrada.
 */
export function previsaoFaturamento(
  fluxo: Fluxo[],
  hoje: string = hojeLocal(),
  dias: number = 30,
): { total: number; qtd: number; proximoVencimento: string | null } {
  const limite = somarDias(hoje, dias);
  const dentro = fluxo.filter(f =>
    f.kind === "entrada" && !f.pago_em && !!f.vencimento && f.vencimento >= hoje && f.vencimento <= limite);
  const total = somarValores(dentro.map(f => num(f.valor)));
  const proximoVencimento = dentro.length
    ? (dentro.map(f => f.vencimento as string).sort())[0]
    : null;
  return { total, qtd: dentro.length, proximoVencimento };
}

/**
 * Saúde do negócio — só o relevante, em poucos números:
 * - a receber nos próximos 30 dias (previsão, não caixa);
 * - a pagar nos próximos 30 dias (vencimento futuro);
 * - vencido (tudo o que passou do vencimento sem pagamento —
 *   entradas e saídas, mesma regra do PR #37);
 * - saldo previsto em 30 dias (a receber − a pagar; pode ser
 *   negativo — a tela mostra, não esconde).
 */
export function resumoSaude(
  fluxo: Fluxo[],
  hoje: string = hojeLocal(),
): { aReceber30: number; aPagar30: number; vencido: number; saldoPrevisto: number } {
  const aReceber30 = previsaoFaturamento(fluxo, hoje, 30).total;
  const limite = somarDias(hoje, 30);
  const aPagar30 = somarValores(fluxo
    .filter(f => f.kind === "saida" && !f.pago_em && !!f.vencimento && f.vencimento >= hoje && f.vencimento <= limite)
    .map(f => num(f.valor)));
  const fin = resumoFinanceiro(fluxo, hoje);
  const vencido = round2(fin.contas.total + fin.recebimentos.total);
  return { aReceber30, aPagar30, vencido, saldoPrevisto: round2(aReceber30 - aPagar30) };
}
