// Reimportação: substituir, nunca somar em silêncio — regras PURAS.
//
// No teste em produção de 6 dez 2026, reimportar o mesmo XML duplicou os
// dados do projeto de teste (8 → 16 peças, alertas 4 → 6, preço final
// R$ 1.459 → R$ 2.590). A partir desta mudança, confirmar uma importação
// num projeto que já tem peças importadas SUBSTITUI a importação anterior:
// as peças e o plano de corte antigos são removidos antes de gravar os
// novos. O registro e o arquivo original da importação antiga continuam
// na aba Arquivos (para o arquivo não se perder), mas sem peças — só o
// registro. Anexos e registros sem peças (rows = 0) não são tocados.

export type ImportacaoAnterior = { filename: string | null; pecas: number; unidades?: number };

export type ResumoSubstituicao = {
  arquivos: string[];
  pecas: number;
  unidades: number;
  /** Texto pronto para mostrar ao usuário, com os números. */
  texto: string;
};

// Contagem unificada: "5 tipos · 8 peças" quando as unidades somam mais
// que as linhas, "8 peças" quando são iguais — a mesma apresentação da
// prévia e do Projetista (src/lib/visualizacao.ts, resumoPecas).
function contagem(tipos: number, unidades: number): string {
  if (unidades > tipos) return `${tipos} ${tipos === 1 ? "tipo" : "tipos"} · ${unidades} peças`;
  return `${tipos} ${tipos === 1 ? "peça" : "peças"}`;
}

/** Descreve o que será substituído (null = nada a substituir). */
export function resumoSubstituicao(anteriores: ImportacaoAnterior[], acao: "substituir" | "remover" = "substituir"): ResumoSubstituicao | null {
  const pecas = anteriores.reduce((s, a) => s + (a.pecas > 0 ? a.pecas : 0), 0);
  const unidades = anteriores.reduce((s, a) => s + (a.unidades ?? (a.pecas > 0 ? a.pecas : 0)), 0);
  if (!pecas && !anteriores.length) return null;
  const arquivos = anteriores.map(a => (a.filename ?? "").trim()).filter(Boolean);
  const arquivosTxt = arquivos.length ? ` (${arquivos.join(", ")})` : "";
  const conta = contagem(pecas, unidades);
  const texto = acao === "remover"
    ? (pecas > 0
      ? `Importação removida${arquivosTxt}: ${conta} removidas — as peças e o plano de corte saíram; o arquivo original continua na aba Arquivos.`
      : `A importação${arquivosTxt} foi removida — o arquivo original continua na aba Arquivos.`)
    : (pecas > 0
      ? `Substituiu a importação anterior${arquivosTxt}: ${conta} removidas — as peças e o plano de corte antigos foram trocados pelos deste arquivo.`
      : `A importação anterior${arquivosTxt} foi substituída — o arquivo continua na aba Arquivos.`);
  return { arquivos, pecas, unidades, texto };
}

/** Aviso para mostrar ANTES de confirmar, quando já há peças importadas. */
export function avisoSubstituicao(anteriores: ImportacaoAnterior[]): string | null {
  const r = resumoSubstituicao(anteriores);
  if (!r) return null;
  const arquivosTxt = r.arquivos.length ? ` de ${r.arquivos.join(", ")}` : "";
  const conta = r.unidades > r.pecas
    ? `${r.pecas} tipos · ${r.unidades} peças`
    : r.pecas === 1 ? "1 peça" : `${r.pecas} peças`;
  const verbo = r.pecas === 1 && r.unidades <= 1 ? "importada" : "importadas";
  return r.pecas > 0
    ? `Este projeto já tem ${conta} ${verbo}${arquivosTxt}. Ao confirmar, a importação anterior será substituída — as peças e o plano de corte atuais serão trocados pelos deste arquivo.`
    : `Este projeto já tem uma importação${arquivosTxt}. Ao confirmar, ela será substituída pelos dados deste arquivo.`;
}
