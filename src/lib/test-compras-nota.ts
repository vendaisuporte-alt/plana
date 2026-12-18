// Teste das regras puras de Compras por nota (src/lib/compras-nota.ts)
// — roda em Node puro.
// Compilar: npx tsc src/lib/compras-nota.ts src/lib/gestao.ts src/lib/test-compras-nota.ts --outDir /tmp/compras-nota-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/compras-nota-teste/test-compras-nota.js
import { agruparNotas, chaveNota, idsNota, normalizarNf, type LinhaCompra } from "./compras-nota";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

const HOJE = "2026-12-06";
const linha = (o: Partial<LinhaCompra> & { id: string }): LinhaCompra => ({
  custo: 0, status: "a_comprar", ...o,
});

// 1 · Agrupamento por nota: mesmo fornecedor + mesmo número de NF = 1 nota.
{
  const l = [
    linha({ id: "a1", item: "MDF Branco", supplier_id: "s1", suppliers: { name: "Madeireira" }, nf: "123456", custo: 759.60 }),
    linha({ id: "a2", item: "MDF Carvalho", supplier_id: "s1", suppliers: { name: "Madeireira" }, nf: "123456", custo: 491.00 }),
    linha({ id: "a3", item: "Fita", supplier_id: "s1", nf: "123456", custo: 92.50 }),
    linha({ id: "a4", item: "Dobradiça", supplier_id: "s1", nf: "123456", custo: 95.00 }),
  ];
  const notas = agruparNotas(l, HOJE);
  check("4 linhas da mesma NF viram 1 nota", notas.length === 1, notas.length);
  check("total da nota soma as linhas", notas[0].total === 1438.10, notas[0].total);
  check("nota guarda o número da NF", notas[0].nf === "123456", notas[0].nf);
  check("nota guarda o fornecedor", notas[0].fornecedorNome === "Madeireira" && notas[0].supplierId === "s1");
  check("idsNota traz as 4 linhas", JSON.stringify(idsNota(notas[0])) === JSON.stringify(["a1", "a2", "a3", "a4"]), idsNota(notas[0]));
}

// 2 · NF diferente ou fornecedor diferente não agrupam.
{
  const l = [
    linha({ id: "b1", supplier_id: "s1", nf: "111", custo: 100 }),
    linha({ id: "b2", supplier_id: "s1", nf: "222", custo: 200 }),
    linha({ id: "b3", supplier_id: "s2", nf: "111", custo: 300 }),
  ];
  const notas = agruparNotas(l, HOJE);
  check("NFs diferentes viram notas diferentes", notas.length === 3, notas.length);
  check("mesmo nº de NF, fornecedor diferente: notas diferentes",
    notas.filter(n => n.nf === "111").length === 2);
}

// 3 · Sem número de NF, cada linha é a sua própria nota.
{
  const l = [
    linha({ id: "c1", supplier_id: "s1", nf: null, custo: 100 }),
    linha({ id: "c2", supplier_id: "s1", nf: "", custo: 200 }),
    linha({ id: "c3", supplier_id: "s1", nf: "   ", custo: 300 }),
    linha({ id: "c4", supplier_id: "s1", custo: 400 }),
  ];
  const notas = agruparNotas(l, HOJE);
  check("4 linhas sem NF viram 4 notas", notas.length === 4, notas.length);
  check("nota avulsa tem nf null", notas.every(n => n.nf === null));
}

// 4 · Normalização do número: caixa e espaços não separam a nota;
// "000123" e "123" continuam notas diferentes.
{
  check("normalizarNf ignora caixa e espaços", normalizarNf(" 123456 ") === "123456" && normalizarNf("nf-123") === "NF123");
  check("normalizarNf vazio -> null", normalizarNf("") === null && normalizarNf("   ") === null && normalizarNf(null) === null);
  const l = [
    linha({ id: "d1", supplier_id: "s1", nf: " 123456 ", custo: 10 }),
    linha({ id: "d2", supplier_id: "s1", nf: "123456", custo: 20 }),
    linha({ id: "d3", supplier_id: "s1", nf: "000123456", custo: 30 }),
  ];
  const notas = agruparNotas(l, HOJE);
  check("' 123456 ' e '123456' agrupam; '000123456' não", notas.length === 2, notas.map(n => n.linhas.length));
  check("chaveNota sem NF é por linha", chaveNota(linha({ id: "x", nf: null })) === "linha:x");
  check("chaveNota sem fornecedor usa 'sem'", chaveNota(linha({ id: "x", supplier_id: null, nf: "9" })) === "forn:sem|nf:9");
}

