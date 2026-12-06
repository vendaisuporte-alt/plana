// Teste da montagem 3D fiel do Projetista leitor (src/lib/montagem3d.ts) —
// roda em Node puro (a cena three.js é montada no componente a partir
// destes descritores; aqui se testa a matemática, sem WebGL).
// Compilar: npx tsc src/lib/test-visualizacao3d.ts src/lib/montagem3d.ts src/lib/visualizacao.ts src/lib/alertas.ts src/lib/largura.ts src/lib/import/xml.ts src/lib/import/index.ts src/lib/import/match.ts --outDir /tmp/vis3d-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/vis3d-teste/test-visualizacao3d.js samples/xml-teste-cozinha-completa.xml
import * as fs from "fs";
import {
  classificarPeca, montarMoveis, larguraInternaModulo, paletaDeMaterial,
  corPorMaterial, enquadrarCamera, modelosPuxador, posicionarRotulos,
  tamanhoRotulo, PROFUNDIDADE_ILUSTRATIVA_MM,
} from "./montagem3d";
import { agruparVisualizacao, resumoPecas, layoutElevacao, layoutBlocos, ALTURA_AEREO_MM } from "./visualizacao";
import { larguraModulo, conferirAlertas } from "./alertas";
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
// Branco bem claro e carvalho bem mais escuro: os dois precisam ser
// claramente diferentes a olho nu no 3D (antes, o branco era bege e o
// carvalho era claro demais — pareciam o mesmo tom de longe).
check("branco vira tom claro", paletaDeMaterial("MDF BP Branco TX").base === "#f6f3ec");
check("carvalho vira tom de madeira", paletaDeMaterial("MDF BP Carvalho").base === "#a87a48");
check("cinza vira cinza", paletaDeMaterial("MDF Cinza").base === "#9a9da3");
check("preto vira quase preto", paletaDeMaterial("MDF Preto TX").base === "#26262b");
check("material desconhecido usa a cor da marca", paletaDeMaterial("Compensado naval").base === "#A85624");
check("material ausente usa a cor da marca", paletaDeMaterial(null).base === "#A85624");
check("cor não depende de maiúscula/minúscula", paletaDeMaterial("mdf bp BRANCO tx").base === "#f6f3ec");
check("toda cor é aproximação declarada", paletaDeMaterial("MDF BP Carvalho").aproximacao === true);
check("fita de borda é um tom mais escuro da mesma cor", paletaDeMaterial("MDF BP Carvalho").fita !== paletaDeMaterial("MDF BP Carvalho").base);
check("branco e carvalho são claramente diferentes", paletaDeMaterial("MDF BP Branco TX").base !== paletaDeMaterial("MDF BP Carvalho").base);
check("corPorMaterial segue a paleta", corPorMaterial("MDF BP Carvalho") === "#a87a48");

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
// A largura é a EXTERNA, pela regra única de src/lib/largura.ts — a
// mesma dos alertas e do 3D: o comprimento das peças horizontais +
// 2× a espessura da lateral. A tolerância de ±5 mm da moda agrupa 560
// e 564 na Torre (interna 564, externa 600). Antes, a moda de todas
// as dimensões errava: o Aéreo saía com 350 mm (a profundidade) e o
// Gaveteiro com 396 mm (a frente de gaveta se repetia mais que o
// tampo de 364 mm) — e o alerta de parede ficava subestimado.
check("Torre: externa 600 (564 + 2×18), altura 2100, 8 tipos · 10 peças", mod("Torre").larguraMm === 600 && mod("Torre").alturaMm === 2100 && mod("Torre").tipos === 8 && mod("Torre").pecas === 10, mod("Torre"));
check("Balcao: externa 1200 (1164 + 2×18), altura 720, 8 tipos · 8 peças", mod("Balcao").larguraMm === 1200 && mod("Balcao").alturaMm === 720 && mod("Balcao").tipos === 8 && mod("Balcao").pecas === 8, mod("Balcao"));
check("Aereo: externa 900 (864 + 2×18), altura 700", mod("Aereo").larguraMm === 900 && mod("Aereo").alturaMm === 700, mod("Aereo"));
check("Gaveteiro: externa 400 (364 + 2×18), altura 720", mod("Gaveteiro").larguraMm === 400 && mod("Gaveteiro").alturaMm === 720, mod("Gaveteiro"));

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
// Nenhum painel abaixo do chão ou acima do topo do seu módulo (o aéreo
// conta a base suspensa: o topo dele é 1,45 + 0,70 = 2,15 m).
check("nenhum painel abaixo do chão", paineis.every(p => p.y - p.h / 2 >= -0.001), paineis.filter(p => p.y - p.h / 2 < -0.001));
check("nenhum painel acima do topo do seu módulo", cenas[0].modulos.every(m => m.paineis.every(p => p.y + p.h / 2 <= (m.yBaseMm + m.alturaMm) / 1000 + 0.001)), cenas[0].modulos.map(m => m.paineis.map(p => p.y + p.h / 2)));
// Modelos de puxador do arquivo: o comprimento vem do modelo, não de
// estimativa — porta leva o mais comprido (128 mm), gaveta o mais curto
// (96 mm). Sem modelo com tamanho, o puxador é representação.
const modelos = modelosPuxador(parsed.hardware);
check("modelos de puxador do arquivo: 128 mm (6) e 96 mm (3)", modelos.length === 2 && modelos[0].comprimentoMm === 128 && modelos[0].qty === 6 && modelos[1].comprimentoMm === 96 && modelos[1].qty === 3, modelos);
check("modelo sem tamanho não entra na lista", modelosPuxador([{ name: "Puxador barra", qty: 2 }]).length === 0);
// Puxadores: 9 (6 portas + 3 gavetas), os dois modelos do arquivo somam.
const pux = cenas[0].modulos.flatMap(m => m.puxadores);
check("9 puxadores (6 portas + 3 gavetas)", pux.length === 9, pux.length);
check("puxadores de porta são verticais", pux.filter(p => p.orientacao === "vertical").length === 6);
check("puxadores de gaveta são horizontais", pux.filter(p => p.orientacao === "horizontal").length === 3);
check("puxadores de porta têm 128 mm (modelo do arquivo)", pux.filter(p => p.orientacao === "vertical").every(p => p.comprimentoMm === 128), pux.filter(p => p.orientacao === "vertical"));
check("puxadores de gaveta têm 96 mm (modelo do arquivo)", pux.filter(p => p.orientacao === "horizontal").every(p => p.comprimentoMm === 96), pux.filter(p => p.orientacao === "horizontal"));
check("puxadores do arquivo não são representação", pux.every(p => p.representacao === false));
// Notas POR MÓDULO: cada módulo cita só a ferragem que ELE tem —
// antes, todos repetiam os totais globais do arquivo (9 puxadores,
// 12 dobradiças, 6 corrediças) e a nota de corrediças aparecia até no
// Aéreo, que não tem gaveta.
check("nota da Torre: 2× barra 128 mm nas portas (só o dela)", m3("Torre").notas.some(n => n === "Puxadores: 2× barra 128 mm nas portas (conforme o arquivo)"), m3("Torre").notas);
check("nota do Balcao: 2× barra 128 mm nas portas", m3("Balcao").notas.some(n => n === "Puxadores: 2× barra 128 mm nas portas (conforme o arquivo)"), m3("Balcao").notas);
check("nota do Aereo: 2× barra 128 mm nas portas", m3("Aereo").notas.some(n => n === "Puxadores: 2× barra 128 mm nas portas (conforme o arquivo)"), m3("Aereo").notas);
check("nota do Gaveteiro: 3× barra 96 mm nas gavetas", m3("Gaveteiro").notas.some(n => n === "Puxadores: 3× barra 96 mm nas gavetas (conforme o arquivo)"), m3("Gaveteiro").notas);
check("nenhuma nota repete o total global (9 un)", cenas[0].modulos.every(m => !m.notas.some(n => /9 un/.test(n))), cenas[0].modulos.flatMap(m => m.notas));
check("Aereo não tem nota de corrediça (não tem gaveta)", !m3("Aereo").notas.some(n => /Corredi/.test(n)), m3("Aereo").notas);
check("Gaveteiro: nota de corrediças só dele (6×)", m3("Gaveteiro").notas.some(n => n === "Corrediças: 6× nas gavetas (2 por gaveta, conforme o arquivo)"), m3("Gaveteiro").notas);
check("Torre: nota de dobradiças só dela (4×)", m3("Torre").notas.some(n => n === "Dobradiças: 4× nas portas (2 por porta, conforme o arquivo)"), m3("Torre").notas);
// Dobradiças e corrediças: 2 por porta / 2 por gaveta, conforme o arquivo.
const ferr = cenas[0].modulos.flatMap(m => m.ferragens);
check("12 dobradiças (2 por porta, conforme o arquivo)", ferr.filter(f => f.tipo === "dobradica").length === 12, ferr.filter(f => f.tipo === "dobradica").length);
check("6 corrediças (2 por gaveta, conforme o arquivo)", ferr.filter(f => f.tipo === "corredica").length === 6, ferr.filter(f => f.tipo === "corredica").length);
check("dobradiças da Torre: 4 (2 portas × 2)", m3("Torre").ferragens.filter(f => f.tipo === "dobradica").length === 4);
check("corrediças do Gaveteiro: 6 (3 gavetas × 2)", m3("Gaveteiro").ferragens.filter(f => f.tipo === "corredica").length === 6);
// Caixas de gaveta: 4 painéis por gaveta (fundo + 2 laterais + traseira),
// atrás da frente — não entram na contagem de painéis do módulo (33).
check("Gaveteiro: 12 painéis de caixa de gaveta (3 gavetas × 4)", m3("Gaveteiro").caixasGaveta.length === 12);
check("caixa de gaveta cabe dentro do vão do módulo", (() => {
  const xGav = [Math.min(...m3("Gaveteiro").paineis.map(p => p.x - p.w / 2)), Math.max(...m3("Gaveteiro").paineis.map(p => p.x + p.w / 2))];
  return m3("Gaveteiro").caixasGaveta.every(p => p.x - p.w / 2 >= xGav[0] - 0.001 && p.x + p.w / 2 <= xGav[1] + 0.001 && p.y - p.h / 2 >= -0.001);
})(), m3("Gaveteiro").caixasGaveta.map(p => p.x));
// Aéreo suspenso: base a 1,45 m, centralizado sobre o Balcão (o módulo
// baixo mais largo) — nunca no piso. Os outros módulos ficam no chão.
check("Aereo: base suspensa a 1,45 m", m3("Aereo").yBaseMm === ALTURA_AEREO_MM && ALTURA_AEREO_MM === 1450, m3("Aereo").yBaseMm);
check("módulos do piso têm base no chão", ["Torre", "Balcao", "Gaveteiro"].every(n => m3(n).yBaseMm === 0));
const xAereo = [Math.min(...m3("Aereo").paineis.map(p => p.x - p.w / 2)), Math.max(...m3("Aereo").paineis.map(p => p.x + p.w / 2))];
const xBalcao = [Math.min(...m3("Balcao").paineis.map(p => p.x - p.w / 2)), Math.max(...m3("Balcao").paineis.map(p => p.x + p.w / 2))];
check("Aereo centralizado sobre o Balcao", xAereo[0] >= xBalcao[0] - 0.001 && xAereo[1] <= xBalcao[1] + 0.001, { xAereo, xBalcao });
check("nota do Aereo diz que a altura é estimada", m3("Aereo").notas.some(n => /suspenso.*estimada/i.test(n)), m3("Aereo").notas);
// Largura total e altura para a câmera: o aéreo não soma largura (fica
// sobre o Balcão) e a altura máxima é o topo dele (1,45 + 0,70 = 2,15 m).
check("largura total desenhada 2,36 m (3 módulos no piso + vãos)", perto(cenas[0].totalM, 2.36), cenas[0].totalM);
check("altura máxima 2,15 m (topo do aéreo)", perto(cenas[0].alturaMaxM, 2.15), cenas[0].alturaMaxM);
check("nenhum módulo excede a parede de 2,40 m", cenas[0].modulos.every(m => m.excedeParede === false));

