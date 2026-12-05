// Papéis de acesso da empresa.
//
// Canônicos — os únicos valores que o resto do app reconhece e os que
// existem em memberships.role / invite_tokens.role no banco:
// "dono", "vendedor", "projetista", "producao", "montador".
//
// "owner" e "comercial" são aliases antigos: a página de Equipe da Fase UX
// comparava o papel com "owner" (o botão de convite nunca aparecia, porque
// no banco o dono é "dono") e usava "comercial" como papel padrão do convite
// (nenhum outro código o reconhece — a Gestão barrava quem entrava com ele).
// Convites e memberships antigos com esses valores continuam válidos porque
// a leitura normaliza os dois; nenhum código novo deve criá-los.
export const ROLES = {
  dono: "Dono",
  vendedor: "Vendedor",
  projetista: "Projetista",
  producao: "Produção",
  montador: "Montador",
} as const;

export type Role = keyof typeof ROLES;

const ALIASES: Record<string, Role> = { owner: "dono", comercial: "vendedor" };

// Converte um papel lido do banco (canônico ou alias antigo) para o canônico.
export const normalizeRole = (r?: string | null): string => (r ? (ALIASES[r] ?? r) : "");

export const isOwner = (r?: string | null): boolean => normalizeRole(r) === "dono";

export const roleLabel = (r?: string | null): string => {
  const n = normalizeRole(r);
  return (ROLES as Record<string, string>)[n] || n || "—";
};
