// Conferência de execução — regras puras (sem React, sem banco).
//
// Três coisas simples, na aba Produção do projeto, pensadas para o
// celular na obra:
// 1. Recebimento de peças: completo é só um registro na linha do tempo
//    (entrega normal sem burocracia); só a divergência (faltante,
//    danificada, medida divergente, material incorreto) vira pendência.
// 2. Pendências de obra: ambiente, descrição, responsável, prazo,
//    situação e custo adicional opcional — diferenciando interna,
//    fornecedor e adicional do cliente (este último gera aditivo em
//    change_orders, pendente de aprovação, quando tem valor).
// 3. Checklist de montagem por ambiente: gerado dos ambientes/módulos
//    das peças importadas (parts.module) ou dos ambientes do orçamento;
//    sem nenhum dos dois, o ambiente é texto livre digitado na obra.
//    Nada aqui inventa ambiente, peça ou custo.
//
// Persistência (migration 0022): pendencias_obra e checklist_montagem.
// production_tasks não comportava (só etapa/ordem/status/horas, sem
// ambiente, responsável, prazo ou foto) e timeline_events é registro,
// não estado marcável — por isso tabelas novas, aditivas, com RLS
// is_member(org_id) no padrão do repo.

export type SituacaoRecebimento =
  | "completo" | "faltante" | "danificada" | "medida-divergente" | "material-incorreto";

export const SITUACOES_RECEBIMENTO: { tipo: SituacaoRecebimento; rotulo: string }[] = [
  { tipo: "completo", rotulo: "Completo" },
  { tipo: "faltante", rotulo: "Peça faltante" },
  { tipo: "danificada", rotulo: "Peça danificada" },
  { tipo: "medida-divergente", rotulo: "Medida divergente" },
  { tipo: "material-incorreto", rotulo: "Material incorreto" },
];

export function rotuloRecebimento(tipo: SituacaoRecebimento): string {
  return SITUACOES_RECEBIMENTO.find(s => s.tipo === tipo)?.rotulo ?? tipo;
}

/** Só divergência vira pendência; completo não aparece em lista nenhuma. */
export function ehDivergencia(tipo: SituacaoRecebimento): boolean {
  return tipo !== "completo";
}

export type OrigemPendencia = "interna" | "fornecedor" | "cliente";

export const ORIGENS_PENDENCIA: { tipo: OrigemPendencia; rotulo: string }[] = [
  { tipo: "interna", rotulo: "Interna" },
  { tipo: "fornecedor", rotulo: "Fornecedor" },
  { tipo: "cliente", rotulo: "Adicional do cliente" },
];

export function rotuloOrigem(tipo: string | null | undefined): string {
  return ORIGENS_PENDENCIA.find(o => o.tipo === tipo)?.rotulo ?? "Interna";
}

export type StatusPendencia = "aberta" | "em_andamento" | "resolvida" | "cancelada";

export const STATUS_PENDENCIA: { tipo: StatusPendencia; rotulo: string }[] = [
  { tipo: "aberta", rotulo: "Aberta" },
  { tipo: "em_andamento", rotulo: "Em andamento" },
  { tipo: "resolvida", rotulo: "Resolvida" },
  { tipo: "cancelada", rotulo: "Cancelada" },
];

export function rotuloStatus(tipo: string | null | undefined): string {
  return STATUS_PENDENCIA.find(s => s.tipo === tipo)?.rotulo ?? "Aberta";
}

/** Aberta = ainda exige ação (aberta ou em andamento). */
export function pendenciaAberta(p: { status?: string | null }): boolean {
  return p.status !== "resolvida" && p.status !== "cancelada";
}

export type Pendencia = {
  id?: string;
  ambiente?: string | null;
  descricao?: string | null;
  origem?: string | null;
  responsavel?: string | null;
  prazo?: string | null;
  status?: string | null;
  custo_adicional?: number | string | null;
  foto_path?: string | null;
  change_order_id?: string | null;
  created_at?: string | null;
};