// 7 · Sem ferragem no arquivo, o puxador é representação declarada.
const semHw = montarMoveis(visParts, { Cozinha: 2400 });
const puxSemHw = semHw[0].modulos.flatMap(m => m.puxadores);
check("sem ferragem: 9 puxadores mesmo assim", puxSemHw.length === 9);
check("sem ferragem: todos são representação", puxSemHw.every(p => p.representacao === true));
check("sem ferragem: nota declara a representação", semHw[0].modulos.some(m => m.notas.some(n => /representados/.test(n))));
check("sem ferragem: nenhuma dobradiça nem corrediça inventada", semHw[0].modulos.flatMap(m => m.ferragens).length === 0);
check("sem ferragem: puxador de porta usa tamanho estimado (não 128 mm)", puxSemHw.filter(p => p.orientacao === "vertical").every(p => p.comprimentoMm !== 128), puxSemHw.filter(p => p.orientacao === "vertical"));
check("sem ferragem: caixas de gaveta continuam desenhadas", semHw[0].modulos.find(m => m.nome === "Gaveteiro")!.caixasGaveta.length === 12);

// 8 · Parede estreita: o vermelho segue a largura estimada dos alertas.
const paredeEstreita = montarMoveis(visParts, { Cozinha: 500 }, parsed.hardware);
const pe = (nome: string) => paredeEstreita[0].modulos.find(m => m.nome === nome)!;
check("parede 0,50 m: Torre excede", pe("Torre").excedeParede === true);
check("parede 0,50 m: Balcao excede", pe("Balcao").excedeParede === true);
check("parede 0,50 m: Aereo TAMBÉM excede (0,90 m — não 0,35 m da profundidade)", pe("Aereo").excedeParede === true);

