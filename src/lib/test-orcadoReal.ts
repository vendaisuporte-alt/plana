// Teste das regras de orçado × real (src/lib/orcadoReal.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/orcadoReal.ts src/lib/gestao.ts --outDir /tmp/orcado-teste --module commonjs --target es2020
// Rodar: node /tmp/orcado-teste/test-orcadoReal.js
import { calcularOrcadoReal, OrcadoRealInput } from "./orcadoReal";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}
const perto = (a: number | null, b: number, tol = 0.01) => a != null && Math.abs(a - b) <= tol;
const base: OrcadoRealInput = {
  venda: 26855, quoteTotal: 26855, quoteVersion: 2, quoteStatus: "aprovada",
  params: { mg: 28, rt: 8, im: 6, vd: 3 },
  compras: 0, nCompras: 0, horas: 0, horaCusto: 0, outros: 0, nOutros: 0,
};

// 1 · Projeto limpo: sem proposta e sem custos — nada a comparar, nada inventado.
{
  const r = calcularOrcadoReal({ ...base, venda: 0, quoteTotal: null, quoteVersion: null, quoteStatus: null, params: null });
  check("sem proposta: temOrcamento false", r.temOrcamento === false);
  check("sem custos: temReal false", r.temReal === false);
  check("sem proposta: custoOrcado null", r.custoOrcado === null);
  check("sem custos: custoReal 0", r.custoReal === 0);
  check("sem venda: lucroReal null", r.lucroReal === null);
  check("sem venda: margemReal null", r.margemReal === null);
}

// 2 · Orçado do exemplo (R$ 26.855, margem 28%, RT 8%, impostos 6%, vendedor 3%).
{
  const r = calcularOrcadoReal(base);
  check("custo orçado = 26855 × 0,55", perto(r.custoOrcado, 14770.25), r.custoOrcado);
  check("lucro orçado = 26855 × 28%", perto(r.lucroOrcado, 7519.4), r.lucroOrcado);
  check("margem orçada = 28%", perto(r.margemOrcada, 0.28), r.margemOrcada);
  check("sem real: temReal false", r.temReal === false);
  check("sem real: desvio null", r.desvioCusto === null);
}

// 3 · Com real abaixo do orçado: compras 10.000 + 10 h × R$ 50 + outros 2.000.
{
  const r = calcularOrcadoReal({ ...base, compras: 10000, nCompras: 4, horas: 10, horaCusto: 50, outros: 2000, nOutros: 1 });
  check("custo real = 10000 + 500 + 2000", r.custoReal === 12500, r.custoReal);
  check("detalhe mão de obra = 500", r.detalhe.maoObra === 500);
  check("lucro real = 26855 × 0,83 − 12500", perto(r.lucroReal, 9789.65), r.lucroReal);
  check("margem real ≈ 36,5%", perto(r.margemReal, 0.3645, 0.001), r.margemReal);
  check("desvio de custo ≈ −15,4%", perto(r.desvioCusto, -0.1537, 0.001), r.desvioCusto);
  check("diferença de lucro positiva", (r.difLucro ?? 0) > 0, r.difLucro);
}

// 4 · Real acima do orçado: o lucro real cai abaixo do previsto.
{
  const r = calcularOrcadoReal({ ...base, compras: 20000, nCompras: 6 });
  check("desvio de custo positivo", (r.desvioCusto ?? 0) > 0, r.desvioCusto);
  check("lucro real < lucro orçado", (r.lucroReal ?? 0) < (r.lucroOrcado ?? 0), { real: r.lucroReal, orcado: r.lucroOrcado });
  check("diferença de lucro negativa", (r.difLucro ?? 0) < 0, r.difLucro);
  check("margem real < margem orçada", (r.margemReal ?? 0) < (r.margemOrcada ?? 0));
}

// 5 · Horas registradas sem custo da hora: não entram no total, e a tela é avisada.
{
  const r = calcularOrcadoReal({ ...base, horas: 10, horaCusto: 0 });
  check("mão de obra 0 sem custo da hora", r.detalhe.maoObra === 0);
  check("horasSemCusto true", r.horasSemCusto === true);
  check("sem outros custos: temReal false", r.temReal === false);
}

// 6 · Proposta sem parâmetros: não há orçado, mesmo com total.
{
  const r = calcularOrcadoReal({ ...base, params: null });
  check("sem params: temOrcamento false", r.temOrcamento === false);
  check("sem params: custoOrcado null", r.custoOrcado === null);
  check("sem params: lucroReal = venda − custoReal", perto(r.lucroReal, 26855 - 0), r.lucroReal);
}

// 7 · Aditivo na venda: venda maior que o total da proposta, custo orçado segue a proposta.
{
  const r = calcularOrcadoReal({ ...base, venda: 28855, compras: 10000, nCompras: 3 });
  check("custo orçado segue a proposta", perto(r.custoOrcado, 14770.25), r.custoOrcado);
  check("lucro orçado considera a venda maior", perto(r.lucroOrcado, 28855 - 14770.25 - 28855 * 0.17), r.lucroOrcado);
}

// 8 · Arredondamento: floats longos da calculadora não vazam para a tela.
{
  const r = calcularOrcadoReal({ ...base, venda: 26854.545454545452, quoteTotal: 26854.545454545452 });
  check("custo orçado com 2 casas", r.custoOrcado === 14770, r.custoOrcado);
}

console.log(`\n${ok} ok, ${fail} falhou`);
if (fail) process.exit(1);
