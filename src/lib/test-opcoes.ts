// Teste das regras de opção A/B e com/sem montagem (src/lib/opcoes.ts) —
// roda em Node puro.
// Compilar: npx tsc src/lib/opcoes.ts src/lib/pricing.ts src/lib/gestao.ts --outDir /tmp/opcoes-teste --module commonjs --target es2020
// Rodar: node /tmp/opcoes-teste/test-opcoes.js
import { calcularOpcao, variantesDaProposta, resumoEscolha, familiaAcabamento, materialEntraNaLista, descontoValido, DESCONTO_SEM_MONTAGEM_PADRAO, OpcaoOrcamento } from "./opcoes";
import { DEFAULT_TABLE, DEFAULT_PARAMS, Room } from "./pricing";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}
const perto = (a: number | null | undefined, b: number, tol = 0.01) => a != null && Math.abs(a - b) <= tol;

// Orçamento de exemplo: Cozinha 6 m, MDF BP branco (1250) + fábrica e
// montagem 420/m. Custo = 6×1250 + 6×420 = 10.020. Com margem 28%,
// RT 8%, impostos 6%, vendedor 3% (fator 0,55): preço = 10.020/0,55.
const cozinha: Room = { n: "Cozinha", ml: 6, ac: "MDF BP branco ou cinza", fp: false, led: false, gav: 0 };
const base: OpcaoOrcamento = { id: "A", nome: "Opção A", rooms: [cozinha], params: DEFAULT_PARAMS, comMontagem: true, descontoSemMontagem: 20 };

// 1 · Opção com montagem: preço normal do orçamento.
{
  const c = calcularOpcao(base, DEFAULT_TABLE);
  check("com montagem: preço = 10020/0,55", c !== null && perto(c.precoComMontagem, 18218.18), c?.precoComMontagem);
  check("com montagem: preço vigente = com montagem", c?.preco === c?.precoComMontagem);
  check("com montagem: custo 10020", c?.custo === 10020, c?.custo);
  check("com montagem: lucro = preço × 28%", c !== null && perto(c.lucro, 5101.09), c?.lucro);
}

// 2 · Sem montagem: desconto de 20% sobre o preço final.
{
  const c = calcularOpcao({ ...base, comMontagem: false }, DEFAULT_TABLE);
  check("sem montagem: preço = 18218,18 × 0,8", c !== null && perto(c.precoSemMontagem, 14574.54), c?.precoSemMontagem);
  check("sem montagem: preço vigente = sem montagem", c?.preco === c?.precoSemMontagem);
  check("sem montagem: custo não muda", c?.custo === 10020, c?.custo);
  check("sem montagem: lucro menor que com montagem", (c?.lucro ?? 0) < 5101.09, c?.lucro);
}

// 3 · Desconto configurável e limites.
{
  const c10 = calcularOpcao({ ...base, comMontagem: false, descontoSemMontagem: 10 }, DEFAULT_TABLE);
  check("desconto 10%: preço = × 0,9", c10 !== null && perto(c10.precoSemMontagem, 16396.36), c10?.precoSemMontagem);
  check("desconto 0: preço igual ao com montagem", calcularOpcao({ ...base, comMontagem: false, descontoSemMontagem: 0 }, DEFAULT_TABLE)?.precoSemMontagem === calcularOpcao(base, DEFAULT_TABLE)?.precoComMontagem);
  check("desconto inválido (NaN) volta ao padrão 20", descontoValido(NaN) === DESCONTO_SEM_MONTAGEM_PADRAO);
  check("desconto 150 trava em 90", descontoValido(150) === 90);
  check("desconto negativo vira 0", descontoValido(-5) === 0);
}

// 4 · Percentuais somando mais de 95% não calculam (mesma regra do orçamento).
{
  const c = calcularOpcao({ ...base, params: { ...DEFAULT_PARAMS, mg: 90, rt: 8, im: 6, vd: 3 } }, DEFAULT_TABLE);
  check("percentuais > 95%: null", c === null);
}

