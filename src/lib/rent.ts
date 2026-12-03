import type { Params } from "./pricing";
// Real = compras lançadas + horas de produção x custo da hora. Montagem e frete só entram se lançados em Compras.
export function rent(o: { value: number; quote?: { total: number; params: Params } | null; compras: number; horas: number; horaCusto: number }) {
  const p = o.quote?.params; const venda = o.value || o.quote?.total || 0;
  const taxas = p ? (p.im + p.rt + p.vd) / 100 : 0;
  const custoEst = o.quote && p ? o.quote.total * (1 - (p.mg + p.rt + p.im + p.vd) / 100) : 0;
  const custoReal = o.compras + o.horas * o.horaCusto;
  return { venda, custoEst, custoReal, margemEst: p ? p.mg / 100 : 0, margemReal: venda ? (venda * (1 - taxas) - custoReal) / venda : 0, desvio: custoEst ? custoReal / custoEst - 1 : 0 };
}