// 9 · Enquadramento da câmera: o móvel inteiro cabe ao abrir — a
// distância vem da ESFERA que envolve o móvel (não só de largura/altura):
// em janela estreita (886 px, aspecto ~0,66) o ângulo horizontal é o
// limitante e a câmera afasta mais, para o móvel não ficar cortado na
// borda inferior (teste em produção de 6 dez 2026, reproduzido 3 vezes).
const enq = enquadrarCamera(3.34, 2.1, 0.58);
check("câmera enquadra a largura total (esfera)", perto(enq.distancia, 5.99, 0.05), enq);
check("alvo da câmera na metade da altura", perto(enq.alvoY, 0.945), enq.alvoY);
const enqPequeno = enquadrarCamera(0.6, 0.72, 0.56);
check("módulo pequeno também enquadra (distância mínima)", enqPequeno.distancia > 1 && enqPequeno.distancia < 5, enqPequeno);
// A cena real da cozinha (2,36 m de largura, 2,15 m de altura com o aéreo)
// em janela estreita (aspecto 0,66): a distância cresce para a esfera
// caber no ângulo horizontal — e a esfera cabe com margem (distância ×
// seno do menor semi-ângulo > raio).
const enqEstreito = enquadrarCamera(2.36, 2.15, 0.58, 45, 0.66);
check("janela estreita: câmera afasta para o móvel caber", enqEstreito.distancia > 6, enqEstreito);
check("janela estreita: a esfera cabe com margem", (() => {
  const raio = Math.sqrt(Math.pow(2.36 / 2, 2) + Math.pow(2.15 / 2, 2) + Math.pow(0.58 / 2, 2));
  const meioV = (45 * Math.PI / 180) / 2;
  const meioH = Math.atan(Math.tan(meioV) * 0.66);
  return enqEstreito.distancia * Math.sin(Math.min(meioV, meioH)) > raio;
})(), enqEstreito);

