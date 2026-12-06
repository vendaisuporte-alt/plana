// Teste da visualização do projeto importado (src/lib/visualizacao.ts) —
// roda em Node puro.
// Compilar: npx tsc src/lib/visualizacao.ts src/lib/alertas.ts src/lib/largura.ts src/lib/import/xml.ts src/lib/import/index.ts src/lib/import/match.ts --outDir /tmp/vis-teste --module commonjs --target es2020
// Rodar: node /tmp/vis-teste/test-visualizacao.js /caminho/do/xml-teste-alertas.xml
import * as fs from "fs";
import { agruparVisualizacao, layoutElevacao, layoutBlocos, resumoPecas } from "./visualizacao";
import { parsePromobXml } from "./import/xml";
import { importParts } from "./import";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// 1 · XML de teste do Promob (5 itens, 2 módulos) — o mesmo arquivo usado
// no teste em produção dos alertas (5 dez 2026).
const xmlPath = process.argv[2];
const xml = fs.readFileSync(xmlPath, "utf-8");
const parsed = parsePromobXml(xml);
check("XML: 5 peças lidas", parsed.parts.length === 5, parsed.parts.length);
check("XML: sem avisos", parsed.warnings.length === 0, parsed.warnings);
const amb = agruparVisualizacao(parsed.parts.map(p => ({ ...p, ambiente: p.raw?.ambiente ?? null })));
check("agrupar: 1 ambiente (Cozinha)", amb.length === 1 && amb[0].ambiente === "Cozinha", amb.map(a => a.ambiente));
check("agrupar: 2 módulos", amb[0]?.modulos.length === 2, amb[0]?.modulos.map(m => m.nome));
const mod1 = amb[0]?.modulos.find(m => m.nome === "Modulo 1");
const mod2 = amb[0]?.modulos.find(m => m.nome === "Modulo 2");
// A largura é a EXTERNA (regra única de src/lib/largura.ts): o Modulo 1
// tem a prateleira de 2600 mm entre duas laterais de 15 mm — 2600 + 2×15
// = 2630 mm. Antes, a moda de todas as dimensões dava 2600 mm e o
// alerta de parede dizia "faltam 0,80 m" para o total de 3,20 m; agora
// o total é 3,23 m e faltam 0,83 m na parede de 2,40 m.
check("Modulo 1: largura externa 2630 (2600 + 2×15 da lateral)", mod1?.larguraMm === 2630, mod1?.larguraMm);
check("Modulo 1: altura 2600 (maior peça)", mod1?.alturaMm === 2600, mod1?.alturaMm);
check("Modulo 1: 6 peças (2+3+1)", mod1?.pecas === 6, mod1?.pecas);
check("Modulo 1: 3 tipos de peça", mod1?.tipos === 3, mod1?.tipos);
check("Modulo 2: largura 600", mod2?.larguraMm === 600, mod2?.larguraMm);
check("Modulo 2: altura 2900 (painel)", mod2?.alturaMm === 2900, mod2?.alturaMm);
check("Modulo 2: 2 peças", mod2?.pecas === 2, mod2?.pecas);
check("Modulo 2: 2 tipos de peça", mod2?.tipos === 2, mod2?.tipos);
check("total dos módulos: 3230 mm (3,23 m, igual ao alerta)", amb[0]?.totalMm === 3230, amb[0]?.totalMm);
// Contagem unificada: a importação contava linhas distintas (5) e o
// Projetista contava quantidades (8) — agora as duas telas mostram
// "5 tipos · 8 peças".
const resumo = resumoPecas(parsed.parts);
check("resumo: 5 tipos · 8 peças", resumo.tipos === 5 && resumo.unidades === 8 && resumo.texto === "5 tipos · 8 peças", resumo);
check("resumo: tipos iguais às unidades mostra um número só", resumoPecas([{ qty: 1 }, { qty: 1 }]).texto === "2 peças");
check("resumo: sem peças mostra zero", resumoPecas([]).texto === "0 peças");

