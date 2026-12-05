// Tradução da importação em informações úteis: necessidade de material e
// custo calculado com os preços REAIS cadastrados (preço por fornecedor e
// preço médio). Nada aqui inventa valor: material sem preço cadastrado
// aparece como "sem preço" e não entra no total.
import { plan } from "../cutting";
import type { Part } from "./index";

export type PriceInfo = { price: number; unit: string; supplierName: string | null };
export type MaterialInfo = {
  id: string; name: string; type: string; unit: string; thickness_mm?: number | null;
  prices: PriceInfo[];
};
export type CostGroup = {
  materialId: string | null; materialName: string; type: string;
  sheets: number; areaM2: number; edgeM: number; qty: number;
  unitPrice: number | null; unit: string | null; supplierName: string | null;
  cost: number; missingPrice: boolean;
};
export type CostSummary = {
  groups: CostGroup[]; materialCost: number; edgeM: number; edgeCost: number;
  hardwareCost: number; totalCost: number; sheets: number; utilization: number;
  oversize: string[]; unpriced: string[];
};

export const avgPrice = (ps: PriceInfo[], unit?: string) => {
  const l = ps.filter(p => !unit || p.unit === unit).map(p => p.price).filter(p => p > 0);
  return l.length ? l.reduce((s, p) => s + p, 0) / l.length : null;
};
export const bestPrice = (ps: PriceInfo[], unit?: string) => {
  const l = ps.filter(p => (!unit || p.unit === unit) && p.price > 0);
  return l.length ? l.reduce((a, b) => (b.price < a.price ? b : a), l[0]) : null;
};

const SHEET_W = 2750, SHEET_H = 1840;

// Fita de borda: perímetro das peças que têm fita. O arquivo raramente diz
// quantos lados têm fita, então estima-se o perímetro inteiro e a tela
// marca o valor como estimado.
export function edgeMeters(parts: Part[]): number {
  let m = 0;
  for (const p of parts) {
    if (!p.edges) continue;
    m += (2 * (p.length_mm + p.width_mm) / 1000) * p.qty;
  }
  return Math.round(m * 10) / 10;
}

export function computeCost(
  parts: Part[],
  materials: MaterialInfo[],
  o: { edgePricePerM?: number | null } = {},
): CostSummary {
  const byId = new Map(materials.map(m => [m.id, m]));
  const byName = new Map(materials.map(m => [m.name, m]));
  // Agrupa as peças por material conciliado (ou pelo nome importado, sem preço).
  const groups = new Map<string, { mat: MaterialInfo | null; name: string; parts: Part[] }>();
  for (const p of parts) {
    const mat = (p as any).material_id ? byId.get((p as any).material_id) ?? null : byName.get(p.material ?? "") ?? null;
    const key = mat ? mat.id : `nome:${p.material ?? "sem material"}`;
    const g = groups.get(key) ?? { mat, name: mat?.name ?? p.material ?? "Sem material", parts: [] };
    g.parts.push(p); groups.set(key, g);
  }
  const cp = plan(parts);
  const out: CostGroup[] = [];
  let materialCost = 0, hardwareCost = 0; const unpriced: string[] = [];
  for (const [key, g] of groups) {
    const areaM2 = g.parts.reduce((s, p) => s + (p.length_mm * p.width_mm * p.qty) / 1e6, 0);
    const edgeM = edgeMeters(g.parts);
    const isChapa = (g.mat?.type ?? "chapa") === "chapa";
    const isFerragem = g.mat?.type === "ferragem";
    const unit = isChapa ? "chapa" : isFerragem ? "un" : g.mat?.unit ?? "chapa";
    const avg = g.mat ? avgPrice(g.mat.prices, unit) : null;
    const best = g.mat ? bestPrice(g.mat.prices, unit) : null;
    const unitPrice = avg ?? null;
    // Chapas do grupo: o plano de corte é calculado só com as peças do
    // grupo, então o número de chapas pertence ao material certo mesmo
    // quando o nome importado difere do cadastrado.
    const sheets = isChapa ? plan(g.parts).total : 0;
    let cost = 0, missingPrice = false;
    if (!g.mat || unitPrice === null) { missingPrice = true; unpriced.push(g.name); }
    else if (isChapa) cost = unit === "chapa" ? sheets * unitPrice : areaM2 * unitPrice;
    else if (isFerragem) cost = g.parts.reduce((s, p) => s + p.qty, 0) * unitPrice;
    else cost = areaM2 * unitPrice;
    if (isFerragem) hardwareCost += cost; else materialCost += cost;
    out.push({
      materialId: g.mat?.id ?? null, materialName: g.name, type: g.mat?.type ?? "chapa",
      sheets, areaM2: Math.round(areaM2 * 100) / 100, edgeM,
      qty: g.parts.reduce((s, p) => s + p.qty, 0),
      unitPrice, unit, supplierName: best?.supplierName ?? null,
      cost: Math.round(cost * 100) / 100, missingPrice,
    });
  }
  const edgeM = edgeMeters(parts);
  const edgeCost = o.edgePricePerM ? Math.round(edgeM * o.edgePricePerM * 100) / 100 : 0;
  return {
    groups: out, materialCost: Math.round(materialCost * 100) / 100, edgeM, edgeCost,
    hardwareCost: Math.round(hardwareCost * 100) / 100,
    totalCost: Math.round((materialCost + hardwareCost + edgeCost) * 100) / 100,
    sheets: cp.total, utilization: cp.utilization, oversize: cp.oversize, unpriced,
  };
}

// Preço final da proposta a partir do custo direto, com os mesmos
// percentuais do orçamento por metro linear (margem, RT, impostos, vendedor).
export function priceFromCost(cost: number, p: { mg: number; rt: number; im: number; vd: number }) {
  const f = 1 - (p.mg + p.rt + p.im + p.vd) / 100;
  if (f <= 0.05) return null;
  const price = cost / f;
  return { price, imposto: price * p.im / 100, rt: price * p.rt / 100, vd: price * p.vd / 100, margem: price * p.mg / 100 };
}
