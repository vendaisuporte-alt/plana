// Follow-up de propostas paradas + mensagens prontas de contato —
// regras puras.
//
// Uma proposta enviada (quotes.status = 'enviada') sem resposta vira
// follow-up em 3 estágios: 1º contato aos 3 dias, 2º aos 7, 3º aos 15
// (dias corridos, data local America/Sao_Paulo, contados da data de
// envio — ou do último contato registrado, quando houver). Uma proposta
// aceita, recusada ou substituída por uma nova versão não é "parada".
// Se o cliente respondeu, o follow-up para.
//
// As mensagens prontas vivem AQUI, no código — não há módulo, tela de
// configuração nem menu próprio: elas aparecem dentro do fluxo de
// follow-up (Hoje + aba Orçamento do projeto). WhatsApp é SÓ template
// por enquanto, sem automação: o sistema prepara o texto e abre o
// WhatsApp com ele pré-preenchido (link wa.me); nada é enviado sozinho
// e nenhuma API de WhatsApp é usada.
//
// O registro do contato vai para a tabela `interactions` (já existe
// desde a migration 0007, com kind livre) + um evento na linha do tempo
// do projeto (timeline_events, que já existe). Sem migration nova: o
// código funciona com o banco como está. Sem contato registrado, o
// sistema mostra "nenhum contato registrado" e conta a partir do envio
// — nunca se inventa contato ou resposta do cliente.
import { hojeLocal, fmtDataBR } from "./prazos";
import { brl2 } from "./gestao";

/** Estágios do follow-up: ordem e em quantos dias (corridos) após a
 *  referência (envio, ou último contato) o contato vence. */
export const ESTAGIOS_FOLLOWUP = [
  { ordem: 1, dias: 3 },
  { ordem: 2, dias: 7 },
  { ordem: 3, dias: 15 },
] as const;

/** Kinds de interaction usados pelo follow-up (tabela `interactions`,
 *  kind é texto livre). 'followup' = contato feito; 'followup-resposta'
 *  = o cliente respondeu (o follow-up para). */
export const KIND_FOLLOWUP = "followup";
export const KIND_FOLLOWUP_RESPOSTA = "followup-resposta";

export type FollowupQuote = {
  id: string;
  project_id: string;
  status?: string | null;
  total?: number | string | null;
  version?: number | null;
  /** ISO da criação (envio) da proposta. */
  created_at?: string | null;
  project?: { name?: string | null; title?: string | null } | null;
  clienteNome?: string | null;
  clienteTelefone?: string | null;
};

export type FollowupContato = {
  id?: string;
  project_id?: string | null;
  kind: string;
  body?: string | null;
  created_at?: string | null;
};

export type EstadoFollowup =
  | { estado: "sem-proposta" }
  | { estado: "respondido"; respondidoEm: string | null }
  | {
      estado: "aguardando" | "devido";
      /** 1º, 2º ou 3º contato — o próximo a fazer. */
      ordem: number;
      /** Dias desde o envio da proposta. */
      diasParada: number;
      /** Dias desde a referência (envio ou último contato). */
      diasDesdeRef: number;
      /** Em quantos dias (a partir da referência) o contato vence. */
      limiteDias: number;
      /** Data em que o contato vence, "YYYY-MM-DD". */
      proximaData: string;
      /** Quantos contatos de follow-up já foram registrados. */
      feitos: number;
      /** Data do último contato registrado, "YYYY-MM-DD", ou null. */
      ultimoContato: string | null;
      /** Canal do último contato ("WhatsApp" ou "Cópia"), ou null. */
      ultimoCanal: "WhatsApp" | "Cópia" | null;
    };

/** Canal de um contato registrado, lido do corpo gerado por
 *  textoRegistroContato ("Follow-up N° contato (Canal): ..."). null
 *  quando o corpo não segue esse formato (registro antigo ou manual) —
 *  nesse caso o subtítulo mostra só a data, sem inventar canal. */
export function canalDoRegistro(body?: string | null): "WhatsApp" | "Cópia" | null {
  if (!body) return null;
  const m = body.match(/Follow-up \d+º contato \((WhatsApp|Cópia)\):/);
  return m ? (m[1] as "WhatsApp" | "Cópia") : null;
}

