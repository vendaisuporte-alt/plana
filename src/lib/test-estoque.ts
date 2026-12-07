// Teste das regras de estoque (src/lib/estoque.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/estoque.ts src/lib/gestao.ts src/lib/test-estoque.ts --outDir /tmp/estoque-teste --module commonjs --target es2020
// Rodar: node /tmp/estoque-teste/test-estoque.js
import {
  efeitoMovimentacao, saldoPorMaterial, saldoMaterial, custoMedioPonderado,
  valorEmEstoque, valorTotalEstoque, itensBaixaDoPlano, planejarBaixa,
  jaBaixado, chaveEntradaNf, jaExisteEntradaNf, normalizarUnidadeNf,
  type Movimentacao, type GrupoPlano, type ItemBaixa,
} from "./estoque";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}
const perto = (a: number | null | undefined, b: number, tol = 0.01) => a != null && Math.abs(a - b) <= tol;
const M1 = "mat-1", M2 = "mat-2";

// 1 · Efeito: entrada soma, saída subtrai, ajuste soma com sinal.
{
  const e: Movimentacao = { material_id: M1, type: "entrada", quantity: 10, source: "nf" };
  const s: Movimentacao = { material_id: M1, type: "saida", quantity: 3, source: "projeto" };
  const a1: Movimentacao = { material_id: M1, type: "ajuste", quantity: 2, source: "ajuste" };
  const a2: Movimentacao = { material_id: M1, type: "ajuste", quantity: -1, source: "ajuste" };
  check("entrada soma 10", efeitoMovimentacao(e) === 10);
  check("saída subtrai 3", efeitoMovimentacao(s) === -3);
  check("ajuste +2 soma", efeitoMovimentacao(a1) === 2);
  check("ajuste -1 subtrai", efeitoMovimentacao(a2) === -1);
}

// 2 · Saldo: entradas 10 − saídas 3 + ajustes (+2 −1) = 8.
{
  const movs: Movimentacao[] = [
    { material_id: M1, type: "entrada", quantity: 10, source: "nf", created_at: "2026-12-01T10:00:00Z" },
    { material_id: M1, type: "saida", quantity: 3, source: "projeto", created_at: "2026-12-02T10:00:00Z" },
    { material_id: M1, type: "ajuste", quantity: 2, source: "ajuste", created_at: "2026-12-03T10:00:00Z" },
    { material_id: M1, type: "ajuste", quantity: -1, source: "ajuste", created_at: "2026-12-04T10:00:00Z" },
    { material_id: M2, type: "entrada", quantity: 5, source: "compra", created_at: "2026-12-01T10:00:00Z" },
  ];
  const s1 = saldoMaterial(movs, M1);
  check("saldo M1 = 8", s1.quantidade === 8, s1);
  check("entradas M1 = 10", s1.entradas === 10, s1);
  check("saídas M1 = 3", s1.saidas === 3, s1);
  check("última movimentação é o ajuste de 04/12", s1.ultima?.created_at === "2026-12-04T10:00:00Z", s1.ultima);
  check("saldo M2 = 5", saldoMaterial(movs, M2).quantidade === 5);
  check("saldoPorMaterial tem 2 materiais", saldoPorMaterial(movs).size === 2);
}

// 3 · Estoque inicial zero: material sem movimentação não inventa quantidade.
{
  const s = saldoMaterial([], "mat-novo");
  check("sem movimentação: quantidade 0", s.quantidade === 0, s);
  check("sem movimentação: sem última", s.ultima === null);
  check("sem movimentação: custo médio null", custoMedioPonderado([], "mat-novo") === null);
  check("sem movimentação: valor null (mostra —)", valorEmEstoque(0, null) === null);
}

// 4 · Custo médio ponderado: 4×R$100 + 6×R$150 = R$130; valor 8×130 = R$1.040.
{
  const movs: Movimentacao[] = [
    { material_id: M1, type: "entrada", quantity: 4, unit_cost: 100, source: "nf" },
    { material_id: M1, type: "entrada", quantity: 6, unit_cost: 150, source: "compra" },
    // Entrada sem custo não entra na média nem no total.
    { material_id: M1, type: "entrada", quantity: 100, unit_cost: null, source: "ajuste" },
    // Saída não entra na média (o custo é o das entradas).
    { material_id: M1, type: "saida", quantity: 2, unit_cost: 999, source: "projeto" },
  ];
  const medio = custoMedioPonderado(movs, M1);
  check("custo médio ponderado = 130", perto(medio, 130), medio);
  check("valor em estoque 8 × 130 = 1040", valorEmEstoque(8, medio) === 1040);
  check("valor sem custo conhecido = null", valorEmEstoque(8, null) === null);
  check("valor com quantidade zero = 0", valorEmEstoque(0, 130) === 0);
}

