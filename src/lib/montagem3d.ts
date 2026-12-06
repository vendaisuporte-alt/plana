// Montagem 3D fiel do móvel (Projetista leitor) — regras PURAS, sem acesso
// a banco e sem importar o three.js (o componente React monta a cena a
// partir destes descritores; a matemática fica testável em Node, sem WebGL).
//
// O que o arquivo exportado traz (Promob XML, OpenCutList CSV): lista de
// peças com dimensões, material/cor e módulo — NÃO traz o modelo 3D nem as
// texturas exatas (ver ~/workspace/research_notes/importacao-promob-sketchup-20261205-1344/report.md:
// o XML do Promob tem ITEM_BASE, material, cor, bordas e medidas de corte,
// mas nenhum vértice 3D). Por isso o 3D aqui é uma MONTAGEM a partir dos
// dados do arquivo, não uma réplica pixel a pixel do projeto original —
// e a tela diz isso. O que é dado real do arquivo e o que é inferência:
//
// - Papel de cada peça (lateral, tampo, base, fundo, porta, frente de
//   gaveta, prateleira, travessa): inferido pelo NOME e pela DESCRIÇÃO da
//   peça no arquivo (ex.: "Lateral", "Prateleira", "Porta", "Frente
//   Gaveta"). Peça cujo nome não indica o papel e cuja geometria não
//   permite concluir nada é listada como "sem posição" — não é desenhada
//   como algo que ela não é. A única inferência por geometria é o painel
//   alto (≈ altura do módulo) virando lateral; o resto sem nome claro
//   fica fora do desenho, com o motivo na tela.
// - Largura do módulo: UMA só regra (src/lib/largura.ts), usada pelos
//   alertas, pela elevação 2D, pelos blocos 3D e pelo 3D: o comprimento
//   das peças horizontais (tampo, base, prateleira, travessa) é a largura
//   livre entre as laterais, e a externa soma 2× a espessura da lateral.
//   Antes, os alertas e a elevação usavam a moda de todas as dimensões
//   e o 3D usava só as horizontais — o Aéreo tinha 0,35 m na elevação
//   e 0,90 m no 3D, e o alerta de parede ficava enganoso. A largura
//   EXTERNA do móvel é a interna + 2× a espessura da lateral, porque
//   tampo, base e prateleiras ficam ENTRE as laterais (o comprimento
//   delas é a largura interna).
// - Altura do módulo: a maior lateral (mesma regra da elevação 2D).
// - Profundidade: a menor dimensão da lateral (a lateral é altura ×
//   profundidade — ex.: 2100×580 → profundidade 580 mm). Sem lateral no
//   arquivo, a profundidade é ilustrativa (0,60 m) e a tela diz isso.
// - Portas e frentes de gaveta: cobrem a frente do móvel (largura externa
//   × altura), com 2 mm de vão entre elas. A altura/largura de cada frente
//   vem de ALTURA_CORTE/LARGURA_CORTE do XML quando o arquivo informa;
//   sem isso, porta usa altura = maior dimensão e frente de gaveta usa
//   altura = menor dimensão. As frentes são dispostas em fileiras a partir
//   do topo (frentes de gaveta primeiro, depois as portas) e centralizadas
//   na frente do módulo.
// - Puxadores: uma barra por frente (porta ou gaveta). Se o arquivo trouxer
//   itens de ferragem com puxador, a quantidade dele limita quantos
//   puxadores aparecem; sem ferragem no arquivo, o puxador é uma
//   representação (o arquivo não informa o modelo real) e a tela diz isso.
// - Cores e texturas: paleta procedural a partir do NOME do material
//   (ex.: "MDF BP Carvalho" → carvalho). O arquivo traz o nome, não a cor
//   exata — toda cor é uma aproximação e a tela declara isso. A fita de
//   borda é um tom mais escuro da mesma cor, aplicada nas faces estreitas
//   do painel; a textura de madeira vai nas faces grandes.
// - Peças sem medida não entram no desenho; o módulo aparece com o aviso
//   de que falta medida, em vez de uma caixa inventada.
// - Módulo que excede a parede informada fica em vermelho — a comparação
//   usa a mesma largura estimada dos alertas, para o vermelho do 3D
//   concordar com os alertas.
// - Módulo aéreo: fica suspenso acima do balcão (centralizado sobre o
//   módulo baixo mais largo do ambiente), com a base a ALTURA_AEREO_MM do
//   chão — a altura de instalação é uma estimativa, porque o arquivo não
//   informa a altura, e a tela diz isso. Nunca fica no piso.
// - Puxadores: o comprimento vem do modelo do arquivo (ex.: barra 128 mm
//   nas portas, 96 mm nas gavetas); sem modelo com tamanho, é estimado.
// - Dobradiças (2 por porta) e corrediças (2 por gaveta) só existem quando
//   o arquivo as traz — sem elas no arquivo, não se inventa nenhuma.

import { agruparVisualizacao, ALTURA_AEREO_MM, type VisAmbiente, type VisModulo, type VisPart } from "./visualizacao";
import { larguraModulo, larguraInternaModulo as larguraInternaUnificada, modaMedidas } from "./largura";

// Re-exportado para quem já importava de visualizacao3d.ts.
export { larguraModulo };

/** Profundidade desenhada (mm) quando o arquivo não informa nenhuma. */
export const PROFUNDIDADE_ILUSTRATIVA_MM = 600;

export type PapelPeca =
  | "lateral" | "tampo" | "base" | "fundo" | "porta" | "frente_gaveta"
  | "prateleira" | "travessa" | "ferragem" | "outra" | "caixa_gaveta";

export type FerragemArquivo = { name: string; qty: number };

export type Painel3D = {
  papel: Exclude<PapelPeca, "ferragem" | "outra">;
  nome: string;
  material: string | null;
  /** Centro do painel, em metros (chão em y = 0, frente em z = +D/2). */
  x: number; y: number; z: number;
  /** Dimensões do painel, em metros. */
  w: number; h: number; d: number;
  espessuraMm: number;
  /** Eixo fino do painel — as faces grandes ficam nesse eixo. */
  eixoFino: "x" | "y" | "z";
  /** true quando o papel veio da geometria (não do nome). */
  inferido: boolean;
};

export type Puxador3D = {
  /** Centro do puxador, em METROS (chão em y = 0, frente em z = +D/2) —
   * a mesma unidade dos painéis e das ferragens. CAUSA RAIZ do teste de
   * 6 dez 2026: o puxador era guardado em MILÍMETROS (x ≈ 419, y ≈ 351)
   * e o componente o posicionava como se fosse metro — a barra ficava
   * a ~400 m do móvel, fora do quadro, e nenhum puxador aparecia mesmo
   * com zoom máximo. */
  x: number; y: number; z: number;
  comprimentoMm: number;
  orientacao: "vertical" | "horizontal";
  /** true quando o arquivo não informa o modelo real do puxador. */
  representacao: boolean;
};

