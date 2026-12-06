// Teste das correções do Financeiro (src/lib/financeiro-inteligente.ts e
// src/lib/lembretes.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/gestao.ts src/lib/prazos.ts src/lib/pricing.ts src/lib/prazos-fornecedor.ts src/lib/lembretes.ts src/lib/financeiro-inteligente.ts src/lib/test-correcoes-financeiro.ts --outDir /tmp/fin-corr-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/fin-corr-teste/test-correcoes-financeiro.js
import { type Fluxo, round2 } from "./gestao";
import { resumoFinanceiro } from "./lembretes";
import {
  somarValores, emFaixaCaixa, mesDaData, resumoPeriodo, aReceber, aPagar,
  previsaoFaturamento, resumoSaude,
} from "./financeiro-inteligente";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// "Hoje" fixo nos testes: 06/12/2026 (domingo).
const HOJE = "2026-12-06";
const DEZ = { inicio: "2026-12-01", fim: "2026-12-31" };

const f = (over: Partial<Fluxo> & { id: string }): Fluxo => ({
  origem: "lancamento", kind: "entrada", descricao: "Item", categoria: "Outros",
  valor: 100, vencimento: HOJE, pago_em: null, project_id: null,
  contact_id: null, supplier_id: null, ...over,
});

// O caso real do projeto de84ea44: Entrada 50% de R$ 13.427,275 (3 cópias)
// + Parcelas 1–4/4 de R$ 3.356,81875 (3 cópias cada); 5 contas a pagar
// vencendo 15/01/2027 (R$ 491 + R$ 95 + R$ 10 + R$ 759,60 + R$ 92,50).
const entrada = (id: string) => f({ id, origem: "recebimento", descricao: "Entrada (50%)", valor: 13427.275, vencimento: "2026-12-06", project_id: "proj-a" });
const parcela = (id: string, n: string, venc: string) => f({ id, origem: "recebimento", descricao: `Parcela ${n}`, valor: 3356.81875, vencimento: venc, project_id: "proj-a" });
const conta = (id: string, valor: number) => f({ id, origem: "compra", kind: "saida", descricao: `Conta ${id}`, valor, vencimento: "2027-01-15", project_id: null });
const fluxoReal: Fluxo[] = [
  entrada("e1"), entrada("e2"), entrada("e3"),
  parcela("p1a", "1/4", "2027-01-05"), parcela("p1b", "1/4", "2027-01-05"), parcela("p1c", "1/4", "2027-01-05"),
  parcela("p2a", "2/4", "2027-02-04"), parcela("p2b", "2/4", "2027-02-04"), parcela("p2c", "2/4", "2027-02-04"),
  parcela("p3a", "3/4", "2027-03-06"), parcela("p3b", "3/4", "2027-03-06"), parcela("p3c", "3/4", "2027-03-06"),
  parcela("p4a", "4/4", "2027-04-05"), parcela("p4b", "4/4", "2027-04-05"), parcela("p4c", "4/4", "2027-04-05"),
  conta("c1", 491), conta("c2", 95), conta("c3", 10), conta("c4", 759.6), conta("c5", 92.5),
];

// 1 · Arredondamento: o total é a soma dos valores exibidos.
{
  check("somarValores 3 × 13.427,275 = 40.281,84", somarValores([13427.275, 13427.275, 13427.275]) === 40281.84, somarValores([13427.275, 13427.275, 13427.275]));
  check("somarValores 0,1 + 0,2 = 0,30", somarValores([0.1, 0.2]) === 0.3);
  const rec = aReceber(fluxoReal, DEZ, HOJE);
  check("a receber total = soma das linhas exibidas", rec.total === 40281.84, rec);
  check("linha agrupada exibe 40.281,84", rec.itens.length === 1 && round2(rec.itens[0].valor * rec.itens[0].repeticoes) === 40281.84, rec.itens);
  const prev30 = previsaoFaturamento(fluxoReal, HOJE, 30);
  check("previsão 30d = 50.352,30 · 6 parcelas", prev30.total === 50352.30 && prev30.qtd === 6, prev30);
  const prev90 = previsaoFaturamento(fluxoReal, HOJE, 90);
  check("previsão 90d = 70.493,22 · 12 parcelas", prev90.total === 70493.22 && prev90.qtd === 12, prev90);
  const saude = resumoSaude(fluxoReal, HOJE);
  check("saúde a receber 30d = 50.352,30", saude.aReceber30 === 50352.30, saude);
  check("saúde saldo previsto = 50.352,30", saude.saldoPrevisto === 50352.30, saude);
  const fin = resumoFinanceiro([
    f({ id: "v1", kind: "entrada", valor: 13427.275, vencimento: "2026-12-01" }),
    f({ id: "v2", kind: "entrada", valor: 13427.275, vencimento: "2026-12-01" }),
    f({ id: "v3", kind: "entrada", valor: 13427.275, vencimento: "2026-12-01" }),
  ], HOJE);
  check("resumoFinanceiro soma linhas arredondadas", fin.recebimentos.total === 40281.84, fin);
  const hist = resumoPeriodo([
    f({ id: "h1", kind: "entrada", valor: 13427.275, pago_em: "2026-12-03T12:00:00Z" }),
    f({ id: "h2", kind: "entrada", valor: 13427.275, pago_em: "2026-12-03T12:00:00Z" }),
    f({ id: "h3", kind: "entrada", valor: 13427.275, pago_em: "2026-12-03T12:00:00Z" }),
  ], DEZ);
  check("histórico soma linhas arredondadas", hist.recebido === 40281.84, hist);
}

