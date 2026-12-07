// Estoque de materiais (regras puras, sem React): movimentações, saldo,
// custo médio ponderado, valor em estoque e baixa para o projeto.
//
// Modelo (migration supabase/0019_estoque.sql, tabela stock_movements):
// cada movimentação é uma entrada, uma saída ou um ajuste de um material,
// com origem (nf, compra, projeto, ajuste ou inicial) e, quando for o
// caso, o projeto e o fornecedor. O estoque atual é a SOMA das
// movimentações — nunca um campo editado à mão — e o histórico fica
// registrado para sempre. Estoque inicial de um material sem
// movimentações é ZERO: nada é inventado, o dono registra a entrada
// inicial manualmente.
//
// Regras:
// - Entrada soma, saída subtrai; ajuste soma a quantidade com sinal
//   (positiva = acerto para cima, negativa = acerto para baixo).
// - Valor em estoque = quantidade × custo médio ponderado das entradas
//   com custo conhecido. Sem custo conhecido, o valor é null e a tela
//   mostra "—", nunca R$ 0 inventado.
// - A baixa para um projeto nunca deixa o estoque negativo em silêncio:
//   planejarBaixa separa o que pode ser baixado do que não tem estoque
//   suficiente (com o quanto falta) — o insuficiente NÃO é baixado e
//   aparece listado para o dono comprar.
// - Idempotência: a entrada de uma NF (source='nf' + source_id) e a
//   baixa de um projeto (source='projeto' + source_id = project_id) só
//   acontecem uma vez por material — confirmar a mesma NF 2× ou clicar
//   2× em "Dar baixa" não duplica nada (o banco também garante com o
//   índice único de 0019).
import { round2 } from "./gestao";

export type TipoMovimentacao = "entrada" | "saida" | "ajuste";
export type FonteMovimentacao = "nf" | "compra" | "projeto" | "ajuste" | "inicial";
export type Movimentacao = {
  id?: string;
  org_id?: string;
  material_id: string;
  supplier_id?: string | null;
  project_id?: string | null;
  type: TipoMovimentacao;
  quantity: number;
  unit_cost?: number | null;
  source: FonteMovimentacao;
  source_id?: string | null;
  notes?: string | null;
  created_at?: string;
};

/** Efeito de uma movimentação no saldo: entrada soma, saída subtrai,
 *  ajuste soma a quantidade com sinal. */
export function efeitoMovimentacao(m: Movimentacao): number {
  const q = Number(m.quantity) || 0;
  if (m.type === "entrada") return Math.abs(q);
  if (m.type === "saida") return -Math.abs(q);
  return q; // ajuste: a quantidade já vem com sinal
}

export type SaldoMaterial = {
  material_id: string;
  quantidade: number;
  entradas: number;
  saidas: number;
  ultima: Movimentacao | null;
};

/** Saldo de cada material a partir das movimentações. Material sem
 *  movimentação não aparece — quem chama trata a ausência como zero. */
export function saldoPorMaterial(movs: Movimentacao[]): Map<string, SaldoMaterial> {
  const out = new Map<string, SaldoMaterial>();
  for (const m of movs) {
    const s = out.get(m.material_id) ?? { material_id: m.material_id, quantidade: 0, entradas: 0, saidas: 0, ultima: null };
    const e = efeitoMovimentacao(m);
    s.quantidade = round2(s.quantidade + e);
    if (m.type === "entrada") s.entradas = round2(s.entradas + Math.abs(Number(m.quantity) || 0));
    if (m.type === "saida") s.saidas = round2(s.saidas + Math.abs(Number(m.quantity) || 0));
    if (!s.ultima || (m.created_at ?? "") >= (s.ultima.created_at ?? "")) s.ultima = m;
    out.set(m.material_id, s);
  }
  return out;
}

/** Saldo de um material (zero quando não há nenhuma movimentação — o
 *  estoque inicial é zero, nunca inventado). */
export function saldoMaterial(movs: Movimentacao[], material_id: string): SaldoMaterial {
  return saldoPorMaterial(movs).get(material_id)
    ?? { material_id, quantidade: 0, entradas: 0, saidas: 0, ultima: null };
}

/** Custo médio ponderado das entradas com custo conhecido de um material:
 *  soma(qtd × custo) / soma(qtd). Null quando nenhuma entrada tem custo
 *  — sem custo conhecido, o valor em estoque não existe (mostra "—"). */
export function custoMedioPonderado(movs: Movimentacao[], material_id: string): number | null {
  let somaQtd = 0, somaCusto = 0;
  for (const m of movs) {
    if (m.material_id !== material_id || m.type !== "entrada") continue;
    const q = Math.abs(Number(m.quantity) || 0);
    const c = Number(m.unit_cost);
    if (!(q > 0) || !(c > 0)) continue;
    somaQtd = round2(somaQtd + q);
    somaCusto = round2(somaCusto + q * c);
  }
  if (!(somaQtd > 0)) return null;
  return round2(somaCusto / somaQtd);
}

/** Valor em estoque de um material: quantidade × custo médio ponderado.
 *  Null quando não há custo conhecido (mostra "—"); zero quando a
 *  quantidade é zero ou negativa (nada em estoque, nada de valor). */
export function valorEmEstoque(quantidade: number, custoMedio: number | null): number | null {
  if (custoMedio === null) return null;
  if (!(quantidade > 0)) return 0;
  return round2(quantidade * custoMedio);
}

/** Valor total em estoque de uma lista de materiais: soma dos valores
 *  por material, cada um arredondado (round2) ANTES de somar — a mesma
 *  regra do Financeiro (PR #41), para o total fechar com as linhas. */
