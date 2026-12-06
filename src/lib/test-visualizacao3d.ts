// Teste da montagem 3D fiel do Projetista leitor (src/lib/montagem3d.ts) —
// roda em Node puro (a cena three.js é montada no componente a partir
// destes descritores; aqui se testa a matemática, sem WebGL).
// Compilar: npx tsc src/lib/test-visualizacao3d.ts src/lib/montagem3d.ts src/lib/visualizacao.ts src/lib/alertas.ts src/lib/import/xml.ts src/lib/import/index.ts src/lib/import/match.ts --outDir /tmp/vis3d-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/vis3d-teste/test-visualizacao3d.js samples/xml-teste-cozinha-completa.xml
import * as fs from "fs";
import {
  classificarPeca, montarMoveis, larguraInternaModulo, paletaDeMaterial,
  corPorMaterial, enquadrarCamera, PROFUNDIDADE_ILUSTRATIVA_MM,
} from "./montagem3d";
import { agruparVisualizacao, resumoPecas } from "./visualizacao";
import { parsePromobXml } from "./import/xml";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}
const perto = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;

// 1 · Classificação do papel da peça pelo nome/descrição.
check("lateral pelo nome", classificarPeca("LATERAL-TORRE-ESQ", "Lateral torre esquerda").papel === "lateral");
check("tampo pelo nome", classificarPeca("TAMPO-TORRE", "Tampo torre").papel === "tampo");
check("base pelo nome", classificarPeca("BASE-BALCAO", "Base balcao").papel === "base");
check("fundo pelo nome", classificarPeca("FUNDO-TORRE", "Fundo torre").papel === "fundo");
check("porta pelo nome", classificarPeca("PORTA-BALCAO-ESQ", "Porta balcao esquerda").papel === "porta");
check("frente de gaveta pelo nome", classificarPeca("FRENTE-GAVETA-1", "Frente de gaveta 1").papel === "frente_gaveta");
check("prateleira pelo nome", classificarPeca("PRATELEIRA-TORRE", "Prateleira torre").papel === "prateleira");
check("fundo de gaveta não vira fundo do módulo", classificarPeca("FUNDO-GAVETA", "Fundo de gaveta").papel === "outra");
check("tamponamento é lateral, não tampo", classificarPeca("TAMPONAMENTO", "Tamponamento lateral").papel === "lateral");
check("ferragem não é painel", classificarPeca("PUXADOR-BARRA-128", "Puxador barra 128mm").papel === "ferragem");
check("nome sem papel claro fica sem posição", classificarPeca("XYZ-123", "Peca qualquer").papel === "outra");

// 2 · Paleta procedural a partir do nome do material (sempre aproximação).
check("branco vira tom claro", paletaDeMaterial("MDF BP Branco TX").base === "#f1ece1");
check("carvalho vira tom de madeira", paletaDeMaterial("MDF BP Carvalho").base === "#b08254");
check("cinza vira cinza", paletaDeMaterial("MDF Cinza").base === "#9a9da3");
check("preto vira quase preto", paletaDeMaterial("MDF Preto TX").base === "#26262b");
check("material desconhecido usa a cor da marca", paletaDeMaterial("Compensado naval").base === "#A85624");
check("material ausente usa a cor da marca", paletaDeMaterial(null).base === "#A85624");
check("cor não depende de maiúscula/minúscula", paletaDeMaterial("mdf bp BRANCO tx").base === "#f1ece1");
check("toda cor é aproximação declarada", paletaDeMaterial("MDF BP Carvalho").aproximacao === true);
check("fita de borda é um tom mais escuro da mesma cor", paletaDeMaterial("MDF BP Carvalho").fita !== paletaDeMaterial("MDF BP Carvalho").base);
check("corPorMaterial segue a paleta", corPorMaterial("MDF BP Carvalho") === "#b08254");

