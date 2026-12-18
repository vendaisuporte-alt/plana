// Lembretes inteligentes do Hoje — regras puras.
//
// O Hoje mostra só o relevante: projetos com prazo em atraso/alerta,
// contratos sem assinar, entregas de fornecedor vencidas e contas a
// pagar (e recebimentos) vencidas. Cada lembrete leva ao lugar certo.
// Sem dados, sem lembrete — nunca se inventa pendência.
//
// Fuso horário: o cálculo de dias usa a data LOCAL (America/Sao_Paulo),
// nunca UTC — mesmo cuidado do PR #36 (src/lib/prazos.ts). Todas as
// funções recebem `hoje` como "YYYY-MM-DD" para serem testáveis.
//
// Ordem (definida no roadmap): em atraso primeiro (prazo de projeto,
// conta vencida, recebimento vencido, fornecedor), depois em alerta,
// depois contratos sem assinar. Grupos contam no resumo do Hoje; o
// detalhe por projeto continua na seção "Prazos" — sem card duplicado.
import { estadoPrazo, diasDeAtraso, hojeLocal } from "./prazos";
import { brl } from "./pricing";
import { round2 } from "./gestao";
import { lembretesFollowup, ultimasPropostasEnviadas, rotuloProjeto, diaLocal, type FollowupQuote, type FollowupContato } from "./followup";
import { lembretesRegistroComercial, ultimoRegistroPorProjeto, type RegistroComercial } from "./registro-comercial";

export type Lembrete = {
  id: string;
  tipo: "prazo-atraso" | "prazo-alerta" | "contrato" | "fornecedor" | "conta" | "recebimento" | "followup" | "comercial";
  cor: "r" | "y";
  titulo: string;
  detalhe?: string;
  href: string;
};

export type ProjetoLembrete = {
  id: string;
  name?: string | null;
  title?: string | null;
  stage?: string | null;
  delivery_date?: string | null;
  due_date?: string | null;
};
export type ContratoLembrete = { project_id: string; status?: string | null };
export type CompraLembrete = {
  id: string;
  item?: string | null;
  prazo?: string | null;
  status?: string | null;
  suppliers?: { name?: string | null } | null;
  projects?: { title?: string | null; name?: string | null } | null;
};
export type FluxoLembrete = {
  kind: "entrada" | "saida";
  /** Vencimento real ou null quando não há um — sem vencimento, nunca
   *  vencido (vencidoFluxo exige vencimento) e nunca no prazo de um
   *  período: a linha fica fora das contas de vencido, sem inventar data. */
  vencimento: string | null;
  pago_em?: string | null;
  valor: number | string;
};

/** Etapas em que o projeto já deveria ter o contrato assinado: a
 *  partir de Aprovado. Na prática, para entrar em Produção o sistema
 *  já exige contrato assinado (src/lib/stage.ts), então o lembrete
 *  aparece mesmo na etapa Aprovado — mas a regra cobre as posteriores
 *  também, caso os dados estejam inconsistentes. */
export const ETAPAS_CONTRATO = ["aprovado", "producao", "instalacao", "posvenda"] as const;

/** Máximo de linhas individuais por grupo no Hoje; acima disso, uma
 *  linha "e mais N…" leva à tela cheia. O Hoje não pode lotar. */
export const MAX_ITENS_GRUPO = 5;

/** Rótulo do projeto — a regra única vive em followup.ts
 *  (rotuloProjeto: nome — ambiente; sem nome, só o ambiente; sem os
 *  dois, "Projeto"); reexportado aqui para os módulos que já importam
 *  de lembretes.ts. O cliente, quando aparece, vai como subtítulo
 *  separado — nunca no lugar do nome (achado do teste de 6 dez 2026:
 *  "Cliente Teste Muse — Cozinha" no lugar de "Cozinha"). */
export { rotuloProjeto };

function plural(n: number, um: string, varios: string): string {
  return n === 1 ? `1 ${um}` : `${n} ${varios}`;
}

/**
 * Resumo dos prazos dos projetos (reusa o sinalizador do PR #36).
 * `menorAlerta` é em quantos dias vence o projeto em alerta mais
 * próximo (0 = vence hoje); null quando não há nenhum em alerta.
 */
