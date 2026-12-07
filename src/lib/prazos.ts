// Data de entrega planejada + sinalizador de prazo — regras puras.
// A data PLANEJADA é o compromisso da marcenaria, definido por ela. A
// data DESEJADA (projects.due_date) é a que o cliente pediu na criação
// do projeto. São duas datas diferentes: o sinalizador usa a planejada;
// sem planejada, usa a desejada e a tela deixa claro que é a data do
// cliente — nunca se inventa uma data.
//
// Fuso horário: o cálculo de "faltam X dias" usa a data LOCAL
// (America/Sao_Paulo), nunca UTC. O bug conhecido do banner de Compras
// (06/12 em UTC quando o Orçamento mostra 05/12 23:52) vem de usar
// toISOString() — que é UTC — para fatiar a data de hoje. Aqui as datas
// são strings "YYYY-MM-DD" e a diferença é calculada em dias corridos
// por Date.UTC, sem passar por fuso nenhum; a data de hoje vem de
// hojeLocal(), que desloca pelo offset do navegador.

/** Limite do "em alerta": faltam 7 dias ou menos (inclui hoje). */
export const LIMITE_ALERTA_DIAS = 7;

/**
 * Etapas em que o projeto já foi entregue: só "posvenda". A etapa
 * "instalacao" ainda é entrega em andamento (o móvel está sendo
 * instalado) — um projeto em instalação com a data passada continua
 * "em atraso" até ir para o pós-venda.
 */
export const ETAPAS_ENTREGUE = ["posvenda"] as const;

export type EstadoPrazo =
  | { estado: "sem-data" }
  | { estado: "entregue"; data: string; origem: "planejada" | "desejada" }
  | { estado: "no-prazo"; data: string; origem: "planejada" | "desejada"; dias: number }
  | { estado: "alerta"; data: string; origem: "planejada" | "desejada"; dias: number }
  | { estado: "atraso"; data: string; origem: "planejada" | "desejada"; dias: number };