// 3 · Leitura do XML complexo (cozinha completa): 31 tipos, 33 peças,
// 4 ferragens, sem avisos.
const xmlPath = process.argv[2];
if (!xmlPath) { console.log("uso: node test-visualizacao3d.js samples/xml-teste-cozinha-completa.xml"); process.exit(1); }
const xml = fs.readFileSync(xmlPath, "utf-8");
const parsed = parsePromobXml(xml);
check("XML complexo: 31 peças (tipos)", parsed.parts.length === 31, parsed.parts.length);
check("XML complexo: sem avisos", parsed.warnings.length === 0, parsed.warnings);
check("XML complexo: 4 ferragens", parsed.hardware.length === 4, parsed.hardware);
check("ferragem: 6 puxadores de 128 mm", parsed.hardware.find(h => h.name === "Puxador barra 128mm")?.qty === 6, parsed.hardware);
check("ferragem: 3 puxadores de 96 mm", parsed.hardware.find(h => h.name === "Puxador barra 96mm")?.qty === 3, parsed.hardware);
check("ferragem: 12 dobradiças", parsed.hardware.find(h => /dobradic/i.test(h.name))?.qty === 12, parsed.hardware);
check("ferragem: 6 corrediças", parsed.hardware.find(h => /corredic/i.test(h.name))?.qty === 6, parsed.hardware);

// 4 · Agrupamento: 1 ambiente, 4 módulos, contagem unificada.
const visParts = parsed.parts.map(p => ({
  ...p, ambiente: (p as any).raw?.ambiente ?? "Cozinha",
  descricao: (p as any).raw?.DESCRICAO ?? null, raw: (p as any).raw ?? null,
}));
const resumo = resumoPecas(visParts);
check("resumo: 31 tipos · 33 peças", resumo.tipos === 31 && resumo.unidades === 33 && resumo.texto === "31 tipos · 33 peças", resumo);
const ambientes = agruparVisualizacao(visParts);
check("agrupa 1 ambiente", ambientes.length === 1, ambientes.map(a => a.ambiente));
check("ambiente tem 4 módulos", ambientes[0].modulos.length === 4, ambientes[0].modulos.map(m => m.nome));
const mod = (nome: string) => ambientes[0].modulos.find(m => m.nome === nome)!;
// A largura estimada (moda sem as laterais) é a dos alertas: a tolerância
// de ±5 mm da moda agrupa 560 e 564 na Torre e o desempate fica com o
// menor (560); no Aéreo o empate cai na profundidade (350 mm) e no
// Gaveteiro a frente de gaveta (396 mm) se repete mais que o tampo
// (364 mm) — é a estimativa conhecida, e o 3D pode diferir dela em
// poucos milímetros (ver larguraInternaModulo).
check("Torre: estimativa 560 (±5 mm agrupa 560/564), altura 2100, 8 tipos · 10 peças", mod("Torre").larguraMm === 560 && mod("Torre").alturaMm === 2100 && mod("Torre").tipos === 8 && mod("Torre").pecas === 10, mod("Torre"));
check("Balcao: estimativa 1164, altura 720, 8 tipos · 8 peças", mod("Balcao").larguraMm === 1164 && mod("Balcao").alturaMm === 720 && mod("Balcao").tipos === 8 && mod("Balcao").pecas === 8, mod("Balcao"));
check("Aereo: estimativa 350 (empate), altura 700", mod("Aereo").larguraMm === 350 && mod("Aereo").alturaMm === 700, mod("Aereo"));
check("Gaveteiro: estimativa 396 (frente repete), altura 720", mod("Gaveteiro").larguraMm === 396 && mod("Gaveteiro").alturaMm === 720, mod("Gaveteiro"));

// 5 · Largura interna do 3D (peças horizontais): corrige os dois casos
// em que a moda erra.
const porModulo = (nome: string) => visParts.filter(p => p.module === nome);
check("largura interna Torre 564", larguraInternaModulo(porModulo("Torre")) === 564);
check("largura interna Balcao 1164", larguraInternaModulo(porModulo("Balcao")) === 1164);
check("largura interna Aereo 864 (não 350)", larguraInternaModulo(porModulo("Aereo")) === 864);
check("largura interna Gaveteiro 364 (não 396)", larguraInternaModulo(porModulo("Gaveteiro")) === 364);

