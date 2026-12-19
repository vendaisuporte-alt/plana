// Visualização do projeto importado (Projetista leitor) — regras PURAS,
// sem acesso a banco.
//
// O arquivo exportado de outra ferramenta (Promob XML, OpenCutList CSV)
// traz peças com dimensões, material e módulo — NÃO traz o modelo 3D nem
// a profundidade real do móvel. Por isso a visualização é esquemática e
// diz de onde sai cada medida, sem inventar nada:
//
// - Elevação 2D: cada módulo é um retângulo com a largura estimada pela
//   regra única de src/lib/largura.ts (a mesma dos alertas e do 3D: o
//   comprimento das peças horizontais + 2× a espessura da lateral) e a
//   altura da maior lateral do módulo (a lateral é altura × profundidade
//   — a maior dimensão dela é a altura). Sem lateral, a maior peça que
//   não seja fundo: o fundo de um balcão é mais largo que alto
//   (1196 × 716) e a maior dimensão dele é a largura, não a altura.
//   Os módulos ficam lado a lado na parede do ambiente — salvo o aéreo,
//   que fica suspenso acima do balcão (ALTURA_AEREO_MM), como no 3D.
// - Blocos 3D: o mesmo módulo desenhado como caixa isométrica. A
//   profundidade é só visual (o arquivo não informa a profundidade) e a
//   tela deixa isso claro — nunca é apresentada como medida real.
// - Peças sem medida não entram no desenho; o módulo aparece com o aviso
//   de que falta medida, em vez de um retângulo inventado.

import { larguraModulo } from "./alertas";

/** Nome de módulo do arquivo vem sem acento ("Aereo", "Balcao",
 *  "Negociacao"): a exibição corrige os conhecidos, sem mexer no dado. */
export function acentuarRotulo(nome: string): string {
  const mapa: Record<string,string> = { aereo:"Aéreo", balcao:"Balcão", negociacao:"Negociação", pecas:"Peças", modulo:"Módulo", armario:"Armário", gaveteiro:"Gaveteiro", torre:"Torre", cozinha:"Cozinha" };
  return nome.split(/([\s\-_/]+)/).map(w => mapa[w.toLowerCase()] ?? w).join("");
}

/** Altura da base de um módulo aéreo em relação ao chão (mm): o arquivo
 * não informa a altura de instalação — é uma estimativa, e a tela diz
 * isso. Um aéreo fica suspenso acima do balcão, nunca no piso. */
export const ALTURA_AEREO_MM = 1450;

export type VisPart = {
  name: string;
  module?: string | null;
  material?: string | null;
  thickness_mm?: number | null;
  length_mm?: number | null;
  width_mm?: number | null;
  qty?: number | null;
  ambiente?: string | null;
  /** Descrição da peça no arquivo (ex.: DESCRICAO do XML do Promob) — ajuda a inferir o papel da peça no 3D. */
  descricao?: string | null;
  raw?: Record<string, string> | null;
};

export type VisModulo = {
  nome: string;
  ambiente: string;
  /** Largura EXTERNA estimada (mm) — regra única de src/lib/largura.ts,
   * a mesma dos alertas e do 3D. */
  larguraMm: number;
  /** Altura (mm) — maior lateral; sem lateral, maior peça que não seja fundo. */
  alturaMm: number;
  /** Linhas distintas de peças do módulo. */
  tipos: number;
  /** Peças do módulo, somando as quantidades. */
  pecas: number;
  materiais: string[];
  semMedida: boolean;
};

export type VisAmbiente = {
  ambiente: string;
  modulos: VisModulo[];
  /** Largura total dos módulos (mm) — soma das larguras estimadas. */
  totalMm: number;
};

const rotuloModulo = (m: string | null | undefined) => m?.trim() ? m.trim() : "Sem módulo";
const rotuloAmb = (a: string | null | undefined) => a?.trim() ? a.trim() : "Cozinha";
const temMedida = (p: VisPart) => (p.length_mm ?? 0) > 0 && (p.width_mm ?? 0) > 0 && (p.qty ?? 0) > 0;
const maior = (p: VisPart) => Math.max(p.length_mm ?? 0, p.width_mm ?? 0);
const ehLateral = (p: VisPart) => /^lateral\b/i.test((p.name ?? "").trim());
const ehFundo = (p: VisPart) => /fundo|tras|back/i.test(`${p.name ?? ""} ${p.descricao ?? ""}`);

/**
 * Altura do módulo: a maior lateral (a lateral é altura × profundidade,
 * então a maior dimensão dela é a altura). Sem lateral, a maior peça que
 * não seja fundo — o fundo de um balcão é mais largo que alto (1196 ×
 * 716) e a maior dimensão dele é a largura, não a altura; usar a maior
 * peça sem esse filtro faria o balcão sair com 1,20 m de altura no
 * desenho. Sem nada disso, a maior peça.
 */
export function alturaModulo(comMedida: VisPart[]): number {
  if (!comMedida.length) return 0;
  const laterais = comMedida.filter(ehLateral);
  if (laterais.length) return Math.max(...laterais.map(maior));
  const semFundo = comMedida.filter(p => !ehFundo(p));
  if (semFundo.length) return Math.max(...semFundo.map(maior));
  return Math.max(...comMedida.map(maior));
}