export function resumoPrazos(
  projetos: ProjetoLembrete[],
  hoje: string = hojeLocal(),
): { atraso: number; alerta: number; menorAlerta: number | null } {
  let atraso = 0, alerta = 0, menorAlerta: number | null = null;
  for (const p of projetos) {
    const e = estadoPrazo({ planejada: p.delivery_date ?? null, desejada: p.due_date ?? null, stage: p.stage }, hoje);
    if (e.estado === "atraso") atraso++;
    if (e.estado === "alerta") {
      alerta++;
      if (menorAlerta === null || e.dias < menorAlerta) menorAlerta = e.dias;
    }
  }
  return { atraso, alerta, menorAlerta };
}

/**
 * Contratos sem assinar: projetos em etapa Aprovado (ou posterior) sem
 * nenhum contrato com status "assinado". Distingue os dois casos com
 * dados reais — nunca inventa status de assinatura:
 * - sem nenhum contrato: "Contrato ainda não gerado";
 * - com contrato, mas nenhum assinado: "Contrato gerado, aguardando assinatura".
 * `contratos === null` significa que a consulta falhou: nesse caso NÃO
 * se mostra lembrete nenhum (um falso "sem contrato" seria pior que o
 * silêncio — o erro aparece no banner da tela).
 */
export function lembretesContrato(
  projetos: ProjetoLembrete[],
  contratos: ContratoLembrete[] | null,
): Lembrete[] {
  if (contratos === null) return [];
  const out: Lembrete[] = [];
  for (const p of projetos) {
    if (!(ETAPAS_CONTRATO as readonly string[]).includes(p.stage ?? "")) continue;
    const doProjeto = contratos.filter(c => c.project_id === p.id);
    if (doProjeto.some(c => c.status === "assinado")) continue;
    out.push({
      id: `contrato-${p.id}`,
      tipo: "contrato",
      cor: "y",
      titulo: `Contrato sem assinar — ${rotuloProjeto(p)}`,
      detalhe: doProjeto.length ? "Contrato gerado, aguardando assinatura" : "Contrato ainda não gerado",
      // ?aba=contrato: abre a aba Contrato do projeto certo (achado do
      // teste de 6 dez 2026: o link abria a Visão geral).
      href: `/app/projetos/${p.id}?aba=contrato`,
    });
  }
  return out;
}

/**
 * Entregas de fornecedor não cumpridas: pedido com previsão de entrega
 * (`purchase_orders.prazo`) vencida e status diferente de "recebido".
 * Pagamento NÃO é entrega: `venc_pagto`/`pago_em` não entram aqui.
 * Uma linha por compra, com fornecedor, projeto e dias de atraso.
 */
export function lembretesFornecedor(
  compras: CompraLembrete[],
  hoje: string = hojeLocal(),
): Lembrete[] {
  return compras
    .filter(c => c.prazo && c.prazo < hoje && c.status !== "recebido")
    .map(c => ({ c, dias: diasDeAtraso(c.prazo as string, hoje) }))
    .sort((a, b) => b.dias - a.dias)
    .map(({ c, dias }) => {
      const partes = [
        c.suppliers?.name ?? "Sem fornecedor",
        c.projects ? rotuloProjeto(c.projects) : "Sem projeto",
        `${plural(dias, "dia", "dias")} de atraso`,
      ];
      return {
        id: `fornecedor-${c.id}`,
        tipo: "fornecedor" as const,
        cor: "r" as const,
        titulo: `Entrega atrasada — ${c.item?.trim() || "Compra"}`,
        detalhe: partes.join(" · "),
        href: "/app/gestao/compras",
      };
    });
}

/**
 * Um lançamento de v_fluxo está vencido: sem pagamento registrado e
 * com vencimento passado. É a regra única de "vencido" — usada por
 * resumoFinanceiro e pelo Financeiro inteligente (a pagar em atraso)
 * para não duplicar a regra em dois lugares.
 */
export function vencidoFluxo(f: FluxoLembrete, hoje: string = hojeLocal()): boolean {
  return !f.pago_em && !!f.vencimento && f.vencimento < hoje;
}

