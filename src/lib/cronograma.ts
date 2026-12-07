// Cronograma de pagamentos — uma só regra, um só lugar.
//
// Geração (no aceite da proposta, e no botão manual da aba Contrato):
//   - entrada de 50% vencendo no dia do aceite (data LOCAL, nunca UTC);
//   - saldo em 4 parcelas MENSAIS, no mesmo dia do mês (06/12 -> 06/01,
//     06/02, 06/03, 06/04), com o dia travado no fim do mês curto
//     (31/01 -> 28/02).
//   - cada linha é arredondada para 2 casas ANTES de somar (a mesma
//     regra do PR #41) e a ÚLTIMA parcela absorve os centavos que
//     faltam/sobram, para entrada + parcelas somarem EXATAMENTE o total
//     da proposta aceita. Sem isso, R$ 11.822,73 + 4 × R$ 2.955,68
//     somava R$ 23.645,45 no total e R$ 23.647,00 nas linhas exibidas
//     (o total vinha dos valores crus e as linhas do arredondamento
//     para reais inteiros).
//   - só gera quando o projeto AINDA NÃO tem cronograma: nunca
//     sobrescreve nem regenera um cronograma existente.
//
// Vencimento (achado do teste de 6 dez 2026): a Parcela 1/4 do José
// aparecia 05/01/2027 no Financeiro e 06/01/2027 na aba Contrato.
// Causa raiz: havia DUAS regras. A geração somava 30/60/90/120 dias
// com `new Date().toISOString()` (UTC): 06/12 + 30 dias = 05/01, e o
// dia ainda mudava conforme a HORA da geração (depois das 21h locais,
// o UTC já é o dia seguinte e a parcela caía em 06/01). O contrato
// promete "4 parcelas mensais", ou seja, no mesmo dia do mês — 06/01.
// Agora há uma só regra (mensal, mesmo dia, data local) neste arquivo,
// usada pela geração no app e espelhada na migration 0018 (que gera o
// cronograma dentro das funções de aceite). As duas telas leem as
// mesmas linhas gravadas em `payments`, então não há mais como
// divergirem. Cronogramas antigos guardam as datas que já têm (não se
// reescreve dado do usuário); os novos já nascem na regra única.
//
// Agrupamento: o cronograma do projeto de84ea44 foi gerado 3 vezes
// (15 linhas idênticas). A aba Contrato agrupa as cópias — 1 linha por
// parcela real, com o aviso de quantas cópias há — e os totais contam
// cada parcela UMA só vez. As cópias continuam no banco (não se apaga
// dado do usuário); é o mesmo tratamento que a Agenda (PR #38) e o
// Financeiro (PR #40) já dão a essas linhas.
import { round2, addMesData } from "./gestao";

export type LinhaCronograma = {
  descricao: string;
  valor: number;
  vencimento: string;
  forma: string;
};

/** O cronograma deve ser gerado? Só quando ainda não há nenhuma
 *  linha de pagamento no projeto. */
export function deveGerarCronograma(pagamentos: unknown[] | null | undefined): boolean {
  return (pagamentos ?? []).length === 0;
}

/**
 * Monta as 5 linhas do cronograma (entrada + 4 parcelas) a partir do
 * total da proposta aceita. `hoje` é a data LOCAL "YYYY-MM-DD" (dia do
 * aceite). Total inválido (<= 0) não gera nada — nunca se inventa
 * parcela.
 */
export function montarCronograma(
  total: number | string | null | undefined,
  hoje: string,
  forma: string = "Pix",
): LinhaCronograma[] {
  const t = total == null ? NaN : Number(total);
  if (!isFinite(t) || t <= 0) return [];
  const entrada = round2(t / 2);
  const base = round2(t / 8);
  // A última parcela absorve os centavos: entrada + 4 parcelas somam
  // exatamente o total, sem sobrar nem faltar 1 centavo.
  const ultima = round2(t - entrada - base * 3);
  const parcelas = [base, base, base, ultima];
  return [
    { descricao: "Entrada (50%)", valor: entrada, vencimento: hoje, forma },
    ...parcelas.map((valor, i) => ({
      descricao: `Parcela ${i + 1}/4`,
      valor,
      vencimento: addMesData(hoje, i + 1),
      forma,
    })),
  ];
}

