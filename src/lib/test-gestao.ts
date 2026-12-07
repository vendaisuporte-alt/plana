// Teste das regras puras de gestão (src/lib/gestao.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/gestao.ts src/lib/test-gestao.ts --outDir /tmp/gestao-teste --module commonjs --target es2020
// Rodar: node /tmp/gestao-teste/test-gestao.js
import { fmtNumBR, brl2, dataBR, n2, num, fmtDecimalBR } from "./gestao";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// 1 · fmtNumBR: número com 2 casas decimais e separador de milhares
// pt-BR, sem o símbolo da moeda — para campos editáveis (ex.: o total
// da NF na revisão). Bug do teste de estoque de 6 dez 2026: o total da
// NF aparecia como "1438,1" em vez de "1.438,10".
{
  check("1438,1 -> 1.438,10", fmtNumBR(1438.1) === "1.438,10", fmtNumBR(1438.1));
  check("189,9 -> 189,90", fmtNumBR(189.9) === "189,90", fmtNumBR(189.9));
  check("4,75 -> 4,75", fmtNumBR(4.75) === "4,75");
  check("0 -> 0,00", fmtNumBR(0) === "0,00", fmtNumBR(0));
  check("1000000,5 -> 1.000.000,50", fmtNumBR(1000000.5) === "1.000.000,50", fmtNumBR(1000000.5));
  check("2,95568 arredonda para 2,96", fmtNumBR(2.95568) === "2,96", fmtNumBR(2.95568));
  // Ida e volta: o que fmtNumBR escreve, n2() lê de volta.
  check("1.438,10 volta como 1438,1", num(fmtNumBR(1438.1)) === 1438.1, num(fmtNumBR(1438.1)));
  check("189,90 volta como 189,9", num(fmtNumBR(189.9)) === 189.9);
  check("n2 lê 1.438,10", n2("1.438,10") === 1438.1);
}

// 2 · brl2 e dataBR mantêm o comportamento conhecido (trava de regressão).
// (O Intl usa espaço inquebrável entre "R$" e o valor — normalizado aqui.)
{
  const semNbsp = (s: string) => s.replace(/\u00A0/g, " ");
  check("brl2 tem 2 casas", semNbsp(brl2(189.9)) === "R$ 189,90", brl2(189.9));
  check("brl2 com milhares", semNbsp(brl2(1438.1)) === "R$ 1.438,10", brl2(1438.1));
  check("dataBR de data pura", dataBR("2026-12-06") === "06/12/2026");
  check("dataBR vazio -> -", dataBR(null) === "-" && dataBR("") === "-");
}

// 3 · fmtDecimalBR: exibição de DecimalInput — com `decimais`, sempre
// com essas casas (dinheiro na revisão da NF); sem, como digitado.
// Achado do teste do PR #46: 189,9 e 759,6 em vez de 189,90 e 759,60.
{
  check("189,9 com 2 casas -> 189,90", fmtDecimalBR(189.9, 2) === "189,90", fmtDecimalBR(189.9, 2));
  check("759,6 com 2 casas -> 759,60", fmtDecimalBR(759.6, 2) === "759,60", fmtDecimalBR(759.6, 2));
  check("1438,1 com 2 casas -> 1.438,10", fmtDecimalBR(1438.1, 2) === "1.438,10", fmtDecimalBR(1438.1, 2));
  check("sem decimais, como digitado", fmtDecimalBR(189.9) === "189,9" && fmtDecimalBR(2.5) === "2,5");
  check("null -> vazio", fmtDecimalBR(null, 2) === "" && fmtDecimalBR(null) === "");
  check("NaN -> vazio", fmtDecimalBR(NaN, 2) === "");
}

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
if (fail > 0) process.exit(1);