// 10 · Peças sem medida não renderizam (não se inventa medida).
const semMedida = montarMoveis([{ name: "X", module: "Modulo X", material: null, thickness_mm: null, length_mm: 0, width_mm: 0, qty: 1, ambiente: "Cozinha", descricao: null, raw: null } as any], {});
check("módulo sem medida não vira desenho", semMedida[0].modulos.length === 0);
check("módulo sem medida é listado como sem desenho", semMedida[0].semDesenho.join(",") === "Modulo X");

// 11 · Sem peças, sem cena.
check("sem peças não há cena", montarMoveis([], {}).length === 0);

// 12 · Profundidade ilustrativa quando não há lateral.
const semLateral = montarMoveis([{ name: "Prateleira", module: "Modulo Y", material: "MDF BP Branco TX", thickness_mm: 15, length_mm: 800, width_mm: 500, qty: 1, ambiente: "Cozinha", descricao: "Prateleira", raw: null } as any], {});
check("sem lateral: profundidade ilustrativa (0,60 m)", semLateral[0].modulos[0]?.profundidadeMm === PROFUNDIDADE_ILUSTRATIVA_MM && semLateral[0].modulos[0]?.profundidadeIlustrativa === true, semLateral[0].modulos[0]);

// 13 · Elevação 2D: o aéreo fica suspenso acima do Balcão — a mesma regra
// do 3D (antes, a elevação o desenhava no piso, ao lado do balcão).
const elev = layoutElevacao(ambientes[0], 2400);
const rAereo = elev.modulos.find(m => m.nome === "Aereo")!;
const rBalcao = elev.modulos.find(m => m.nome === "Balcao")!;
check("elevação: aéreo acima do balcão (não no piso)", rAereo.y + rAereo.h < rBalcao.y, { aereo: rAereo, balcao: rBalcao });
check("elevação: aéreo centralizado sobre o balcão", Math.abs((rAereo.x + rAereo.w / 2) - (rBalcao.x + rBalcao.w / 2)) <= 1, { aereo: rAereo, balcao: rBalcao });
check("elevação: altura total inclui o topo do aéreo (2,15 m)", perto(elev.height, Math.round(2150 * elev.escala)), elev);
check("elevação: total soma só os módulos do piso (aéreo não ocupa parede)", elev.totalMm === 600 + 1200 + 400, elev.totalMm);
const blocos = layoutBlocos(ambientes[0]);
check("blocos: aéreo suspenso (acima do balcão)", (() => {
  const bAereo = blocos.caixas.find(c => c.nome === "Aereo")!;
  const bBalcao = blocos.caixas.find(c => c.nome === "Balcao")!;
  return bAereo.frente[2][1] < bBalcao.frente[0][1];
})(), blocos.caixas.map(c => c.nome));

