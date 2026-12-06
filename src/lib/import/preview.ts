// Prévia da importação guardada no navegador — regras PURAS de
// serialização/validação (o acesso ao sessionStorage fica no componente).
//
// A prévia ("O que o sistema entendeu") vivia só no estado do React: ao
// recarregar a página, trocar de aba ou o navegador descartar a sessão,
// ela sumia e o usuário tinha de reenviar e reler o arquivo. Agora a
// prévia é guardada na sessão (sessionStorage, por projeto) e restaurada
// ao abrir a aba de importação. O arquivo em si não fica guardado —
// confirmar exige reenviar o arquivo; a prévia restaurada serve para
// rever o que foi lido, sem refazer a leitura.

export type PreviaGuardada = {
  fileName: string;
  prev: unknown;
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
export function serializarPrevia(fileName: string, prev: unknown): string | null {
  if (!fileName.trim() || !previaValida(prev)) return null;
  const raw = JSON.stringify({ fileName, prev, savedAt: Date.now() } satisfies PreviaGuardada);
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
    if (typeof d.savedAt !== "number" || d.savedAt <= 0) return null;
    void projectId;
    return d;
  } catch {
    return null;
  }
}
