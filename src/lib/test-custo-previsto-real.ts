// Teste do custo previsto × realizado por categoria
// (src/lib/custo-previsto-real.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/test-custo-previsto-real.ts src/lib/custo-previsto-real.ts src/lib/gestao.ts --outDir /tmp/custo-teste --module commonjs --target es2020
// Rodar: node /tmp/custo-teste/test-custo-previsto-real.js
import { calcularCustoPrevistoReal, classificarCusto, compraRealizada, CustoPrevistoRealInput } from "./custo-previsto-real";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}
const perto = (a: number | null, b: number, tol = 0.01) => a != null && Math.abs(a - b) <= tol;
const cat = (r: ReturnType<typeof calcularCustoPrevistoReal>, id: string) => r.categorias.find(c => c.id === id)!;
const base: CustoPrevistoRealInput = {
  importacao: null, laborPrevisto: null, custoOrcadoProposta: null,
  compras: [], lancamentos: [], horas: 0, horaCusto: 0,
};

// 1 · Projeto completo: previsto da importação + labor, realizado de
// compras pedidas/recebidas, NF, lançamento CorteCloud e horas.
{
  const r = calcularCustoPrevistoReal({
    ...base,
    importacao: { materialCost: 8000, edgeCost: 400, edgeM: 200, hardwareCost: 1600, totalCost: 10000, unpriced: [], groups: [] },
    laborPrevisto: 2000, custoOrcadoProposta: 12000,
    compras: [
      { item: "Chapa MDF branco 18mm", unidade: "chapa", custo: 8600, status: "recebido", nf: "123" },
      { item: "Fita de borda branca", custo: 380, status: "pedido" },
      { item: "Corrediças soft", custo: 1500, status: "recebido" },
      // Lista de compras gerada da importação: ainda é previsto.
      { item: "Chapa MDF amadeirado", unidade: "chapa", custo: 3000, status: "a_comprar" },
      { item: "Puxadores", custo: null, status: "a_comprar" },
    ],
    lancamentos: [
      { descricao: "CorteCloud — central de corte", valor: 900 },
      { descricao: "Frete entrega", valor: 300 },
      { descricao: "Aluguel galpão", categoria: "Custo fixo", valor: 2500, custo_fixo_id: "fixo-1" },
    ],
    horas: 30, horaCusto: 50,
    pendenciasAdicional: 700,
  });
  check("fonte do previsto é a importação", r.previstoFonte === "importacao");
  check("previsto total = importação 10000 + labor 2000", r.previstoTotal === 12000, r.previstoTotal);
  check("previsto materiais", cat(r, "materiais").previsto === 8000);
  check("previsto fitas", cat(r, "fitas").previsto === 400);
  check("previsto ferragens", cat(r, "ferragens").previsto === 1600);
  check("previsto mão de obra = labor", cat(r, "maoObra").previsto === 2000);
  check("previsto terceirização sem dado é null, não zero", cat(r, "terceirizacao").previsto === null);
  check("realizado materiais só da compra recebida", cat(r, "materiais").realizado === 8600, cat(r, "materiais"));
  check("a comprar fora do realizado", r.aComprar.total === 3000 && r.aComprar.n === 1, r.aComprar);
  check("compra sem custo contada", r.comprasSemCusto === 1);
  check("realizado fitas", cat(r, "fitas").realizado === 380);
  check("realizado ferragens pela corrediça", cat(r, "ferragens").realizado === 1500);
  check("CorteCloud em terceirização", cat(r, "terceirizacao").realizado === 900);
  check("frete em outros", cat(r, "outros").realizado === 300);
  check("mão de obra = 30h × 50", cat(r, "maoObra").realizado === 1500 && r.maoObraHoras === 1500);
  check("custo fixo fora do projeto", r.fixosExcluidos.total === 2500 && r.fixosExcluidos.n === 1);
  check("pendência adicional não contada", r.pendenciasAdicional === 700 && r.realizadoTotal === 8600 + 380 + 1500 + 900 + 300 + 1500, r.realizadoTotal);
  check("realizado reconcilia compras + lançamentos + horas", perto(r.realizadoTotal, r.comprasRealizadas + r.lancamentosTotal + r.maoObraHoras), r);
  check("categorias somam o realizado total", perto(r.categorias.reduce((s, c) => s + c.realizado, 0), r.realizadoTotal));
  check("desvio materiais +600 (+7,5%)", cat(r, "materiais").desvio === 600 && perto(cat(r, "materiais").desvioPct, 0.075, 0.0001));
  check("desvio total = realizado − previsto", r.desvioTotal === r.realizadoTotal - 12000 && (r.desvioPctTotal ?? 0) > 0, r.desvioTotal);
  check("previsto não parcial com tudo precificado", r.previstoParcial === false);
}