// 5 · Valor total: round2 por linha ANTES de somar (regra do PR #41).
{
  // 3 × 13,427275 = 40.281,825 → por linha R$ 13.427,28, total R$ 40.281,84.
  const r = valorTotalEstoque([
    { quantidade: 1, custoMedio: 13427.275 },
    { quantidade: 1, custoMedio: 13427.275 },
    { quantidade: 1, custoMedio: 13427.275 },
    { quantidade: 2, custoMedio: null }, // sem custo: não entra no total, conta como sem custo
  ]);
  check("total soma linhas arredondadas (40281,84)", perto(r.total, 40281.84), r);
  check("1 material sem custo contado", r.semCusto === 1, r);
}

// 6 · Itens da baixa a partir do plano: chapa → chapas, ferragem → peças, fita → metros.
{
  const groups: GrupoPlano[] = [
    { materialId: "m-chapa", materialName: "MDF BP Branco TX", type: "chapa", sheets: 4, qty: 33, edgeM: 12.5 },
    { materialId: "m-fer", materialName: "Dobradiça caneco", type: "ferragem", sheets: 0, qty: 12, edgeM: 0 },
    { materialId: "m-fita", materialName: "Fita de borda branca", type: "fita", sheets: 0, qty: 0, edgeM: 48.35 },
    { materialId: null, materialName: "Sem material", type: "chapa", sheets: 2, qty: 5, edgeM: 0 },
    { materialId: "m-zero", materialName: "Chapa zerada", type: "chapa", sheets: 0, qty: 0, edgeM: 0 },
  ];
  const itens = itensBaixaDoPlano(groups);
  check("3 itens (sem material e zerado ficam fora)", itens.length === 3, itens);
  check("chapa baixa 4 chapas", itens[0]?.quantidade === 4 && itens[0]?.unit === "chapa", itens[0]);
  check("ferragem baixa 12 un", itens[1]?.quantidade === 12 && itens[1]?.unit === "un", itens[1]);
  check("fita baixa 48,4 m (1 casa)", itens[2]?.quantidade === 48.4 && itens[2]?.unit === "m", itens[2]);
}

// 7 · Planejar baixa: insuficiente não é baixado e volta com o quanto falta.
{
  const movs: Movimentacao[] = [
    { material_id: "m-chapa", type: "entrada", quantity: 3, source: "nf" },
    { material_id: "m-fer", type: "entrada", quantity: 20, source: "nf" },
  ];
  const saldos = saldoPorMaterial(movs);
  const p = planejarBaixa([
    { material_id: "m-chapa", materialName: "MDF", quantidade: 5, unit: "chapa" },
    { material_id: "m-fer", materialName: "Dobradiça", quantidade: 12, unit: "un" },
    { material_id: "m-falta", materialName: "Sem estoque", quantidade: 1, unit: "un" },
  ], saldos);
  check("1 baixável (ferragem)", p.baixaveis.length === 1 && p.baixaveis[0].material_id === "m-fer", p);
  check("2 insuficientes", p.insuficientes.length === 2, p);
  check("chapa: falta 2 (5 − 3)", p.insuficientes[0]?.falta === 2 && p.insuficientes[0]?.emEstoque === 3, p.insuficientes[0]);
  check("sem estoque: falta 1, em estoque 0", p.insuficientes[1]?.falta === 1 && p.insuficientes[1]?.emEstoque === 0, p.insuficientes[1]);
}

// 8 · Idempotência da baixa: projeto que já baixou o material não baixa de novo.
{
  const movs: Movimentacao[] = [
    { material_id: M1, type: "saida", quantity: 4, source: "projeto", source_id: "proj-1", project_id: "proj-1" },
    { material_id: M1, type: "saida", quantity: 2, source: "projeto", source_id: "proj-2", project_id: "proj-2" },
  ];
  check("proj-1 já baixou M1", jaBaixado(movs, "proj-1", M1) === true);
  check("proj-3 ainda não baixou M1", jaBaixado(movs, "proj-3", M1) === false);
  check("proj-1 não baixou M2", jaBaixado(movs, "proj-1", M2) === false);
}

