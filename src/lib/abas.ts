// Aba ativa da página do projeto — regras PURAS (o acesso ao
// sessionStorage fica no componente).
//
// A aba ativa ("Importar projeto", "Contrato e pagamentos"…) voltava
// para a da etapa ao recarregar a página (teste em produção de 6 dez
// 2026): quem estava no meio de uma importação tinha de clicar na aba
// de novo. Agora a aba fica guardada na sessão, por projeto, e volta
// nela ao recarregar — a aba da etapa só vale na primeira abertura.

export const ABAS_PROJETO = ["visao", "orcamento", "visita", "contrato", "producao", "financeiro", "importar", "arquivos"];

const TAB_POR_ETAPA: Record<string, string> = {
  lead: "visao", visita: "visita", orcamento: "orcamento", aprovado: "contrato",
  producao: "producao", instalacao: "producao", posvenda: "financeiro",
};

export function chaveAbaProjeto(projectId: string): string {
  return `plana:aba-projeto:${projectId}`;
}

/** Aba inicial: a guardada na sessão (se for válida) ou a da etapa. */
export function abaInicialProjeto(stage: string | null | undefined, salva: string | null | undefined): string {
  if (salva && ABAS_PROJETO.includes(salva)) return salva;
  return TAB_POR_ETAPA[stage ?? "lead"] ?? "visao";
}