// 6 · Montagem 3D com as ferragens do arquivo.
const cenas = montarMoveis(visParts, { Cozinha: 2400 }, parsed.hardware);
check("1 cena (1 ambiente)", cenas.length === 1);
check("4 módulos montados", cenas[0].modulos.length === 4, cenas[0].modulos.map(m => m.nome));
check("nenhum módulo sem desenho", cenas[0].semDesenho.length === 0, cenas[0].semDesenho);
const m3 = (nome: string) => cenas[0].modulos.find(m => m.nome === nome)!;
check("Torre: 0,60 m externo × 2,10 m × 0,58 m", m3("Torre").larguraExternaMm === 600 && m3("Torre").alturaMm === 2100 && m3("Torre").profundidadeMm === 580, m3("Torre"));
check("Balcao: 1,20 m externo × 0,72 m × 0,56 m", m3("Balcao").larguraExternaMm === 1200 && m3("Balcao").alturaMm === 720 && m3("Balcao").profundidadeMm === 560, m3("Balcao"));
check("Aereo: 0,90 m externo × 0,70 m × 0,35 m", m3("Aereo").larguraExternaMm === 900 && m3("Aereo").alturaMm === 700 && m3("Aereo").profundidadeMm === 350, m3("Aereo"));
check("Gaveteiro: 0,40 m externo × 0,72 m × 0,56 m", m3("Gaveteiro").larguraExternaMm === 400 && m3("Gaveteiro").alturaMm === 720 && m3("Gaveteiro").profundidadeMm === 560, m3("Gaveteiro"));
check("profundidade vem do arquivo (não ilustrativa)", cenas[0].modulos.every(m => m.profundidadeIlustrativa === false));
const paineis = cenas[0].modulos.flatMap(m => m.paineis);
check("33 painéis desenhados (um por peça)", paineis.length === 33, paineis.length);
check("Torre: 10 painéis (2 lat + tampo + base + fundo + 3 prat + 2 portas)", m3("Torre").paineis.length === 10, m3("Torre").paineis.map(p => p.papel));
check("Balcao: 8 painéis", m3("Balcao").paineis.length === 8);
check("Aereo: 7 painéis", m3("Aereo").paineis.length === 7);
check("Gaveteiro: 8 painéis (2 lat + tampo + base + fundo + 3 frentes)", m3("Gaveteiro").paineis.length === 8, m3("Gaveteiro").paineis.map(p => p.papel));
check("nenhuma peça ficou sem posição", cenas[0].modulos.every(m => m.semPosicao.length === 0), cenas[0].modulos.map(m => m.semPosicao));
// Portas da Torre: empilhadas, cobrindo a frente inteira (0 a 2,10 m).
const portasTorre = m3("Torre").paineis.filter(p => p.papel === "porta");
check("Torre: 2 portas", portasTorre.length === 2);
check("porta da Torre: 0,596 m × 1,049 m", portasTorre.every(p => perto(p.w, 0.596) && perto(p.h, 1.049)), portasTorre);
check("portas da Torre cobrem a frente (0 a 2,10 m)", Math.min(...portasTorre.map(p => p.y - p.h / 2)) >= -0.001 && Math.max(...portasTorre.map(p => p.y + p.h / 2)) <= 2.101, portasTorre.map(p => p.y));
// Portas do Balcão: lado a lado, mesma altura.
const portasBalcao = m3("Balcao").paineis.filter(p => p.papel === "porta");
check("Balcao: 2 portas lado a lado", portasBalcao.length === 2 && Math.abs(portasBalcao[0].y - portasBalcao[1].y) < 1e-9 && Math.abs(portasBalcao[0].x - portasBalcao[1].x) > 0.5, portasBalcao.map(p => p.x));
// Frentes do Gaveteiro: 3, empilhadas.
const frentesGav = m3("Gaveteiro").paineis.filter(p => p.papel === "frente_gaveta");
check("Gaveteiro: 3 frentes de gaveta empilhadas", frentesGav.length === 3 && new Set(frentesGav.map(p => p.y.toFixed(3))).size === 3, frentesGav.map(p => p.y));
// Prateleiras da Torre: 3, em alturas diferentes, entre base e tampo.
const pratsTorre = m3("Torre").paineis.filter(p => p.papel === "prateleira");
check("Torre: 3 prateleiras em alturas diferentes", pratsTorre.length === 3 && new Set(pratsTorre.map(p => p.y.toFixed(3))).size === 3, pratsTorre.map(p => p.y));
// Nenhum painel abaixo do chão ou acima do módulo.
check("nenhum painel abaixo do chão", paineis.every(p => p.y - p.h / 2 >= -0.001), paineis.filter(p => p.y - p.h / 2 < -0.001));
check("nenhum painel acima da altura do módulo", paineis.every(p => p.y + p.h / 2 <= 2.101), paineis.filter(p => p.y + p.h / 2 > 2.101));
// Puxadores: 9 (6 portas + 3 gavetas), os dois modelos do arquivo somam.
const pux = cenas[0].modulos.flatMap(m => m.puxadores);
check("9 puxadores (6 portas + 3 gavetas)", pux.length === 9, pux.length);
check("puxadores de porta são verticais", pux.filter(p => p.orientacao === "vertical").length === 6);
check("puxadores de gaveta são horizontais", pux.filter(p => p.orientacao === "horizontal").length === 3);
check("puxadores do arquivo não são representação", pux.every(p => p.representacao === false));
check("nota cita os puxadores do arquivo (9 un)", cenas[0].modulos.some(m => m.notas.some(n => /Puxadores conforme o arquivo \(9 un/.test(n))), cenas[0].modulos.flatMap(m => m.notas));
// Largura total e altura para a câmera.
check("largura total desenhada 3,34 m (4 módulos + vãos)", perto(cenas[0].totalM, 3.34), cenas[0].totalM);
check("altura máxima 2,10 m", perto(cenas[0].alturaMaxM, 2.1), cenas[0].alturaMaxM);
check("nenhum módulo excede a parede de 2,40 m", cenas[0].modulos.every(m => m.excedeParede === false));

// 7 · Sem ferragem no arquivo, o puxador é representação declarada.
const semHw = montarMoveis(visParts, { Cozinha: 2400 });
const puxSemHw = semHw[0].modulos.flatMap(m => m.puxadores);
check("sem ferragem: 9 puxadores mesmo assim", puxSemHw.length === 9);
check("sem ferragem: todos são representação", puxSemHw.every(p => p.representacao === true));
check("sem ferragem: nota declara a representação", semHw[0].modulos.some(m => m.notas.some(n => /representados/.test(n))));

// 8 · Parede estreita: o vermelho segue a largura estimada dos alertas.
const paredeEstreita = montarMoveis(visParts, { Cozinha: 500 }, parsed.hardware);
const pe = (nome: string) => paredeEstreita[0].modulos.find(m => m.nome === nome)!;
check("parede 0,50 m: Torre excede", pe("Torre").excedeParede === true);
check("parede 0,50 m: Balcao excede", pe("Balcao").excedeParede === true);
check("parede 0,50 m: Aereo não excede pela estimativa (350 mm)", pe("Aereo").excedeParede === false);

// 9 · Enquadramento da câmera: o móvel inteiro cabe ao abrir.
const enq = enquadrarCamera(3.34, 2.1, 0.58);
check("câmera enquadra a largura total", perto(enq.distancia, 3.88, 0.05), enq);
check("alvo da câmera na metade da altura", perto(enq.alvoY, 0.945), enq.alvoY);
const enqPequeno = enquadrarCamera(0.6, 0.72, 0.56);
check("módulo pequeno também enquadra (distância mínima)", enqPequeno.distancia > 1 && enqPequeno.distancia < 5, enqPequeno);

// 10 · Peças sem medida não renderizam (não se inventa medida).
const semMedida = montarMoveis([{ name: "X", module: "Modulo X", material: null, thickness_mm: null, length_mm: 0, width_mm: 0, qty: 1, ambiente: "Cozinha", descricao: null, raw: null } as any], {});
check("módulo sem medida não vira desenho", semMedida[0].modulos.length === 0);
check("módulo sem medida é listado como sem desenho", semMedida[0].semDesenho.join(",") === "Modulo X");

// 11 · Sem peças, sem cena.
check("sem peças não há cena", montarMoveis([], {}).length === 0);

// 12 · Profundidade ilustrativa quando não há lateral.
const semLateral = montarMoveis([{ name: "Prateleira", module: "Modulo Y", material: "MDF BP Branco TX", thickness_mm: 15, length_mm: 800, width_mm: 500, qty: 1, ambiente: "Cozinha", descricao: "Prateleira", raw: null } as any], {});
check("sem lateral: profundidade ilustrativa (0,60 m)", semLateral[0].modulos[0]?.profundidadeMm === PROFUNDIDADE_ILUSTRATIVA_MM && semLateral[0].modulos[0]?.profundidadeIlustrativa === true, semLateral[0].modulos[0]);

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
