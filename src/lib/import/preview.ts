// Prévia da importação guardada no navegador — regras PURAS de
// serialização/validação (o acesso ao sessionStorage fica no componente).
//
// A prévia ("O que o sistema entendeu") vivia só no estado do React: ao
// recarregar a página, trocar de aba ou o navegador descartar a sessão,
// ela sumia e o usuário tinha de reenviar e reler o arquivo. Agora a
// prévia é guardada na sessão (sessionStorage, por projeto) e restaurada
// ao abrir a aba de importação — junto com o MAPEAMENTO dos materiais e
// com o caminho do arquivo temporário (ver /api/import, dry): a
// restauração volta com os preços certos e a confirmação não precisa do
// arquivo de novo. Antes, a restauração perdia o mapeamento (os materiais
// cadastrados chegavam depois da prévia) e mostrava "Custo estimado: R$ 0"
// com os seletores em "Escolher…" — o usuário tinha de reenviar e reler
// o arquivo para confirmar com o custo correto (teste em produção de
// 6 dez 2026).

export type PreviaGuardada = {
  fileName: string;
  prev: unknown;
  /** Mapeamento material do arquivo → material cadastrado ("novo" incluído). */
  map?: Record<string, string>;
  savedAt: number;
};

const MAX_BYTES = 1_000_000; // prévias maiores que ~1 MB não são guardadas

export function chavePrevia(projectId: string): string {
  return `plana:import-prev:${projectId}`;
}

/** Valida a forma mínima da prévia (peças + materiais em lista). */
export function previaValida(prev: unknown): prev is { parts: unknown[]; materials: unknown[] } {
  if (!prev || typeof prev !== "object") return false;
  const p = prev as Record<string, unknown>;
  return Array.isArray(p.parts) && Array.isArray(p.materials);
}

/** Serializa a prévia para guardar (null = não guardar). */
export function serializarPrevia(fileName: string, prev: unknown, map?: Record<string, string>): string | null {
  if (!fileName.trim() || !previaValida(prev)) return null;
  const raw = JSON.stringify({ fileName, prev, map: map && Object.keys(map).length ? map : undefined, savedAt: Date.now() } satisfies PreviaGuardada);
  if (raw.length > MAX_BYTES) return null;
  return raw;
}

/** Lê uma prévia guardada (null = ausente, inválida ou antiga demais). */
export function parsePrevia(raw: string | null, projectId?: string): PreviaGuardada | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as PreviaGuardada;
    if (typeof d?.fileName !== "string" || !d.fileName.trim()) return null;
    if (!previaValida(d.prev)) return null;
    if (d.map !== undefined && (typeof d.map !== "object" || d.map === null || Array.isArray(d.map))) return null;
    if (typeof d.savedAt !== "number" || d.savedAt <= 0) return null;
    void projectId;
    return d;
  } catch {
    return null;
  }
}