// 14 · Puxadores VISÍVEIS — a causa raiz do teste de 6 dez 2026 era a
// unidade: as coordenadas do puxador eram guardadas em MILÍMETROS e o
// componente as posicionava como se fossem metros — a barra ficava a
// ~400 m do móvel, fora do quadro, e nenhum puxador aparecia mesmo com
// zoom máximo. Estes testes pegam exatamente essa classe de bug:
// (a) um puxador por frente, com o tamanho do arquivo; (b) a coordenada
// em METROS, dentro da cena (em mm seria ~400); (c) o puxador À FRENTE
// da face da porta/gaveta (22 mm), fora do painel — não dentro dele.
for (const nome of ["Torre", "Balcao", "Aereo", "Gaveteiro"]) {
  const mod = m3(nome);
  const frentes = mod.paineis.filter(p => p.papel === "porta" || p.papel === "frente_gaveta");
  check(`${nome}: um puxador por frente (${frentes.length})`, mod.puxadores.length === frentes.length, { pux: mod.puxadores.length, frentes: frentes.length });
}
check("puxadores: coordenadas em metros (dentro da cena, < 5 m)", pux.every(px => px.x >= -0.1 && px.x <= 5 && px.y >= 0 && px.y <= 5 && px.z >= -1 && px.z <= 2), pux);
check("puxadores: 22 mm à frente da face da porta/gaveta", (() => {
  for (const mod of cenas[0].modulos) {
    const frentes = mod.paineis.filter(p => p.papel === "porta" || p.papel === "frente_gaveta");
    if (!frentes.length) continue;
    const faceZ = Math.max(...frentes.map(p => p.z + p.d / 2));
    for (const px of mod.puxadores) {
      if (Math.abs((px.z - faceZ) - 0.022) > 0.002) return false;
    }
  }
  return true;
})(), cenas[0].modulos.map(m => m.puxadores.map(p => p.z)));
check("puxadores: dentro da largura do seu módulo", (() => {
  for (const mod of cenas[0].modulos) {
    const x0 = Math.min(...mod.paineis.map(p => p.x - p.w / 2));
    const x1 = Math.max(...mod.paineis.map(p => p.x + p.w / 2));
    for (const px of mod.puxadores) {
      if (px.x < x0 - 0.001 || px.x > x1 + 0.001) return false;
    }
  }
  return true;
})());
check("puxadores: altura dentro do seu módulo", (() => {
  for (const mod of cenas[0].modulos) {
    const y0 = mod.yBaseMm / 1000, y1 = (mod.yBaseMm + mod.alturaMm) / 1000;
    for (const px of mod.puxadores) {
      if (px.y < y0 - 0.001 || px.y > y1 + 0.001) return false;
    }
  }
  return true;
})());

