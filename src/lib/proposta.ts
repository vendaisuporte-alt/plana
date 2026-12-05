// Proposta por link: aviso de abertura + aceite online.
//
// O aceite já existia (página pública /p/[token] com approve_proposal, que
// grava data.aprovado_por/aprovado_em e avança o projeto para Aprovado).
// O que faltava era registrar quando o cliente abre o link e mostrar esse
// status para o dono da empresa. As colunas viewed_at/view_count vivem na
// migration supabase/0014_proposta_abertura.sql; sem ela aplicada, o código
// degrada com elegância (o registro de abertura falha silenciosamente e a
// tela mostra que o aviso ainda não está disponível, em vez de quebrar).
export type QuoteStatus = {
  tipo: "aceita" | "visualizada" | "nao-visualizada" | "sem-registro";
  texto: string;
};

export type QuoteResumo = {
  status?: string | null;
  viewed_at?: string | null;
  view_count?: number | null;
  /** false quando as colunas de abertura não existem no banco (migration 0014 pendente). */
  viewsTracked?: boolean;
  data?: { aprovado_por?: string; aprovado_em?: string } | null;
};

export function fmtDataHora(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  // Formato fixo (sem segundos): "05/12/2026, 18:00" — o toLocaleString
  // padrão do Node inclui segundos, o que deixa a linha comprida.
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Quem aceitou e quando, ou null quando a proposta não foi aceita. */
export function aceiteProposta(q: QuoteResumo): { por: string; em: string } | null {
  if (q.status !== "aprovada") return null;
  const por = q.data?.aprovado_por ?? "";
  const em = fmtDataHora(q.data?.aprovado_em);
  return { por, em };
}

export function statusProposta(q: QuoteResumo): QuoteStatus {
  const aceite = aceiteProposta(q);
  if (aceite) {
    const quando = aceite.em ? ` em ${aceite.em}` : "";
    return { tipo: "aceita", texto: aceite.por ? `Aceita por ${aceite.por}${quando}` : `Aceita${quando}` };
  }
  if (q.viewsTracked === false) {
    return { tipo: "sem-registro", texto: "Aviso de abertura disponível após aplicar a migration supabase/0014_proposta_abertura.sql." };
  }
  if (q.viewed_at) {
    const n = q.view_count ?? 0;
    const vezes = n > 1 ? ` · ${n} visualizações` : "";
    return { tipo: "visualizada", texto: `Visualizada em ${fmtDataHora(q.viewed_at)}${vezes}` };
  }
  return { tipo: "nao-visualizada", texto: "Não visualizada ainda" };
}
