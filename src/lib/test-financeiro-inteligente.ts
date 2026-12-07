// Teste do Financeiro inteligente (src/lib/financeiro-inteligente.ts) —
// roda em Node puro.
// Compilar: npx tsc src/lib/gestao.ts src/lib/prazos.ts src/lib/pricing.ts src/lib/prazos-fornecedor.ts src/lib/lembretes.ts src/lib/financeiro-inteligente.ts src/lib/test-financeiro-inteligente.ts --outDir /tmp/fin-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/fin-teste/test-financeiro-inteligente.js
import { type Fluxo } from "./gestao";
import { vencidoFluxo } from "./lembretes";
import {
  faixaDoPeriodo, emFaixa, resumoPeriodo, aReceber, aPagar,
  previsaoFaturamento, resumoSaude, type PeriodoFiltro,
} from "./financeiro-inteligente";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// "Hoje" fixo nos testes: 06/12/2026 (domingo).
const HOJE = "2026-12-06";

const f = (over: Partial<Fluxo> & { id: string }): Fluxo => ({
  origem: "lancamento", kind: "entrada", descricao: "Item", categoria: "Outros",
  valor: 100, vencimento: HOJE, pago_em: null, project_id: null,
  contact_id: null, supplier_id: null, ...over,
});

// 1 · faixaDoPeriodo: dia / semana / mês / período.
{
  check("dia = só hoje", JSON.stringify(faixaDoPeriodo("dia", HOJE)) === JSON.stringify({ inicio: "2026-12-06", fim: "2026-12-06" }));
  // 06/12/2026 é domingo: a semana vai de segunda 30/11 a domingo 06/12.
  const sem = faixaDoPeriodo("semana", HOJE);
  check("semana seg-dom", sem.inicio === "2026-11-30" && sem.fim === "2026-12-06", sem);
  const mes = faixaDoPeriodo("mes", HOJE);
  check("mês dez", mes.inicio === "2026-12-01" && mes.fim === "2026-12-31", mes);
  const per = faixaDoPeriodo("periodo", HOJE, { inicio: "2026-12-10", fim: "2026-12-20" });
  check("período customizado", per.inicio === "2026-12-10" && per.fim === "2026-12-20", per);
  const inv = faixaDoPeriodo("periodo", HOJE, { inicio: "2026-12-20", fim: "2026-12-10" });
  check("período invertido troca", inv.inicio === "2026-12-10" && inv.fim === "2026-12-20", inv);
  const semData = faixaDoPeriodo("periodo", HOJE, {});
  check("período sem datas cai para o mês", semData.inicio === "2026-12-01" && semData.fim === "2026-12-31", semData);
  const fev = faixaDoPeriodo("mes", "2027-02-15");
  check("fevereiro 2027 tem 28 dias", fev.inicio === "2027-02-01" && fev.fim === "2027-02-28", fev);
}

// 2 · emFaixa: bordas inclusivas.
{
  const fx = { inicio: "2026-12-01", fim: "2026-12-31" };
  check("início incluso", emFaixa("2026-12-01", fx));
  check("fim incluso", emFaixa("2026-12-31", fx));
  check("fora (antes)", !emFaixa("2026-11-30", fx));
  check("fora (depois)", !emFaixa("2027-01-01", fx));
  check("null fora", !emFaixa(null, fx));
}

// 3 · resumoPeriodo: só o realizado, dentro da faixa.
{
  const fx = { inicio: "2026-12-01", fim: "2026-12-31" };
  const fluxo = [
    f({ id: "a", kind: "entrada", valor: 1000, pago_em: "2026-12-05T12:00:00Z" }),
    f({ id: "b", kind: "saida", valor: 400, pago_em: "2026-12-10T12:00:00Z" }),
    f({ id: "c", kind: "entrada", valor: 9999, pago_em: "2026-11-28T12:00:00Z" }), // fora
    f({ id: "d", kind: "entrada", valor: 500, pago_em: null, vencimento: "2026-12-06" }), // a receber, não realizado
    f({ id: "e", kind: "saida", valor: 300, pago_em: "2027-01-02T12:00:00Z" }), // fora
  ];
  const r = resumoPeriodo(fluxo, fx);
  check("recebido no período", r.recebido === 1000 && r.nRecebido === 1, r);
  check("pago no período", r.pago === 400 && r.nPago === 1, r);
  check("saldo do período", r.saldo === 600, r);
  const vazio = resumoPeriodo([], fx);
  check("sem dados -> zeros", vazio.recebido === 0 && vazio.pago === 0 && vazio.saldo === 0, vazio);
}

