import type { Part } from "./import";
type P = { w: number; h: number; name: string; x?: number; y?: number };
function pack(list: P[], W: number, H: number, K: number) {
  const S: { rows: { y: number; h: number; x: number }[]; it: P[] }[] = [];
  for (const p of [...list].sort((a, b) => b.h - a.h)) {
    let ok = false;
    for (const s of S) {
      let r = s.rows.find(r => p.h <= r.h && r.x + p.w <= W);
      if (!r) { const l = s.rows.at(-1); const y = l ? l.y + l.h + K : 0; if (y + p.h <= H) { r = { y, h: p.h, x: 0 }; s.rows.push(r); } }
      if (r) { s.it.push({ ...p, x: r.x, y: r.y }); r.x += p.w + K; ok = true; break; }
    }
    if (!ok) S.push({ rows: [{ y: 0, h: p.h, x: p.w + K }], it: [{ ...p, x: 0, y: 0 }] });
  }
  return S;
}
// Agrupa por material e espessura; cada grupo usa suas próprias chapas. Sem rotação por veio (ver README).
export function plan(parts: Part[], W = 2750, H = 1840, K = 4) {
  const g = new Map<string, P[]>(); const oversize: string[] = [];
  for (const p of parts) {
    const w = Math.max(p.length_mm, p.width_mm), h = Math.min(p.length_mm, p.width_mm);
    if (w > W || h > H) { oversize.push(p.name); continue; }
    const key = `${p.material ?? "?"} | ${p.thickness_mm ?? "?"}mm`; const a = g.get(key) ?? [];
    for (let i = 0; i < p.qty; i++) a.push({ w, h, name: p.name }); g.set(key, a);
  }
  const groups = [...g].map(([key, list]) => {
    const sheets = pack(list, W, H, K); const used = list.reduce((s, p) => s + p.w * p.h, 0);
    return { key, sheets: sheets.map(s => s.it), count: sheets.length, utilization: used / (sheets.length * W * H) };
  });
  const total = groups.reduce((s, x) => s + x.count, 0);
  const util = total ? groups.reduce((s, x) => s + x.utilization * x.count, 0) / total : 0;
  return { W, H, groups, total, utilization: util, oversize };
}
