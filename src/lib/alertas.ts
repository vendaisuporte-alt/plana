// Alertas inteligentes do Projetista — regras PURAS, sem acesso a banco.
//
// Cada alerta diz o que está errado, QUANTO falta/sobra em números e onde
// (peça/ambiente). Nada aqui inventa valor: quando a medida necessária não
// existe (ex.: largura da parede), o alerta é do tipo "medida faltando".
//
// Os 5 tipos, decididos pelo Patrick (dez/2026, reforçados pela ANA):
// 1. modulo-parede — o módulo não cabe na parede do ambiente.
// 2. peca-maior — a peça é maior que a medida (chapa, ou vão informado).
// 3. ferragem — ferragem incompatível com a peça/material.
// 4. custo-acima — o custo calculado passou do valor orçado/aprovado.
// 5. medida-faltando — peça ou ambiente sem medida informada, ou medição
//    da visita não validada.
//
// De onde vem cada medida (tudo já existe no projeto):
// - Peças: tabela `parts` (nome, módulo, material, espessura, comprimento,
//   largura, qtd, ambiente). Peças sem medida chegam zeradas.
// - Chapa: 2750 × 1840 mm — o mesmo tamanho do plano de corte
//   (src/lib/cutting.ts). Peça maior que isso não entra na chapa.
// - Parede: largura por ambiente, informada pelo usuário na tela do
//   Projetista e guardada em `designs.data.paredes` (JSON, sem migration).
//   Sem ela, o alerta de módulo vira "medida faltando".
// - Largura do módulo: UMA só regra, em src/lib/largura.ts, usada
//   pelos alertas, pela elevação 2D, pelos blocos 3D e pelo 3D: o
//   comprimento das peças horizontais (tampo, base, prateleira,
//   travessa) é a largura livre entre as laterais, e a externa soma
//   2× a espessura da lateral. É o que o módulo ocupa na parede —
//   antes, a moda de TODAS as dimensões errava (o Aéreo saía com
//   0,35 m, a profundidade, em vez de 0,90 m) e o alerta de parede
//   ficava enganoso. É uma estimativa documentada: em módulos de uma
//   peça só, ou com peças de nomes genéricos vindos de outro programa,
//   ela pode errar — nesse caso o alerta de parede pode não disparar
//   (nunca inventa um módulo maior do que as peças mostram, e o
//   empate prefere o menor valor).
// - Ferragem: as mesmas regras do 3D (public/projetista.html, gen/calc):
//   porta estreita demais para dobradiça (< 250 mm) ou larga demais
//   (> 600 mm, pode empenar), gaveta rasa para corrediça (< 450 mm de
//   profundidade) e aéreo fundo demais (> 400 mm). A espessura é conferida
//   contra o material cadastrado (quando o nome casa com o cadastro).
// - Custo: preço final calculado vs. valor orçado/aprovado do projeto.

export type AlertaTipo = "modulo-parede" | "peca-maior" | "ferragem" | "custo-acima" | "medida-faltando";
export type Alerta = {
  tipo: AlertaTipo;
  sev: "erro" | "aviso";
  titulo: string;
  detalhe: string;
  onde: string;
};

export type AlertaPart = {
  name: string;
  module?: string | null;
  material?: string | null;
  thickness_mm?: number | null;
  length_mm?: number | null;
  width_mm?: number | null;
  qty?: number | null;
  ambiente?: string | null;
  /** Campos brutos do arquivo (ex.: ALTURA_CORTE/LARGURA_CORTE do XML
   * Promob) — sem eles a largura do módulo usa a maior dimensão da
   * peça horizontal, que no Promob é a profundidade, não a largura. */
  raw?: Record<string, string> | null;
};