// 4 · vencidoFluxo (regra única do PR #37, reutilizada aqui).
{
  check("pago não é vencido", !vencidoFluxo(f({ id: "a", pago_em: "2026-12-01T12:00:00Z", vencimento: "2026-11-01" }), HOJE));
  check("futuro não é vencido", !vencidoFluxo(f({ id: "b", vencimento: "2026-12-20" }), HOJE));
  check("hoje não é vencido", !vencidoFluxo(f({ id: "c", vencimento: "2026-12-06" }), HOJE));
  check("ontem sem pagar é vencido", vencidoFluxo(f({ id: "d", vencimento: "2026-12-05" }), HOJE));
}

// 5 · aReceber: ordem, total, próximo, deduplicação do cronograma triplicado.
{
  const fx = { inicio: "2026-12-01", fim: "2026-12-31" };
  // O caso real do projeto de84ea44: 3 cópias idênticas da Entrada 50%.
  const fluxo = [
    f({ id: "p1", origem: "recebimento", descricao: "Entrada (50%)", valor: 100, vencimento: "2026-12-06", project_id: "proj-a" }),
    f({ id: "p2", origem: "recebimento", descricao: "Entrada (50%)", valor: 100, vencimento: "2026-12-06", project_id: "proj-a" }),
    f({ id: "p3", origem: "recebimento", descricao: "Entrada (50%)", valor: 100, vencimento: "2026-12-06", project_id: "proj-a" }),
    f({ id: "p4", origem: "recebimento", descricao: "Parcela 1/4", valor: 50, vencimento: "2026-12-20", project_id: "proj-a" }),
    f({ id: "p5", origem: "recebimento", descricao: "Parcela 2/4", valor: 50, vencimento: "2027-01-10", project_id: "proj-a" }), // fora da faixa
    f({ id: "p6", origem: "recebimento", descricao: "Já recebida", valor: 70, vencimento: "2026-12-02", pago_em: "2026-12-02T12:00:00Z", project_id: "proj-a" }),
  ];
  const r = aReceber(fluxo, fx, HOJE);
  check("3 cópias viram 1 linha", r.itens.length === 2, r.itens);
  check("linha agrupada marca ×3", r.itens[0].repeticoes === 3, r.itens[0]);
  check("total soma TODAS as linhas", r.total === 350, r);
  check("ordem por vencimento", r.itens[0].vencimento === "2026-12-06" && r.itens[1].vencimento === "2026-12-20", r.itens);
  check("próximo é o de hoje", r.proximo?.descricao === "Entrada (50%)", r.proximo);
  const soVencidos = aReceber([
    f({ id: "v1", origem: "recebimento", descricao: "Atrasada", valor: 10, vencimento: "2026-12-01" }),
  ], fx, HOJE);
  check("só vencidos -> sem próximo", soVencidos.proximo === null, soVencidos);
}

// 6 · aPagar: atraso (não cortado pela faixa) × no prazo (dentro da faixa).
{
  const fx = { inicio: "2026-12-01", fim: "2026-12-31" };
  const fluxo = [
    f({ id: "c1", origem: "compra", kind: "saida", descricao: "Material A", valor: 200, vencimento: "2026-11-20" }), // atraso, fora da faixa
    f({ id: "c2", origem: "compra", kind: "saida", descricao: "Material B", valor: 300, vencimento: "2026-12-15" }), // no prazo
    f({ id: "c3", origem: "compra", kind: "saida", descricao: "Material C", valor: 400, vencimento: "2027-01-15" }), // fora da faixa
    f({ id: "c4", origem: "lancamento", kind: "saida", descricao: "Aluguel", valor: 500, vencimento: "2026-12-01", pago_em: "2026-12-01T12:00:00Z" }), // pago
  ];
  const r = aPagar(fluxo, fx, HOJE);
  check("atraso: 1 item", r.atraso.qtd === 1 && r.atraso.itens.length === 1, r.atraso);
  check("atraso: total e maior atraso", r.atraso.total === 200 && r.atraso.maiorAtraso === 16, r.atraso);
  check("no prazo: só o de dezembro", r.noPrazo.qtd === 1 && r.noPrazo.total === 300, r.noPrazo);
  const limpo = aPagar([], fx, HOJE);
  check("sem dados -> zeros", limpo.atraso.total === 0 && limpo.noPrazo.total === 0, limpo);
}

// 7 · previsaoFaturamento: 30 vs 90 dias, vencido fora, sem previsão.
{
  const fluxo = [
    f({ id: "r1", origem: "recebimento", descricao: "Parcela A", valor: 1000, vencimento: "2026-12-20" }),
    f({ id: "r2", origem: "recebimento", descricao: "Parcela B", valor: 2000, vencimento: "2027-01-20" }), // 45 dias
    f({ id: "r3", origem: "recebimento", descricao: "Parcela C", valor: 3000, vencimento: "2027-04-01" }), // longe
    f({ id: "r4", origem: "recebimento", descricao: "Vencida", valor: 500, vencimento: "2026-12-01" }), // vencida: fora
    f({ id: "r5", origem: "recebimento", descricao: "Paga", valor: 700, vencimento: "2026-12-10", pago_em: "2026-12-09T12:00:00Z" }),
  ];
  const p30 = previsaoFaturamento(fluxo, HOJE, 30);
  check("30 dias: só a de 20/12", p30.total === 1000 && p30.qtd === 1 && p30.proximoVencimento === "2026-12-20", p30);
  const p90 = previsaoFaturamento(fluxo, HOJE, 90);
  check("90 dias: duas parcelas", p90.total === 3000 && p90.qtd === 2, p90);
  const nada = previsaoFaturamento([], HOJE, 30);
  check("sem parcelas -> sem previsão", nada.total === 0 && nada.qtd === 0 && nada.proximoVencimento === null, nada);
}