// 15 · Etiquetas do 3D: sem sobreposição nem texto cortado. No teste de
// 6 dez 2026 a etiqueta do Aéreo era coberta pela da Torre e a do Balcão
// pela do Gaveteiro. Usa-se a geometria real da cozinha (centro x e topo
// de cada módulo, tamanho do sprite pela mesma métrica do componente) e
// confere-se que nenhum par de etiquetas se sobrepõe — e que o
// subtítulo curto (só as medidas) já evita o empilhamento neste caso.
const rotulosCozinha = cenas[0].modulos.map(mod => {
  const xCentro = mod.paineis.reduce((s, p) => s + p.x, 0) / mod.paineis.length;
  const sub = `${(mod.larguraExternaMm / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} m × ${(mod.alturaMm / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} m`;
  const tam = tamanhoRotulo(mod.nome, sub);
  return { nome: mod.nome, x: xCentro, topoY: (mod.yBaseMm + mod.alturaMm) / 1000, ...tam };
});
const ysRotulo = posicionarRotulos(rotulosCozinha);
check("etiquetas: uma altura por módulo", ysRotulo.length === 4, ysRotulo);
check("etiquetas: subtítulo curto não precisa empilhar", ysRotulo.every((y, i) => Math.abs(y - (rotulosCozinha[i].topoY + 0.28)) < 1e-9), ysRotulo);
check("etiquetas da cozinha: nenhuma sobreposição", (() => {
  for (let i = 0; i < rotulosCozinha.length; i++) {
    for (let j = i + 1; j < rotulosCozinha.length; j++) {
      const a = rotulosCozinha[i], b = rotulosCozinha[j];
      const sobrepoeX = (a.x - a.larguraM / 2) < (b.x + b.larguraM / 2) && (a.x + a.larguraM / 2) > (b.x - b.larguraM / 2);
      const sobrepoeY = ysRotulo[i] < ysRotulo[j] + b.alturaM + 0.06 && ysRotulo[i] + a.alturaM + 0.06 > ysRotulo[j];
      if (sobrepoeX && sobrepoeY) return false;
    }
  }
  return true;
})(), { rotulos: rotulosCozinha, ys: ysRotulo });
// Caso sintético: duas etiquetas no mesmo lugar empilham (a de cima sobe).
const empilhadas = posicionarRotulos([
  { x: 1, topoY: 2, larguraM: 1, alturaM: 0.27 },
  { x: 1, topoY: 2, larguraM: 1, alturaM: 0.27 },
]);
check("etiquetas iguais empilham sem sobrepor", empilhadas[1] >= empilhadas[0] + 0.27 + 0.06 - 1e-9, empilhadas);
check("etiqueta sem vizinho fica logo acima do módulo", posicionarRotulos([{ x: 0, topoY: 1, larguraM: 0.5, alturaM: 0.27 }])[0] === 1.28);

// 16 · Largura UNIFICADA: a mesma largura nos alertas, na elevação 2D,
// nos blocos e no 3D — e o alerta de parede usa o valor certo. No teste
// de 6 dez 2026 a 2D dizia 0,35 m e o 3D 0,90 m para o mesmo Aéreo, e o
// alerta "faltam 0,07 m" estava subestimado: o certo é 3,10 m no total
// e faltam 0,70 m na parede de 2,40 m.
for (const nome of ["Torre", "Balcao", "Aereo", "Gaveteiro"]) {
  check(`largura unificada ${nome}: alertas = elevação = 3D`, larguraModulo(porModulo(nome)) === mod(nome).larguraMm && mod(nome).larguraMm === m3(nome).larguraExternaMm, { alertas: larguraModulo(porModulo(nome)), elevacao: mod(nome).larguraMm, d3: m3(nome).larguraExternaMm });
}
const alertasCozinha = conferirAlertas({
  parts: visParts.map(p => ({ name: p.name, module: p.module, material: p.material, thickness_mm: p.thickness_mm, length_mm: p.length_mm, width_mm: p.width_mm, qty: p.qty, ambiente: p.ambiente, raw: (p as any).raw ?? null })),
  paredesMm: { Cozinha: 2400 },
});
const somaAlerta = alertasCozinha.find(a => a.tipo === "modulo-parede" && a.titulo.includes("não cabem"));
check("alerta de parede: módulos somam 3,10 m (não 2,47 m)", somaAlerta?.detalhe.includes("3,10 m") === true, somaAlerta?.detalhe);
check("alerta de parede: faltam 0,70 m (não 0,07 m)", somaAlerta?.detalhe.includes("0,70 m") === true, somaAlerta?.detalhe);
check("alerta de parede: nenhum módulo sozinho excede 2,40 m", !alertasCozinha.some(a => a.tipo === "modulo-parede" && a.titulo.includes("Módulo \"")), alertasCozinha.map(a => a.titulo));

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
