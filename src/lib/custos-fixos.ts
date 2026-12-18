// Custos fixos (mensais) e avulsos — regras puras, roda em Node puro.
//
// Um CUSTO FIXO é um compromisso mensal (energia elétrica, internet,
// aluguel): nome, valor, dia do vencimento no mês, categoria, data de
// início e ativo/inativo. Ele NÃO é uma compra: não entra no estoque,
// não é de fornecedor de material e não alimenta o custo de projetos
// (Orçado × real). Também não é um lançamento avulso: o avulso é uma
// fin_entries comum (o "Novo lançamento" do Financeiro, com projeto
// opcional) e aparece uma vez só.
//
// Como o fixo vira dinheiro no Financeiro: o template gera uma
// OCORRÊNCIA por mês (o vencimento é o dia do mês, limitado ao último
// dia — dia 31 em fevereiro vira 28/29, nunca some nem inventa outro
// dia). A ocorrência é virtual até ser paga: pagar uma ocorrência
// grava uma fin_entries (kind saida, descricao = nome do custo,
// vencimento = data da ocorrência, pago_em = data local, custo_fixo_id
// quando a migration 0020 foi aplicada). A partir daí a ocorrência
// paga aparece no Financeiro como o lançamento pago que ela é — a
// ocorrência virtual some para não contar duas vezes.
//
// Sem migration (tabela custos_fixos ainda não existe), a tela avisa e
// os custos fixos simplesmente não aparecem — o resto do Financeiro
// continua funcionando. Sem custo cadastrado, nada aparece: nunca se
// inventa valor.
//
// Fuso horário: as datas são strings "YYYY-MM-DD" e a diferença é em
// dias corridos — mesma regra do Financeiro inteligente. O atraso
// olha no máximo 365 dias para trás: um custo fixo parado há 2 anos
// não vira 24 linhas de atraso de uma vez (o lembrete do Hoje agrupa
// por contagem + total, e o Financeiro mostra as do último ano).
import { num, round2, type Fluxo } from "./gestao";
import { somarDias } from "./prazos-fornecedor";

/** Categorias sugeridas (texto livre no cadastro — a lista é só um atalho). */
export const CATEGORIAS_CUSTO_FIXO = ["Energia elétrica", "Internet", "Aluguel", "Telefone", "Contabilidade", "Outros"] as const;

/** Quantos dias para trás o atraso de um custo fixo é considerado. */
export const LIMITE_ATRASO_CUSTO_FIXO_DIAS = 365;

export type CustoFixo = {
  id: string;
  nome: string;
  valor: number | string;
  categoria?: string | null;
  /** Dia do vencimento no mês, 1..31. */
  dia_vencimento: number;
  /** A partir de quando o custo passa a valer, "YYYY-MM-DD". */
  data_inicio: string;
  ativo: boolean;
  created_at?: string | null;
};

/** Uma fin_entries paga (ou a pagar) que pode quitar uma ocorrência. */
export type PagamentoCustoFixo = {
  id: string;
  custo_fixo_id?: string | null;
  descricao?: string | null;
  vencimento?: string | null;
  pago_em?: string | null;
  valor?: number | string | null;
  forma?: string | null;
};

export type OcorrenciaCustoFixo = {
  /** `${custoFixoId}|${vencimento}` — id estável da ocorrência. */
  id: string;
  custoFixoId: string;
  nome: string;
  categoria: string;
  valor: number;
  vencimento: string;
  pago: { finEntryId: string; pagoEm: string; forma?: string | null } | null;
};

