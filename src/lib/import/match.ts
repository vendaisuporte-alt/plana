// Conciliação inteligente: casa cada material importado com um material
// cadastrado. O caminho principal é determinístico (nome normalizado, depois
// similaridade de tokens + espessura) e NÃO depende de IA: a IA (Groq) só
// sugere quando o determinístico não tem certeza. O mapeamento confirmado
// fica guardado em material_mappings e vale para as próximas importações.
export type MaterialRow = { id: string; name: string; type: string; thickness_mm?: number | null };
export type Suggestion = { materialId: string | null; score: number; auto: boolean; reason: string };

export const normName = (s: string) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b(mdf|chapa|melamina|bp|mdp|compensado)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ").trim();

// Rótulo COMPLETO do material do cadastro, como aparece no select da
// conciliação e logo abaixo dele: nome + espessura ("MDF BP BRANCO TX
// 15MM 2750X1850 · 15mm"). O select corta o texto em janela estreita
// (o sufixo "· 15mm" ficava escondido atrás da seta no teste de 6 dez
// 2026) — por isso o mesmo rótulo é mostrado por extenso, com quebra de
// linha, abaixo do campo: o nome completo fica visível mesmo que o
// select corte.
export function rotuloMaterial(m: { name: string; thickness_mm?: number | null }): string {
  const nome = (m.name ?? "").trim();
  return m.thickness_mm ? `${nome} · ${m.thickness_mm}mm` : nome;
}

const tokens = (s: string) => new Set(normName(s).split(" ").filter(Boolean));
function jaccard(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let inter = 0; for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

export function scoreMatch(imported: string, thicknessMm: number | undefined, m: MaterialRow): number {
  const a = tokens(imported), b = tokens(m.name);
  let s = jaccard(a, b);
  // Um nome contido no outro vale mais que tokens soltos ("Branco TX" em "MDF BP Branco TX 15mm").
  const na = normName(imported), nb = normName(m.name);
  if (na && nb && (nb.includes(na) || na.includes(nb))) s = Math.max(s, 0.8);
  // Espessura igual é evidência forte e desempata materiais de mesmo nome.
  if (thicknessMm && m.thickness_mm && Math.abs(thicknessMm - Number(m.thickness_mm)) < 1) s += 0.15;
  if (thicknessMm && m.thickness_mm && Math.abs(thicknessMm - Number(m.thickness_mm)) >= 3) s -= 0.2;
  return Math.min(1, Math.max(0, s));
}

// Mapeamentos já guardados vencem: nome normalizado igual ao importado.
export function suggestMatches(
  imported: { name: string; thicknessMm?: number }[],
  materials: MaterialRow[],
  saved: Record<string, string>,
): Record<string, Suggestion> {
  const out: Record<string, Suggestion> = {};
  for (const im of imported) {
    const key = normName(im.name);
    const savedId = saved[key];
    if (savedId && materials.some(m => m.id === savedId)) {
      out[im.name] = { materialId: savedId, score: 1, auto: true, reason: "mapeamento guardado de uma importação anterior" };
      continue;
    }
    let best: MaterialRow | null = null, bestScore = 0;
    for (const m of materials) {
      const s = scoreMatch(im.name, im.thicknessMm, m);
      if (s > bestScore) { bestScore = s; best = m; }
    }
    if (best && bestScore >= 0.85) out[im.name] = { materialId: best.id, score: bestScore, auto: true, reason: "nome e espessura conferem" };
    else if (best && bestScore >= 0.5) out[im.name] = { materialId: best.id, score: bestScore, auto: false, reason: "parecido — confirme antes de usar" };
    else out[im.name] = { materialId: null, score: bestScore, auto: false, reason: "sem material parecido cadastrado" };
  }
  return out;
}