// 5 · Opção B com acabamento diferente tem preço diferente.
{
  const b: OpcaoOrcamento = { id: "B", nome: "Opção B", rooms: [{ ...cozinha, ac: "MDF AD amadeirado" }], params: DEFAULT_PARAMS, comMontagem: true, descontoSemMontagem: 20 };
  const ca = calcularOpcao(base, DEFAULT_TABLE), cb = calcularOpcao(b, DEFAULT_TABLE);
  check("B amadeirado custa mais que A BP branco", (cb?.preco ?? 0) > (ca?.preco ?? 0), { a: ca?.preco, b: cb?.preco });
  // Custo B = 6×1780 + 6×420 = 13.200; preço = 13.200/0,55 = 24.000.
  check("B: preço = 13200/0,55", cb !== null && perto(cb.preco, 24000), cb?.preco);
}

// 6 · Variantes da proposta pública (a partir dos preços gravados).
{
  const a = calcularOpcao(base, DEFAULT_TABLE)!;
  const b = calcularOpcao({ ...base, id: "B", nome: "Opção B", rooms: [{ ...cozinha, ac: "Laca ou PU premium" }] }, DEFAULT_TABLE)!;
  const v1 = variantesDaProposta([a]);
  check("só A: 2 variantes (com e sem montagem)", v1.length === 2 && v1[0].comMontagem && !v1[1].comMontagem);
  const v2 = variantesDaProposta([a, b]);
  check("A+B: 4 variantes", v2.length === 4);
  check("variante B sem montagem = 20% abaixo", perto(v2.find(v => v.opcao === "B" && !v.comMontagem)?.preco, (b.precoComMontagem * 0.8)), v2);
  check("sem opções: nenhuma variante", variantesDaProposta(null).length === 0);
}

// 7 · Resumo da escolha.
{
  check("resumo B sem montagem", resumoEscolha({ opcao: "B", comMontagem: false }, [base, { ...base, id: "B", nome: "Opção B" }]) === "Opção B · sem montagem");
  check("sem escolha: texto vazio", resumoEscolha(null) === "");
}

// 8 · Família de acabamento.
{
  check("MDF BP branco → bp", familiaAcabamento("MDF BP branco ou cinza") === "bp");
  check("MDF BP Carvalho 18mm → bp", familiaAcabamento("MDF BP Carvalho 18mm") === "bp");
  check("MDF AD amadeirado → ad", familiaAcabamento("MDF AD amadeirado") === "ad");
  check("Laca ou PU premium → laca", familiaAcabamento("Laca ou PU premium") === "laca");
  check("Dobradiça → null", familiaAcabamento("Dobradiça caneco 35mm") === null);
  check("Fita de borda → null", familiaAcabamento("Fita de borda branca 22mm") === null);
  check("vazio → null", familiaAcabamento("") === null);
}

// 9 · Lista de compras: só as chapas da opção escolhida entram.
{
  const roomsA = [cozinha]; // BP branco
  const roomsB = [{ ...cozinha, ac: "MDF AD amadeirado" }];
  check("chapa BP entra na opção BP", materialEntraNaLista("MDF BP Carvalho 18mm", "chapa", roomsA).entra);
  check("chapa AD não entra na opção BP", !materialEntraNaLista("MDF AD amadeirado 15mm", "chapa", roomsA).entra);
  check("chapa AD entra na opção AD", materialEntraNaLista("MDF AD amadeirado 15mm", "chapa", roomsB).entra);
  check("ferragem entra sempre", materialEntraNaLista("Dobradiça caneco 35mm", "ferragem", roomsA).entra);
  check("fita entra sempre", materialEntraNaLista("Fita de borda branca 22mm", "fita", roomsA).entra);
  check("material sem família entra (não excluir por dúvida)", materialEntraNaLista("Chapa compensado 15mm", "chapa", roomsA).entra);
  check("opção sem acabamento identificável: tudo entra", materialEntraNaLista("MDF AD amadeirado 15mm", "chapa", [{ ...cozinha, ac: "Acabamento especial" }]).entra);
  const fora = materialEntraNaLista("MDF AD amadeirado 15mm", "chapa", roomsA);
  check("exclusão explica o motivo", !fora.entra && fora.motivo.includes("AD"), fora.motivo);
}

console.log(`\n${ok} ok, ${fail} falhou`);
if (fail) process.exit(1);