export type AlertaInput = {
  parts: AlertaPart[];
  /** Largura da parede por ambiente, em mm (informada pelo usuário). */
  paredesMm?: Record<string, number>;
  /** Preço final calculado do projeto (R$), quando houver. */
  precoFinal?: number | null;
  /** Valor orçado/aprovado do projeto (R$) — o teto da comparação. */
  orcamento?: number | null;
  /** Medição da visita técnica, quando carregada. */
  medicao?: { validated: boolean; temMedidas: boolean } | null;
  /** Materiais cadastrados (nome + espessura), para conferir espessura. */
  materiais?: { name: string; thickness_mm?: number | null }[];
};

export const CHAPA_W = 2750;
export const CHAPA_H = 1840;
export const PORTA_MIN_MM = 250;
export const PORTA_MAX_MM = 600;
export const GAVETA_MIN_MM = 450;
export const AEREO_MAX_MM = 400;

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const isLateral = (name: string) => /^lateral\b/.test(norm(name).trim());
const isPorta = (name: string) => /\bporta\b/.test(norm(name)) && !/frente/.test(norm(name));
const isGavetaFundo = (name: string) => /gaveta/.test(norm(name)) && !/frente/.test(norm(name));
const isAereo = (module: string) => /aereo/.test(norm(module));