function diaDe(data: string): number {
  const [y, m, d] = data.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Dias corridos entre duas datas "YYYY-MM-DD" (b - a). */
export function diasEntreDatas(a: string, b: string): number {
  return Math.round((diaDe(b) - diaDe(a)) / 86400000);
}

/** "YYYY-MM-DD" + N dias corridos. */
export function somarDias(data: string, n: number): string {
  const d = new Date(diaDe(data) + n * 86400000);
  return d.toISOString().slice(0, 10);
}

/** Dia LOCAL ("YYYY-MM-DD") de um timestamp ISO. O fatiamento direto
 *  do ISO seria a data em UTC — no fuso -03, depois das 21h, viraria
 *  o dia seguinte (mesmo cuidado do hojeLocal em prazos.ts). */
export function diaLocal(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return hojeLocal(d);
}

/** Rótulo do projeto para as mensagens e os lembretes — A regra única
 *  de rótulo do projeto (a mesma do rotuloProjeto padronizado no PR
 *  #38): nome — ambiente; sem nome, só o ambiente; sem os dois,
 *  "Projeto". Vivia duplicada aqui e em lembretes.ts — com duas cópias,
 *  uma podia mudar sem a outra e a mensagem e o painel passavam a
 *  discordar (achado do teste de 6 dez 2026: a mensagem do projeto de
 *  teste trazia "— Cozinha" e a da Tainá só o nome — mesma regra, dados
 *  diferentes, mas a duplicação escondia isso). Agora há UMA função,
 *  que vive aqui; lembretes.ts só a reexporta. */
export function rotuloProjeto(p?: { name?: string | null; title?: string | null } | null): string {
  const nome = p?.name?.trim();
  const titulo = p?.title?.trim();
  if (nome && titulo) return `${nome} — ${titulo}`;
  return nome || titulo || "Projeto";
}

/** Apelido histórico: o painel de follow-up usava este nome. */
export const rotuloFollowup = rotuloProjeto;

/** Primeiro nome do cliente, para a mensagem soar como conversa.
 *  Sem nome, "" — quem chama trata o "Olá, !" (ver mensagemFollowup). */
export function primeiroNome(nome?: string | null): string {
  const n = (nome ?? "").trim();
  return n ? n.split(/\s+/)[0] : "";
}

/**
 * A última proposta enviada de cada projeto. Uma versão antiga com
 * status 'enviada' não conta quando existe versão mais nova (aprovada,
 * recusada ou reenviada): só a versão mais alta de cada projeto vale,
 * e só quando ela está 'enviada'.
 */
export function ultimasPropostasEnviadas(quotes: FollowupQuote[]): FollowupQuote[] {
  const porProjeto = new Map<string, FollowupQuote>();
  for (const q of quotes) {
    const atual = porProjeto.get(q.project_id);
    if (!atual || (q.version ?? 0) > (atual.version ?? 0)) porProjeto.set(q.project_id, q);
  }
  return [...porProjeto.values()].filter(q => q.status === "enviada");
}

/** Contatos de follow-up de um projeto, em ordem cronológica. */
export function contatosDoProjeto(contatos: FollowupContato[], projectId: string): FollowupContato[] {
  return contatos
    .filter(c => c.project_id === projectId && c.kind.startsWith("followup"))
    .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
}

/** O cliente respondeu? Qualquer 'followup-resposta' registrado para o
 *  projeto encerra o follow-up desta proposta. */
export function clienteRespondeu(contatos: FollowupContato[]): boolean {
  return contatos.some(c => c.kind === KIND_FOLLOWUP_RESPOSTA);
}

/**
 * Estado do follow-up de uma proposta. `hoje` é "YYYY-MM-DD".
 * - sem created_at: não dá para contar — "sem-proposta" (não inventa data).
 * - respondeu: o follow-up para, mesmo com dias passados.
 * - ordem = contatos feitos + 1, no máximo 3: depois do 3º contato o
 *   lembrete volta a ser de 3º contato, 15 dias após o último — um
 *   reforço, não uma insistência diária.
 * - a contagem recomeça a cada contato: a referência é o último contato
 *   registrado; sem contato, é a data de envio.
 */
export function estadoFollowup(args: {
  quote: FollowupQuote;
  contatos: FollowupContato[];
  hoje?: string;
}): EstadoFollowup {
  const hoje = args.hoje ?? hojeLocal();
  const enviadaEm = diaLocal(args.quote.created_at);
  if (!enviadaEm) return { estado: "sem-proposta" };
  // Sem project_id não dá para atribuir os contatos a esta proposta —
  // e atribuir errado é pior que não mostrar: sem ele, todo contato
  // some do filtro e o painel diria "aguardando" com "nenhum contato
  // registrado" mesmo com contatos registrados — foi exatamente o bug
  // do teste de 6 dez 2026 (a consulta da proposta em Project.tsx não
  // trazia project_id). Sem ele, sem estado.
  if (!args.quote.project_id) return { estado: "sem-proposta" };
  // Só valem os contatos desta versão da proposta: um contato ou uma
  // resposta registrados ANTES do envio pertencem à versão anterior —
  // a v2 reenviada recomeça o follow-up do zero. Sem created_at no
  // registro, mantém (não se descarta dado que não dá para datar).
  const enviadoTs = new Date(args.quote.created_at ?? "").getTime();
  const doProjeto = contatosDoProjeto(args.contatos, args.quote.project_id)
    .filter(c => !c.created_at || isNaN(enviadoTs) || new Date(c.created_at).getTime() >= enviadoTs);
  const resposta = doProjeto.find(c => c.kind === KIND_FOLLOWUP_RESPOSTA);
  if (resposta) return { estado: "respondido", respondidoEm: diaLocal(resposta.created_at) || null };
  const feitos = doProjeto.filter(c => c.kind === KIND_FOLLOWUP);
  const ultimo = feitos.length ? feitos[feitos.length - 1] : null;
  const ultimoDia = ultimo ? diaLocal(ultimo.created_at) : null;
  const referencia = ultimoDia || enviadaEm;
  const ordem = Math.min(feitos.length + 1, 3);
  const limiteDias = ESTAGIOS_FOLLOWUP[ordem - 1].dias;
  const diasParada = Math.max(0, diasEntreDatas(enviadaEm, hoje));
  const diasDesdeRef = Math.max(0, diasEntreDatas(referencia, hoje));
  return {
    estado: diasDesdeRef >= limiteDias ? "devido" : "aguardando",
    ordem,
    diasParada,
    diasDesdeRef,
    limiteDias,
    proximaData: somarDias(referencia, limiteDias),
    feitos: feitos.length,
    ultimoContato: ultimoDia,
    ultimoCanal: ultimo ? canalDoRegistro(ultimo.body) : null,
  };
}

/** Texto do lembrete no Hoje e na aba Orçamento. O subtítulo mostra o
 *  último contato registrado (data + canal) — da MESMA fonte que o
 *  histórico do painel (os contatos do projeto) — e só diz "nenhum
 *  contato registrado" quando não há nenhum. */
export function textoFollowup(e: Extract<EstadoFollowup, { estado: "aguardando" | "devido" }>, rotulo: string): { titulo: string; detalhe: string } {
  const contato = `${e.ordem}º contato`;
  const titulo = `Proposta parada há ${e.diasParada === 1 ? "1 dia" : `${e.diasParada} dias`} — ${rotulo}`;
  const ultimo = e.feitos
    ? `último contato em ${fmtDataBR(e.ultimoContato ?? "")}${e.ultimoCanal ? ` (${e.ultimoCanal})` : ""}`
    : "nenhum contato registrado";
  const detalhe = e.estado === "devido"
    ? `${contato} devido — ${ultimo}`
    : `${contato} em ${fmtDataBR(e.proximaData)} · ${ultimo}`;
  return { titulo, detalhe };
}

/** Lembretes de follow-up para o Hoje (montarAtencao, em lembretes.ts):
 *  uma linha por proposta parada — só as devidas entram como "urgente",
 *  as que aguardam não aparecem no Hoje (o dono já vê o próximo contato
 *  na aba Orçamento). Proposta sem data de envio não gera lembrete. */
export function lembretesFollowup(args: {
  quotes: FollowupQuote[];
  contatos: FollowupContato[];
  hoje?: string;
}): { id: string; titulo: string; detalhe: string; href: string; cor: "r" | "y" }[] {
  const hoje = args.hoje ?? hojeLocal();
  const out: { id: string; titulo: string; detalhe: string; href: string; cor: "r" | "y" }[] = [];
  for (const q of ultimasPropostasEnviadas(args.quotes)) {
    const e = estadoFollowup({ quote: q, contatos: args.contatos, hoje });
    if (e.estado !== "devido") continue;
    const t = textoFollowup(e, rotuloFollowup(q.project));
    out.push({
      id: `followup-${q.project_id}`,
      titulo: t.titulo,
      detalhe: t.detalhe,
      href: `/app/projetos/${q.project_id}?aba=orcamento`,
      cor: e.ordem >= 3 ? "r" : "y",
    });
  }
  // 3º contato primeiro (o mais parado), depois 2º e 1º.
  return out.sort((a, b) => (b.cor === "r" ? 1 : 0) - (a.cor === "r" ? 1 : 0));
}

// --- Mensagens prontas -------------------------------------------------

export type MensagemFollowup = { ordem: 1 | 2 | 3; texto: string };

/** Templates por estágio — curtos, tom de acompanhamento, nada de
 *  venda agressiva. Placeholders: {cliente} (primeiro nome),
 *  {projeto} (nome — ambiente), {valor} (R$ com 2 casas). O dono edita
 *  o texto na hora do contato; o template original fica intacto. */
export const TEMPLATES_FOLLOWUP: Record<1 | 2 | 3, string> = {
  1: "Olá, {cliente}! Passando para saber se você conseguiu ver a proposta do {projeto} ({valor}). Fico à disposição para qualquer dúvida.",
  2: "Olá, {cliente}! Vi que a proposta do {projeto} ({valor}) ainda está aguardando. Quer que eu ajuste alguma coisa ou tiro alguma dúvida?",
  3: "Olá, {cliente}! Só confirmando: a proposta do {projeto} ({valor}) segue aguardando a sua decisão. Se quiser, reviso valores ou condições — é só me dizer.",
};

/** Gera a mensagem do estágio, com os placeholders substituídos. */
export function mensagemFollowup(
  ordem: 1 | 2 | 3,
  args: { cliente?: string | null; projeto?: string | null; valor?: number | string | null },
): string {
  const valor = args.valor == null || args.valor === "" ? "" : brl2(Number(args.valor) || 0);
  const nome = primeiroNome(args.cliente);
  // split/join em vez de replaceAll: o tsconfig do projeto usa lib
  // es2020, onde replaceAll não existe.
  const texto = TEMPLATES_FOLLOWUP[ordem]
    .split("{cliente}").join(nome)
    .split("{projeto}").join((args.projeto ?? "").trim() || "projeto")
    .split("{valor}").join(valor);
  // Sem nome do cliente, "Olá, {cliente}!" viraria "Olá, !" — vira "Olá!".
  return nome ? texto : texto.replace("Olá, !", "Olá!");
}

// --- WhatsApp (só template, sem automação) ------------------------------

/** Normaliza o telefone para o wa.me: só dígitos, com DDI 55 quando
 *  for número brasileiro sem DDI. Retorna "" quando não há telefone. */
export function normalizarTelefone(telefone?: string | null): string {
  const digitos = (telefone ?? "").replace(/\D/g, "");
  if (!digitos) return "";
  if (digitos.startsWith("55") && digitos.length >= 12) return digitos;
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  return digitos;
}

/**
 * Link wa.me com o texto pré-preenchido. null quando o cliente não tem
 *  telefone — nesse caso o WhatsApp não aparece como opção. O link SÓ
 *  abre o WhatsApp: nada é enviado sozinho.
 */
export function linkWhatsApp(telefone: string | null | undefined, texto: string): string | null {
  const numero = normalizarTelefone(telefone);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

/** Texto do registro do contato (interactions.body + timeline). */
export function textoRegistroContato(args: { ordem: number; canal: "WhatsApp" | "Cópia"; texto: string }): string {
  return `Follow-up ${args.ordem}º contato (${args.canal}): ${args.texto}`;
}
