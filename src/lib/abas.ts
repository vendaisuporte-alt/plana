// Aba ativa da página do projeto — regras PURAS, salvo o acesso ao
// storage (localStorage, por projeto).
//
// A aba ativa ("Importar projeto", "Contrato e pagamentos"…) voltava
// para a da etapa ao recarregar a página (teste em produção de 6 dez
// 2026): quem estava no meio de uma importação tinha de clicar na aba
// de novo. Agora a aba fica guardada, por projeto, e volta nela ao
// recarregar — a aba da etapa só vale na primeira abertura.
//
// Por que localStorage e não sessionStorage: o sessionStorage não
// sobreviveu ao reload no teste em produção (a página reabriu na aba da
// etapa, como se nada tivesse sido guardado) — ele some quando a página
// é reaberta em outra aba ou o navegador reinicia. O localStorage
// sobrevive aos dois. A chave é por projeto, então a aba de um projeto
// nunca vaza para outro.
//
// Por que um efeito de restauração na montagem, além do inicializador do
// useState: o inicializador pode rodar na pré-renderização do servidor,
// sem acesso ao storage — nesse caso ele devolve a aba da etapa e o
// efeito (que só roda no cliente, depois da montagem) relê o valor
// guardado e aplica. O efeito de restauração é declarado ANTES do
// efeito que grava, para a leitura acontecer antes da primeira gravação
// da montagem.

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

/** Aba pedida na URL (?aba=contrato): só vale se for uma aba conhecida.
 *  Um link pode pedir uma aba — ex.: o lembrete "Contrato sem assinar"
 *  do Hoje abre a aba Contrato do projeto certo (achado do teste de
 *  6 dez 2026: o link abria a Visão geral). Valor desconhecido = null,
 *  e aí vale a aba guardada ou a da etapa, como antes. */
export function abaDaUrl(param: string | null | undefined): string | null {
  if (param && ABAS_PROJETO.includes(param)) return param;
  return null;
}

/** Lê a aba guardada do projeto (null sem nada guardado ou sem storage).
 * O `storage` é injetável para testes — sem ele, usa o localStorage. */
export function lerAbaSalva(projectId: string, storage?: { getItem(k: string): string | null }): string | null {
  try {
    const s = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    return s?.getItem(chaveAbaProjeto(projectId)) ?? null;
  } catch { return null; }
}

/** Guarda a aba ativa do projeto. Sem storage, não faz nada (não quebra). */
export function salvarAba(projectId: string, aba: string, storage?: { setItem(k: string, v: string): void }): void {
  try {
    const s = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    s?.setItem(chaveAbaProjeto(projectId), aba);
  } catch { /* sem storage */ }
}
