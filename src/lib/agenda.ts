// Agenda de hoje — regras puras.
//
// Causa raiz da duplicação (teste de produção de 6 dez 2026): a tabela
// `payments` tinha 3 cópias idênticas do cronograma do mesmo projeto
// (15 linhas: Entrada 50% + 4 parcelas, 3 vezes) — o botão "Gerar
// cronograma de pagamentos" inseria sem verificar se o cronograma já
// existia (ver o guarda em src/components/Gestao.tsx). A view v_fluxo
// devolve as 3 linhas idênticas e a Agenda as renderizava como 3 itens
// iguais ("Receber: Entrada (50%) (R$ 13.427)" 3 vezes), sem dizer de
// qual projeto, e com link para o Financeiro genérico. A consulta do
// v_fluxo também não tinha ORDER BY, então a ordem (e o slice) variava
// entre carregamentos.
//
// Correção aqui: deduplicar linhas idênticas (um item por recebimento
// real — 3 cópias do mesmo recebimento viram 1 item, com o aviso de
// quantos lançamentos idênticos há no cronograma), identificar cada
// linha (projeto + data) e levar ao lugar certo (o cronograma do
// projeto, ou o Financeiro quando não há projeto), com ordem
// determinística. A duplicação no banco continua lá (não se apaga dado
// do usuário) — a tela deixa de parecer um erro e aponta onde está.
//
// Fuso horário: as datas vêm como "YYYY-MM-DD" e a comparação é por
// string, como no resto do Hoje — nunca UTC.
import { dataCaixa, num, type Fluxo } from "./gestao";
import { brl } from "./pricing";
import { rotuloProjeto } from "./lembretes";

export type ProjetoAgenda = {
  id: string;
  name?: string | null;
  title?: string | null;
  due_date?: string | null;
  contacts?: { name?: string | null } | null;
};

export type ItemAgenda = {
  id: string;
  titulo: string;
  detalhe?: string;
  href: string;
};

/** Máximo de itens do financeiro na Agenda (o de antes); os prazos de
 *  projeto entram todos. O corte acontece DEPOIS da deduplicação —
 *  antes, as cópias idênticas comiam as vagas do slice. */
export const MAX_AGENDA_FINANCEIRO = 4;

function chaveFluxo(f: Fluxo): string {
  return [
    f.kind,
    (f.descricao ?? "").trim(),
    num(f.valor),
    (f.vencimento ?? "").slice(0, 10),
    f.project_id ?? "",
  ].join("|");
}

function ordenarFluxo(a: Fluxo, b: Fluxo): number {
  const d = dataCaixa(a).localeCompare(dataCaixa(b));
  if (d) return d;
  const k = a.kind.localeCompare(b.kind);
  if (k) return k;
  const desc = (a.descricao ?? "").localeCompare(b.descricao ?? "");
  if (desc) return desc;
  const v = num(a.valor) - num(b.valor);
  if (v) return v;
  const p = (a.project_id ?? "").localeCompare(b.project_id ?? "");
  if (p) return p;
  return a.id.localeCompare(b.id);
}

/**
 * Monta a Agenda de hoje: prazos de projeto que vencem hoje + recebimentos
 * e pagamentos de hoje (não pagos), deduplicados, identificados e com
 * link para o lugar certo. Ordem determinística — o mesmo dado rende
 * sempre a mesma lista.
 */
export function montarAgenda(args: {
  projetos: ProjetoAgenda[];
  fluxo: Fluxo[];
  hoje: string;
}): ItemAgenda[] {
  const out: ItemAgenda[] = [];
  const porId = new Map(args.projetos.map(p => [p.id, p]));

  // 1 · Prazos de projeto que vencem hoje (data desejada).
  for (const p of args.projetos.filter(p => p.due_date === args.hoje)) {
    out.push({
      id: `prazo-${p.id}`,
      titulo: `Prazo do projeto "${rotuloProjeto(p)}"`,
      href: `/app/projetos/${p.id}`,
    });
  }

  // 2 · Financeiro de hoje, deduplicado: linhas idênticas (mesmo tipo,
  // descrição, valor, vencimento e projeto) são o MESMO recebimento —
  // as cópias vieram do cronograma gerado mais de uma vez. Vira 1 item,
  // com o aviso de quantos lançamentos idênticos há no cronograma.
  const vistos = new Map<string, { f: Fluxo; n: number }>();
  for (const f of args.fluxo.filter(f => !f.pago_em && dataCaixa(f) === args.hoje).sort(ordenarFluxo)) {
    const chave = chaveFluxo(f);
    const atual = vistos.get(chave);
    if (atual) atual.n++;
    else vistos.set(chave, { f, n: 1 });
  }
  for (const { f, n } of [...vistos.values()].slice(0, MAX_AGENDA_FINANCEIRO)) {
    const projeto = f.project_id ? porId.get(f.project_id) : undefined;
    const partes: string[] = [];
    if (projeto) partes.push(rotuloProjeto(projeto));
    if (n > 1) partes.push(`${n} lançamentos idênticos no cronograma`);
    out.push({
      id: `fluxo-${f.id}`,
      titulo: `${f.kind === "entrada" ? "Receber" : "Pagar"}: ${f.descricao} (${brl(num(f.valor))})`,
      detalhe: partes.length ? partes.join(" · ") : undefined,
      // Recebimento de projeto: o cronograma fica na aba Contrato e
      // pagamentos do projeto. O resto vai para o projeto ou, sem
      // projeto, para o Financeiro.
      href: f.project_id
        ? (f.origem === "recebimento" ? `/app/projetos/${f.project_id}?aba=contrato` : `/app/projetos/${f.project_id}`)
        : "/app/gestao/financeiro",
    });
  }
  return out;
}