// 5 · Total soma com round2 por linha antes de somar (regra do PR #41):
// 3 × 13.427,275 fecha em 40.281,84, não em 40.281,82.
{
  const l = [
    linha({ id: "e1", supplier_id: "s1", nf: "777", custo: 13427.275 }),
    linha({ id: "e2", supplier_id: "s1", nf: "777", custo: 13427.275 }),
    linha({ id: "e3", supplier_id: "s1", nf: "777", custo: 13427.275 }),
  ];
  const notas = agruparNotas(l, HOJE);
  check("3 × 13.427,275 = 40.281,84", notas[0].total === 40281.84, notas[0].total);
  const semCusto = agruparNotas([linha({ id: "e4", supplier_id: "s1", nf: "888", custo: null })], HOJE);
  check("linha sem custo soma 0", semCusto[0].total === 0, semCusto[0].total);
}

// 6 · Status de pagamento da nota: pago só quando TODAS as linhas têm
// pago_em; vencido quando há linha sem pagar e o vencimento passou;
// pago nunca aparece como vencido, mesmo com vencimento passado.
{
  const paga = agruparNotas([
    linha({ id: "f1", supplier_id: "s1", nf: "1", custo: 10, venc_pagto: "2026-11-01", pago_em: "2026-11-02T10:00:00Z" }),
    linha({ id: "f2", supplier_id: "s1", nf: "1", custo: 20, venc_pagto: "2026-11-01", pago_em: "2026-11-02T10:00:00Z" }),
  ], HOJE);
  check("nota com todas as linhas pagas é 'pago'", paga[0].status === "pago" && paga[0].pago === true, paga[0]);
  check("nota paga guarda a data de pagamento", paga[0].pagoEm === "2026-11-02T10:00:00Z", paga[0].pagoEm);

  const parcial = agruparNotas([
    linha({ id: "f3", supplier_id: "s1", nf: "2", custo: 10, venc_pagto: "2026-12-10", pago_em: "2026-12-01T10:00:00Z" }),
    linha({ id: "f4", supplier_id: "s1", nf: "2", custo: 20, venc_pagto: "2026-12-10", pago_em: null }),
  ], HOJE);
  check("nota com 1 linha paga e 1 sem pagar NÃO é 'pago'", parcial[0].status === "a_pagar" && parcial[0].pago === false, parcial[0]);

  const vencida = agruparNotas([
    linha({ id: "f5", supplier_id: "s1", nf: "3", custo: 10, venc_pagto: "2026-12-01", pago_em: null }),
  ], HOJE);
  check("nota vencida e não paga é 'vencido'", vencida[0].status === "vencido", vencida[0]);

  const noPrazo = agruparNotas([
    linha({ id: "f6", supplier_id: "s1", nf: "4", custo: 10, venc_pagto: "2026-12-10", pago_em: null }),
  ], HOJE);
  check("nota no prazo e não paga é 'a_pagar'", noPrazo[0].status === "a_pagar", noPrazo[0]);

  const semVenc = agruparNotas([
    linha({ id: "f7", supplier_id: "s1", nf: "5", custo: 10, venc_pagto: null, pago_em: null }),
  ], HOJE);
  check("nota sem vencimento e não paga é 'a_pagar' (não inventa atraso)", semVenc[0].status === "a_pagar", semVenc[0]);

  const venceHoje = agruparNotas([
    linha({ id: "f8", supplier_id: "s1", nf: "6", custo: 10, venc_pagto: HOJE, pago_em: null }),
  ], HOJE);
  check("nota que vence hoje não é 'vencido'", venceHoje[0].status === "a_pagar", venceHoje[0]);
}

