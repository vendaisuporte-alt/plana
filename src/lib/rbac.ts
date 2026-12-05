// Papéis de acesso da empresa.
//
// As chaves são os valores guardados em memberships.role e em
// invite_tokens.role. "dono" é o valor histórico no banco; "owner" é o alias
// usado pela página de Equipe da Fase UX; "comercial" é o papel padrão do
// convite na mesma página (vendas). Os valores são os rótulos exibidos na
// interface.
export const ROLES = {
  dono: "Dono",
  owner: "Dono",
  vendedor: "Vendedor",
  comercial: "Comercial",
  projetista: "Projetista",
  producao: "Produção",
  montador: "Montador",
} as const;
