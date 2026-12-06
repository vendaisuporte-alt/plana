// Teste do desenho responsivo (src/lib/visualizacao.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/test-responsivo.ts src/lib/visualizacao.ts src/lib/alertas.ts src/lib/largura.ts src/lib/import/xml.ts src/lib/import/index.ts src/lib/import/match.ts --outDir /tmp/resp-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/resp-teste/test-responsivo.js
import { viewBoxSvg, escalaParaContainer } from "./visualizacao";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// 1 · viewBox: o SVG passa a escalar com o cartão, em vez de ter largura
// fixa de 760 px (a causa do retângulo sólido em janela estreita).
check("viewBox usa largura e altura naturais", viewBoxSvg(760, 706) === "0 0 760 706");
check("viewBox da elevação com parede", viewBoxSvg(760, 732) === "0 0 760 732");

// 2 · Escala: em janela estreita o desenho encolhe para caber; em
// desktop fica no tamanho natural. O teste em produção foi a 886 px de
// janela (conteúdo ~594 px após a barra lateral de 252 px) e no celular
// (~360 px de conteúdo).
check("desktop (1920 px) não encolhe", escalaParaContainer(1920, 760) === 1);
check("janela estreita (594 px) encolhe para ~0,78", Math.abs(escalaParaContainer(594, 760) - 594 / 760) < 1e-9, escalaParaContainer(594, 760));
check("celular (360 px) encolhe para ~0,47", Math.abs(escalaParaContainer(360, 760) - 360 / 760) < 1e-9, escalaParaContainer(360, 760));
check("abaixo de 0,7 o desenho é considerado reduzido", escalaParaContainer(360, 760) < 0.7 && escalaParaContainer(594, 760) >= 0.7);
check("largura inválida não quebra", escalaParaContainer(0, 760) === 1 && escalaParaContainer(-10, 760) === 1 && escalaParaContainer(500, 0) === 1);

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