// 9 · Idempotência da NF: mesma chave não entra 2×; NF diferente entra.
{
  const chave = chaveEntradaNf({ dataEmissao: "2026-12-05", numero: "123456", material_id: M1, valorTotal: 759.6 });
  const movs: Movimentacao[] = [
    { material_id: M1, type: "entrada", quantity: 4, source: "nf", source_id: chave },
  ];
  check("mesma NF + material: já existe", jaExisteEntradaNf(movs, chave, M1) === true);
  const outra = chaveEntradaNf({ dataEmissao: "2026-12-06", numero: "123457", material_id: M1, valorTotal: 759.6 });
  check("outra NF: não existe", jaExisteEntradaNf(movs, outra, M1) === false);
  check("mesma NF, outro material: não existe", jaExisteEntradaNf(movs, chave, M2) === false);
  check("chave estável", chaveEntradaNf({ dataEmissao: "2026-12-05", numero: "123456", material_id: M1, valorTotal: 759.6 }) === chave);
}

// 10 · Normalização da unidade da NF.
{
  check("CH → chapa", normalizarUnidadeNf("CH") === "chapa");
  check("M → m", normalizarUnidadeNf("M") === "m");
  check("UN → un", normalizarUnidadeNf("UN") === "un");
  check("M2 → m2", normalizarUnidadeNf("M2") === "m2");
  check("vazia → un", normalizarUnidadeNf("") === "un");
}

// 11 · Fluxo da baixa como a rota POST /api/estoque/baixa faz:
// pedidos -> tira os já baixados -> planejarBaixa -> só os baixáveis
// entram no insert; os insuficientes voltam listados com o quanto falta
// (e nunca entram no insert). Cenário do teste de produção de 6 dez 2026
// (Branco 4 de 8, Carvalho 1 de 2) + um item sem estoque e um exato.
{
  const movs: Movimentacao[] = [
    { material_id: "m-branco", type: "entrada", quantity: 4, source: "inicial" },
    { material_id: "m-branco", type: "entrada", quantity: 4, source: "nf" },
    { material_id: "m-carvalho", type: "entrada", quantity: 2, source: "nf" },
    { material_id: "m-dob", type: "entrada", quantity: 20, source: "nf" },
    { material_id: "m-carvalho", type: "saida", quantity: 1, source: "projeto", source_id: "proj-1", project_id: "proj-1" },
  ];
  const pedidos: ItemBaixa[] = [
    { material_id: "m-branco", materialName: "MDF BP Branco TX", quantidade: 4, unit: "chapa" },
    { material_id: "m-carvalho", materialName: "MDF BP Carvalho", quantidade: 1, unit: "chapa" },
    { material_id: "m-dob", materialName: "Dobradiça caneco", quantidade: 20, unit: "un" },
    { material_id: "m-falta", materialName: "Fita sem estoque", quantidade: 5, unit: "m" },
  ];
  const saldos = saldoPorMaterial(movs);
  const ja = pedidos.filter(x => jaBaixado(movs, "proj-1", x.material_id));
  const restantes = pedidos.filter(x => !jaBaixado(movs, "proj-1", x.material_id));
  const { baixaveis, insuficientes } = planejarBaixa(restantes, saldos);
  check("carvalho já baixado sai dos pedidos", ja.length === 1 && ja[0].material_id === "m-carvalho", ja);
  check("2 baixáveis (branco + dobradiça exata)", baixaveis.length === 2, baixaveis);
  check("1 insuficiente (fita, estoque zero)", insuficientes.length === 1 && insuficientes[0].item.material_id === "m-falta", insuficientes);
  check("insuficiente: falta 5, em estoque 0", insuficientes[0]?.falta === 5 && insuficientes[0]?.emEstoque === 0, insuficientes[0]);
  check("o insert só leva os baixáveis", baixaveis.every(b => b.material_id !== "m-falta" && b.material_id !== "m-carvalho"), baixaveis);
  check("branco: estoque 8, precisa 4", saldos.get("m-branco")?.quantidade === 8);
}

// 12 · Fronteira e decimais: estoque igual à necessidade baixa;
// fita em metros com 1 casa decimal.
{
  const movs: Movimentacao[] = [
    { material_id: "m-fita", type: "entrada", quantity: 50, source: "nf" },
    { material_id: "m-fita2", type: "entrada", quantity: 48.3, source: "nf" },
  ];
  const saldos = saldoPorMaterial(movs);
  const p = planejarBaixa([
    { material_id: "m-fita", materialName: "Fita", quantidade: 48.4, unit: "m" },
    { material_id: "m-fita2", materialName: "Fita 2", quantidade: 48.4, unit: "m" },
  ], saldos);
  check("48,4 de 50 baixa", p.baixaveis.length === 1 && p.baixaveis[0].material_id === "m-fita", p);
  check("48,4 de 48,3: falta 0,1", p.insuficientes.length === 1 && p.insuficientes[0]?.falta === 0.1 && p.insuficientes[0]?.emEstoque === 48.3, p.insuficientes[0]);
}

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
if (fail > 0) process.exit(1);