function diasEntre(a: string, b: string): number {
  // Diferença em dias corridos entre duas datas "YYYY-MM-DD".
  // Date.UTC evita qualquer fuso: meia-noite UTC menos meia-noite UTC.
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/** Data de hoje no fuso LOCAL do navegador, "YYYY-MM-DD". */
export function hojeLocal(d = new Date()): string {
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/**
 * Data de hoje em America/Sao_Paulo, "YYYY-MM-DD" — com o fuso
 * explícito, não o do ambiente. No navegador hojeLocal() já basta
 * (usa o offset local), mas no SERVIDOR (Vercel, UTC) hojeLocal()
 * devolveria a data em UTC: 22h19 em -03 vira 07/12 em UTC (bug do
 * pagamento da nota no teste do PR #47). Rotas de API que gravam
 * data de pagamento/recebimento usam esta, nunca toISOString().
 */
export function hojeSaoPaulo(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/**
 * Uma data "YYYY-MM-DD" como timestamptz ao meio-dia UTC — o mesmo
 * padrão que a rota da NF já usa para recebido_em. Fatiar os 10
 * primeiros caracteres devolve a data local em qualquer fuso a oeste
 * de UTC, sem o dia virar o seguinte depois das 21h (bug do
 * pagamento da nota no teste do PR #47: pago_em gravado com
 * toISOString() às 22h19 -03 virou 07/12 em vez de 06/12).
 */
export function meioDiaISO(data: string): string {
  return `${data}T12:00:00.000Z`;
}

/**
 * Estado do prazo de um projeto.
 * - `planejada`: projects.delivery_date (compromisso da marcenaria).
 * - `desejada`: projects.due_date (data que o cliente pediu).
 * - `stage`: etapa atual do projeto.
 * - `hoje`: data de hoje, "YYYY-MM-DD" (por padrão, hojeLocal()).
 * Sem as duas datas: "sem-data". Data passada + projeto entregue:
 * "entregue", nunca "atraso".
 */
export function estadoPrazo(
  { planejada, desejada, stage }: { planejada?: string | null; desejada?: string | null; stage?: string | null },
  hoje: string = hojeLocal(),
): EstadoPrazo {
  const data = planejada || desejada || null;
  if (!data) return { estado: "sem-data" };
  const origem: "planejada" | "desejada" = planejada ? "planejada" : "desejada";
  const dias = diasEntre(hoje, data);
  if (dias < 0) {
    if ((ETAPAS_ENTREGUE as readonly string[]).includes(stage ?? "")) {
      return { estado: "entregue", data, origem };
    }
    return { estado: "atraso", data, origem, dias: -dias };
  }
  if (dias <= LIMITE_ALERTA_DIAS) return { estado: "alerta", data, origem, dias };
  return { estado: "no-prazo", data, origem, dias };
}

/** Quantos dias uma data "YYYY-MM-DD" está vencida em relação a hoje
 *  (0 quando ainda não venceu). Usado pelos lembretes de fornecedor e
 *  de contas — vencimento de pagamento NÃO é entrega, mas o cálculo de
 *  "quantos dias de atraso" é o mesmo. */
export function diasDeAtraso(data: string, hoje: string = hojeLocal()): number {
  const d = diasEntre(hoje, data);
  return d < 0 ? -d : 0;
}

/** "2026-12-20" -> "20/12/2026". Formatação manual: new Date() com
 *  string "YYYY-MM-DD" é meia-noite UTC e, no fuso -03, viraria 19/12. */
export function fmtDataBR(data: string): string {
  const [y, m, d] = data.split("-");
  return `${d}/${m}/${y}`;
}

/** Data de um carimbo de data/hora (timestamptz) em pt-BR, no fuso
 *  America/Sao_Paulo — "2026-12-07T00:38:12+00:00" -> "06/12/2026".
 *  Bug do teste de estoque de 6 dez 2026: a tela de Materiais fatiava
 *  created_at (timestamptz, devolvido pelo Supabase em UTC) com
 *  .slice(0, 10) e mostrava 07/12 para uma movimentação feita em
 *  06/12 às 21:38 -03. O dado no banco estava certo (o timestamptz É
 *  06/12 21:38 -03) — só a exibição usava a data UTC. Nenhuma
 *  reescrita de dados é necessária: a correção é só na formatação.
 *  Data pura "YYYY-MM-DD" (coluna date) formata direto, sem fuso;
 *  vazio ou inválido -> "-". */
export function dataBRDeTimestamp(ts?: string | null): string {
  if (!ts) return "-";
  if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) return fmtDataBR(ts);
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

// ---- Entrada de data digitada (DD/MM/AAAA) ----
// Bug do teste de 6 dez 2026: ao digitar a data desejada 20/01/2027 na
// criação do projeto, a "Entrega planejada" foi preenchida com
// 20/01/0002 (ano 0002) e precisou de correção manual. Causa raiz: o
// campo era `<input type="date">` nativo, que interpreta os dígitos
// digitados na ORDEM DOS SEGMENTOS DO NAVEGADOR (DD/MM/AAAA em pt-BR,
// MM/DD/AAAA em en-US, AAAA-MM-DD em outros locales) — digitando uma
// data pt-BR num navegador com outra ordem, o ano recebia só parte
// dos dígitos ("2" -> ano 0002) — e o auto-preenchimento copiava o
// valor corrompido para o outro campo sem validar nada.
// Correção: data digitada passa por um campo de texto com parsing
// explícito pt-BR (DataInput, src/components/ui.tsx) + validação aqui:
// só aceita DD/MM/AAAA com ano de 4 dígitos entre 2000 e 2100 e data
// real do calendário. Ano com 2 dígitos ("20/01/27") e ano 0002 são
// rejeitados, nunca gravados. Aceita também ISO ("2027-01-20") para
// quem cola a data nesse formato.
/** Ano mínimo/máximo aceito numa data digitada (entrega de marcenaria). */
export const ANO_DATA_MIN = 2000;
export const ANO_DATA_MAX = 2100;

/** "2027-01-20" é uma data ISO válida (formato, ano 2000–2100 e dia real)? */
export function dataISOValida(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < ANO_DATA_MIN || y > ANO_DATA_MAX || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/**
 * Data digitada ("20/01/2027" ou "2027-01-20") -> ISO "2027-01-20".
 * null quando inválida: formato errado, ano com 2 dígitos, ano fora
 * de 2000–2100, mês/dia impossível ("32/01/2027", "20/13/2027") ou
 * dia inexistente ("29/02/2027" — 2027 não é bissexto).
 */
export function parseDataBR(texto: string): string | null {
  const t = texto.trim();
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (br) {
    const iso = `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
    return dataISOValida(iso) ? iso : null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return dataISOValida(t) ? t : null;
  return null;
}

function plural(n: number, um: string, varios: string): string {
  return n === 1 ? `1 ${um}` : `${n} ${varios}`;
}

/** Texto curto do selo, ex.: "Em atraso — 5 dias", "Em alerta — faltam 3 dias". */
export function textoPrazo(e: EstadoPrazo): string {
  switch (e.estado) {
    case "sem-data": return "";
    case "entregue": return "Entregue";
    case "no-prazo": return `No prazo — ${e.dias === 0 ? "entrega hoje" : `faltam ${plural(e.dias, "dia", "dias")}`}`;
    case "alerta": return e.dias === 0 ? "Em alerta — entrega hoje" : `Em alerta — ${e.dias === 1 ? "falta 1 dia" : `faltam ${e.dias} dias`}`;
    case "atraso": return `Em atraso — ${plural(e.dias, "dia", "dias")}`;
  }
}

/** Classe do selo (.tag g/y/r) para cada estado. "entregue" e
 *  "sem-data" não têm selo — a função devolve "" nesses casos. */
export function classePrazo(e: EstadoPrazo): "" | "g" | "y" | "r" {
  if (e.estado === "no-prazo") return "g";
  if (e.estado === "alerta") return "y";
  if (e.estado === "atraso") return "r";
  return "";
}

/** O projeto entra na seção "Prazos" do Hoje? Só o relevante: em
 *  atraso primeiro, depois em alerta. No prazo, entregue e sem data
 *  não entram. */
export function relevanteNoHoje(e: EstadoPrazo): boolean {
  return e.estado === "atraso" || e.estado === "alerta";
}