/**
 * Resumo do financeiro vencido: contas a pagar e recebimentos com
 * vencimento passado e sem pagamento registrado. Devolve quantidade,
 * total e o maior atraso em dias (0 quando não há nada vencido).
 * O total soma cada linha JÁ arredondada para 2 casas (round2) —
 * mesma regra do Financeiro inteligente (src/lib/financeiro-inteligente.ts,
 * somarValores): o total exibido precisa ser a soma dos valores
 * exibidos, para o Hoje e o Financeiro nunca divergirem nem 2 centavos
 * (achado do teste de 6 dez 2026: 3 × 13.427,275).
 */
export function resumoFinanceiro(
  fluxo: FluxoLembrete[],
  hoje: string = hojeLocal(),
): {
  contas: { qtd: number; total: number; maiorAtraso: number };
  recebimentos: { qtd: number; total: number; maiorAtraso: number };
} {
  const resumo = (kind: "entrada" | "saida") => {
    let qtd = 0, total = 0, maiorAtraso = 0;
    for (const f of fluxo) {
      if (f.kind !== kind || !vencidoFluxo(f, hoje)) continue;
      qtd++;
      total += round2(Number(f.valor) || 0);
      maiorAtraso = Math.max(maiorAtraso, diasDeAtraso(f.vencimento as string, hoje));
    }
    return { qtd, total: round2(total), maiorAtraso };
  };
  return { contas: resumo("saida"), recebimentos: resumo("entrada") };
}

/** Corta uma lista de lembretes individuais em no máximo
 *  MAX_ITENS_GRUPO linhas e, se sobrar, acrescenta uma linha
 *  "e mais N…" apontando para a tela cheia. */
function limitar(itens: Lembrete[], href: string, singular: string, pluralForma: string): Lembrete[] {
  if (itens.length <= MAX_ITENS_GRUPO) return itens;
  const resto = itens.length - MAX_ITENS_GRUPO;
  return [
    ...itens.slice(0, MAX_ITENS_GRUPO),
    { id: `mais-${itens[0].tipo}`, tipo: itens[0].tipo, cor: itens[0].cor, titulo: `e mais ${resto === 1 ? `1 ${singular}` : `${resto} ${pluralForma}`}`, href },
  ];
}

/** Texto do cabeçalho do Hoje. "Tudo em dia" só vale quando a carga
 *  terminou SEM erro e confirmou que não há pendência: se alguma
 *  consulta falhou, o resumo pode estar incompleto — afirmar que está
 *  tudo em dia seria mentir (achado do teste de 6 dez 2026: a primeira
 *  carga mostrou o estado vazio antigo). A tela mostra skeleton
 *  enquanto carrega; com erro, este texto + a mensagem no card. */
export function resumoHoje(args: { n: number; erro: boolean }): string {
  if (args.erro) return "Não foi possível carregar as pendências.";
  if (args.n === 0) return "Nada urgente por aqui.";
  return `${args.n} ${args.n === 1 ? "item pede" : "itens pedem"} a sua atenção`;
}

/**
 * Monta a lista "Atenção agora" do Hoje, na ordem de prioridade:
 * prazo em atraso, conta vencida, recebimento vencido, fornecedor
 * atrasado, prazo em alerta, contrato sem assinar, proposta parada
 * (follow-up devido). Os prazos entram como linhas de resumo (a
 * contagem) — o detalhe por projeto continua na seção "Prazos", sem
 * card duplicado. Lista vazia = tudo em dia.
 */