export type PagamentoCronograma = {
  id: string;
  descricao?: string | null;
  valor: number | string | null;
  vencimento?: string | null;
  status?: string | null;
  pago_em?: string | null;
  forma?: string | null;
};

export type GrupoPagamento = {
  chave: string;
  descricao: string;
  /** Valor de UMA parcela (round2): as cópias não somam. */
  valor: number;
  vencimento: string;
  forma: string | null;
  status: "pago" | "pendente";
  pagoEm: string | null;
  /** Quantas linhas idênticas este grupo resume (1 = sem duplicata). */
  copias: number;
  /** Linha representante (a mais antiga): é nela que agem os botões
   *  "Marcar pago" / "Estornar" e a troca de forma. */
  representanteId: string;
};

function chavePagamento(p: PagamentoCronograma): string {
  return [
    (p.descricao ?? "").trim(),
    round2(Number(p.valor ?? 0)),
    (p.vencimento ?? "").slice(0, 10),
  ].join("|");
}

/**
 * Agrupa linhas idênticas do cronograma (mesma descrição, valor
 * arredondado e vencimento): 15 linhas triplicadas viram 5 grupos.
 * Ordem: por vencimento, depois por descrição — determinística.
 */
export function agruparPagamentos(pagamentos: PagamentoCronograma[] | null | undefined): GrupoPagamento[] {
  const mapa = new Map<string, GrupoPagamento>();
  const ordenados = [...(pagamentos ?? [])].sort((a, b) =>
    String(a.vencimento ?? "").localeCompare(String(b.vencimento ?? "")) ||
    String(a.descricao ?? "").localeCompare(String(b.descricao ?? "")) ||
    String(a.id).localeCompare(String(b.id)));
  for (const p of ordenados) {
    const chave = chavePagamento(p);
    const ex = mapa.get(chave);
    if (ex) { ex.copias++; continue; }
    mapa.set(chave, {
      chave,
      descricao: (p.descricao ?? "").trim() || "Parcela",
      valor: round2(Number(p.valor ?? 0)),
      vencimento: (p.vencimento ?? "").slice(0, 10),
      forma: p.forma ?? null,
      status: p.status === "pago" ? "pago" : "pendente",
      pagoEm: p.pago_em ?? null,
      copias: 1,
      representanteId: p.id,
    });
  }
  return [...mapa.values()].sort((a, b) =>
    a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao));
}

export type TotaisCronograma = {
  /** Soma das parcelas pagas (1 vez cada, round2 por linha). */
  recebido: number;
  /** O que falta receber do valor do projeto (nunca negativo). null
   *  quando o projeto não tem valor calculado. */
  falta: number | null;
  /** Soma das parcelas vencidas e não pagas (1 vez cada). */
  vencido: number;
  /** Quantas linhas a mais que o cronograma real há no banco
   *  (cópias idênticas agrupadas). 0 = sem duplicata. */
  copiasAMais: number;
};

/**
 * Totais da aba Contrato a partir dos grupos (nunca da soma crua das
 * linhas do banco — era isso que inflava o "Valor do projeto" para
 * 3× no projeto com o cronograma triplicado). O valor do projeto vem
 * da proposta aceita (ver src/lib/valor-projeto.ts), não daqui.
 */
export function totaisCronograma(
  grupos: GrupoPagamento[],
  args: { valorProjeto: number | null; hoje: string },
): TotaisCronograma {
  const recebido = round2(grupos.filter(g => g.status === "pago").reduce((s, g) => s + round2(g.valor), 0));
  const vencido = round2(grupos.filter(g => g.status !== "pago" && g.vencimento < args.hoje).reduce((s, g) => s + round2(g.valor), 0));
  const copiasAMais = grupos.reduce((s, g) => s + (g.copias - 1), 0);
  return {
    recebido,
    falta: args.valorProjeto == null ? null : Math.max(0, round2(args.valorProjeto - recebido)),
    vencido,
    copiasAMais,
  };
}
