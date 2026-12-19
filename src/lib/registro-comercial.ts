// Registro rápido comercial + próximo passo sugerido — regras puras.
//
// Sem funil rígido: o dono registra só o acontecimento que importa
// (conversou, pediu prazo, pediu alteração, comparando, demonstrou
// interesse), com observação opcional e próximo contato opcional, e o
// Plan.ia sugere deterministicamente a próxima ação, o prazo e uma
// mensagem opcional. Nada aqui inventa contato ou resposta: a
// sugestão só existe a partir de um registro feito pelo dono, e a
// mensagem é só template (wa.me/copiar, como no follow-up) — nada é
// enviado sozinho.
//
// Persistência sem migration nova: `interactions` (migration 0007,
// kind livre) com kind `comercial-<tipo>` e body legível com o próximo
// passo em formato parseável no fim:
//   Registro comercial — Pediu prazo. Obs: volta dia 20.
//   Próximo passo: Retomar o contato na data combinada em 13/12/2026.
//   [proximo-passo: 2026-12-13 | Retomar o contato na data combinada]
// É esse marcador que o Hoje lê para lembrar quando o próximo passo
// vence (src/lib/lembretes.ts). Registro sem marcador (manual/antigo)
// não gera lembrete — sem data, não se inventa vencimento.
//
// Datas em America/Sao_Paulo: `hoje` é "YYYY-MM-DD" local (hojeLocal
// de prazos.ts, como no follow-up) e os prazos são dias corridos.
import { hojeLocal, fmtDataBR } from "./prazos";
import { somarDias, diasEntreDatas, diaLocal, primeiroNome, rotuloProjeto } from "./followup";

export type TipoAcontecimento =
  | "conversou" | "pediu-prazo" | "pediu-alteracao" | "comparando" | "interesse";

export const ACONTECIMENTOS: { tipo: TipoAcontecimento; rotulo: string }[] = [
  { tipo: "conversou", rotulo: "Conversou" },
  { tipo: "pediu-prazo", rotulo: "Pediu prazo" },
  { tipo: "pediu-alteracao", rotulo: "Pediu alteração" },
  { tipo: "comparando", rotulo: "Comparando" },
  { tipo: "interesse", rotulo: "Demonstrou interesse" },
];

export function rotuloAcontecimento(tipo: TipoAcontecimento): string {
  return ACONTECIMENTOS.find(a => a.tipo === tipo)?.rotulo ?? tipo;
}

/** Kind de interaction do registro (kind é texto livre na 0007). O
 *  prefixo "comercial-" não colide com "followup%": o registro rápido
 *  não conta como contato de follow-up nem avança estágio nenhum. */
export function kindRegistroComercial(tipo: TipoAcontecimento): string {
  return `comercial-${tipo}`;
}

export function tipoDoKind(kind?: string | null): TipoAcontecimento | null {
  if (!kind?.startsWith("comercial-")) return null;
  const tipo = kind.slice("comercial-".length) as TipoAcontecimento;
  return ACONTECIMENTOS.some(a => a.tipo === tipo) ? tipo : null;
}

/** Situação comercial simples — classificação leve, não funil. */
export type SituacaoComercial =
  | "sem-proposta" | "proposta-enviada" | "aguardando-decisao" | "revisao" | "proposta-aceita";

export const ROTULO_SITUACAO: Record<SituacaoComercial, string> = {
  "sem-proposta": "Sem proposta enviada",
  "proposta-enviada": "Proposta enviada",
  "aguardando-decisao": "Aguardando decisão",
  "revisao": "Revisão da proposta",
  "proposta-aceita": "Proposta aceita",
};

/**
 * Situação a partir de dados reais: sem proposta (ou proposta não
 * enviada) = sem-proposta; pediu alteração = revisão; proposta
 * enviada há 3+ dias (o 1º estágio do follow-up) = aguardando
 * decisão; enviada há menos = proposta enviada. Sem data de envio,
 * não se afirma "aguardando": fica proposta enviada.
 */
export function derivarSituacao(args: {
  quoteStatus?: string | null;
  quoteCreatedAt?: string | null;
  tipo?: TipoAcontecimento | null;
  hoje?: string;
}): SituacaoComercial {
  if (args.quoteStatus === "aprovada") return "proposta-aceita";
  if (args.quoteStatus !== "enviada") return "sem-proposta";
  if (args.tipo === "pediu-alteracao") return "revisao";
  const enviadaEm = diaLocal(args.quoteCreatedAt);
  const hoje = args.hoje ?? hojeLocal();
  if (enviadaEm && diasEntreDatas(enviadaEm, hoje) >= 3) return "aguardando-decisao";
  return "proposta-enviada";
}