/** Agrupa as peças importadas por ambiente e módulo, com as medidas do desenho. */
export function agruparVisualizacao(parts: VisPart[]): VisAmbiente[] {
  const porAmb = new Map<string, Map<string, VisPart[]>>();
  for (const p of parts ?? []) {
    const a = rotuloAmb(p.ambiente);
    const mods = porAmb.get(a) ?? new Map<string, VisPart[]>();
    const m = rotuloModulo(p.module);
    const l = mods.get(m) ?? [];
    l.push(p); mods.set(m, l); porAmb.set(a, mods);
  }
  const out: VisAmbiente[] = [];
  for (const [amb, mods] of porAmb) {
    const modulos: VisModulo[] = [];
    for (const [nome, lista] of mods) {
      const comMedida = lista.filter(temMedida);
      modulos.push({
        nome: acentuarRotulo(nome),
        ambiente: amb,
        larguraMm: larguraModulo(comMedida),
        alturaMm: alturaModulo(comMedida),
        tipos: lista.length,
        pecas: lista.reduce((s, p) => s + (p.qty ?? 0), 0),
        materiais: [...new Set(lista.map(p => p.material).filter((m): m is string => !!m))],
        semMedida: comMedida.length !== lista.length,
      });
    }
    modulos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    out.push({ ambiente: amb, modulos, totalMm: modulos.reduce((s, m) => s + m.larguraMm, 0) });
  }
  out.sort((a, b) => a.ambiente.localeCompare(b.ambiente, "pt-BR"));
  return out;
}

// ---- Layout da elevação 2D (SVG) ----

export type RetanguloModulo = {
  nome: string;
  x: number; y: number; w: number; h: number;
  larguraMm: number; alturaMm: number;
  tipos: number; pecas: number; materiais: string[];
  semMedida: boolean; excedeParede: boolean;
};

export type LayoutElevacao = {
  /** Largura do SVG em px. */
  width: number;
  /** Altura do SVG em px (sem a linha da parede). */
  height: number;
  /** Escala usada: px por mm. */
  escala: number;
  modulos: RetanguloModulo[];
  /** Largura da parede (mm), quando informada — para desenhar a linha. */
  paredeMm: number | null;
  /** Largura da parede em px (na mesma escala), quando informada. */
  paredePx: number | null;
  totalMm: number;
};

const SVG_W = 760;
const GAP_PX = 10;
const PAREDE_H_PX = 26;

/** Posiciona os módulos lado a lado na elevação, na mesma escala.
 *
 * O módulo aéreo NÃO fica no piso: ele é suspenso acima do balcão
 * (centralizado sobre o módulo baixo mais largo do ambiente), com a base
 * a ALTURA_AEREO_MM do chão — a mesma regra do 3D. Antes, a elevação o
 * desenhava no piso, ao lado do balcão, como se fosse mais um módulo
 * baixo. A altura de instalação é uma estimativa (o arquivo não informa
 * a altura) e a tela diz isso. O total da elevação soma só os módulos do
 * piso — o aéreo não ocupa largura de parede. */
export function layoutElevacao(amb: VisAmbiente, paredeMm?: number | null): LayoutElevacao {
  const desenhaveis = amb.modulos.filter(m => m.larguraMm > 0 && m.alturaMm > 0);
  const ehAereo = (nome: string) => /a[eé]reo/i.test(nome);
  const noPiso = desenhaveis.filter(m => !ehAereo(m.nome));
  const aereos = desenhaveis.filter(m => ehAereo(m.nome));
  const totalMm = noPiso.reduce((s, m) => s + m.larguraMm, 0);
  const alturaPisoMm = noPiso.length ? Math.max(...noPiso.map(m => m.alturaMm)) : 0;
  const alturaAereoMm = aereos.length ? Math.max(...aereos.map(m => ALTURA_AEREO_MM + m.alturaMm)) : 0;
  const alturaMaxMm = Math.max(alturaPisoMm, alturaAereoMm);
  const larguraAlvo = Math.max(totalMm, paredeMm ?? 0, 1);
  const escala = (SVG_W - GAP_PX * Math.max(0, noPiso.length - 1)) / larguraAlvo;
  const height = Math.max(40, Math.round(alturaMaxMm * escala));
  let x = 0;
  const modulos: RetanguloModulo[] = [];
  const retangulo = (m: VisModulo, rx: number, ry: number): RetanguloModulo => ({
    nome: m.nome, x: rx, y: ry,
    w: Math.max(2, Math.round(m.larguraMm * escala)),
    h: Math.max(2, Math.round(m.alturaMm * escala)),
    larguraMm: m.larguraMm, alturaMm: m.alturaMm,
    tipos: m.tipos, pecas: m.pecas, materiais: m.materiais,
    semMedida: m.semMedida,
    excedeParede: paredeMm != null && paredeMm > 0 && m.larguraMm > paredeMm,
  });
  for (const m of noPiso) {
    const r = retangulo(m, x, height - Math.round(m.alturaMm * escala));
    modulos.push(r);
    x += r.w + GAP_PX;
  }
  // Aéreo suspenso sobre o módulo baixo mais largo (o balcão).
  const maisLargo = noPiso.length ? noPiso.reduce((a, b) => (b.larguraMm > a.larguraMm ? b : a)) : null;
  const baseMaisLargo = maisLargo ? modulos.find(r => r.nome === maisLargo.nome) : undefined;
  for (const m of aereos) {
    const w = Math.max(2, Math.round(m.larguraMm * escala));
    const xAereo = baseMaisLargo ? baseMaisLargo.x + (baseMaisLargo.w - w) / 2 : 0;
    const r = retangulo(m, Math.max(0, Math.round(xAereo)), height - Math.round((ALTURA_AEREO_MM + m.alturaMm) * escala));
    modulos.push(r);
  }
  modulos.sort((a, b) => a.x - b.x || a.y - b.y);
  return {
    width: SVG_W, height, escala, modulos,
    paredeMm: paredeMm ?? null,
    paredePx: paredeMm != null && paredeMm > 0 ? Math.round(paredeMm * escala) : null,
    totalMm,
  };
}