const fmtM = (mm: number) => `${(mm / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
const fmtMm = (mm: number) => `${Math.round(mm)} mm`;
const brl2 = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dim = (p: AlertaPart) => ({ maior: Math.max(p.length_mm ?? 0, p.width_mm ?? 0), menor: Math.min(p.length_mm ?? 0, p.width_mm ?? 0) });
const temMedida = (p: AlertaPart) => (p.length_mm ?? 0) > 0 && (p.width_mm ?? 0) > 0 && (p.qty ?? 0) > 0;
const rotuloModulo = (m: string | null | undefined) => m?.trim() ? m.trim() : "Sem módulo";
const rotuloAmb = (a: string | null | undefined) => a?.trim() ? a.trim() : "Cozinha";

import { larguraExternaModulo } from "./largura";

// Largura EXTERNA estimada do módulo (mm) — a regra única de
// src/lib/largura.ts (comprimento das peças horizontais + 2× a
// espessura da lateral). Exportada para a visualização do Projetista
// (elevação 2D / blocos 3D) e para o 3D usarem a mesma estimativa dos
// alertas: uma só largura em todas as telas. Antes, aqui era a moda
// de todas as dimensões — o Aéreo saía com 0,35 m (a profundidade)
// em vez de 0,90 m, e o total da parede ficava subestimado.
export function larguraModulo(lista: AlertaPart[]): number {
  return larguraExternaModulo(lista);
}

export function conferirAlertas(input: AlertaInput): Alerta[] {
  const out: Alerta[] = [];
  const parts = input.parts ?? [];
  const comMedida = parts.filter(temMedida);
  const paredes = input.paredesMm ?? {};

  // 1 · Peça sem medida (não dá para cortar nem calcular — erro).
  for (const p of parts) {
    if (temMedida(p)) continue;
    out.push({
      tipo: "medida-faltando", sev: "erro",
      titulo: `Peça "${p.name}" sem medida`,
      detalhe: "Comprimento, largura ou quantidade zerada/faltando — confira a peça no arquivo importado ou no desenho antes de cortar.",
      onde: `${rotuloModulo(p.module)} · ${rotuloAmb(p.ambiente)}`,
    });
  }

  // 2 · Peça maior que a chapa (não entra no corte — erro, com quanto excede).
  for (const p of comMedida) {
    const { maior, menor } = dim(p);
    if (maior > CHAPA_W) {
      out.push({
        tipo: "peca-maior", sev: "erro",
        titulo: `Peça "${p.name}" maior que a chapa`,
        detalhe: `A peça tem ${fmtM(maior)} × ${fmtM(menor)} e a chapa tem ${fmtM(CHAPA_W)} × ${fmtM(CHAPA_H)} — excede ${fmtM(maior - CHAPA_W)} no comprimento.`,
        onde: `${rotuloModulo(p.module)} · ${rotuloAmb(p.ambiente)}`,
      });
    } else if (menor > CHAPA_H) {
      out.push({
        tipo: "peca-maior", sev: "erro",
        titulo: `Peça "${p.name}" maior que a chapa`,
        detalhe: `A peça tem ${fmtM(maior)} × ${fmtM(menor)} e a chapa tem ${fmtM(CHAPA_W)} × ${fmtM(CHAPA_H)} — excede ${fmtM(menor - CHAPA_H)} na largura.`,
        onde: `${rotuloModulo(p.module)} · ${rotuloAmb(p.ambiente)}`,
      });
    }
  }

  // 3 · Módulo na parede: por ambiente, com a largura informada.
  const porAmb = new Map<string, AlertaPart[]>();
  for (const p of comMedida) {
    const a = rotuloAmb(p.ambiente);
    const l = porAmb.get(a) ?? [];
    l.push(p); porAmb.set(a, l);
  }
  for (const [amb, lista] of porAmb) {
    const parede = paredes[amb];
    if (!(parede > 0)) {
      out.push({
        tipo: "medida-faltando", sev: "aviso",
        titulo: `Falta a largura da parede — ${amb}`,
        detalhe: `Informe a largura da parede da ${amb} para o sistema conferir se os módulos cabem nela. Sem essa medida, o alerta de módulo não pode ser verificado.`,
        onde: amb,
      });
      continue;
    }
    // Largura de cada módulo pela regra única (src/lib/largura.ts).
    const porMod = new Map<string, number>();
    const modsDoAmb = new Map<string, AlertaPart[]>();
    for (const p of lista) {
      const m = rotuloModulo(p.module);
      const l = modsDoAmb.get(m) ?? [];
      l.push(p); modsDoAmb.set(m, l);
    }
    for (const [mod, partes] of modsDoAmb) {
      const larg = larguraModulo(partes);
      if (larg > 0) porMod.set(mod, larg);
    }
    for (const [mod, larg] of porMod) {
      if (larg > parede) {
        out.push({
          tipo: "modulo-parede", sev: "erro",
          titulo: `Módulo "${mod}" não cabe na parede da ${amb}`,
          detalhe: `O módulo tem ${fmtM(larg)} e a parede tem ${fmtM(parede)} — faltam ${fmtM(larg - parede)}.`,
          onde: `${mod} · ${amb}`,
        });
      }
    }
    const soma = [...porMod.values()].reduce((s, v) => s + v, 0);
    if (porMod.size > 1 && soma > parede) {
      out.push({
        tipo: "modulo-parede", sev: "erro",
        titulo: `Módulos da ${amb} não cabem na parede`,
        detalhe: `Os módulos somam ${fmtM(soma)} e a parede tem ${fmtM(parede)} — faltam ${fmtM(soma - parede)}.`,
        onde: amb,
      });
    }
  }

  // 4 · Ferragem: portas, gavetas, aéreo e espessura do material.
  for (const p of comMedida) {
    const { menor, maior } = dim(p);
    if (isPorta(p.name)) {
      if (menor < PORTA_MIN_MM) {
        out.push({
          tipo: "ferragem", sev: "aviso",
          titulo: `Porta estreita demais para dobradiça — "${p.name}"`,
          detalhe: `A porta tem ${fmtMm(menor)} — o mínimo para dobradiça é ${fmtMm(PORTA_MIN_MM)}, faltam ${fmtMm(PORTA_MIN_MM - menor)}.`,
          onde: `${rotuloModulo(p.module)} · ${rotuloAmb(p.ambiente)}`,
        });
      } else if (menor > PORTA_MAX_MM) {
        out.push({
          tipo: "ferragem", sev: "aviso",
          titulo: `Porta larga demais, pode empenar — "${p.name}"`,
          detalhe: `A porta tem ${fmtMm(menor)} — acima de ${fmtMm(PORTA_MAX_MM)} a porta pode empenar; use mais portas ou dobradiças reforçadas.`,
          onde: `${rotuloModulo(p.module)} · ${rotuloAmb(p.ambiente)}`,
        });
      }
    }
    if (isGavetaFundo(p.name) && maior < GAVETA_MIN_MM) {
      out.push({
        tipo: "ferragem", sev: "aviso",
        titulo: `Gaveta rasa demais para corrediça — "${p.name}"`,
        detalhe: `A gaveta tem ${fmtMm(maior)} de profundidade — o mínimo para corrediça é ${fmtMm(GAVETA_MIN_MM)}, faltam ${fmtMm(GAVETA_MIN_MM - maior)}.`,
        onde: `${rotuloModulo(p.module)} · ${rotuloAmb(p.ambiente)}`,
      });
    }
  }
  // Aéreo fundo demais: profundidade = face curta das laterais do módulo.
  const modulos = new Map<string, AlertaPart[]>();
  for (const p of comMedida) {
    const m = rotuloModulo(p.module);
    const l = modulos.get(m) ?? [];
    l.push(p); modulos.set(m, l);
  }
  for (const [mod, lista] of modulos) {
    if (!isAereo(mod)) continue;
    const laterais = lista.filter(p => isLateral(p.name));
    if (!laterais.length) continue;
    const prof = Math.max(...laterais.map(p => dim(p).menor));
    if (prof > AEREO_MAX_MM) {
      out.push({
        tipo: "ferragem", sev: "aviso",
        titulo: `Aéreo fundo demais — "${mod}"`,
        detalhe: `O módulo tem ${fmtMm(prof)} de profundidade — acima de ${fmtMm(AEREO_MAX_MM)} o aéreo dificulta o uso.`,
        onde: `${mod} · ${rotuloAmb(lista[0].ambiente)}`,
      });
    }
  }
  // Espessura da peça diferente do material cadastrado.
  if (input.materiais?.length) {
    const porNome = new Map(input.materiais.map(m => [norm(m.name), m]));
    for (const p of comMedida) {
      if (!p.material || !p.thickness_mm) continue;
      const mat = porNome.get(norm(p.material));
      if (!mat?.thickness_mm || mat.thickness_mm === p.thickness_mm) continue;
      out.push({
        tipo: "ferragem", sev: "aviso",
        titulo: `Espessura incompatível — "${p.name}"`,
        detalhe: `A peça tem ${fmtMm(p.thickness_mm)} e o material cadastrado "${mat.name}" tem ${fmtMm(mat.thickness_mm)} — confira antes de cortar.`,
        onde: `${rotuloModulo(p.module)} · ${rotuloAmb(p.ambiente)}`,
      });
    }
  }

  // 5 · Custo acima do orçamento (preço final vs. valor orçado/aprovado).
  const preco = input.precoFinal ?? null;
  const teto = input.orcamento ?? null;
  if (preco != null && teto != null && preco > teto) {
    out.push({
      tipo: "custo-acima", sev: "erro",
      titulo: "Custo acima do orçamento",
      detalhe: `O preço final é ${brl2(preco)} e o orçamento é ${brl2(teto)} — está ${brl2(preco - teto)} acima.`,
      onde: "Projeto",
    });
  }

  // 6 · Medição da visita não validada (o alerta de parede depende dela).
  if (input.medicao && (!input.medicao.validated || !input.medicao.temMedidas)) {
    out.push({
      tipo: "medida-faltando", sev: "aviso",
      titulo: "Medição da visita não validada",
      detalhe: "Valide a medição na visita técnica (checklist, medidas e foto) antes de fechar o orçamento — sem ela, as medidas da parede não estão confirmadas.",
      onde: "Visita técnica",
    });
  }

  // Erros primeiro; dentro de cada grupo, mantém a ordem das regras.
  return out.sort((a, b) => (a.sev === b.sev ? 0 : a.sev === "erro" ? -1 : 1));
}