export function valorTotalEstoque(itens: { quantidade: number; custoMedio: number | null }[]): { total: number; semCusto: number } {
  let total = 0, semCusto = 0;
  for (const it of itens) {
    const v = valorEmEstoque(it.quantidade, it.custoMedio);
    if (v === null) { if (it.quantidade > 0) semCusto++; continue; }
    total = round2(total + v);
  }
  return { total, semCusto };
}

// ---- Baixa para o projeto ----

/** Grupo de material do plano de corte / custo da importação, como vem
 *  de imports.data.cost.groups (materialId, type, sheets, qty, edgeM). */
export type GrupoPlano = {
  materialId: string | null;
  materialName: string;
  type: string;
  sheets: number;
  qty: number;
  edgeM: number;
  unit?: string | null;
};
export type ItemBaixa = {
  material_id: string;
  materialName: string;
  quantidade: number;
  unit: string;
};

/** Unidade padrão da baixa por tipo de material. */
export function unidadeBaixa(type: string, unit?: string | null): string {
  if (unit) return unit;
  if (type === "chapa") return "chapa";
  if (type === "fita") return "m";
  return "un";
}

/** Quantidade a baixar de um grupo do plano: chapa → nº de chapas;
 *  ferragem/outros → nº de peças; fita → metros de fita de borda.
 *  Grupo sem material conciliado ou com quantidade zero não entra —
 *  nunca se baixa o que não se sabe o que é. */
export function itensBaixaDoPlano(groups: GrupoPlano[]): ItemBaixa[] {
  const out: ItemBaixa[] = [];
  for (const g of groups) {
    if (!g.materialId) continue;
    const qtd = g.type === "chapa" ? Number(g.sheets) || 0
      : g.type === "fita" ? Number(g.edgeM) || 0
      : Number(g.qty) || 0;
    const quantidade = g.type === "fita" ? Math.round(qtd * 10) / 10 : Math.round(qtd);
    if (!(quantidade > 0)) continue;
    out.push({ material_id: g.materialId, materialName: g.materialName, quantidade, unit: unidadeBaixa(g.type, g.unit) });
  }
  return out;
}

export type ItemInsuficiente = { item: ItemBaixa; emEstoque: number; falta: number };
export type PlanoBaixa = { baixaveis: ItemBaixa[]; insuficientes: ItemInsuficiente[] };

/** Separa o que pode ser baixado do que não tem estoque suficiente.
 *  O insuficiente NÃO é baixado (o estoque nunca fica negativo em
 *  silêncio) e volta com o quanto falta, para o dono comprar. */
export function planejarBaixa(itens: ItemBaixa[], saldos: Map<string, SaldoMaterial>): PlanoBaixa {
  const baixaveis: ItemBaixa[] = []; const insuficientes: ItemInsuficiente[] = [];
  for (const it of itens) {
    const emEstoque = saldos.get(it.material_id)?.quantidade ?? 0;
    if (emEstoque >= it.quantidade) baixaveis.push(it);
    else insuficientes.push({ item: it, emEstoque, falta: round2(it.quantidade - emEstoque) });
  }
  return { baixaveis, insuficientes };
}

/** Este projeto já baixou este material? (saída com source='projeto' e
 *  source_id = project_id.) Se sim, não baixa de novo. */
export function jaBaixado(movs: Movimentacao[], project_id: string, material_id: string): boolean {
  return movs.some(m => m.material_id === material_id && m.type === "saida"
    && m.source === "projeto" && m.source_id === project_id);
}

// ---- Idempotência da entrada da NF ----

/** Chave estável de uma entrada de NF: data de emissão + nº da NF +
 *  material + valor total. A mesma NF confirmada 2× gera a mesma chave
 *  e não entra 2× no estoque. */
export function chaveEntradaNf(o: { dataEmissao?: string | null; numero?: string | null; material_id: string; valorTotal?: number | null }): string {
  return `nf:${o.dataEmissao ?? ""}:${o.numero ?? ""}:${o.material_id}:${o.valorTotal ?? ""}`;
}

/** Já existe uma entrada desta NF para este material? */
export function jaExisteEntradaNf(movs: Movimentacao[], chave: string, material_id: string): boolean {
  return movs.some(m => m.material_id === material_id && m.type === "entrada"
    && m.source === "nf" && m.source_id === chave);
}

/** Normaliza a unidade que vem na NF para a unidade do material:
 *  CH → chapa, M → m, UN → un, M2 → m2. */
export function normalizarUnidadeNf(unidade: string | null | undefined): string {
  const u = (unidade ?? "").trim().toLowerCase();
  if (u === "ch" || u === "chapa" || u === "chapas") return "chapa";
  if (u === "m" || u === "metro" || u === "metros") return "m";
  if (u === "un" || u === "und" || u === "unidade" || u === "unidades") return "un";
  if (u === "m2" || u === "m²") return "m2";
  return u || "un";
}

// ---- Rótulos para a tela ----

export const ROTULO_TIPO: Record<TipoMovimentacao, string> = { entrada: "Entrada", saida: "Saída", ajuste: "Ajuste" };
export const ROTULO_FONTE: Record<FonteMovimentacao, string> = {
  nf: "NF", compra: "Compra", projeto: "Projeto", ajuste: "Ajuste manual", inicial: "Estoque inicial",
};
export function rotuloMovimentacao(m: Movimentacao): string {
  return `${ROTULO_TIPO[m.type]} · ${ROTULO_FONTE[m.source]}`;
}
