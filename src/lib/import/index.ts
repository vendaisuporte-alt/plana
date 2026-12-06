// Importador de lista de peças (CSV) para Promob, Mobuss, SketchUp (OpenCutList, CutList etc.).
// Os três entram pelo mesmo caminho: cabeçalhos são normalizados e casados por apelidos.
// Se um export vier com nomes diferentes, passe `mapping` (campo -> nome da coluna) ou adicione apelidos em ALIASES.
export type Source = "promob" | "mobuss" | "sketchup" | "generic";
export type Unit = "mm" | "cm" | "m" | "in";
export type Part = { name: string; module?: string; material?: string; thickness_mm?: number; length_mm: number; width_mm: number; qty: number; edges?: string; raw: Record<string, string> };
// Itens de ferragem do arquivo (puxador, dobradiça, corrediça…): não são
// painéis — não entram na lista de peças nem no plano de corte. O 3D usa
// os puxadores (quantidade e presença) e a legenda mostra o resto.
export type HardwareItem = { name: string; qty: number };
export const ehFerragem = (nome: string) => /puxador|dobradic|corredic|minifix|cavilha|parafuso|suporte|fecho|trilho|amortecedor/i.test(nome ?? "");
export const ALIASES: Record<string, string[]> = {
  name: ["descricao", "peca", "nome", "part", "partname", "name", "item", "description"],
  module: ["modulo", "ambiente", "grupo", "group", "room", "tag", "caixa", "conjunto", "assembly", "component"],
  material: ["material", "chapa", "acabamento", "cor", "mdf", "finish"],
  length_mm: ["comprimento", "comp", "length", "altura"],
  width_mm: ["largura", "larg", "width"],
  thickness_mm: ["espessura", "esp", "thickness", "thk"],
  qty: ["quantidade", "qtd", "qtde", "qte", "qty", "quantity", "count"],
  edges: ["fita", "fitas", "fitaborda", "fitadeborda", "bordas", "borda", "edging", "edgebanding", "edge"],
};
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const FACTOR: Record<Unit, number> = { mm: 1, cm: 10, m: 1000, in: 25.4 };

export function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, "");
  const first = text.split(/\r?\n/, 1)[0];
  const d = [";", "\t", ","].map(c => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === d) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
export const num = (s?: string) => {
  if (!s) return NaN; let t = s.replace(/[^\d.,-]/g, "");
  t = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t; return parseFloat(t);
};

export function importParts(text: string, o: { unit?: Unit; mapping?: Record<string, string> } = {}) {
  const [head, ...body] = parseCsv(text); const warnings: string[] = [];
  if (!head) return { parts: [] as Part[], warnings: ["Arquivo vazio"], mapping: {} as Record<string, string>, hardware: [] as HardwareItem[] };
  const idx: Record<string, number> = {};
  for (const f of Object.keys(ALIASES)) {
    const want = o.mapping?.[f] ? [norm(o.mapping[f])] : ALIASES[f];
    for (const a of want) { const i = head.findIndex(h => norm(h) === a); if (i >= 0) { idx[f] = i; break; } }
  }
  for (const f of ["name", "length_mm", "width_mm", "qty"]) if (idx[f] === undefined) warnings.push(`Coluna não reconhecida: ${f}. Envie "mapping" ou ajuste ALIASES.`);
  const k = FACTOR[o.unit ?? "mm"]; const parts: Part[] = []; const hardware: HardwareItem[] = [];
  body.forEach((r, n) => {
    const g = (f: string) => (idx[f] === undefined ? undefined : r[idx[f]]?.trim());
    const q = idx.qty === undefined ? 1 : Math.round(num(g("qty")));
    const nomeCsv = g("name") || `Peça ${n + 1}`;
    // Ferragem (puxador, dobradiça, corrediça…): não é painel — vai para
    // a lista de ferragens do arquivo, sem aviso de medida faltando.
    if (ehFerragem(nomeCsv)) { hardware.push({ name: nomeCsv, qty: q > 0 ? q : 1 }); return; }
    const L = num(g("length_mm")) * k, W = num(g("width_mm")) * k, T = num(g("thickness_mm")) * k;
    if (!(L > 0 && W > 0 && q > 0)) { warnings.push(`Linha ${n + 2} ignorada (medidas ou quantidade inválidas)`); return; }
    parts.push({ name: nomeCsv, module: g("module"), material: g("material"), thickness_mm: isNaN(T) ? undefined : T,
      length_mm: Math.round(L), width_mm: Math.round(W), qty: q, edges: g("edges"), raw: Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])) });
  });
  return { parts, warnings, mapping: Object.fromEntries(Object.entries(idx).map(([f, i]) => [f, head[i]])), hardware };
}
