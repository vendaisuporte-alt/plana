// Modo 3D do Projetista leitor — regras PURAS, sem acesso a banco e sem
// importar o three.js (o componente React monta a cena a partir destes
// descritores; a matemática fica testável em Node, sem WebGL).
//
// O arquivo exportado (Promob XML, OpenCutList CSV) traz peças com
// dimensões, material e módulo — NÃO traz o modelo 3D nem a profundidade
// real do móvel. Por isso o 3D é esquemático e diz de onde sai cada
// medida, sem inventar nada:
//
// - Cada módulo é uma caixa com a largura estimada pela moda das peças
//   (a mesma regra dos alertas e da elevação 2D) e a altura da maior peça
//   do módulo — as duas medidas reais do arquivo.
// - A profundidade é fixa e ilustrativa (0,60 m, profundidade usual de
//   armário): o arquivo não informa a profundidade real, e a tela deixa
//   isso claro — nunca é apresentada como medida real.
// - A cor é por família de acabamento (branco, amadeirado, cinza, laca…),
//   também ilustrativa: o arquivo traz o nome do material, não a cor.
// - Peças sem medida não entram no desenho; o módulo aparece com o aviso
//   de que falta medida, em vez de uma caixa inventada.
// - Módulo que excede a parede informada fica em vermelho, como na
//   elevação 2D.

import { agruparVisualizacao, type VisAmbiente, type VisPart } from "./visualizacao";

/** Profundidade desenhada (mm) — ilustrativa, o arquivo não informa. */
export const PROFUNDIDADE_ILUSTRATIVA_MM = 600;

export type Caixa3D = {
  nome: string;
  ambiente: string;
  /** Posição do centro da caixa, em metros (chão em y = 0). */
  x: number; y: number; z: number;
  /** Dimensões da caixa, em metros. */
  w: number; h: number; d: number;
  /** Cor por família de acabamento (ilustrativa). */
  cor: string;
  larguraMm: number; alturaMm: number;
  pecas: number; materiais: string[];
  semMedida: boolean; excedeParede: boolean;
};

export type Cena3D = {
  ambiente: string;
  paredeMm: number | null;
  caixas: Caixa3D[];
  /** Nomes dos módulos sem medida suficiente para desenhar. */
  semDesenho: string[];
  /** Largura total desenhada (m), para enquadrar a câmera. */
  totalM: number;
  /** Altura máxima desenhada (m), para enquadrar a câmera. */
  alturaMaxM: number;
};

/** Cor ilustrativa por família de acabamento, pelo nome do material. */
export function corPorMaterial(material: string | null | undefined): string {
  const m = (material ?? "").toLowerCase();
  // "BP" e "TX" são tipo/acabamento do MDF, não cor — não entram na regra
  // de branco, senão "MDF BP Carvalho" e "MDF Preto TX" virariam brancos.
  if (/branco|branca/.test(m)) return "#efe9df"; // MDF BP branco
  if (/carvalho|amadeirado|madeira|nogueira|freij[oó]|cumaru|imb[uú]ia/.test(m)) return "#a97c50"; // amadeirado
  if (/cinza|grafite|chumbo/.test(m)) return "#8d9299";
  if (/preto|ebano|[eé]bano/.test(m)) return "#2e2e33";
  if (/laca|pu\b|alto brilho|fosco/.test(m)) return "#7d8aa0";
  if (/verde|azul|amarelo|vermelho|rosa/.test(m)) return "#b98a6e";
  return "#A85624"; // acabamento não identificado — cor da marca
}

const GAP_M = 0.08; // vão entre módulos vizinhos, em metros
const GAP_AMBIENTE_M = 0.8; // vão entre ambientes, em metros

/** Monta os descritores da cena 3D a partir das peças importadas. */
export function caixas3D(ambientes: VisAmbiente[], paredes: Record<string, number>): Cena3D[] {
  const d = PROFUNDIDADE_ILUSTRATIVA_MM / 1000;
  let offsetX = 0;
  return ambientes.map(amb => {
    const paredeMm = paredes[amb.ambiente] ?? null;
    const caixas: Caixa3D[] = [];
    const semDesenho: string[] = [];
    let x = offsetX;
    for (const mod of amb.modulos) {
      if (!(mod.larguraMm > 0 && mod.alturaMm > 0)) { semDesenho.push(mod.nome); continue; }
      const w = mod.larguraMm / 1000, h = mod.alturaMm / 1000;
      const excedeParede = paredeMm != null && paredeMm > 0 && mod.larguraMm > paredeMm;
      caixas.push({
        nome: mod.nome, ambiente: amb.ambiente,
        x: x + w / 2, y: h / 2, z: 0, w, h, d,
        cor: excedeParede ? "#b3392b" : corPorMaterial(mod.materiais[0] ?? null),
        larguraMm: mod.larguraMm, alturaMm: mod.alturaMm,
        pecas: mod.pecas, materiais: mod.materiais,
        semMedida: mod.semMedida, excedeParede,
      });
      x += w + GAP_M;
    }
    const totalM = caixas.length ? x - GAP_M - offsetX : 0;
    const alturaMaxM = caixas.length ? Math.max(...caixas.map(c => c.h)) : 0;
    offsetX = x + GAP_AMBIENTE_M;
    return { ambiente: amb.ambiente, paredeMm, caixas, semDesenho, totalM, alturaMaxM };
  });
}

/** Atalho: das peças direto para os descritores da cena. */
export function cena3D(parts: VisPart[], paredes: Record<string, number>): Cena3D[] {
  return caixas3D(agruparVisualizacao(parts), paredes);
}