// 7 · Vencimento e forma da nota vêm das linhas; divergência é sinalizada.
{
  const notas = agruparNotas([
    linha({ id: "g1", supplier_id: "s1", nf: "10", custo: 10, venc_pagto: "2026-12-15", forma: "Boleto" }),
    linha({ id: "g2", supplier_id: "s1", nf: "10", custo: 20, venc_pagto: "2026-12-15", forma: "Boleto" }),
  ], HOJE);
  check("vencimento e forma da nota", notas[0].vencimento === "2026-12-15" && notas[0].forma === "Boleto", notas[0]);
  check("linhas de acordo não são divergentes", notas[0].divergente === false);

  const div = agruparNotas([
    linha({ id: "g3", supplier_id: "s1", nf: "11", custo: 10, venc_pagto: "2026-12-15", forma: "Boleto" }),
    linha({ id: "g4", supplier_id: "s1", nf: "11", custo: 20, venc_pagto: "2026-12-20", forma: "Pix" }),
  ], HOJE);
  check("linhas com vencimento/forma diferentes são divergentes", div[0].divergente === true, div[0]);
  check("vencimento exibido é o primeiro", div[0].vencimento === "2026-12-15", div[0].vencimento);
}

// 8 · Ordem e casos vazios.
{
  const l = [
    linha({ id: "h1", supplier_id: "s1", nf: "A", custo: 1 }),
    linha({ id: "h2", supplier_id: "s1", nf: null, custo: 2 }),
    linha({ id: "h3", supplier_id: "s1", nf: "A", custo: 3 }),
  ];
  const notas = agruparNotas(l, HOJE);
  check("ordem da primeira aparição é mantida", notas[0].nf === "A" && notas[1].nf === null, notas.map(n => n.nf));
  check("nota 'A' tem as 2 linhas mesmo com a avulsa no meio", notas[0].linhas.length === 2, notas[0].linhas.length);
  check("lista vazia -> nenhuma nota", agruparNotas([], HOJE).length === 0);
  const foto = agruparNotas([
    linha({ id: "h4", supplier_id: "s1", nf: "F", custo: 1, nf_foto: null }),
    linha({ id: "h5", supplier_id: "s1", nf: "F", custo: 2, nf_foto: "org/nfs/x.jpg" }),
  ], HOJE);
  check("foto da NF é a da primeira linha que tem", foto[0].fotoNfLinhaId === "h5", foto[0].fotoNfLinhaId);
}

// 9 · Normalização do número da NF: pontuação e espaços somem, os
// dígitos ficam — ".123.457", "123.457" e "123457" são a mesma nota
// (a duplicata ".123.457" do teste da NF por foto); "000123" e "123"
// continuam notas diferentes.
{
  check("ponto inicial some", normalizarNf(".123.457") === "123457", normalizarNf(".123.457"));
  check("pontos no meio somem", normalizarNf("123.457") === "123457", normalizarNf("123.457"));
  check("sem ponto é igual", normalizarNf("123457") === "123457");
  check("traço e espaços somem", normalizarNf(" NF-123 ") === "NF123", normalizarNf(" NF-123 "));
  check("caixa não importa", normalizarNf("nf123") === "NF123");
  check("zeros à esquerda ficam", normalizarNf("000123") === "000123" && normalizarNf("000123") !== normalizarNf("123"));
  check("vazio -> null", normalizarNf("") === null && normalizarNf("  ") === null && normalizarNf(null) === null);
  const agrupadas = agruparNotas([
    linha({ id: "n1", supplier_id: "s1", nf: ".123.457", custo: 100 }),
    linha({ id: "n2", supplier_id: "s1", nf: "123457", custo: 50 }),
    linha({ id: "n3", supplier_id: "s1", nf: "000123", custo: 10 }),
    linha({ id: "n4", supplier_id: "s1", nf: "123", custo: 20 }),
  ], HOJE);
  check("'.123.457' e '123457' viram 1 nota", agrupadas.length === 3, agrupadas.map(n => n.nf));
  check("a nota agrupada soma as 2 linhas", agrupadas.find(n => n.nf === "123457")?.total === 150, agrupadas);
  check("'000123' e '123' continuam separadas", agrupadas.some(n => n.nf === "000123") && agrupadas.some(n => n.nf === "123"), agrupadas.map(n => n.nf));
}

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
if (fail > 0) process.exit(1);