// 8 · resumoSaude: 30 dias, vencido, saldo previsto (inclusive negativo).
{
  const fluxo = [
    f({ id: "s1", origem: "recebimento", descricao: "A receber", valor: 1000, vencimento: "2026-12-20" }),
    f({ id: "s2", origem: "compra", kind: "saida", descricao: "A pagar", valor: 400, vencimento: "2026-12-15" }),
    f({ id: "s3", origem: "compra", kind: "saida", descricao: "Vencida", valor: 100, vencimento: "2026-12-01" }),
    f({ id: "s4", origem: "recebimento", descricao: "Recebimento vencido", valor: 50, vencimento: "2026-11-25" }),
  ];
  const r = resumoSaude(fluxo, HOJE);
  check("a receber 30d", r.aReceber30 === 1000, r);
  check("a pagar 30d", r.aPagar30 === 400, r);
  check("vencido soma entrada + saída", r.vencido === 150, r);
  check("saldo previsto", r.saldoPrevisto === 600, r);
  const negativo = resumoSaude([
    f({ id: "n1", origem: "compra", kind: "saida", descricao: "Conta", valor: 500, vencimento: "2026-12-10" }),
  ], HOJE);
  check("saldo previsto pode ser negativo", negativo.saldoPrevisto === -500, negativo);
  const vazio = resumoSaude([], HOJE);
  check("sem dados -> tudo zero", vazio.aReceber30 === 0 && vazio.aPagar30 === 0 && vazio.vencido === 0 && vazio.saldoPrevisto === 0, vazio);
}

// 9 · arredondamento: o total não volta com 3 casas (bug do PR #21).
{
  const fx = { inicio: "2026-12-01", fim: "2026-12-31" };
  const r = resumoPeriodo([
    f({ id: "m1", kind: "entrada", valor: 0.1, pago_em: "2026-12-03T12:00:00Z" }),
    f({ id: "m2", kind: "entrada", valor: 0.2, pago_em: "2026-12-03T12:00:00Z" }),
  ], fx);
  check("0,1 + 0,2 = 0,30", r.recebido === 0.3, r);
}

// 10 · Sem vencimento: a saída não paga sem vencimento (compra vinda
// de NF sem vencimento — migration 0020) não é vencida nem "no prazo"
// de um período: fica no grupo próprio, com o total, sem herdar a
// data de criação como vencimento (o que a view antiga fazia).
{
  const fx = { inicio: "2026-12-01", fim: "2026-12-31" };
  const fluxo = [
    f({ id: "sv1", origem: "compra", kind: "saida", descricao: "NF sem vencimento", valor: 1438.1, vencimento: null }),
    f({ id: "sv2", origem: "compra", kind: "saida", descricao: "Com vencimento", valor: 300, vencimento: "2026-12-15" }),
    f({ id: "sv3", origem: "compra", kind: "saida", descricao: "Vencida", valor: 100, vencimento: "2026-12-01" }),
  ];
  const r = aPagar(fluxo, fx, HOJE);
  check("sem vencimento: 1 item, total certo", r.semVencimento.qtd === 1 && r.semVencimento.total === 1438.1, r.semVencimento);
  check("sem vencimento não entra no atraso", r.atraso.qtd === 1 && r.atraso.total === 100, r.atraso);
  check("sem vencimento não entra no prazo", r.noPrazo.qtd === 1 && r.noPrazo.total === 300, r.noPrazo);
  const saude = resumoSaude(fluxo, HOJE);
  check("saúde: vencido ignora sem vencimento", saude.vencido === 100, saude);
  check("saúde: a pagar 30d ignora sem vencimento", saude.aPagar30 === 300, saude);
  const rec = aReceber([
    f({ id: "sv4", origem: "recebimento", descricao: "Sem vencimento", valor: 500, vencimento: null }),
  ], fx, HOJE);
  check("a receber sem vencimento não entra no período", rec.itens.length === 0 && rec.total === 0, rec);
  const prev = previsaoFaturamento([
    f({ id: "sv5", origem: "recebimento", descricao: "Sem vencimento", valor: 500, vencimento: null }),
  ], HOJE, 30);
  check("previsão ignora sem vencimento", prev.total === 0 && prev.qtd === 0, prev);
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