export function montarAtencao(args: {
  projetos: ProjetoLembrete[];
  contratos: ContratoLembrete[] | null;
  compras: CompraLembrete[];
  fluxo: FluxoLembrete[];
  /** Propostas enviadas (para o follow-up) — opcional: sem elas, o
   *  follow-up simplesmente não aparece no Hoje. */
  propostas?: FollowupQuote[];
  /** Contatos de follow-up registrados (interactions kind followup%). */
  contatosFollowup?: FollowupContato[];
  /** Registros comerciais rápidos (interactions kind comercial-%) —
   *  opcional: sem eles, nenhum lembrete comercial aparece. */
  registrosComerciais?: RegistroComercial[];
  hoje?: string;
}): Lembrete[] {
  const hoje = args.hoje ?? hojeLocal();
  const out: Lembrete[] = [];
  const prazos = resumoPrazos(args.projetos, hoje);
  const fin = resumoFinanceiro(args.fluxo, hoje);

  if (prazos.atraso) out.push({
    id: "prazo-atraso", tipo: "prazo-atraso", cor: "r",
    titulo: `${plural(prazos.atraso, "projeto", "projetos")} com entrega em atraso`,
    href: "#prazos",
  });
  if (fin.contas.qtd) out.push({
    id: "contas-vencidas", tipo: "conta", cor: "r",
    titulo: `${plural(fin.contas.qtd, "conta a pagar vencida", "contas a pagar vencidas")}: ${brl(fin.contas.total)}`,
    detalhe: `maior atraso: ${plural(fin.contas.maiorAtraso, "dia", "dias")}`,
    href: "/app/gestao/financeiro",
  });
  if (fin.recebimentos.qtd) out.push({
    id: "recebimentos-vencidos", tipo: "recebimento", cor: "r",
    titulo: `${plural(fin.recebimentos.qtd, "recebimento vencido", "recebimentos vencidos")}: ${brl(fin.recebimentos.total)}`,
    detalhe: `maior atraso: ${plural(fin.recebimentos.maiorAtraso, "dia", "dias")}`,
    href: "/app/gestao/financeiro",
  });
  out.push(...limitar(lembretesFornecedor(args.compras, hoje), "/app/gestao/compras", "entrega atrasada", "entregas atrasadas"));
  if (prazos.alerta) out.push({
    id: "prazo-alerta", tipo: "prazo-alerta", cor: "y",
    titulo: `${plural(prazos.alerta, "projeto", "projetos")} com entrega em alerta`,
    detalhe: prazos.menorAlerta === 0 ? "entrega hoje" : `o mais próximo vence em ${plural(prazos.menorAlerta ?? 0, "dia", "dias")}`,
    href: "#prazos",
  });
  out.push(...limitar(lembretesContrato(args.projetos, args.contratos), "/app/projetos", "contrato sem assinar", "contratos sem assinar"));
  // Registro rápido comercial (src/lib/registro-comercial.ts): só o
  // próximo passo vencido (ou de hoje) do registro mais recente de
  // cada projeto entra no Hoje — o futuro fica na aba Orçamento.
  const registros = args.registrosComerciais ?? [];
  if (registros.length) {
    const rc = lembretesRegistroComercial({ registros, projetos: args.projetos, hoje })
      .map(({ projectId: _projectId, ...r }) => ({ ...r, tipo: "comercial" as const }));
    out.push(...limitar(rc, "/app/projetos", "próximo passo comercial", "próximos passos comerciais"));
  }
  // Follow-up de propostas paradas (src/lib/followup.ts): só as devidas
  // entram no Hoje — as que aguardam o próximo contato aparecem na aba
  // Orçamento do projeto. 3º contato em vermelho, 1º/2º em amarelo.
  // Projeto com registro comercial DEPOIS do envio da proposta sai do
  // follow-up genérico: houve conversa e o próximo passo contextual
  // (acima, quando vence) substitui a cadência 3/7/15 — sem lembrete
  // duplicado nem contraditório. Registro anterior ao envio (versão
  // nova reenviada) não suprime nada.
  if (args.propostas) {
    const ultimos = ultimoRegistroPorProjeto(registros);
    const envioPorProjeto = new Map(ultimasPropostasEnviadas(args.propostas).map(q => [q.project_id, diaLocal(q.created_at)]));
    const suprimidos = new Set<string>();
    for (const [projectId, registro] of ultimos) {
      const envio = envioPorProjeto.get(projectId);
      const registradoEm = diaLocal(registro.created_at);
      if (envio && registradoEm && registradoEm >= envio) suprimidos.add(projectId);
    }
    const fw = lembretesFollowup({ quotes: args.propostas, contatos: args.contatosFollowup ?? [], hoje })
      .filter(f => !suprimidos.has(f.id.replace("followup-", "")))
      .map(f => ({ ...f, tipo: "followup" as const }));
    out.push(...limitar(fw, "/app/projetos", "proposta parada", "propostas paradas"));
  }
  return out;
}