// ---- Layout dos blocos 3D (SVG isométrico) ----

export type CaixaModulo = {
  nome: string;
  /** Vértices da face frontal (x, y) em px. */
  frente: [number, number][];
  /** Vértices da face superior. */
  topo: [number, number][];
  /** Vértices da face lateral. */
  lado: [number, number][];
  larguraMm: number; alturaMm: number;
  pecas: number; semMedida: boolean;
};

export type LayoutBlocos = {
  width: number;
  height: number;
  caixas: CaixaModulo[];
  /** A profundidade desenhada é ilustrativa (px) — o arquivo não informa. */
  profundidadePx: number;
};

// Deslocamento isométrico fixo, em px: a profundidade é só visual.
const ISO_DX = 22;
const ISO_DY = 13;

/** Desenha cada módulo como uma caixa isométrica, na mesma escala da elevação. */
export function layoutBlocos(amb: VisAmbiente): LayoutBlocos {
  const elev = layoutElevacao(amb);
  const caixas: CaixaModulo[] = elev.modulos.map(m => {
    const x0 = m.x, y0 = m.y, x1 = m.x + m.w, y1 = m.y + m.h;
    return {
      nome: m.nome,
      frente: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]],
      topo: [[x0, y0], [x0 + ISO_DX, y0 - ISO_DY], [x1 + ISO_DX, y0 - ISO_DY], [x1, y0]],
      lado: [[x1, y0], [x1 + ISO_DX, y0 - ISO_DY], [x1 + ISO_DX, y1 - ISO_DY], [x1, y1]],
      larguraMm: m.larguraMm, alturaMm: m.alturaMm,
      pecas: m.pecas, semMedida: m.semMedida,
    };
  });
  return {
    width: elev.width + ISO_DX,
    height: elev.height + ISO_DY + PAREDE_H_PX,
    caixas,
    profundidadePx: ISO_DX,
  };
}

export const fmtM = (mm: number) => `${(mm / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;

// ---- Contagem unificada de peças (tipos × unidades) ----
// A importação conta LINHAS distintas do arquivo (5) e o Projetista conta
// as UNIDADES somando as quantidades (8) — os dois números divergiam
// entre as telas no teste em produção de 6 dez 2026. A apresentação é
// uma só: "5 tipos · 8 peças" quando diferem, "8 peças" quando são iguais
// (toda linha com quantidade 1).
export function resumoPecas(parts: { qty?: number | null }[]): { tipos: number; unidades: number; texto: string } {
  const tipos = parts.length;
  const unidades = parts.reduce((s, p) => s + (p.qty ?? 0), 0);
  const texto = unidades === tipos
    ? `${tipos} ${tipos === 1 ? "peça" : "peças"}`
    : `${tipos} tipos · ${unidades} peças`;
  return { tipos, unidades, texto };
}

// ---- Desenho responsivo (tela estreita) ----
// O SVG do desenho tinha largura fixa (760 px) dentro de um contêiner com
// rolagem horizontal: em janela estreita (886 px no teste em produção de
// 6 dez 2026) só um pedaço do desenho aparecia — um único retângulo
// sólido, sem divisões, rótulos ou linha da parede. Agora o SVG usa
// viewBox e ocupa 100% da largura do cartão (limitado à largura natural),
// então o desenho inteiro sempre cabe na tela e escala junto — no
// celular, sem rolagem lateral. O resumo em texto abaixo do desenho
// continua mostrando as medidas, para nada se perder quando o desenho
// fica pequeno.

/** viewBox do SVG a partir da largura/altura naturais do desenho. */
export const viewBoxSvg = (width: number, height: number) => `0 0 ${width} ${height}`;

/** Fator de escala do desenho dentro do cartão (1 = tamanho natural). */
export function escalaParaContainer(containerPx: number, naturalPx: number): number {
  if (!(containerPx > 0) || !(naturalPx > 0)) return 1;
  return Math.min(1, containerPx / naturalPx);
}
