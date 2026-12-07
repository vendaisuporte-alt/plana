// Valor do projeto — uma só regra, um só lugar.
//
// O valor do projeto é CALCULADO pelo Plan.ia, nunca digitado:
//   1. total da proposta ACEITA (quotes.status = 'aprovada'), quando há;
//   2. senão, total do ÚLTIMO orçamento (a proposta mais recente);
//   3. sem nenhuma proposta, o projeto NÃO tem valor: "Sem orçamento".
// Aditivos aprovados somam ao valor (são mudança combinada depois do
// aceite). O campo antigo projects.value NÃO é fonte: ele já guardou
// valor estimado digitado à mão (ex.: R$ 18.000 digitado na criação
// antes de qualquer medida ou orçamento) e, na aba Contrato, o valor
// era a soma das parcelas do cronograma — com o cronograma triplicado
// (15 linhas, 3 cópias) o projeto de84ea44 exibia R$ 80.564, ≈ 3× o
// total da proposta aceita (R$ 26.854,55). Nunca some parcelas para
// achar o valor do projeto: parcela é recebimento, não preço.
// Sem orçamento, nunca se mostra R$ 0 nem valor digitado: a tela
// mostra "Sem orçamento".
import { round2, brl2, dataBR } from "./gestao";

export type QuoteValor = {
  total: number | string | null;
  status?: string | null;
  version?: number | null;
} | null | undefined;

export type OrigemValor = "proposta-aceita" | "orcamento" | "sem-orcamento";

export type ValorProjeto = {
  /** null quando o projeto ainda não tem orçamento. */
  valor: number | null;
  origem: OrigemValor;
  /** "Proposta aceita" | "Orçamento" | "Sem orçamento" — para o rótulo da tela. */
  rotulo: string;
};

/**
 * Valor calculado do projeto a partir da proposta.
 * - `quote`: a proposta de referência (a aceita, ou a mais recente);
 *   null/undefined = sem proposta.
 * - `aditivosAprovados`: soma dos aditivos com status 'aprovado'.
 * projects.value NÃO entra aqui de propósito (ver o comentário do topo).
 */
export function valorProjeto(args: {
  quote?: QuoteValor;
  aditivosAprovados?: number | null;
}): ValorProjeto {
  const total = args.quote?.total == null ? NaN : Number(args.quote.total);
  if (!isFinite(total) || total <= 0) {
    return { valor: null, origem: "sem-orcamento", rotulo: "Sem orçamento" };
  }
  const aditivos = args.aditivosAprovados != null && isFinite(args.aditivosAprovados) ? args.aditivosAprovados : 0;
  const aceita = args.quote?.status === "aprovada";
  return {
    valor: round2(total + aditivos),
    origem: aceita ? "proposta-aceita" : "orcamento",
    rotulo: aceita ? "Proposta aceita" : "Orçamento",
  };
}

/** A proposta de referência entre várias: a aceita primeiro; senão a
 *  de maior versão. null quando não há nenhuma. */
export function quoteDeReferencia<T extends { total: number | string | null; status?: string | null; version?: number | null }>(
  quotes: T[] | null | undefined,
): T | null {
  const l = (quotes ?? []).filter(q => q.total != null && Number(q.total) > 0);
  if (!l.length) return null;
  const aceita = l.find(q => q.status === "aprovada");
  if (aceita) return aceita;
  return [...l].sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0] ?? null;
}

export type ProximoRecebimento = {
  valor: number | string;
  vencimento: string;
} | null | undefined;

/**
 * A única linha de resumo do cartão de projeto na lista vertical:
 * valor do projeto + próximo recebimento, sem detalhar parcelas.
 * - com valor e recebimento: "R$ 23.645,45 · próx. recebimento R$ 11.822,73 em 06/01/2027"
 * - com valor, sem recebimento: "R$ 23.645,45"
 * - sem orçamento: "Sem orçamento"
 * O detalhamento do cronograma fica na aba Contrato do projeto.
 */
export function linhaResumoProjeto(args: {
  quote?: QuoteValor;
  aditivosAprovados?: number | null;
  proximoRecebimento?: ProximoRecebimento;
}): string {
  const v = valorProjeto(args);
  if (v.valor == null) return "Sem orçamento";
  const base = brl2(v.valor);
  const r = args.proximoRecebimento;
  if (!r || r.vencimento == null || Number(r.valor) == null || !isFinite(Number(r.valor))) return base;
  return `${base} · próx. recebimento ${brl2(round2(Number(r.valor)))} em ${dataBR(r.vencimento)}`;
}