/** Dobradiça ou corrediça como caixa de metal (o componente renderiza). */
export type Ferragem3D = {
  tipo: "dobradica" | "corredica";
  /** Centro da peça, em metros (chão em y = 0, frente em z = +D/2). */
  x: number; y: number; z: number;
  /** Dimensões, em metros. */
  w: number; h: number; d: number;
};

/** Altura da base de um módulo aéreo em relação ao chão (mm) — ver
 * ALTURA_AEREO_MM em ./visualizacao (o arquivo não informa a altura de
 * instalação; é uma estimativa e a tela diz isso). */
export type ModeloPuxador = { comprimentoMm: number; qty: number };

/** Extrai os modelos de puxador da ferragem do arquivo, do maior para o
 * menor. Modelo sem comprimento no nome não entra (não dá para saber o
 * tamanho) — o puxador dele vira representação com tamanho estimado. */
export function modelosPuxador(hardware?: FerragemArquivo[]): ModeloPuxador[] {
  const modelos: ModeloPuxador[] = [];
  for (const h of hardware ?? []) {
    if (!/puxador/i.test(h.name)) continue;
    const m = h.name.match(/(\d+)\s*mm/i);
    if (!m) continue;
    modelos.push({ comprimentoMm: Number(m[1]), qty: h.qty ?? 0 });
  }
  return modelos.sort((a, b) => b.comprimentoMm - a.comprimentoMm);
}

export type ModuloMontado = {
  nome: string;
  ambiente: string;
  /** Largura interna (mm) — a largura das peças horizontais do módulo
   * (ALTURA_CORTE no XML Promob); a externa é esta + 2× a espessura da
   * lateral e é a mesma dos alertas e da elevação 2D (regra única em
   * src/lib/largura.ts). */
  larguraMm: number;
  /** Largura externa do móvel (mm) — interna + 2× espessura da lateral. */
  larguraExternaMm: number;
  alturaMm: number;
  /** Altura da base do módulo em relação ao chão (mm) — 0, salvo o aéreo,
   * que é suspenso (ALTURA_AEREO_MM) e fica acima do balcão. */
  yBaseMm: number;
  profundidadeMm: number;
  /** true quando a profundidade é a ilustrativa (sem lateral no arquivo). */
  profundidadeIlustrativa: boolean;
  paineis: Painel3D[];
  puxadores: Puxador3D[];
  /** Dobradiças (2 por porta) e corrediças (2 por gaveta) do arquivo. */
  ferragens: Ferragem3D[];
  /** Caixas das gavetas (fundo + laterais + traseira), atrás das frentes
   * — visíveis no modo "Interior" do 3D. */
  caixasGaveta: Painel3D[];
  /** Peças do arquivo que não viraram desenho, com o motivo. */
  semPosicao: { nome: string; motivo: string }[];
  /** Notas do que foi inferido — a tela mostra. */
  notas: string[];
  excedeParede: boolean;
  /** Linhas distintas de peças do módulo. */
  tipos: number;
  /** Peças do módulo, somando as quantidades. */
  pecas: number;
  materiais: string[];
};

export type MontagemAmbiente = {
  ambiente: string;
  paredeMm: number | null;
  modulos: ModuloMontado[];
  /** Nomes dos módulos sem medida suficiente para desenhar. */
  semDesenho: string[];
  /** Largura total desenhada (m), para enquadrar a câmera. */
  totalM: number;
  /** Altura máxima desenhada (m), para enquadrar a câmera. */
  alturaMaxM: number;
};

const norm = (s: string) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Papel da peça pelo nome/descrição — a regra de inferência, documentada. */
export function classificarPeca(nome: string, descricao?: string | null): { papel: PapelPeca; inferido: boolean; motivo: string } {
  const texto = `${norm(nome)} ${norm(descricao ?? "")}`.trim();
  const tem = (re: RegExp) => re.test(texto);
  // Ferragem nunca é painel: puxador, dobradiça, corrediça etc. entram
  // como ferragem do arquivo (o 3D usa os puxadores; o resto vai para a
  // legenda). Checa antes de "fundo", porque "fundo de gaveta" não é
  // ferragem — mas "gaveta" sozinha também não é ferragem.
  if (tem(/puxador|dobradic|corredic|minifix|cavilha|parafuso|suporte|fecho|trilho|amortecedor/)) return { papel: "ferragem", inferido: false, motivo: "nome indica ferragem" };
  // "Fundo de gaveta" é o fundo da gaveta, não a frente dela — não vira
  // frente nem fundo do módulo: fica sem posição, com o motivo.
  if (tem(/gaveta/) && tem(/fundo/)) return { papel: "outra", inferido: false, motivo: "fundo de gaveta não é desenhado como fundo do módulo" };
  if (tem(/gaveta|frente/)) return { papel: "frente_gaveta", inferido: false, motivo: "nome indica frente de gaveta" };
  if (tem(/porta/)) return { papel: "porta", inferido: false, motivo: "nome indica porta" };
  if (tem(/prat|prateleira|shelf/)) return { papel: "prateleira", inferido: false, motivo: "nome indica prateleira" };
  if (tem(/fundo|tras|back/)) return { papel: "fundo", inferido: false, motivo: "nome indica fundo" };
  // "Tamponamento" é painel vertical de fechamento lateral — é lateral,
  // não tampo (o nome contém "tampo" mas o papel é outro).
  if (tem(/tamponamento/)) return { papel: "lateral", inferido: false, motivo: "tamponamento é painel vertical lateral" };
  if (tem(/lateral/)) return { papel: "lateral", inferido: false, motivo: "nome indica lateral" };
  if (tem(/tampo|topo|teto/)) return { papel: "tampo", inferido: false, motivo: "nome indica tampo" };
  if (tem(/base|inferior/)) return { papel: "base", inferido: false, motivo: "nome indica base" };
  if (tem(/travessa|travess|regua|sarrafo/)) return { papel: "travessa", inferido: false, motivo: "nome indica travessa" };
  return { papel: "outra", inferido: false, motivo: "nome não indica o papel da peça" };
}

// ---- Paleta de madeira a partir do nome do material ----
// O arquivo traz o NOME ("MDF BP Carvalho"), nunca a cor exata — toda cor
// aqui é uma aproximação do nome, e a tela declara isso. "BP" e "TX" são
// tipo/acabamento do MDF, não cor: não entram na regra de branco.