/** Vencida = aberta e prazo (data local "YYYY-MM-DD") antes de hoje.
 *  Sem prazo não é vencida — não se inventa vencimento. */
export function pendenciaVencida(p: Pendencia, hoje: string): boolean {
  return pendenciaAberta(p) && !!p.prazo && p.prazo.slice(0, 10) < hoje;
}

/** Abertas primeiro (prazo mais cedo antes, sem prazo por último),
 *  depois resolvidas/canceladas; desempate pela criação. */
export function ordenarPendencias<T extends Pendencia>(lista: T[]): T[] {
  return [...lista].sort((a, b) => {
    const ab = Number(pendenciaAberta(b)) - Number(pendenciaAberta(a));
    if (ab) return ab;
    const pa = a.prazo?.slice(0, 10) ?? null, pb = b.prazo?.slice(0, 10) ?? null;
    if (pa && pb && pa !== pb) return pa < pb ? -1 : 1;
    if (pa && !pb) return -1;
    if (!pa && pb) return 1;
    return String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));
  });
}

/** Adicional do cliente com valor gera aditivo (change_orders) pendente
 *  de aprovação — o mesmo fluxo dos Aditivos da Visão geral. Interna e
 *  fornecedor nunca geram aditivo; sem valor, nada a aprovar. */
export function deveGerarAditivo(origem: string | null | undefined, custo: number | null | undefined): boolean {
  return origem === "cliente" && custo != null && custo > 0;
}

/** Descrição da pendência gerada por um recebimento com divergência. */
export function descricaoPendenciaRecebimento(tipo: SituacaoRecebimento, observacao?: string | null): string {
  const obs = (observacao ?? "").trim();
  return `Recebimento: ${rotuloRecebimento(tipo).toLowerCase()}${obs ? ` — ${obs}` : ""}`;
}

/** Título da linha do tempo do recebimento (completo ou divergência). */
export function tituloTimelineRecebimento(tipo: SituacaoRecebimento, ambiente?: string | null, observacao?: string | null): string {
  const amb = (ambiente ?? "").trim();
  const obs = (observacao ?? "").trim();
  const base = tipo === "completo"
    ? `Recebimento conferido${amb ? ` (${amb})` : ""}: completo`
    : `Recebimento com divergência${amb ? ` (${amb})` : ""}: ${rotuloRecebimento(tipo).toLowerCase()}`;
  return obs ? `${base} — ${obs}` : base;
}

/** Validação do recebimento: divergência precisa dizer o quê
 *  (observação) ou mostrar (foto) — senão a pendência nasce vazia. */
export function erroRecebimento(tipo: SituacaoRecebimento, observacao?: string | null, temFoto?: boolean): string | null {
  if (ehDivergencia(tipo) && !(observacao ?? "").trim() && !temFoto)
    return "Descreva a divergência (qual peça, o que veio errado) ou anexe uma foto.";
  return null;
}

/** Validação da pendência manual: descrição é o mínimo. */
export function erroPendencia(descricao?: string | null): string | null {
  return (descricao ?? "").trim() ? null : "Descreva a pendência.";
}

// ---- ambientes ----

/** Ambientes/módulos reais do projeto, sem inventar: primeiro os das
 *  peças importadas (parts.module — no XML do Promob e no CSV é o
 *  ambiente/módulo da peça); se não há peças, os ambientes do orçamento
 *  (rooms da proposta). Deduplica sem diferenciar maiúsculas, mantém a
 *  primeira grafia e ordena alfabeticamente. */