// 2 · aPagar: próximo vencimento fora do período (o caso real de dezembro).
{
  const r = aPagar(fluxoReal, DEZ, HOJE);
  check("dezembro: nada em atraso", r.atraso.qtd === 0 && r.atraso.total === 0, r.atraso);
  check("dezembro: nada no prazo", r.noPrazo.qtd === 0 && r.noPrazo.total === 0, r.noPrazo);
  check("próximo vencimento é 15/01/2027", r.proximo?.vencimento === "2027-01-15", r.proximo);
  check("próximo vencimento soma R$ 1.448,10 · 5 contas", r.proximo?.total === 1448.10 && r.proximo?.qtd === 5, r.proximo);
  const comPrazo = aPagar([
    ...fluxoReal,
    f({ id: "d1", origem: "compra", kind: "saida", descricao: "De dezembro", valor: 100, vencimento: "2026-12-20" }),
  ], DEZ, HOJE);
  check("com conta no período, o próximo continua sendo janeiro", comPrazo.proximo?.vencimento === "2027-01-15" && comPrazo.noPrazo.total === 100, comPrazo);
  const vencida = aPagar([
    f({ id: "a1", origem: "compra", kind: "saida", descricao: "Vencida", valor: 200, vencimento: "2026-11-20" }),
    ...fluxoReal,
  ], DEZ, HOJE);
  check("vencida vai para atraso, não para o próximo", vencida.atraso.qtd === 1 && vencida.proximo?.vencimento === "2027-01-15", vencida);
  const duasDatas = aPagar([
    f({ id: "x1", origem: "compra", kind: "saida", descricao: "Fevereiro", valor: 50, vencimento: "2027-02-10" }),
    f({ id: "x2", origem: "compra", kind: "saida", descricao: "Janeiro", valor: 70, vencimento: "2027-01-15" }),
  ], DEZ, HOJE);
  check("próximo é a menor data fora do período", duasDatas.proximo?.vencimento === "2027-01-15" && duasDatas.proximo?.total === 70 && duasDatas.proximo?.qtd === 1, duasDatas.proximo);
  const nada = aPagar([], DEZ, HOJE);
  check("sem nada a pagar -> próximo null", nada.proximo === null, nada);
  const soNoPrazo = aPagar([
    f({ id: "n1", origem: "compra", kind: "saida", descricao: "Parcela", valor: 3356.81875, vencimento: "2027-01-05" }),
    f({ id: "n2", origem: "compra", kind: "saida", descricao: "Parcela", valor: 3356.81875, vencimento: "2027-01-05" }),
    f({ id: "n3", origem: "compra", kind: "saida", descricao: "Parcela", valor: 3356.81875, vencimento: "2027-01-05" }),
  ], { inicio: "2027-01-01", fim: "2027-01-31" }, HOJE);
  check("no prazo: total = soma das linhas exibidas", soNoPrazo.noPrazo.total === 10070.46, soNoPrazo.noPrazo);
}

// 3 · mesDaData: o mês que contém a data.
{
  const jan = mesDaData("2027-01-15");
  check("janeiro/2027", jan.inicio === "2027-01-01" && jan.fim === "2027-01-31", jan);
  const fev = mesDaData("2027-02-10");
  check("fevereiro/2027 tem 28 dias", fev.inicio === "2027-02-01" && fev.fim === "2027-02-28", fev);
}

// 4 · emFaixaCaixa: o livro-razão respeita o período (data de caixa).
{
  const dia = { inicio: "2026-12-06", fim: "2026-12-06" };
  check("parcela de abril fora do dia", !emFaixaCaixa(parcela("z1", "4/4", "2027-04-05"), dia));
  check("entrada de hoje dentro do dia", emFaixaCaixa(entrada("z2"), dia));
  check("pago em dezembro dentro do mês", emFaixaCaixa(f({ id: "z3", kind: "entrada", valor: 10, vencimento: "2026-11-01", pago_em: "2026-12-03T12:00:00Z" }), DEZ));
  check("pago em novembro fora do mês", !emFaixaCaixa(f({ id: "z4", kind: "entrada", valor: 10, vencimento: "2026-11-01", pago_em: "2026-11-28T12:00:00Z" }), DEZ));
  check("linha com data de caixa usa o data", emFaixaCaixa(f({ id: "z5", kind: "entrada", valor: 10, vencimento: "2026-11-01", pago_em: null, data: "2026-12-06" }), dia));
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