export type PaletaMadeira = {
  base: string; veio: string; claro: string; escuro: string; fita: string;
  rugosidade: number; nome: string; aproximacao: boolean;
};

const escurecer = (hex: string, f: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
};

export function paletaDeMaterial(material: string | null | undefined): PaletaMadeira {
  const m = norm(material ?? "");
  // Acabamento define o brilho: TX é fosco/texturizado, BP é laminado
  // fosco, laca/PU/alto brilho é brilhante.
  const rugosidade = /laca|\bpu\b|alto brilho|brilho/.test(m) ? 0.25
    : /\btx\b/.test(m) ? 0.85
    : /fosco/.test(m) ? 0.8 : 0.6;
  const monta = (nome: string, base: string, veio: string, claro: string, escuro: string): PaletaMadeira =>
    ({ base, veio, claro, escuro, fita: escurecer(base, 0.86), rugosidade, nome, aproximacao: true });
  if (/branco|branca/.test(m)) return monta("Branco (aproximação)", "#f6f3ec", "#ddd5c2", "#fcfaf5", "#c9c0ab");
  if (/carvalho/.test(m)) return monta("Carvalho (aproximação)", "#a87a48", "#7d5527", "#c69a66", "#6e4a22");
  if (/nogal|nogueira/.test(m)) return monta("Nogal (aproximação)", "#6b4a2f", "#4e3320", "#7d5a3c", "#3f2a18");
  if (/freijo|freij[oó]/.test(m)) return monta("Freijó (aproximação)", "#c79a63", "#a87c48", "#d9b183", "#96703f");
  if (/imb[uú]ia/.test(m)) return monta("Imbuia (aproximação)", "#7a4a28", "#5d3619", "#96683d", "#4a2a12");
  if (/grafite|chumbo/.test(m)) return monta("Grafite (aproximação)", "#55585e", "#3f4247", "#6d7176", "#2e3033");
  if (/cinza/.test(m)) return monta("Cinza (aproximação)", "#9a9da3", "#7e8288", "#b3b6ba", "#6b6e73");
  if (/preto|ebano|[eé]bano/.test(m)) return monta("Preto (aproximação)", "#26262b", "#17171a", "#3a3a40", "#101012");
  if (/amadeirado|madeira/.test(m)) return monta("Amadeirado (aproximação)", "#a97c50", "#86603a", "#c09364", "#6f4e2c");
  if (/verde/.test(m)) return monta("Verde (aproximação)", "#7d9b76", "#5f7d58", "#9ab894", "#4c6247");
  if (/azul/.test(m)) return monta("Azul (aproximação)", "#7d8aa0", "#5f6d80", "#9aa7b8", "#4c5866");
  if (/amarelo/.test(m)) return monta("Amarelo (aproximação)", "#d9b25f", "#b08d3e", "#e8c97f", "#8f6f2e");
  if (/vermelho/.test(m)) return monta("Vermelho (aproximação)", "#a8563f", "#83392a", "#c07a5f", "#6b2b1e");
  if (/rosa/.test(m)) return monta("Rosa (aproximação)", "#d9a8a0", "#b3807a", "#e8c4bd", "#96645c");
  if (/laca|\bpu\b/.test(m)) return monta("Laca (aproximação)", "#e8e6e0", "#cfccc4", "#f5f3ee", "#b3afa6");
  return monta("Acabamento não identificado (aproximação)", "#A85624", "#7e3f18", "#c07a45", "#5f2f10");
}

/** Cor base por família de acabamento — compatível com o 3D anterior. */
export function corPorMaterial(material: string | null | undefined): string {
  return paletaDeMaterial(material).base;
}

// ---- Medidas originais do XML ----
// O parser normaliza comprimento = maior dimensão e largura = menor, o
// que perde a orientação da peça (uma frente de gaveta 376×200 vira
// 376 de comprimento). O XML do Promob traz ALTURA_CORTE (altura) e
// LARGURA_CORTE (largura) — quando o raw as tem, a orientação é exata.