export function ambientesDoProjeto(
  pecas: { module?: string | null }[] | null | undefined,
  ambientesOrcamento?: (string | null | undefined)[] | null,
): string[] {
  const vistos = new Map<string, string>();
  const add = (nome?: string | null) => {
    const n = (nome ?? "").trim();
    if (n && !vistos.has(n.toLowerCase())) vistos.set(n.toLowerCase(), n);
  };
  for (const p of pecas ?? []) add(p.module);
  if (!vistos.size) for (const n of ambientesOrcamento ?? []) add(n);
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

// ---- checklist de montagem ----

export const ITENS_CHECKLIST: { chave: string; rotulo: string }[] = [
  { chave: "pecas-etiquetas", rotulo: "Peças e etiquetas conferidas" },
  { chave: "ferragens-puxadores", rotulo: "Ferragens e puxadores" },
  { chave: "pontos-eletricos-hidraulicos", rotulo: "Pontos elétricos e hidráulicos" },
  { chave: "medidas", rotulo: "Medidas conferidas no local" },
  { chave: "fotos-antes", rotulo: "Fotos antes da montagem" },
  { chave: "conclusao", rotulo: "Montagem concluída" },
];

export type ItemChecklist = {
  id?: string;
  ambiente: string;
  item: string;
  feito?: boolean | null;
  ordem?: number | null;
};

/** Linhas a inserir para gerar o checklist dos ambientes: só o que ainda
 *  não existe (gerar de novo não duplica nem apaga marcações). */
export function linhasChecklistFaltantes(
  ambientes: string[],
  existentes: ItemChecklist[] | null | undefined,
): { ambiente: string; item: string; ordem: number }[] {
  const tem = new Set((existentes ?? []).map(x => `${x.ambiente.trim().toLowerCase()}|${x.item}`));
  const out: { ambiente: string; item: string; ordem: number }[] = [];
  for (const ambiente of ambientes) {
    const amb = ambiente.trim();
    if (!amb) continue;
    ITENS_CHECKLIST.forEach((it, ordem) => {
      if (!tem.has(`${amb.toLowerCase()}|${it.chave}`)) out.push({ ambiente: amb, item: it.chave, ordem });
    });
  }
  return out;
}

/** Ambientes que já têm checklist, na ordem alfabética. */
export function ambientesDoChecklist(itens: ItemChecklist[] | null | undefined): string[] {
  const vistos = new Map<string, string>();
  for (const x of itens ?? []) {
    const n = x.ambiente.trim();
    if (n && !vistos.has(n.toLowerCase())) vistos.set(n.toLowerCase(), n);
  }
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export function progressoAmbiente(itens: ItemChecklist[], ambiente: string): { feitos: number; total: number; concluido: boolean } {
  const doAmbiente = itens.filter(x => x.ambiente.trim().toLowerCase() === ambiente.trim().toLowerCase());
  return {
    feitos: doAmbiente.filter(x => x.feito).length,
    total: doAmbiente.length,
    concluido: doAmbiente.some(x => x.item === "conclusao" && x.feito),
  };
}

/** Conclusão com pendências: quantas pendências abertas restam no
 *  ambiente. Concluir não é travado — a obra termina com pendência
 *  registrada, e o aviso fica visível no ambiente. */
export function pendenciasAbertasDoAmbiente(pendencias: Pendencia[], ambiente: string): number {
  const amb = ambiente.trim().toLowerCase();
  return pendencias.filter(p => pendenciaAberta(p) && (p.ambiente ?? "").trim().toLowerCase() === amb).length;
}

/** Resumo de uma linha para o topo da conferência. */
export function resumoExecucao(pendencias: Pendencia[], itens: ItemChecklist[], hoje: string) {
  const abertas = pendencias.filter(pendenciaAberta);
  return {
    abertas: abertas.length,
    vencidas: abertas.filter(p => pendenciaVencida(p, hoje)).length,
    checklistFeitos: itens.filter(x => x.feito).length,
    checklistTotal: itens.length,
    ambientesConcluidos: ambientesDoChecklist(itens).filter(a => progressoAmbiente(itens, a).concluido).length,
    ambientesTotal: ambientesDoChecklist(itens).length,
  };
}
