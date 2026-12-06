// Largura do módulo (mm) — UMA só regra, usada pelos alertas
// inteligentes, pela elevação 2D, pelos blocos 3D e pelo 3D fiel do
// Projetista leitor. Antes, cada lugar estimava de um jeito: os alertas
// e a elevação usavam a moda de TODAS as dimensões das peças (a
// profundidade entrava na conta), enquanto o 3D usava só as peças
// horizontais. Resultado no teste em produção de 6 dez 2026: o Aéreo
// tinha 0,35 m na elevação (a profundidade, 350 mm) e 0,90 m no 3D, o
// total "2,47 m" e o "faltam 0,07 m" estavam subestimados — com as
// larguras certas (0,90 + 1,20 + 0,40 + 0,60 = 3,10 m) faltam 0,70 m
// na parede de 2,40 m, e o alerta de parede ficava enganoso.
//
// A regra (externa, que é o que o módulo ocupa na parede):
// - A largura LIVRE entre as laterais é a largura das peças
//   HORIZONTAIS do módulo (tampo, base, prateleira, travessa). No XML
//   Promob, essa largura é o ALTURA_CORTE da peça horizontal (o
//   LARGURA_CORTE é a profundidade — o tampo do Gaveteiro tem
//   ALTURA_CORTE 364 e LARGURA_CORTE 560); sem os campos brutos do
//   arquivo (CSV etc.), usa-se a maior dimensão. A moda (tolerância
//   ±5 mm, empate prefere o menor) agrupa variações de corte.
// - A largura EXTERNA soma 2× a espessura da lateral, porque tampo,
//   base e prateleiras ficam ENTRE as laterais.
// - Sem peça horizontal no arquivo, cai para a moda das dimensões das
//   peças que não são laterais (a regra antiga) — sem inventar valor.
// - Peças sem medida não entram; sem peça nenhuma, a largura é 0.
// - "Tamponamento" é painel vertical lateral — é lateral, não tampo
//   (o nome contém "tampo" mas o papel é outro).

export type PecaLargura = {
  name: string;
  thickness_mm?: number | null;
  length_mm?: number | null;
  width_mm?: number | null;
  qty?: number | null;
  /** Campos brutos do arquivo (ex.: ALTURA_CORTE/LARGURA_CORTE do XML
   * Promob, Designation do CSV) — a largura do módulo vem do
   * ALTURA_CORTE da peça horizontal quando existe (ver
   * larguraHorizontal). Sem raw, usa-se a maior dimensão. */
  raw?: Record<string, string> | null;
};

const norm = (s: string) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// A mesma definição de lateral do 3D (classificarPeca em
// montagem3d.ts): "lateral" em qualquer posição do nome — "MOD-2600-
// LATERAL" é lateral, não só nomes que COMEÇAM por "lateral". A regra
// de largura e o 3D precisam concordar sobre o que é lateral, senão a
// externa (interna + 2× a espessura) divergiria do desenho.
const ehLateral = (name: string) => /lateral/.test(norm(name)) || /tamponamento/.test(norm(name));
const ehHorizontal = (name: string) => {
  const n = norm(name);
  if (ehLateral(name)) return false;
  return /tampo|topo|teto|base|inferior|prat|prateleira|shelf|travessa|travess|regua|sarrafo/.test(n);
};
const temMedida = (p: PecaLargura) => (p.length_mm ?? 0) > 0 && (p.width_mm ?? 0) > 0 && (p.qty ?? 0) > 0;
const maior = (p: PecaLargura) => Math.max(p.length_mm ?? 0, p.width_mm ?? 0);
const menor = (p: PecaLargura) => Math.min(p.length_mm ?? 0, p.width_mm ?? 0);

/** ALTURA_CORTE da peça, quando o arquivo informa (XML Promob) — a
 * busca é por nome de campo normalizado, como dimensoesOriginais em
 * montagem3d.ts. */