// 2 · Elevação 2D com parede de 2,40 m (a mesma do teste em produção).
const elev = layoutElevacao(amb[0], 2400);
check("elevação: 2 retângulos", elev.modulos.length === 2, elev.modulos.length);
check("elevação: Modulo 1 excede a parede", elev.modulos[0]?.excedeParede === true, elev.modulos[0]);
check("elevação: Modulo 2 não excede a parede", elev.modulos[1]?.excedeParede === false, elev.modulos[1]);
check("elevação: retângulos dentro da largura do SVG", elev.modulos.every(m => m.x + m.w <= elev.width), elev.modulos);
check("elevação: parede em px na mesma escala", elev.paredePx !== null && elev.paredePx < elev.width, elev.paredePx);
check("elevação: sem parede, nenhum módulo excede", layoutElevacao(amb[0]).modulos.every(m => !m.excedeParede));

// 3 · Blocos 3D: as mesmas caixas, com profundidade só visual.
const blocos = layoutBlocos(amb[0]);
check("blocos: 2 caixas", blocos.caixas.length === 2, blocos.caixas.length);
check("blocos: face frontal = largura × altura da elevação", blocos.caixas[0]?.frente[1][0] - blocos.caixas[0]?.frente[0][0] === elev.modulos[0]?.w, blocos.caixas[0]?.frente);
check("blocos: profundidade ilustrativa fixa", blocos.profundidadePx === 22, blocos.profundidadePx);

// 4 · CSV no formato OpenCutList (SketchUp): sem módulo no arquivo, vira
// "Sem módulo" — e o desenho continua funcionando.
const csv = [
  "Designation;Quantity;Length;Width;Thickness;Material",
  "Lateral;2;2600;600;15;MDF BP Branco TX",
  "Prateleira;3;2600;500;15;MDF BP Branco TX",
  "Porta;1;600;180;15;MDF BP Branco TX",
].join("\n");
const csvParts = importParts(csv, { unit: "mm" });
check("CSV: 3 tipos de peça lidos", csvParts.parts.length === 3, csvParts.parts.length);
const ambCsv = agruparVisualizacao(csvParts.parts.map(p => ({ ...p, ambiente: null })));
check("CSV: 1 módulo 'Sem módulo'", ambCsv[0]?.modulos.length === 1 && ambCsv[0]?.modulos[0]?.nome === "Sem módulo", ambCsv[0]?.modulos.map(m => m.nome));
// O CSV nomeia as peças genericamente ("Peça 1", "Peça 2") — a
// designação (Lateral, Prateleira) fica só em raw.Designation, então a
// regra não enxerga os papéis e cai no fallback (moda de todas as
// dimensões = 2600). A espessura da lateral não pode ser somada sem
// saber qual peça é lateral — mudar o nome no importador CSV é outro
// trabalho, fora desta correção.
check("CSV: largura 2600, altura 2600", ambCsv[0]?.modulos[0]?.larguraMm === 2600 && ambCsv[0]?.modulos[0]?.alturaMm === 2600, ambCsv[0]?.modulos[0]);

// 5 · Peça sem medida: não entra no desenho, mas o módulo avisa.
const comFalha = agruparVisualizacao([
  { name: "MOD-LATERAL", module: "Modulo 1", material: "MDF BP Branco TX", length_mm: 2600, width_mm: 600, qty: 2, ambiente: "Cozinha" },
  { name: "Peça sem medida", module: "Modulo 1", material: null, length_mm: 0, width_mm: 0, qty: 1, ambiente: "Cozinha" },
]);
check("sem medida: módulo marcado semMedida", comFalha[0]?.modulos[0]?.semMedida === true, comFalha[0]?.modulos[0]);
// Módulo só com lateral (sem peça horizontal e sem peça não-lateral): a
// largura não pode ser estimada — 0, em vez de inventar uma largura a
// partir da altura/profundidade da lateral. O módulo vai para
// semDesenho no 3D e não some da lista: ele aparece marcado sem medida.
check("sem medida: sem peça horizontal, largura 0 (não inventa)", comFalha[0]?.modulos[0]?.larguraMm === 0, comFalha[0]?.modulos[0]?.larguraMm);

console.log(`\n${ok} ok, ${fail} falhou`);
process.exit(fail ? 1 : 0);
