// Memória de prazos de fornecedor — regras puras.
//
// O prazo médio de um fornecedor NÃO é digitado: ele é calculado a
// partir do histórico real de entregas (pedidos já recebidos). A média
// é recalculada a partir dos dados a cada leitura — nunca guardada
// como um número fixo que fica velho.
//
// O que entra na média: pedido com data do pedido (`pedido_em`) E data
// de recebimento (`recebido_em`). Pedido sem recebimento não entra
// (ainda não foi entregue); pedido sem data do pedido não entra (não
// dá para saber quanto demorou). Entrega com recebimento antes do
// pedido é dado inconsistente e fica fora da média.
//
// Pagamento NÃO é entrega: `venc_pagto`/`pago_em` não entram em nada
// aqui. A previsão de entrega é `purchase_orders.prazo`; o atraso é
// medido contra ela.
//
// Datas são strings "YYYY-MM-DD" e a diferença é em dias corridos por
// Date.UTC, sem passar por fuso nenhum — mesmo cuidado do PR #36
// (src/lib/prazos.ts). `recebido_em` chega como timestamptz do banco,
// então só os 10 primeiros caracteres contam (a data UTC que o
// sistema grava, sempre ao meio-dia UTC — mesmo padrão da rota de NF).
// Sem histórico, não há média — a tela diz "sem histórico" e não
// inventa número.

/** A partir de quantas entregas o histórico deixa de ser "curto". */
export const HISTORICO_CURTO_MIN = 3;

export type EntregaFornecedor = {
  pedido_em?: string | null;
  recebido_em?: string | null;
  prazo?: string | null;
  status?: string | null;
};

/** "2026-12-05T12:00:00.000Z" -> "2026-12-05"; null quando inválido. */
export function dataISO(v?: string | null): string | null {
  if (!v) return null;
  const d = v.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

function diasEntre(a: string, b: string): number {
  // Diferença em dias corridos entre duas datas "YYYY-MM-DD".
  // Date.UTC evita qualquer fuso: meia-noite UTC menos meia-noite UTC.
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/** Soma N dias a uma data "YYYY-MM-DD" (cruza mês/ano sem erro). */
export function somarDias(data: string, dias: number): string {
  const [y, m, d] = data.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + dias));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}

/** Quantos dias uma entrega demorou (pedido -> recebimento). null
 *  quando não dá para calcular (sem uma das datas, ou recebimento
 *  antes do pedido — dado inconsistente, fora da média). */
export function duracaoEntrega(e: EntregaFornecedor): number | null {
  const pedido = dataISO(e.pedido_em);
  const recebido = dataISO(e.recebido_em);
  if (!pedido || !recebido) return null;
  const dias = diasEntre(pedido, recebido);
  return dias < 0 ? null : dias;
}

export type PrazoMedio = { media: number | null; n: number; curto: boolean };

/**
 * Prazo médio real de entrega de um fornecedor, a partir das entregas
 * já recebidas. `media` é a média arredondada em dias (null sem
 * histórico); `n` é quantas entregas entraram na conta; `curto` é
 * true com 1 ou 2 entregas — a média existe, mas o histórico ainda é
 * curto para confiar nela.
 */
export function prazoMedioReal(entregas: EntregaFornecedor[]): PrazoMedio {
  const duracoes = entregas
    .map(duracaoEntrega)
    .filter((d): d is number => d !== null);
  if (!duracoes.length) return { media: null, n: 0, curto: false };
  const media = Math.round(duracoes.reduce((s, d) => s + d, 0) / duracoes.length);
  return { media, n: duracoes.length, curto: duracoes.length < HISTORICO_CURTO_MIN };
}

/**
 * Atraso de uma entrega já recebida, em dias, contra a previsão
 * (`prazo`): positivo = atrasou, negativo = chegou antes, 0 = no dia.
 * null quando não dá para medir (sem previsão ou sem recebimento).
 */
export function atrasoEntrega(e: EntregaFornecedor): number | null {
  const previsto = dataISO(e.prazo);
  const recebido = dataISO(e.recebido_em);
  if (!previsto || !recebido) return null;
  return diasEntre(previsto, recebido);
}

export type ResumoAtrasos = { atrasadas: number; total: number; ultimas3Atrasadas: number; ultimas3Total: number };

/**
 * Resumo dos atrasos de um fornecedor, entre as entregas recebidas
 * com previsão: quantas atrasaram no total e quantas atrasaram entre
 * as 3 mais recentes (a mais recente primeiro). É o que alimenta o
 * sinal "2 das últimas 3 entregas atrasaram" na ficha do fornecedor.
 */
export function resumoAtrasos(entregas: EntregaFornecedor[]): ResumoAtrasos {
  const comPrevisao = entregas
    .filter(e => dataISO(e.prazo) && dataISO(e.recebido_em))
    .sort((a, b) => String(dataISO(b.recebido_em)).localeCompare(String(dataISO(a.recebido_em))));
  const atrasadas = comPrevisao.filter(e => (atrasoEntrega(e) ?? 0) > 0).length;
  const ultimas3 = comPrevisao.slice(0, 3);
  return {
    atrasadas,
    total: comPrevisao.length,
    ultimas3Atrasadas: ultimas3.filter(e => (atrasoEntrega(e) ?? 0) > 0).length,
    ultimas3Total: ultimas3.length,
  };
}

/**
 * Data prevista sugerida para um novo pedido: data do pedido + prazo
 * médio real do fornecedor. null sem data do pedido ou sem histórico
 * (sem média, não se sugere nada — nunca se inventa prazo).
 */
export function sugerirPrazo(pedidoEm: string | null | undefined, mediaDias: number | null): string | null {
  const pedido = dataISO(pedidoEm);
  if (!pedido || mediaDias === null || mediaDias === undefined) return null;
  return somarDias(pedido, mediaDias);
}

function plural(n: number, um: string, varios: string): string {
  return n === 1 ? `1 ${um}` : `${n} ${varios}`;
}

/** Texto do prazo médio para a ficha do fornecedor. Sem histórico,
 *  não há número — a tela diz isso, em vez de inventar. */
export function textoPrazoMedio(r: PrazoMedio): string {
  if (r.media === null) return "Sem histórico de entregas";
  const base = `Prazo médio real: ${plural(r.media, "dia", "dias")} (${plural(r.n, "entrega", "entregas")})`;
  return r.curto ? `${base} — histórico curto` : base;
}

/** Sinal de atrasos repetidos para a ficha do fornecedor. "" quando
 *  não há o que sinalizar (sem entregas com previsão, ou nenhuma das
 *  3 últimas atrasou). */
export function textoAtrasosRepetidos(r: ResumoAtrasos): string {
  if (r.ultimas3Total === 0 || r.ultimas3Atrasadas === 0) return "";
  if (r.ultimas3Total === 1) return "A última entrega atrasou";
  return `${r.ultimas3Atrasadas} das últimas ${r.ultimas3Total} entregas atrasaram`;
}

/** Texto curto do atraso de uma entrega recebida: "3 dias de atraso",
 *  "no dia previsto" ou "2 dias antes do previsto". "" sem medida. */
export function textoAtrasoEntrega(e: EntregaFornecedor): string {
  const a = atrasoEntrega(e);
  if (a === null) return "";
  if (a > 0) return `${plural(a, "dia", "dias")} de atraso`;
  if (a < 0) return `${plural(-a, "dia", "dias")} antes do previsto`;
  return "no dia previsto";
}
