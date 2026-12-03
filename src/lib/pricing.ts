export const STAGES: [string, string][] = [["lead", "Lead"], ["visita", "Visita técnica"], ["orcamento", "Orçamento"], ["aprovado", "Aprovado"], ["producao", "Produção"], ["instalacao", "Instalação"], ["posvenda", "Pós-venda"]];
export type Room = { n: string; ml: number; ac: string; fp: boolean; led: boolean; gav: number };
export type Table = { ac: Record<string, number>; fp: number; led: number; gav: number; mo: number };
export type Params = { mg: number; rt: number; im: number; vd: number; dias: number };
// Valores de exemplo: calibre com os custos reais da sua marcenaria.
export const DEFAULT_TABLE: Table = { ac: { "MDF BP branco ou cinza": 1250, "MDF AD amadeirado": 1780, "Laca ou PU premium": 2900 }, fp: 180, led: 95, gav: 210, mo: 420 };
export const DEFAULT_PARAMS: Params = { mg: 28, rt: 8, im: 6, vd: 3, dias: 45 };
export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const roomCost = (r: Room, t: Table) => r.ml * (t.ac[r.ac] ?? 0) + (r.fp ? r.ml * t.fp : 0) + (r.led ? r.ml * t.led : 0) + r.gav * t.gav + r.ml * t.mo;
export function calc(rooms: Room[], t: Table, p: Params) {
  const f = 1 - (p.mg + p.rt + p.im + p.vd) / 100; if (f <= 0.05) return null;
  const rows = rooms.map(r => ({ n: r.n, ml: r.ml, price: roomCost(r, t) / f }));
  const price = rows.reduce((s, r) => s + r.price, 0), ml = rooms.reduce((s, r) => s + r.ml, 0);
  const cost = rooms.reduce((s, r) => s + roomCost(r, t), 0);
  return { rows, price, cost, ml, imposto: price * p.im / 100, rt: price * p.rt / 100, vd: price * p.vd / 100, margem: price * p.mg / 100 };
}