function alturaCorte(p: PecaLargura): number | null {
  const raw = p.raw ?? null;
  if (!raw) return null;
  for (const [k, v] of Object.entries(raw)) {
    if (["altura_corte", "altura"].includes(norm(k))) {
      const n = Number(String(v).replace(",", "."));
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

/** A dimensão que é a largura do módulo numa peça HORIZONTAL (mm):
 * no XML Promob, o ALTURA_CORTE é a largura livre do módulo e o
 * LARGURA_CORTE é a profundidade — o tampo do Gaveteiro tem
 * ALTURA_CORTE 364 (módulo de 400 mm) e LARGURA_CORTE 560 (a
 * profundidade). O parser normaliza length/width para maior/menor e
 * perde qual campo era qual, por isso a largura NÃO pode ser a maior
 * dimensão: usá-la daria 560 mm de largura para um módulo de 400 mm.
 * Sem os campos brutos (CSV, SketchUp etc.), usa-se a maior dimensão
 * — no CSV a Length da prateleira é a largura do módulo. */
function larguraHorizontal(p: PecaLargura): number {
  return alturaCorte(p) ?? maior(p);
}

/** Moda de medidas (tolerância ±5 mm, empate prefere o menor). */
export function modaMedidas(dims: number[]): number {
  if (!dims.length) return 0;
  let best = dims[0], bestCount = 0;
  for (const v of dims) {
    const c = dims.filter(d => Math.abs(d - v) <= 5).length;
    if (c > bestCount || (c === bestCount && v < best)) { best = v; bestCount = c; }
  }
  return best;
}

/** Espessura da lateral do módulo (mm) — moda das espessuras das
 * laterais; sem espessura informada, 18 mm (o padrão do 3D). */
export function espessuraLateral(partes: PecaLargura[]): number {
  const laterais = partes.filter(p => temMedida(p) && ehLateral(p.name));
  if (!laterais.length) return 0;
  const esp = modaMedidas(laterais.map(p => p.thickness_mm ?? 0).filter(t => t > 0));
  return esp > 0 ? esp : 18;
}

/** Largura LIVRE entre as laterais (mm) — a largura das peças
 * horizontais (tampo, base, prateleira, travessa): no XML Promob, o
 * ALTURA_CORTE; sem campos brutos, a maior dimensão. Sem peça
 * horizontal, a moda de AMBAS as dimensões das peças que não são
 * laterais (a regra antiga dos alertas, com o empate preferindo o
 * menor valor). Sem peça horizontal nem peça não-lateral (módulo só
 * com laterais), a largura não pode ser estimada: 0 — o módulo fica
 * marcado sem medida, em vez de inventar uma largura. */
export function larguraInternaModulo(partes: PecaLargura[]): number {
  const comMedida = partes.filter(temMedida);
  if (!comMedida.length) return 0;
  const horizontais = comMedida.filter(p => ehHorizontal(p.name));
  if (horizontais.length) {
    const dims: number[] = [];
    for (const p of horizontais) {
      for (let i = 0; i < (p.qty ?? 1); i++) dims.push(larguraHorizontal(p));
    }
    return modaMedidas(dims);
  }
  const dims: number[] = [];
  for (const p of comMedida.filter(p => !ehLateral(p.name))) {
    for (let i = 0; i < (p.qty ?? 1); i++) dims.push(maior(p), menor(p));
  }
  return modaMedidas(dims);
}

/** Largura EXTERNA do módulo (mm) — a livre + 2× a espessura da
 * lateral. É o que o módulo ocupa na parede: a mesma largura que a
 * elevação 2D, os blocos 3D, o 3D e os alertas mostram. */
export function larguraExternaModulo(partes: PecaLargura[]): number {
  const interna = larguraInternaModulo(partes);
  if (!interna) return 0;
  const temLateral = partes.some(p => temMedida(p) && ehLateral(p.name));
  if (!temLateral) return interna;
  return interna + 2 * espessuraLateral(partes);
}

/** Alias: a largura do módulo, sem outro qualificativo, é a EXTERNA. */
export const larguraModulo = larguraExternaModulo;