function numRaw(v: string | undefined): number | null {
  if (!v) return null;
  const t = v.replace(/[^\d.,-]/g, "");
  const n = parseFloat(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function dimensoesOriginais(p: VisPart & { raw?: Record<string, string> | null }): { altura: number; largura: number } | null {
  const raw = (p as { raw?: Record<string, string> | null }).raw ?? null;
  if (!raw) return null;
  const busca = (...chaves: string[]) => {
    for (const [k, v] of Object.entries(raw)) {
      if (chaves.some(c => norm(k) === norm(c))) return numRaw(v);
    }
    return null;
  };
  const altura = busca("ALTURA_CORTE", "altura_corte", "altura");
  const largura = busca("LARGURA_CORTE", "largura_corte", "largura");
  if (altura != null && largura != null) return { altura, largura };
  return null;
}

const temMedida = (p: VisPart) => (p.length_mm ?? 0) > 0 && (p.width_mm ?? 0) > 0 && (p.qty ?? 0) > 0;
const maior = (p: VisPart) => Math.max(p.length_mm ?? 0, p.width_mm ?? 0);
const menor = (p: VisPart) => Math.min(p.length_mm ?? 0, p.width_mm ?? 0);

// Extensão horizontal e profundidade de uma peça horizontal (tampo, base,
// prateleira, travessa): no XML do Promob, ALTURA_CORTE é o comprimento
// da peça e LARGURA_CORTE é a outra dimensão — sem o raw, cai para
// maior/menor (a convenção do CSV do OpenCutList, em que Length é o
// comprimento).
function dimHorizontal(p: VisPart & { raw?: Record<string, string> | null }): { extensao: number; profundidade: number } {
  const orig = dimensoesOriginais(p);
  if (orig) return { extensao: orig.altura, profundidade: orig.largura };
  return { extensao: maior(p), profundidade: menor(p) };
}

/**
 * Largura interna do módulo — delega para a regra única de
 * src/lib/largura.ts (comprimento das peças horizontais). Mantida
 * aqui com o mesmo nome para quem já importava de montagem3d.ts.
 */
export function larguraInternaModulo(partes: VisPart[]): number {
  return larguraInternaUnificada(partes);
}

const GAP_MM = 2; // vão entre frentes vizinhas
const GAP_MODULO_M = 0.08; // vão entre módulos vizinhos, em metros
const GAP_AMBIENTE_M = 0.8; // vão entre ambientes, em metros
const MAX_LATERAL_INST = 6; // laterais além disso não são desenhadas

type Instancia = { p: VisPart; papel: PapelPeca; inferido: boolean; motivo: string };

function expandir(p: VisPart, papel: PapelPeca, inferido: boolean, motivo: string): Instancia[] {
  const n = Math.min(Math.max(1, p.qty ?? 1), 12);
  return Array.from({ length: n }, () => ({ p, papel, inferido, motivo }));
}

/** Monta um módulo a partir das suas peças (medidas em mm). */
export function montarModulo(mod: VisModulo, pecas: VisPart[], paredeMm: number | null, hardware?: FerragemArquivo[]): ModuloMontado {
  const notas: string[] = [];
  const semPosicao: { nome: string; motivo: string }[] = [];
  const comMedida = pecas.filter(temMedida);
  const classificadas = comMedida.map(p => {
    const c = classificarPeca(p.name, (p as VisPart & { descricao?: string | null }).descricao ?? null);
    return { p, ...c };
  });
  // Geometria: painel alto (≈ altura do módulo) sem papel claro vira
  // lateral — é o único palpite por geometria que o código faz.
  const alturaMod = mod.alturaMm;
  for (const c of classificadas) {
    if (c.papel !== "outra") continue;
    const h = maior(c.p), w = menor(c.p);
    if (alturaMod > 0 && Math.abs(h - alturaMod) <= Math.max(20, alturaMod * 0.02) && w <= 700) {
      c.papel = "lateral"; c.inferido = true; c.motivo = "painel com a altura do módulo, sem nome claro — tratado como lateral";
    }
  }
  const porPapel = (papel: PapelPeca) => classificadas.filter(c => c.papel === papel);
  const laterais = porPapel("lateral");
  const espessuraLateral = laterais.length
    ? modaMedidas(laterais.flatMap(c => (c.p.thickness_mm ?? 0) > 0 ? [c.p.thickness_mm as number] : [])) || 18
    : 18;
  const t = espessuraLateral;
  // Profundidade: menor dimensão da lateral (altura × profundidade).
  // Sem lateral, a profundidade é ilustrativa — e a tela diz isso.
  const profundidadeIlustrativa = laterais.length === 0;
  const profundidadeMm = profundidadeIlustrativa
    ? PROFUNDIDADE_ILUSTRATIVA_MM
    : modaMedidas(laterais.map(c => menor(c.p)));
  if (profundidadeIlustrativa) notas.push("Profundidade ilustrativa (0,60 m) — o arquivo não informa a profundidade real");
  else notas.push(`Profundidade ${profundidadeMm} mm veio da lateral do arquivo`);
  // Largura: UMA só regra (src/lib/largura.ts), a mesma dos alertas,
  // da elevação 2D e dos blocos 3D — a EXTERNA (interna + 2× a espessura
  // da lateral). `mod.larguraMm` já é a externa pela mesma regra e só
  // vale como reserva quando não há peça com medida. Antes, aqui se
  // usava a interna e os alertas a moda de todas as dimensões — o
  // Aéreo tinha 0,90 m no 3D e 0,35 m na elevação e nos alertas.
  const larguraExternaMm = larguraModulo(comMedida) || mod.larguraMm;
  const larguraInternaMm = laterais.length ? Math.max(0, larguraExternaMm - 2 * t) : larguraExternaMm;
  const W = larguraExternaMm, H = mod.alturaMm, D = profundidadeMm;
  const paineis: Painel3D[] = [];
  const addPainel = (papel: Painel3D["papel"], inst: Instancia, x: number, y: number, z: number, w: number, h: number, d: number, eixoFino: Painel3D["eixoFino"]) => {
    paineis.push({
      papel, nome: inst.p.name, material: inst.p.material ?? null,
      x: x / 1000, y: y / 1000, z: z / 1000,
      w: w / 1000, h: h / 1000, d: d / 1000,
      espessuraMm: inst.p.thickness_mm ?? t, eixoFino, inferido: inst.inferido,
    });
  };
  const internoW = W - 2 * t; // vão livre entre as laterais
  const internoH = H - 2 * t; // vão livre entre tampo e base

  // Laterais: as duas externas + extras como divisórias no meio.
  const instLaterais = laterais.flatMap(c => expandir(c.p, "lateral", c.inferido, c.motivo));
  if (instLaterais.length > MAX_LATERAL_INST) {
    semPosicao.push({ nome: `${instLaterais.length - MAX_LATERAL_INST} lateral(is)`, motivo: "laterais além de 6 não são desenhadas" });
  }
  const latDesenhar = instLaterais.slice(0, MAX_LATERAL_INST);
  latDesenhar.forEach((inst, i) => {
    const x = latDesenhar.length === 1 ? t / 2
      : i === 0 ? t / 2
      : i === latDesenhar.length - 1 ? W - t / 2
      : t + (internoW * i) / (latDesenhar.length - 1);
    addPainel("lateral", inst, x, H / 2, 0, t, H, D, "x");
  });
  if (latDesenhar.length === 1) notas.push("Só uma lateral no arquivo — o outro lado fica aberto no desenho");

  // Tampo e base: entre as laterais, na largura interna.
  const tampos = porPapel("tampo").flatMap(c => expandir(c.p, "tampo", c.inferido, c.motivo));
  const bases = porPapel("base").flatMap(c => expandir(c.p, "base", c.inferido, c.motivo));
  if (tampos[0]) addPainel("tampo", tampos[0], W / 2, H - t / 2, 0, internoW, t, D, "y");
  if (bases[0]) addPainel("base", bases[0], W / 2, t / 2, 0, internoW, t, D, "y");
  for (const extra of [...tampos.slice(1), ...bases.slice(1)]) {
    semPosicao.push({ nome: extra.p.name, motivo: "tampo/base extra — só um de cada por módulo é desenhado" });
  }

  // Fundo: painel fino atrás, dentro do vão (entre laterais e tampo/base).
  const fundos = porPapel("fundo").flatMap(c => expandir(c.p, "fundo", c.inferido, c.motivo));
  if (fundos[0]) {
    const tf = fundos[0].p.thickness_mm ?? 6;
    // O fundo usa as dimensões do vão (a peça costuma vir maior que o vão).
    addPainel("fundo", fundos[0], W / 2, H / 2, -D / 2 + tf / 2, internoW, internoH, tf, "z");
    if (maior(fundos[0].p) > internoH + 5 || menor(fundos[0].p) > internoW + 5) {
      notas.push("Fundo maior que o vão do módulo — ajustado ao desenho");
    }
  }
  for (const extra of fundos.slice(1)) semPosicao.push({ nome: extra.p.name, motivo: "fundo extra — só um por módulo é desenhado" });

  // Prateleiras: distribuídas entre a base e o tampo, um pouco menos
  // fundas que o módulo (a prateleira não encosta na porta).
  const prats = porPapel("prateleira").flatMap(c => expandir(c.p, "prateleira", c.inferido, c.motivo));
  prats.forEach((inst, i) => {
    const y = t + (internoH * (i + 1)) / (prats.length + 1);
    const dh = dimHorizontal(inst.p as VisPart & { raw?: Record<string, string> | null });
    const larg = Math.min(dh.extensao, internoW);
    addPainel("prateleira", inst, W / 2, y, 0, larg, inst.p.thickness_mm ?? 15, Math.max(100, Math.min(dh.profundidade, D - 20)), "y");
  });

  // Travessas: como prateleiras, mas na frente do módulo (réguas frontais).
  const travs = porPapel("travessa").flatMap(c => expandir(c.p, "travessa", c.inferido, c.motivo));
  travs.forEach((inst, i) => {
    const y = t + (internoH * (i + 1)) / (travs.length + 1);
    const dh = dimHorizontal(inst.p as VisPart & { raw?: Record<string, string> | null });
    const larg = Math.min(dh.extensao, internoW);
    addPainel("travessa", inst, W / 2, y, D / 2 - (inst.p.thickness_mm ?? 15) / 2, larg, dh.profundidade, inst.p.thickness_mm ?? 15, "z");
  });

  // Portas e frentes de gaveta: cobrem a frente do móvel. Fileiras a
  // partir do topo (frentes de gaveta primeiro, depois as portas),
  // centralizadas na frente. A altura/largura de cada frente vem de
  // ALTURA_CORTE/LARGURA_CORTE quando o arquivo informa; sem isso, porta
  // usa altura = maior dimensão e frente de gaveta usa altura = menor.
  type Frente = { inst: Instancia; larg: number; alt: number; esp: number };
  const dimFrente = (inst: Instancia): { larg: number; alt: number } => {
    const orig = dimensoesOriginais(inst.p as VisPart & { raw?: Record<string, string> | null });
    if (orig) return { larg: orig.largura, alt: orig.altura };
    if (inst.papel === "frente_gaveta") return { larg: maior(inst.p), alt: menor(inst.p) };
    return { larg: menor(inst.p), alt: maior(inst.p) };
  };
  const frentes: Frente[] = [
    ...porPapel("frente_gaveta").flatMap(c => expandir(c.p, "frente_gaveta", c.inferido, c.motivo)),
    ...porPapel("porta").flatMap(c => expandir(c.p, "porta", c.inferido, c.motivo)),
  ].map(inst => ({ inst, ...dimFrente(inst), esp: inst.p.thickness_mm ?? 18 }));
  // Fileiras: cabe na fileira enquanto a soma das larguras + vãos cabe na
  // largura externa do móvel.
  const fileiras: Frente[][] = [];
  for (const f of frentes) {
    const atual = fileiras[fileiras.length - 1];
    const larguraAtual = atual ? atual.reduce((s, x) => s + x.larg, 0) + GAP_MM * (atual.length - 1) : 0;
    if (!atual || larguraAtual + GAP_MM + f.larg > W) fileiras.push([f]);
    else atual.push(f);
  }
  const alturaFrentes = fileiras.reduce((s, f) => s + Math.max(...f.map(x => x.alt)) + GAP_MM, 0) - GAP_MM;
  let topoY = (H + Math.min(alturaFrentes, H)) / 2; // fileiras centralizadas na altura
  if (alturaFrentes > H) notas.push(`As frentes somam ${(alturaFrentes / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} m e a altura do módulo é ${(H / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} m — as de baixo passam da base no desenho`);
  const frenteZ = D / 2 + GAP_MM;
  const puxadores: Puxador3D[] = [];
  const ferragens: Ferragem3D[] = [];
  const caixasGaveta: Painel3D[] = [];
  // Todos os puxadores do arquivo somam (um arquivo pode trazer mais de
  // um modelo — ex.: barra 128 mm para as portas e 96 mm para as
  // gavetas). O COMPRIMENTO vem do modelo do arquivo: a porta leva o
  // modelo mais comprido que ainda tem unidade, a gaveta o mais curto.
  // Sem modelo com tamanho no arquivo, o comprimento é estimado da
  // frente — e o puxador é uma representação (o arquivo não informa o
  // modelo real). Sem puxador no arquivo, cada frente ganha um
  // representado.
  const puxadoresArquivo = (hardware ?? []).filter(h => /puxador/i.test(h.name));
  const qtdPuxadoresArquivo = puxadoresArquivo.reduce((s, h) => s + (h.qty ?? 0), 0);
  const maxPuxadores = puxadoresArquivo.length ? qtdPuxadoresArquivo : frentes.length;
  const estoquePuxadores = modelosPuxador(hardware).map(m => ({ ...m }));
  const pegarModeloPuxador = (papel: "porta" | "frente_gaveta"): number | null => {
    const candidatos = estoquePuxadores.filter(m => m.qty > 0);
    if (!candidatos.length) return null;
    const escolhido = papel === "porta"
      ? candidatos.reduce((a, b) => (b.comprimentoMm > a.comprimentoMm ? b : a))
      : candidatos.reduce((a, b) => (b.comprimentoMm < a.comprimentoMm ? b : a));
    escolhido.qty -= 1;
    return escolhido.comprimentoMm;
  };
  // Geometria das frentes desenhadas — dobradiças, corrediças e caixas de
  // gaveta são posicionadas a partir daqui, depois do laço.
  type FrenteDesenhada = { papel: "porta" | "frente_gaveta"; x0: number; centroX: number; centroY: number; z: number; larg: number; alt: number; esp: number; material: string | null };
  const frentesDesenhadas: FrenteDesenhada[] = [];
  let puxadoresUsados = 0;
  for (const fileira of fileiras) {
    const alturaFileira = Math.max(...fileira.map(x => x.alt));
    const larguraFileira = fileira.reduce((s, x) => s + x.larg, 0) + GAP_MM * (fileira.length - 1);
    let x = (W - larguraFileira) / 2;
    const centroY = topoY - alturaFileira / 2;
    fileira.forEach((f, idx) => {
      const centroX = x + f.larg / 2;
      const z = frenteZ + f.esp / 2;
      addPainel(f.inst.papel === "frente_gaveta" ? "frente_gaveta" : "porta", f.inst, centroX, centroY, z, f.larg, f.alt, f.esp, "z");
      frentesDesenhadas.push({ papel: f.inst.papel === "frente_gaveta" ? "frente_gaveta" : "porta", x0: x, centroX, centroY, z, larg: f.larg, alt: f.alt, esp: f.esp, material: f.inst.p.material ?? null });
      if (puxadoresUsados < maxPuxadores) {
        puxadoresUsados++;
        const doArquivo = pegarModeloPuxador(f.inst.papel === "frente_gaveta" ? "frente_gaveta" : "porta");
        if (f.inst.papel === "frente_gaveta") {
          const comp = doArquivo ?? Math.min(320, Math.max(96, Math.round(f.larg * 0.45)));
          // Puxador3D é em METROS (como os painéis): as coordenadas
          // aqui estão em mm e precisam ser convertidas — antes iam
          // em mm para o componente, que as lia como metros, e a
          // barra ficava a ~400 m do móvel, invisível.
          puxadores.push({ x: centroX / 1000, y: centroY / 1000, z: (z + f.esp / 2 + 22) / 1000, comprimentoMm: comp, orientacao: "horizontal", representacao: doArquivo == null });
        } else {
          const comp = doArquivo ?? Math.min(220, Math.max(96, Math.round(f.alt * 0.2)));
          // Puxador na borda mais próxima do centro do módulo (portas
          // duplas: junto ao vão central; porta única: na borda direita).
          const naDireita = fileira.length === 1 || idx === 0;
          const px = naDireita ? x + f.larg - 30 : x + 30;
          puxadores.push({ x: px / 1000, y: centroY / 1000, z: (z + f.esp / 2 + 22) / 1000, comprimentoMm: comp, orientacao: "vertical", representacao: doArquivo == null });
        }
      }
      x += f.larg + GAP_MM;
    });
    topoY -= alturaFileira + GAP_MM;
  }
  // Notas POR MÓDULO: cada módulo mostra só a ferragem que ELE tem.
  // Antes, todos repetiam os totais GLOBAIS do arquivo (9 puxadores,
  // 12 dobradiças, 6 corrediças) — e a nota de corrediças aparecia até
  // no Aéreo, que não tem gaveta.
  const puxPorModelo = new Map<string, { n: number; comp: number; orientacao: string; repr: boolean }>();
  for (const px of puxadores) {
    const chave = `${px.orientacao}-${px.comprimentoMm}-${px.representacao ? "repr" : "arq"}`;
    const e = puxPorModelo.get(chave) ?? { n: 0, comp: px.comprimentoMm, orientacao: px.orientacao, repr: px.representacao };
    e.n++; puxPorModelo.set(chave, e);
  }
  for (const e of puxPorModelo.values()) {
    const onde = e.orientacao === "vertical" ? "nas portas" : "nas gavetas";
    notas.push(e.repr
      ? `Puxadores representados (${e.n}× barra ${e.comp} mm ${onde}) — o arquivo não informa o modelo real`
      : `Puxadores: ${e.n}× barra ${e.comp} mm ${onde} (conforme o arquivo)`);
  }
  const semPuxador = frentesDesenhadas.length - puxadores.length;
  if (semPuxador > 0) notas.push(`Faltam puxadores no arquivo para ${semPuxador} frente(s) deste módulo — ficam sem puxador no desenho`);

  // Dobradiças e corrediças: ferragem que existe no arquivo não some do
  // desenho. Dobradiça: 2 placas por porta, no lado da dobradiça (o
  // oposto ao do puxador), na borda da porta. Corrediça: 2 trilhos por
  // gaveta, nas laterais da caixa da gaveta. A caixa da gaveta (fundo +
  // laterais + traseira) é desenhada atrás da frente — visível no modo
  // "Interior" do 3D. Sem dobradiça/corrediça no arquivo, não se inventa
  // nenhuma: a legenda do módulo diz o que o arquivo trouxe.
  const qtdDobradicas = (hardware ?? []).filter(h => /dobradic/i.test(h.name)).reduce((s, h) => s + (h.qty ?? 0), 0);
  const qtdCorredicas = (hardware ?? []).filter(h => /corredic/i.test(h.name)).reduce((s, h) => s + (h.qty ?? 0), 0);
  let dobradicasUsadas = 0;
  let corredicasUsadas = 0;
  const addFerragem = (tipo: Ferragem3D["tipo"], xMm: number, yMm: number, zMm: number, wMm: number, hMm: number, dMm: number) => {
    ferragens.push({ tipo, x: xMm / 1000, y: yMm / 1000, z: zMm / 1000, w: wMm / 1000, h: hMm / 1000, d: dMm / 1000 });
  };
  for (const f of frentesDesenhadas) {
    if (f.papel === "porta" && qtdDobradicas > 0) {
      // Lado da dobradiça = o oposto ao do puxador. O puxador fica na
      // borda da direita na porta única e na primeira da fileira, e na
      // da esquerda nas demais — a dobradiça fica na outra borda.
      const pux = puxadores.find(p => p.orientacao === "vertical" && Math.abs(p.y * 1000 - f.centroY) < 2 && Math.abs(p.x * 1000 - (f.x0 + f.larg - 30)) < 2);
      const dobradicaNaEsquerda = !!pux;
      const xPlaca = dobradicaNaEsquerda ? f.x0 + 2 : f.x0 + f.larg - 2;
      for (const dy of [-0.28, 0.28]) {
        if (dobradicasUsadas >= qtdDobradicas) break;
        dobradicasUsadas++;
        // f.z já está em MILÍMETROS (frenteZ + esp/2) e addFerragem
        // recebe mm — antes ia `f.z * 1000`, ou seja, a dobradiça
        // ficava a ~300 m do móvel, além do far plane da câmera (200),
        // e nenhuma dobradiça aparecia mesmo com o arquivo trazendo 12.
        // As corrediças ao lado já passavam o valor em mm, sem o ×1000.
        addFerragem("dobradica", xPlaca, f.centroY + dy * f.alt, f.z, 4, 90, 34);
      }
    }
    if (f.papel === "frente_gaveta") {
      // Caixa da gaveta: cabe dentro do vão (nunca mais larga que o
      // interior do módulo), atrás da frente.
      const boxW = Math.max(100, Math.min(f.larg - 30, internoW - 24));
      const boxH = Math.max(80, f.alt - 60);
      const boxD = Math.max(120, D - 100);
      const zCaixa = D / 2 + 2 - boxD / 2; // face da frente da caixa encostada na frente
      const yCaixa = f.centroY;
      const addCaixa = (papel: Painel3D["papel"], xMm: number, yMm: number, zMm: number, wMm: number, hMm: number, dMm: number, eixo: Painel3D["eixoFino"]) => {
        caixasGaveta.push({ papel, nome: `Caixa gaveta (${f.material ?? "sem material"})`, material: f.material, x: xMm / 1000, y: yMm / 1000, z: zMm / 1000, w: wMm / 1000, h: hMm / 1000, d: dMm / 1000, espessuraMm: 12, eixoFino: eixo, inferido: true });
      };
      addCaixa("caixa_gaveta", f.centroX, yCaixa - boxH / 2 + 6, zCaixa, boxW, 12, boxD, "y");
      addCaixa("caixa_gaveta", f.centroX - boxW / 2 + 6, yCaixa, zCaixa, 12, boxH, boxD, "x");
      addCaixa("caixa_gaveta", f.centroX + boxW / 2 - 6, yCaixa, zCaixa, 12, boxH, boxD, "x");
      addCaixa("caixa_gaveta", f.centroX, yCaixa, zCaixa - boxD / 2 + 6, boxW, boxH, 12, "z");
      if (qtdCorredicas > 0) {
        for (const lado of [-1, 1]) {
          if (corredicasUsadas >= qtdCorredicas) break;
          corredicasUsadas++;
          addFerragem("corredica", f.centroX + lado * (boxW / 2 + 6), yCaixa, zCaixa, 12, 14, Math.max(100, boxD - 20));
        }
      }
    }
  }
  if (dobradicasUsadas > 0) notas.push(`Dobradiças: ${dobradicasUsadas}× nas portas (2 por porta, conforme o arquivo)`);
  if (corredicasUsadas > 0) notas.push(`Corrediças: ${corredicasUsadas}× nas gavetas (2 por gaveta, conforme o arquivo)`);
  if (caixasGaveta.length) notas.push("Caixas de gaveta desenhadas atrás das frentes — visíveis no modo Interior");

  // O que não virou desenho vai para a legenda, com o motivo.
  for (const c of classificadas) {
    if (c.papel === "ferragem") continue; // ferragem vai para a legenda à parte
    if (c.papel === "outra") semPosicao.push({ nome: c.p.name, motivo: c.motivo });
  }
  const semMedida = pecas.filter(p => !temMedida(p));
  for (const p of semMedida) semPosicao.push({ nome: p.name, motivo: "sem medida — não dá para desenhar" });

  const excedeParede = paredeMm != null && paredeMm > 0 && mod.larguraMm > paredeMm;
  return {
    nome: mod.nome, ambiente: mod.ambiente,
    larguraMm: larguraInternaMm, larguraExternaMm: W, alturaMm: H,
    yBaseMm: 0,
    profundidadeMm: D, profundidadeIlustrativa,
    paineis, puxadores, ferragens, caixasGaveta, semPosicao, notas,
    excedeParede, tipos: pecas.length,
    pecas: pecas.reduce((s, p) => s + (p.qty ?? 0), 0),
    materiais: mod.materiais,
  };
}

/** Monta todos os ambientes a partir das peças importadas.
 *
 * O módulo aéreo é suspenso: ele fica acima do balcão (centralizado sobre
 * o módulo baixo mais largo do ambiente), com a base a ALTURA_AEREO_MM do
 * chão — nunca no piso, ao lado do balcão, como a elevação 2D esquemática
 * faz. A altura de instalação é uma estimativa (o arquivo não informa a
 * altura) e a tela diz isso. Sem módulo baixo no ambiente, o aéreo fica
 * suspenso na sua posição da fileira, também a ALTURA_AEREO_MM. */
export function montarMoveis(parts: VisPart[], paredes: Record<string, number>, hardware?: FerragemArquivo[]): MontagemAmbiente[] {
  const ambientes = agruparVisualizacao(parts);
  let offsetX = 0;
  return ambientes.map(amb => {
    const paredeMm = paredes[amb.ambiente] ?? null;
    const modulos: ModuloMontado[] = [];
    const semDesenho: string[] = [];
    // Monta todos primeiro (sem deslocar), para o aéreo saber onde está o
    // balcão antes de escolher a sua posição.
    const montados: { montado: ModuloMontado; mod: VisModulo }[] = [];
    for (const mod of amb.modulos) {
      if (!(mod.larguraMm > 0 && mod.alturaMm > 0)) { semDesenho.push(mod.nome); continue; }
      const pecasMod = parts.filter(p =>
        (p.ambiente ?? "Cozinha") === amb.ambiente &&
        (p.module ?? "Sem módulo") === mod.nome);
      montados.push({ montado: montarModulo(mod, pecasMod, paredeMm, hardware), mod });
    }
    const ehAereo = (nome: string) => /a[eé]reo/i.test(nome);
    const baixos = montados.filter(({ montado, mod }) => !ehAereo(mod.nome) && montado.alturaMm <= 900);
    const maisLargoBaixo = baixos.length
      ? baixos.reduce((a, b) => (b.montado.larguraExternaMm > a.montado.larguraExternaMm ? b : a))
      : null;
    // Posição x de cada módulo na cena (o aéreo não ocupa lugar na fileira:
    // ele vai para cima do balcão e não soma largura ao total).
    const posX = new Map<ModuloMontado, number>();
    let x = offsetX;
    for (const { montado, mod } of montados) {
      if (ehAereo(mod.nome)) continue;
      posX.set(montado, x);
      x += montado.larguraExternaMm + GAP_MODULO_M * 1000;
    }
    const fimFileira = montados.filter(({ mod }) => !ehAereo(mod.nome)).length
      ? x - GAP_MODULO_M * 1000
      : offsetX;
    let fimCena = fimFileira;
    for (const { montado, mod } of montados) {
      let x0: number;
      if (ehAereo(mod.nome)) {
        montado.yBaseMm = ALTURA_AEREO_MM;
        if (maisLargoBaixo) {
          const xb = posX.get(maisLargoBaixo.montado) ?? offsetX;
          x0 = xb + (maisLargoBaixo.montado.larguraExternaMm - montado.larguraExternaMm) / 2;
          montado.notas.push(`Aéreo suspenso a ${(ALTURA_AEREO_MM / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} m sobre o ${maisLargoBaixo.mod.nome} — altura de instalação estimada; o arquivo não informa a altura`);
        } else {
          x0 = fimFileira;
          montado.notas.push(`Aéreo suspenso a ${(ALTURA_AEREO_MM / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} m — altura de instalação estimada; o arquivo não informa a altura`);
        }
        x0 = Math.max(offsetX, x0);
      } else {
        x0 = posX.get(montado) ?? offsetX;
      }
      fimCena = Math.max(fimCena, x0 + montado.larguraExternaMm);
      // Desloca os painéis, puxadores, ferragens e caixas para a posição
      // do módulo na cena (x da fileira, y da base suspensa).
      const dx = x0 / 1000;
      const dy = montado.yBaseMm / 1000;
      for (const pn of montado.paineis) { pn.x += dx; pn.y += dy; }
      for (const px of montado.puxadores) { px.x += dx; px.y += dy; }
      for (const fg of montado.ferragens) { fg.x += dx; fg.y += dy; }
      for (const cx of montado.caixasGaveta) { cx.x += dx; cx.y += dy; }
      modulos.push(montado);
    }
    const totalM = modulos.length ? (fimCena - offsetX) / 1000 : 0;
    const alturaMaxM = modulos.length ? Math.max(...modulos.map(m => (m.yBaseMm + m.alturaMm) / 1000)) : 0;
    offsetX = fimCena + GAP_AMBIENTE_M * 1000;
    return { ambiente: amb.ambiente, paredeMm, modulos, semDesenho, totalM, alturaMaxM };
  });
}

/** Enquadra a câmera para o móvel caber inteiro na tela ao abrir o 3D.
 *
 * Ajuste pela ESFERA que envolve o móvel inteiro (largura, altura e
 * profundidade): a distância é o raio da esfera dividido pelo seno do
 * menor semi-ângulo de visão (vertical ou horizontal, conforme o aspecto
 * da tela). Antes, a distância vinha só da largura e da altura, com
 * margem fixa — em janela estreita a esfera não cabia e o móvel ficava
 * cortado na borda inferior, mesmo a conta "cabendo" no papel (teste em
 * produção de 6 dez 2026, reproduzido 3 vezes). A esfera garante o móvel
 * inteiro de qualquer ângulo de órbita, em desktop, 886 px e celular. */
export function enquadrarCamera(larguraTotalM: number, alturaMaxM: number, profundidadeM: number, fovGraus = 45, aspecto = 16 / 9): { distancia: number; alvoY: number } {
  const fov = (fovGraus * Math.PI) / 180;
  const meioV = fov / 2;
  const meioH = Math.atan(Math.tan(meioV) * Math.max(0.5, aspecto));
  const raio = Math.sqrt(
    Math.pow(Math.max(0.3, larguraTotalM) / 2, 2) +
    Math.pow(Math.max(0.3, alturaMaxM) / 2, 2) +
    Math.pow(Math.max(0.1, profundidadeM) / 2, 2),
  );
  const distancia = (raio / Math.sin(Math.min(meioV, meioH))) * 1.15;
  return { distancia, alvoY: Math.max(0.5, alturaMaxM * 0.45) };
}

// Compatibilidade: quem importava a cena de caixas de visualizacao3d.ts
// continua encontrando estes nomes aqui.
export type { VisAmbiente, VisModulo, VisPart };

// ---- Faixa da parede no piso do 3D ----
// A faixa marca a largura da parede informada, sobre o piso, atrás dos
// módulos — mas NUNCA passa do vão ocupado pelos módulos. CAUSA RAIZ do
// artefato do teste de 6 dez 2026: a faixa tinha sempre a largura da
// parede (2,40 m) a partir do primeiro módulo, enquanto os módulos do
// piso somam 2,36 m — os 4 cm que sobravam apareciam como uma barrinha
// cinza-escura saindo da lateral direita da Torre, perto do chão (e, ao
// girar a câmera 180°, como uma barra longa sobre o piso). A largura da
// parede continua visível na elevação 2D e nos alertas; no 3D a faixa
// fica contida no vão dos módulos.
export function faixaParede3D(paredeMm: number | null, minXM: number, maxXM: number): { xCentroM: number; larguraM: number } | null {
  if (!(paredeMm != null && paredeMm > 0)) return null;
  if (!(maxXM > minXM)) return null;
  const larguraM = Math.min(paredeMm / 1000, maxXM - minXM);
  return { xCentroM: minXM + larguraM / 2, larguraM };
}

// ---- Etiquetas do 3D (sem sobreposição) ----
// As etiquetas são ANOTAÇÕES, não geometria do móvel: precisam estar
// sempre visíveis, mesmo quando um módulo mais alto passa na frente
// delas. CAUSA RAIZ do teste de 6 dez 2026: o sprite usava depthTest
// (o padrão do three.js) — a Torre, mais alta e mais perto da câmera
// inicial, ocultava o final da etiqueta do Gaveteiro ("0,40 m × 0,72"
// com o "m" escondido atrás dela). Com depthTest desligado e renderOrder
// alto, a etiqueta desenha por cima de qualquer módulo. O empilhamento
// em y (posicionarRotulos) continua valendo para etiquetas que se
// cruzariam entre si.
export const ROTULO_DEPTH_TEST = false;
export const ROTULO_RENDER_ORDER = 999;
// A etiqueta do módulo é um sprite com o nome e as medidas. A métrica
// aqui é a mesma do sprite do componente (título 44 px, subtítulo
// 34 px, padding lateral 48 px, altura 122 px, escala 0,0022 m/px).
export const ROTULO_ESCALA_M_POR_PX = 0.0022;

/** Tamanho estimado da etiqueta em metros, a partir dos textos. */
export function tamanhoRotulo(texto: string, sub: string): { larguraM: number; alturaM: number } {
  const larguraPx = Math.max(texto.length * 22, sub.length * 17) + 48;
  return { larguraM: larguraPx * ROTULO_ESCALA_M_POR_PX, alturaM: 122 * ROTULO_ESCALA_M_POR_PX };
}

export type Rotulo3D = {
  /** Centro horizontal da etiqueta, em metros (posição x do módulo). */
  x: number;
  /** Topo do módulo, em metros (a etiqueta começa acima daqui). */
  topoY: number;
  larguraM: number;
  alturaM: number;
};

/** Posiciona as etiquetas dos módulos no 3D sem sobreposição nem texto
 * cortado: etiquetas cujos intervalos em x se cruzam e que ficariam na
 * mesma altura são empilhadas (a de cima sobe). Antes, a etiqueta do
 * Aéreo era coberta pela da Torre e a do Balcão pela do Gaveteiro.
 * Devolve a altura da BASE de cada etiqueta, na ordem de entrada. */
export function posicionarRotulos(rotulos: Rotulo3D[]): number[] {
  const colocados: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const MARGEM = 0.06;
  return rotulos.map(r => {
    let y = r.topoY + 0.28;
    const x0 = r.x - r.larguraM / 2, x1 = r.x + r.larguraM / 2;
    let mudou = true;
    while (mudou) {
      mudou = false;
      for (const c of colocados) {
        const sobrepoeX = x0 < c.x1 && x1 > c.x0;
        const sobrepoeY = y < c.y1 + MARGEM && y + r.alturaM + MARGEM > c.y0;
        if (sobrepoeX && sobrepoeY) {
          y = c.y1 + MARGEM;
          mudou = true;
        }
      }
    }
    colocados.push({ x0, x1, y0: y, y1: y + r.alturaM });
    return y;
  });
}
