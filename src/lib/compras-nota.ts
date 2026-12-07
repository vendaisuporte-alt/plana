// Nota fiscal como unidade de pagamento em Compras
// (src/lib/compras-nota.ts) — regras puras, roda em Node puro.
//
// Uma NOTA é o conjunto das linhas de purchase_orders com o mesmo
// fornecedor e o mesmo número de NF. O pagamento (vencimento, forma,
// pago) é da NOTA: pagar a nota atualiza TODAS as linhas de uma vez,
// para que v_fluxo, o Financeiro e os lembretes do Hoje continuem
// certos sem reescrever a view — a view lê as linhas, e as linhas da
// nota passam a concordar entre si.
//
// Compras sem número de NF são cada uma a sua própria nota — nada é
// inventado: duas compras avulsas do mesmo fornecedor nunca viram uma
// nota só. O fluxo de leitura de NF não muda (a confirmação já grava
// as linhas da NF com o mesmo vencimento, forma e pago), e a memória
// de prazos do fornecedor também não (pedido_em / recebido continuam
// por compra, não por nota).
import { round2 } from "./gestao";

export type LinhaCompra = {
  id: string; item?: string | null; supplier_id?: string | null;
  suppliers?: { name?: string | null } | null;
  project_id?: string | null;
  projects?: { name?: string | null; title?: string | null } | null;
  custo?: number | string | null; qtd?: number | null; unidade?: string | null;
  status?: string | null; forma?: string | null;
  venc_pagto?: string | null; pago_em?: string | null;
  nf?: string | null; nf_foto?: string | null;
  prazo?: string | null; pedido_em?: string | null; recebido_em?: string | null;
  created_at?: string | null;
};

export type StatusPagamentoNota = "pago" | "vencido" | "a_pagar";

export type NotaCompra = {
  chave: string;
  supplierId: string | null;
  fornecedorNome: string;
  /** Número da NF normalizado (sem espaços, em maiúsculas) ou null. */
  nf: string | null;
  linhas: LinhaCompra[];
  /** Soma dos custos das linhas, com round2 por linha antes de somar. */
  total: number;
  /** Primeiro vencimento não vazio das linhas (em ordem). */
  vencimento: string | null;
  /** Primeira forma não vazia das linhas (em ordem). */
  forma: string | null;
  /** Última data de pagamento das linhas, ou null. */
  pagoEm: string | null;
  /** Verdadeiro só quando TODAS as linhas têm pago_em. */
  pago: boolean;
  status: StatusPagamentoNota;
  /** As linhas divergem em vencimento ou forma: ao editar a nota, todas passam a valer o mesmo. */
  divergente: boolean;
  /** Id da primeira linha com foto da NF, ou null. */
  fotoNfLinhaId: string | null;
};

// Número da NF normalizado para agrupar: sem espaços e sem diferença
// de maiúsculas/minúsculas. "000123" e "123" continuam notas
// diferentes — só o que foi digitado igual (ignorando caixa e espaços)
// agrupa. Nada é inventado: sem número, não há nota para agrupar.
export function normalizarNf(nf?: string | null): string | null {
  const t = (nf ?? "").trim().toUpperCase();
  return t ? t : null;
}

export function chaveNota(l: LinhaCompra): string {
  const nf = normalizarNf(l.nf);
  if (!nf) return `linha:${l.id}`;
  return `forn:${l.supplier_id ?? "sem"}|nf:${nf}`;
}

export function agruparNotas(linhas: LinhaCompra[], hoje: string): NotaCompra[] {
  const ordem: string[] = [];
  const mapa = new Map<string, LinhaCompra[]>();
  for (const l of linhas) {
    const c = chaveNota(l);
    if (!mapa.has(c)) { mapa.set(c, []); ordem.push(c); }
    mapa.get(c)!.push(l);
  }
  return ordem.map(chave => {
    const ls = mapa.get(chave)!;
    const total = round2(ls.reduce((s, x) => s + round2(Number(x.custo ?? 0) || 0), 0));
    const vencimentos = [...new Set(ls.map(x => x.venc_pagto).filter(Boolean))] as string[];
    const formas = [...new Set(ls.map(x => x.forma).filter(Boolean))] as string[];
    const pagos = ls.map(x => x.pago_em).filter(Boolean) as string[];
    const pago = ls.length > 0 && pagos.length === ls.length;
    const vencimento = vencimentos[0] ?? null;
    const status: StatusPagamentoNota = pago
      ? "pago"
      : vencimento && vencimento < hoje ? "vencido" : "a_pagar";
    const foto = ls.find(x => x.nf_foto);
    return {
      chave,
      supplierId: ls[0].supplier_id ?? null,
      fornecedorNome: ls[0].suppliers?.name ?? "Sem fornecedor",
      nf: normalizarNf(ls[0].nf),
      linhas: ls,
      total,
      vencimento,
      forma: formas[0] ?? null,
      pagoEm: pagos.length ? [...pagos].sort().pop()! : null,
      pago,
      status,
      divergente: vencimentos.length > 1 || formas.length > 1,
      fotoNfLinhaId: foto ? foto.id : null,
    };
  });
}

// Ids de todas as linhas da nota — é sobre eles que o pagamento é
// aplicado (um único update), para nenhuma linha ficar para trás.
export function idsNota(nota: NotaCompra): string[] {
  return nota.linhas.map(x => x.id);
}