/** Último dia de um mês "YYYY-MM" (cruza ano sem erro). */
function ultimoDiaMes(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** O dia do vencimento dentro de um mês "YYYY-MM", limitado ao último dia. */
export function diaNoMes(ym: string, dia: number): string {
  const d = Math.max(1, Math.min(31, Math.floor(dia) || 1));
  const ult = ultimoDiaMes(ym);
  return `${ym}-${String(Math.min(d, ult)).padStart(2, "0")}`;
}

function mesesEntre(inicioYm: string, fimYm: string): string[] {
  const out: string[] = [];
  let [y, m] = inicioYm.split("-").map(Number);
  const [fy, fm] = fimYm.split("-").map(Number);
  while (y < fy || (y === fy && m <= fm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

/**
 * O pagamento que quita uma ocorrência, se houver: casa primeiro por
 * custo_fixo_id (exato, resiste a renomear o custo) e, sem ele (sem a
 * migration 0020 ou pagamento antigo), por nome + vencimento. Só vale
 * pagamento com pago_em: uma fin_entries sem pagamento é um lançamento
 * avulso, não a quitação da ocorrência.
 */
export function pagamentoDaOcorrencia(
  pagamentos: PagamentoCustoFixo[],
  custoFixoId: string,
  nome: string,
  vencimento: string,
): PagamentoCustoFixo | null {
  const nomeN = (nome ?? "").trim();
  return pagamentos.find(p =>
    !!p.pago_em && p.vencimento === vencimento &&
    (p.custo_fixo_id === custoFixoId ||
      ((!p.custo_fixo_id) && (p.descricao ?? "").trim() === nomeN))) ?? null;
}

/**
 * Ocorrências de custos fixos ATIVOS entre inicio e fim (inclusivos).
 * Uma por mês por custo, a partir do mês da data de início (o
 * vencimento nunca é anterior à data de início: dia 10 com início
 * dia 20 só vence no mês seguinte). Ocorrência já paga vem marcada
 * (para a tela saber que ela existe sem contá-la de novo — o
 * lançamento pago já está no v_fluxo); inativo não gera ocorrência.
 */
export function ocorrenciasNoPeriodo(
  templates: CustoFixo[],
  inicio: string,
  fim: string,
  pagamentos: PagamentoCustoFixo[],
): OcorrenciaCustoFixo[] {
  const out: OcorrenciaCustoFixo[] = [];
  for (const t of templates) {
    if (!t.ativo) continue;
    const valor = round2(num(t.valor));
    if (!(valor > 0)) continue;
    const mesInicio = t.data_inicio.slice(0, 7) > inicio.slice(0, 7) ? t.data_inicio.slice(0, 7) : inicio.slice(0, 7);
    for (const ym of mesesEntre(mesInicio, fim.slice(0, 7))) {
      const venc = diaNoMes(ym, t.dia_vencimento);
      if (venc < t.data_inicio || venc < inicio || venc > fim) continue;
      const pg = pagamentoDaOcorrencia(pagamentos, t.id, t.nome, venc);
      out.push({
        id: `${t.id}|${venc}`,
        custoFixoId: t.id,
        nome: t.nome,
        categoria: (t.categoria ?? "").trim() || "Custo fixo",
        valor,
        vencimento: venc,
        pago: pg ? { finEntryId: pg.id, pagoEm: pg.pago_em as string, forma: pg.forma ?? null } : null,
      });
    }
  }
  return out.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.nome.localeCompare(b.nome));
}

/**
 * Ocorrências vencidas e não pagas (para o lembrete do Hoje): vencimento
 * antes de hoje, até LIMITE_ATRASO_CUSTO_FIXO_DIAS para trás. Só entram
 * aqui as não pagas — a paga já está no histórico como lançamento.
 */
export function ocorrenciasVencidas(
  templates: CustoFixo[],
  pagamentos: PagamentoCustoFixo[],
  hoje: string,
): OcorrenciaCustoFixo[] {
  const inicio = somarDias(hoje, -LIMITE_ATRASO_CUSTO_FIXO_DIAS);
  const fim = somarDias(hoje, -1);
  return ocorrenciasNoPeriodo(templates, inicio, fim, pagamentos).filter(o => !o.pago);
}

/**
 * Uma ocorrência NÃO paga como linha do fluxo do Financeiro (origem
 * "custo-fixo"): entra no a pagar, na saúde e no livro-razão como
 * qualquer conta. A paga NÃO vira linha aqui — ela já está no v_fluxo
 * como o lançamento pago (fin_entries), e viraria contagem dupla.
 */
export function ocorrenciaParaFluxo(o: OcorrenciaCustoFixo): Fluxo {
  return {
    origem: "custo-fixo",
    id: o.id,
    kind: "saida",
    descricao: o.nome,
    categoria: o.categoria,
    valor: o.valor,
    vencimento: o.vencimento,
    pago_em: null,
    data: o.vencimento,
    forma: null,
    project_id: null,
    contact_id: null,
    supplier_id: null,
    custo_fixo_id: o.custoFixoId,
  };
}
