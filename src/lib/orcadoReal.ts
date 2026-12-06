// Orçado × real por projeto (regras puras, sem React): compara o que foi
// orçado na última proposta com o que o projeto realmente custou, a partir
// só do que está registrado no banco. Nada é inventado:
//  - sem proposta (ou proposta sem parâmetros) não há "orçado";
//  - sem compras, horas ou lançamentos não há "real";
//  - horas registradas sem custo da hora definido não entram no total
//    (horasSemCusto avisa isso na tela, em vez de fingir custo zero).
// As convenções seguem as do antigo lib/rent.ts: o orçado usa os
// percentuais da proposta (margem, RT, impostos, vendedor) e o lucro real
// desconta RT + impostos + vendedor da venda antes de tirar o custo real.
import { round2 } from "./gestao";

export type OrcadoRealParams = { mg: number; rt: number; im: number; vd: number };
export type OrcadoRealInput = {
  venda: number; // projects.value (já inclui aditivos aprovados) ou total da última proposta
  quoteTotal: number | null; // total da última proposta (qualquer status); null = sem proposta
  quoteVersion: number | null;
  quoteStatus: string | null;
  params: OrcadoRealParams | null; // parâmetros da última proposta
  compras: number; // soma de purchase_orders.custo (só linhas com custo)
  nCompras: number; // nº de compras com custo
  horas: number; // soma de production_tasks.horas
  horaCusto: number; // orgs.hora_custo (0 = não definido)
  outros: number; // soma de fin_entries de saída vinculadas ao projeto
  nOutros: number; // nº de lançamentos de saída vinculados ao projeto
};
export type OrcadoReal = {
  venda: number;
  temOrcamento: boolean; // há proposta com parâmetros
  temReal: boolean; // há algum custo real registrado (compras, mão de obra ou outros)
  horasSemCusto: boolean; // há horas registradas mas o custo da hora não está definido
  custoOrcado: number | null;
  custoReal: number;
  detalhe: { compras: number; maoObra: number; outros: number };
  lucroOrcado: number | null;
  lucroReal: number | null;
  margemOrcada: number | null; // 0..1
  margemReal: number | null; // 0..1
  difLucro: number | null;
  difMargem: number | null; // em pontos (0..1), não em %
  desvioCusto: number | null; // custoReal/custoOrcado - 1
};

export function calcularOrcadoReal(i: OrcadoRealInput): OrcadoReal {
  const p = i.params;
  const taxas = p ? (p.rt + p.im + p.vd) / 100 : 0;
  const somaTaxas = p ? (p.mg + p.rt + p.im + p.vd) / 100 : 0;
  const custoOrcado = i.quoteTotal != null && i.quoteTotal > 0 && p
    ? round2(i.quoteTotal * (1 - somaTaxas))
    : null;
  const maoObra = round2(i.horas * i.horaCusto);
  const custoReal = round2(i.compras + maoObra + i.outros);
  const venda = i.venda;
  // Lucro orçado: venda menos custo orçado menos RT/impostos/vendedor sobre
  // a venda. Quando venda == total da proposta, vira exatamente venda × mg%.
  const lucroOrcado = custoOrcado != null && venda > 0
    ? round2(venda - custoOrcado - venda * taxas)
    : null;
  const lucroReal = venda > 0 ? round2(venda * (1 - taxas) - custoReal) : null;
  const margemOrcada = lucroOrcado != null && venda > 0 ? lucroOrcado / venda : null;
  const margemReal = lucroReal != null && venda > 0 ? lucroReal / venda : null;
  const temReal = i.compras > 0 || maoObra > 0 || i.outros > 0;
  // Desvio só existe quando há custo real registrado: com custo real zero,
  // "-100%" fingiria que o projeto custou 100% abaixo do orçado, quando na
  // verdade nada foi lançado ainda.
  const desvioCusto = custoOrcado != null && custoOrcado > 0 && temReal ? custoReal / custoOrcado - 1 : null;
  return {
    venda,
    temOrcamento: custoOrcado != null,
    temReal,
    horasSemCusto: i.horas > 0 && i.horaCusto <= 0,
    custoOrcado,
    custoReal,
    detalhe: { compras: round2(i.compras), maoObra, outros: round2(i.outros) },
    lucroOrcado,
    lucroReal,
    margemOrcada,
    margemReal,
    difLucro: lucroOrcado != null && lucroReal != null ? round2(lucroReal - lucroOrcado) : null,
    difMargem: margemOrcada != null && margemReal != null ? margemReal - margemOrcada : null,
    desvioCusto,
  };
}