// 2 · Sem importação: previsto é o custo orçado da proposta, sem
// abertura por categoria inventada.
{
  const r = calcularCustoPrevistoReal({ ...base, custoOrcadoProposta: 14770.25, compras: [{ item: "MDF", custo: 9000, status: "pedido" }] });
  check("fonte proposta", r.previstoFonte === "proposta" && r.previstoTotal === 14770.25);
  check("categorias sem previsto", r.categorias.every(c => c.previsto === null));
  check("desvio de categoria null sem previsto", cat(r, "materiais").desvio === null);
  check("desvio total existe", perto(r.desvioTotal, 9000 - 14770.25), r.desvioTotal);
}

// 3 · Nada registrado: nenhum zero enganoso.
{
  const r = calcularCustoPrevistoReal(base);
  check("sem previsto", r.temPrevisto === false && r.previstoTotal === null && r.previstoFonte === null);
  check("sem realizado", r.temRealizado === false && r.realizadoTotal === 0);
  check("sem desvio", r.desvioTotal === null && r.desvioPctTotal === null);
}

// 4 · Importação com material sem preço e fita sem preço: previsto parcial.
{
  const r = calcularCustoPrevistoReal({
    ...base,
    importacao: {
      materialCost: 5000, edgeCost: 0, edgeM: 120, hardwareCost: 0, totalCost: 5000,
      unpriced: ["MDF Carvalho"], groups: [{ type: "ferragem", cost: 0, missingPrice: true, materialName: "Dobradiça X" }],
    },
  });
  check("previsto parcial", r.previstoParcial === true);
  check("sem preço lista os dois", r.semPreco.includes("MDF Carvalho") && r.semPreco.includes("Dobradiça X"), r.semPreco);
  check("fita sem preço sinalizada", r.fitaSemPreco === true && cat(r, "fitas").previsto === null);
  check("labor não informado", r.laborPrevistoInformado === false && cat(r, "maoObra").previsto === null);
  check("sem realizado: desvio null (não −100%)", r.desvioTotal === null);
}

// 5 · Horas sem custo da hora e compra paga ainda "a_comprar".
{
  const r = calcularCustoPrevistoReal({
    ...base, custoOrcadoProposta: 10000, horas: 12, horaCusto: 0,
    compras: [{ item: "Chapa MDF", custo: 4000, status: "a_comprar", pago_em: "2026-12-18T12:00:00Z" }],
  });
  check("horas sem custo sinalizadas e fora do total", r.horasSemCusto === true && r.maoObraHoras === 0);
  check("compra paga conta como realizada", r.comprasRealizadas === 4000 && r.aComprar.n === 0);
  check("desvio mão de obra null sem realizado", cat(r, "maoObra").desvio === null);
}

// 6 · Classificação e regra de compra realizada.
{
  check("categoria gravada vence o texto", classificarCusto("Chapa MDF", "Ferragens", "compra") === "ferragens");
  check("montagem de terceiro em lançamento é mão de obra", classificarCusto("Montador — diária", null, "lancamento") === "maoObra");
  check("terceirização explícita", classificarCusto("Terceirização do corte", null, "lancamento") === "terceirizacao");
  check("compra sem sinal é material", classificarCusto("Item avulso", null, "compra") === "materiais");
  check("lançamento sem sinal é outros", classificarCusto("Despesa do projeto", null, "lancamento") === "outros");
  check("NF conta mesmo a_comprar", compraRealizada({ status: "a_comprar", nf: "55" }) === true);
  check("a_comprar pura não é realizada", compraRealizada({ status: "a_comprar" }) === false);
  check("pedido é realizado", compraRealizada({ status: "pedido" }) === true);
}

// 7 · Realizado abaixo do previsto: desvio negativo, sem inventar margem.
{
  const r = calcularCustoPrevistoReal({
    ...base,
    importacao: { materialCost: 10000, edgeCost: 0, edgeM: 0, hardwareCost: 0, totalCost: 10000, unpriced: [] },
    compras: [{ item: "Chapas", unidade: "chapa", custo: 8000, status: "recebido" }],
  });
  check("desvio −2000 (−20%)", r.desvioTotal === -2000 && perto(r.desvioPctTotal, -0.2, 0.0001), r);
}

console.log(`\n${ok} ok, ${fail} falhou`);
if (fail) process.exit(1);