export type SugestaoProximoPasso = {
  /** A próxima ação sugerida, em uma frase curta. */
  acao: string;
  /** Em quantos dias corridos ela vence (0 = hoje). */
  prazoDias: number;
  /** Data do próximo passo, "YYYY-MM-DD". */
  data: string;
  /** Mensagem opcional pronta para o próximo contato (template). */
  mensagem: string;
};

/**
 * Sugestão determinística de próximo passo por acontecimento ×
 * situação. `proximoContato` informado pelo dono (data combinada com
 * o cliente) manda no prazo — a sugestão nunca passa por cima do
 * combinado; data passada/inválida é ignorada (vale a sugestão).
 * A mensagem usa primeiro nome e rótulo do projeto quando houver;
 * sem nome, "Olá!" (mesmo cuidado do follow-up).
 */
export function sugerirProximoPasso(args: {
  tipo: TipoAcontecimento;
  situacao: SituacaoComercial;
  hoje?: string;
  proximoContato?: string | null;
  cliente?: string | null;
  projeto?: string | null;
}): SugestaoProximoPasso {
  const hoje = args.hoje ?? hojeLocal();
  const nome = primeiroNome(args.cliente);
  const projeto = (args.projeto ?? "").trim() || "projeto";
  const ola = nome ? `Olá, ${nome}!` : "Olá!";
  const comProposta = args.situacao !== "sem-proposta";

  let acao: string, prazoDias: number, mensagem: string;
  switch (args.tipo) {
    case "pediu-alteracao":
      acao = "Enviar a proposta revisada";
      prazoDias = 1;
      mensagem = `${ola} Ajustei a proposta do ${projeto} como você pediu. Dá uma olhada e me diz o que achou?`;
      break;
    case "interesse":
      acao = comProposta ? "Propor o fechamento e o contrato" : "Enviar a proposta";
      prazoDias = 1;
      mensagem = comProposta
        ? `${ola} Que bom que gostou da proposta do ${projeto}! Se estiver de acordo, já preparo o contrato para a gente fechar.`
        : `${ola} Vou te enviar a proposta do ${projeto} para você avaliar com calma. Qualquer dúvida, me chama.`;
      break;
    case "comparando":
      acao = "Reforçar diferenciais e perguntar o critério de decisão";
      prazoDias = 3;
      mensagem = `${ola} Sobre a proposta do ${projeto}: além do preço, vale comparar prazo, garantia e o que está incluído na montagem. Se quiser, te mostro item a item onde está a diferença.`;
      break;
    case "pediu-prazo":
      acao = "Retomar o contato na data combinada";
      prazoDias = 7;
      mensagem = `${ola} Passando na data que combinamos sobre a proposta do ${projeto}. Conseguiu pensar com calma? Fico à disposição.`;
      break;
    case "conversou":
    default:
      if (args.situacao === "revisao") {
        acao = "Apresentar a revisão da proposta";
        prazoDias = 2;
        mensagem = `${ola} A revisão da proposta do ${projeto} está pronta. Quer que eu te mostre o que mudou?`;
      } else if (comProposta) {
        acao = "Perguntar se ficou alguma dúvida da proposta";
        prazoDias = 3;
        mensagem = `${ola} Ficou alguma dúvida sobre a proposta do ${projeto}? Posso ajustar o que precisar.`;
      } else {
        acao = "Enviar a proposta ou agendar a visita";
        prazoDias = 2;
        mensagem = `${ola} Para eu montar a proposta do ${projeto}, podemos agendar uma visita rápida para medir?`;
      }
      break;
  }

  const informado = (args.proximoContato ?? "").trim();
  const dataInformadaValida = /^\d{4}-\d{2}-\d{2}$/.test(informado) && informado >= hoje;
  const data = dataInformadaValida ? informado : somarDias(hoje, prazoDias);
  return { acao, prazoDias: diasEntreDatas(hoje, data), data, mensagem };
}

/** Body legível do registro (interactions.body) com o marcador
 *  parseável do próximo passo na última linha. */
