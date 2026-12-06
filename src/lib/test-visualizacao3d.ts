// Teste do modo 3D do Projetista leitor (src/lib/visualizacao3d.ts) —
// roda em Node puro (a cena three.js é montada no componente a partir
// destes descritores; aqui se testa a matemática, sem WebGL).
// Compilar: npx tsc src/lib/test-visualizacao3d.ts src/lib/visualizacao3d.ts src/lib/visualizacao.ts src/lib/alertas.ts src/lib/import/xml.ts src/lib/import/index.ts src/lib/import/match.ts --outDir /tmp/vis3d-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/vis3d-teste/test-visualizacao3d.js /caminho/do/xml-teste-alertas.xml
import * as fs from "fs";
import { corPorMaterial, caixas3D, cena3D, PROFUNDIDADE_ILUSTRATIVA_MM } from "./visualizacao3d";
import { agruparVisualizacao } from "./visualizacao";
import { parsePromobXml } from "./import/xml";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// 1 · Cor por família de acabamento (ilustrativa, pelo nome do material).
check("branco vira tom claro", corPorMaterial("MDF BP Branco TX 15mm") === "#efe9df");
check("amadeirado vira tom de madeira", corPorMaterial("MDF BP Carvalho 18mm") === "#a97c50");
check("cinza vira cinza", corPorMaterial("MDF Cinza 15mm") === "#8d9299");
check("preto vira quase preto", corPorMaterial("MDF Preto TX") === "#2e2e33");
check("material desconhecido usa a cor da marca", corPorMaterial("Compensado naval") === "#A85624");
check("material ausente usa a cor da marca", corPorMaterial(null) === "#A85624");
check("cor não depende de maiúscula/minúscula", corPorMaterial("mdf bp BRANCO tx") === "#efe9df");

// 2 · Cena a partir do XML de teste do Promob (o mesmo do teste em
// produção dos alertas, 5 dez 2026): 5 itens, 2 módulos.
const xmlPath = process.argv[2];
const xml = fs.readFileSync(xmlPath, "utf-8");
const parsed = parsePromobXml(xml);
const visParts = parsed.parts.map(p => ({ ...p, ambiente: (p as any).raw?.ambiente ?? null }));
const ambientes = agruparVisualizacao(visParts);
check("agrupa 1 ambiente", ambientes.length === 1, ambientes.map(a => a.ambiente));
check("ambiente tem 2 módulos", ambientes[0].modulos.length === 2, ambientes[0].modulos.map(m => m.nome));
check("Modulo 1: largura 2600, altura 2600, 6 peças", ambientes[0].modulos[0]?.larguraMm === 2600 && ambientes[0].modulos[0]?.alturaMm === 2600 && ambientes[0].modulos[0]?.pecas === 6, ambientes[0].modulos[0]);
check("Modulo 2: largura 600, altura 2900, 2 peças", ambientes[0].modulos[1]?.larguraMm === 600 && ambientes[0].modulos[1]?.alturaMm === 2900 && ambientes[0].modulos[1]?.pecas === 2, ambientes[0].modulos[1]);

// 3 · Caixas 3D: dimensões reais do arquivo, profundidade ilustrativa.
const cenas = caixas3D(ambientes, { Cozinha: 2400 });
check("1 cena (1 ambiente)", cenas.length === 1);
check("2 caixas (1 por módulo)", cenas[0].caixas.length === 2, cenas[0].caixas.map(c => c.nome));
const mod1 = cenas[0].caixas[0];
const mod2 = cenas[0].caixas[1];
check("largura da caixa é a do módulo (2,60 m)", Math.abs(mod1.w - 2.6) < 1e-9, mod1.w);
check("altura da caixa é a maior peça (2,60 m)", Math.abs(mod1.h - 2.6) < 1e-9, mod1.h);
check("Modulo 2: 0,60 m × 2,90 m", Math.abs(mod2.w - 0.6) < 1e-9 && Math.abs(mod2.h - 2.9) < 1e-9, { w: mod2.w, h: mod2.h });
check("profundidade é a ilustrativa (0,60 m)", Math.abs(mod1.d - PROFUNDIDADE_ILUSTRATIVA_MM / 1000) < 1e-9, mod1.d);
check("caixa senta no chão (y = h/2)", Math.abs(mod1.y - mod1.h / 2) < 1e-9, mod1.y);
check("módulos lado a lado sem sobrepor", mod2.x > mod1.x + mod1.w / 2, cenas[0].caixas.map(c => c.x));
check("módulo que excede a parede fica marcado", mod1.excedeParede === true && mod2.excedeParede === false, cenas[0].caixas.map(c => c.excedeParede));
// O módulo 1 (2,60 m) excede a parede de 2,40 m: vermelho, como na 2D.
check("módulo que excede a parede fica vermelho", mod1.cor === "#b3392b", mod1.cor);
check("módulo que cabe usa a cor do acabamento", mod2.cor !== "#b3392b", mod2.cor);
check("largura total desenhada é a soma dos módulos + vão", Math.abs(cenas[0].totalM - 3.28) < 1e-9, cenas[0].totalM);
check("parede registrada na cena", cenas[0].paredeMm === 2400);

// 4 · Atalho das peças direto para a cena.
const direto = cena3D(visParts, { Cozinha: 2400 });
check("atalho monta a mesma cena", direto.length === 1 && direto[0].caixas.length === 2);

// 5 · Peças sem medida não renderizam (não se inventa medida).
const semMedida = caixas3D([{ ambiente: "Cozinha", totalMm: 0, modulos: [{ nome: "Modulo X", ambiente: "Cozinha", larguraMm: 0, alturaMm: 0, pecas: 2, materiais: [], semMedida: true }] }], {});
check("módulo sem medida não vira caixa", semMedida[0].caixas.length === 0);
check("módulo sem medida é listado como sem desenho", semMedida[0].semDesenho.join(",") === "Modulo X");

// 6 · Sem peças, sem cena.
check("sem peças não há caixas", caixas3D([], {}).length === 0);

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