export function textoRegistroComercial(args: {
  tipo: TipoAcontecimento;
  observacao?: string | null;
  sugestao: SugestaoProximoPasso;
  mensagem?: string | null;
}): string {
  const obs = (args.observacao ?? "").trim();
  const msg = (args.mensagem ?? "").trim();
  const linhas = [
    `Registro comercial — ${rotuloAcontecimento(args.tipo)}.${obs ? ` Obs: ${obs}` : ""}`,
    `Próximo passo: ${args.sugestao.acao} em ${fmtDataBR(args.sugestao.data)}.`,
  ];
  if (msg) linhas.push(`Mensagem sugerida: ${msg}`);
  linhas.push(`[proximo-passo: ${args.sugestao.data} | ${args.sugestao.acao}]`);
  return linhas.join("\n");
}

/** Título curto para a linha do tempo do projeto. */
export function tituloTimelineRegistro(args: { tipo: TipoAcontecimento; sugestao: SugestaoProximoPasso }): string {
  return `Registro comercial — ${rotuloAcontecimento(args.tipo)} · próximo passo em ${fmtDataBR(args.sugestao.data)}: ${args.sugestao.acao}`;
}

export type RegistroComercial = {
  id?: string;
  project_id?: string | null;
  kind: string;
  body?: string | null;
  created_at?: string | null;
};

/** Próximo passo lido do marcador do body. null sem marcador válido
 *  (registro manual/antigo) — sem data, nenhum lembrete é inventado. */
export function proximoPassoDoRegistro(body?: string | null): { data: string; acao: string } | null {
  if (!body) return null;
  const m = body.match(/\[proximo-passo: (\d{4}-\d{2}-\d{2}) \| ([^\]]+)\]/);
  if (!m) return null;
  return { data: m[1], acao: m[2].trim() };
}

/** Registros comerciais de um projeto, em ordem cronológica. */
export function registrosDoProjeto(registros: RegistroComercial[], projectId: string): RegistroComercial[] {
  return registros
    .filter(r => r.project_id === projectId && tipoDoKind(r.kind) !== null)
    .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
}

/** O registro comercial mais recente de cada projeto. */
export function ultimoRegistroPorProjeto(registros: RegistroComercial[]): Map<string, RegistroComercial> {
  const porProjeto = new Map<string, RegistroComercial>();
  for (const r of registros) {
    if (!r.project_id || tipoDoKind(r.kind) === null) continue;
    const atual = porProjeto.get(r.project_id);
    if (!atual || String(r.created_at ?? "") >= String(atual.created_at ?? "")) porProjeto.set(r.project_id, r);
  }
  return porProjeto;
}

/**
 * Lembretes do Hoje: só o próximo passo do registro mais recente de
 * cada projeto, e só quando ele vence hoje ou já venceu — o futuro
 * não lota o Hoje (fica na aba Orçamento). Atraso de 3+ dias é
 * urgente (vermelho); hoje/atraso curto, atenção (amarelo).
 */
export function lembretesRegistroComercial(args: {
  registros: RegistroComercial[];
  projetos: { id: string; name?: string | null; title?: string | null }[];
  hoje?: string;
}): { id: string; titulo: string; detalhe: string; href: string; cor: "r" | "y"; projectId: string }[] {
  const hoje = args.hoje ?? hojeLocal();
  const projetoPorId = new Map(args.projetos.map(p => [p.id, p]));
  const out: { id: string; titulo: string; detalhe: string; href: string; cor: "r" | "y"; projectId: string; atraso: number }[] = [];
  for (const [projectId, registro] of ultimoRegistroPorProjeto(args.registros)) {
    const passo = proximoPassoDoRegistro(registro.body);
    if (!passo || passo.data > hoje) continue;
    const atraso = diasEntreDatas(passo.data, hoje);
    const detalhe = atraso === 0
      ? `${passo.acao} · vence hoje`
      : `${passo.acao} · venceu em ${fmtDataBR(passo.data)} (${atraso === 1 ? "há 1 dia" : `há ${atraso} dias`})`;
    out.push({
      id: `comercial-${projectId}`,
      titulo: `Próximo passo comercial — ${rotuloProjeto(projetoPorId.get(projectId))}`,
      detalhe,
      href: `/app/projetos/${projectId}?aba=orcamento`,
      cor: atraso >= 3 ? "r" : "y",
      projectId,
      atraso,
    });
  }
  // Mais atrasado primeiro.
  return out.sort((a, b) => b.atraso - a.atraso).map(({ atraso: _atraso, ...r }) => r);
}
