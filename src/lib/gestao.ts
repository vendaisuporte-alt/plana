// Regras puras do módulo de gestão (sem React): datas, dinheiro, memória de preços e indicadores.
export const CAT_SAIDA = ["Materiais", "Ferragens", "Terceiros e instalação", "Frete e logística", "Mão de obra", "Aluguel e condomínio", "Energia, água e internet", "Ferramentas e manutenção", "Impostos e taxas", "Marketing", "Software e assinaturas", "Pró-labore e retiradas", "Outros"];
export const CAT_ENTRADA = ["Projetos", "Venda avulsa", "Assistência e reforma", "Outros"];
export const FORMAS = ["Pix", "Boleto", "Cartão", "Dinheiro", "Transferência", "Cheque"];
export const KINDS_INTERACAO: [string, string][] = [["nota", "Nota"], ["ligacao", "Ligação"], ["whatsapp", "WhatsApp"], ["visita", "Visita"], ["email", "E-mail"], ["reuniao", "Reunião"]];
export const STATUS_COMPRA: [string, string][] = [["a_comprar", "A comprar"], ["pedido", "Pedido feito"], ["recebido", "Recebido"]];

export const hoje = () => new Date().toISOString().slice(0, 10);
export const n2 = (s: string) => { const t = String(s).trim(); return parseFloat(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t) || 0; };
// Número a partir de valor do banco (number ou string "123.45") ou digitado
// pelo usuário ("2,5", "1.234,56"): usa a mesma leitura pt-BR de n2, para
// "12,50" não virar 0 como virava com Number("12,50") = NaN.
export const num = (v: any) => n2(String(v ?? ""));
export const mesDe = (d: string) => d.slice(0, 7);
export const addMeses = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
export const addMesData = (iso: string, n: number) => { const [y, m, d] = iso.split("-").map(Number); const x = new Date(y, m - 1 + n, 1); const ult = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(Math.min(d, ult)).padStart(2, "0")}`; };
export const nomeMes = (ym: string) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }).replace(".", ""); };
export const dataBR = (d?: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "-");
export const diasEntre = (a: string, b: string) => Math.round((new Date(b.slice(0, 10) + "T12:00:00").getTime() - new Date(a.slice(0, 10) + "T12:00:00").getTime()) / 86400000);
export const pct = (n: number) => `${(n * 100).toFixed(0)}%`;
export const brl2 = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
// Número com 2 casas decimais e separador de milhares pt-BR, sem o
// símbolo da moeda — para campos editáveis (ex.: o total da NF na
// revisão), onde "R$ 1.438,10" não cabe e "1438,1" confunde. O parse
// de volta usa n2(), que já lê "1.438,10" como 1438.1.
export const fmtNumBR = (n: number) => Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Exibição de número decimal em campo editável (DecimalInput): sem
// `decimais`, o número vai como digitado ("189,9"); com `decimais`,
// sempre com essas casas ("189,90") — para campos de dinheiro, como
// os valores da revisão da NF (achado do teste do PR #46).
export const fmtDecimalBR = (v: number | null, decimais?: number) => (v === null || v === undefined || Number.isNaN(v) ? "" : decimais != null ? v.toLocaleString("pt-BR", { minimumFractionDigits: decimais, maximumFractionDigits: decimais }) : String(v).replace(".", ","));
// Arredonda dinheiro para 2 casas antes de gravar: a calculadora gera
// floats longos (ex.: 26854.545454545452) e o valor gravado no projeto
// chegava com muitas casas — o total da ficha do cliente exibia
// "R$ 26.854,545" e o Funil arredondava diferente do detalhe.
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
// Alias canônico de formatação de moeda (mesmo formato de pricing.brl).
// As páginas da Gestão importavam `brl` daqui e ele não existia — o valor
// chegava como undefined e `brl(...)` quebrava a renderização (Compras e
// ficha do fornecedor davam "client-side exception" ao abrir).
export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

// Canais de origem do cliente (captação). O campo no banco é contacts.source;
// "Indicação" usa indicado_por e os canais com link usam UTM (0008_canais.sql).
export const CANAIS = ["Indicação", "Instagram", "TikTok", "Facebook", "WhatsApp", "Google", "Landing page", "Showroom", "Arquiteto(a)", "Cliente antigo", "Outros"] as const;
export const CANAIS_COM_LINK = ["Instagram", "TikTok", "Facebook", "Google", "Landing page"];
export const soma = <T,>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + f(x), 0);

// ---- fluxo (linha de v_fluxo) ----
// `data` é a data de caixa unificada (migration 0010): pago_em quando pago,
// vencimento quando a vencer. Antes a view não tinha essa coluna e o Painel
// ordenava por ela — era o erro "column v_fluxo.data does not exist".
export type Fluxo = {
  origem: "recebimento" | "lancamento" | "compra" | "custo-fixo";
  id: string; kind: "entrada" | "saida"; descricao: string; categoria: string; valor: number | string;
  /** Vencimento real ou null quando não há um (compra vinda de NF sem
   *  vencimento — migration 0020 tira da view o fallback que inventava
   *  a data de criação como vencimento). Código que lê vencimento
   *  trata null como "sem vencimento", nunca como vencido ou no prazo. */
  vencimento: string | null;
  pago_em: string | null; data?: string | null; forma?: string | null; project_id: string | null; contact_id: string | null; supplier_id: string | null;
  /** Id do custo fixo que gerou esta ocorrência (só origem custo-fixo). */
  custo_fixo_id?: string | null;
};
export const pago = (f: { pago_em: string | null }) => !!f.pago_em;
/** Data de caixa: pago_em quando pago, vencimento quando a vencer.
 *  Sem nenhum dos dois (só acontece com compra sem vencimento e sem
 *  pagamento, quando a view ainda não devolve `data`), "" — que nunca
 *  casa com nenhum período, em vez de null que quebraria as contas. */
export const dataCaixa = (f: Fluxo): string => (f.data ? f.data.slice(0, 10) : f.pago_em ? f.pago_em.slice(0, 10) : f.vencimento ?? "");
export const atrasado = (f: Fluxo) => !f.pago_em && !!f.vencimento && f.vencimento < hoje();

// ---- memória de preços e indicadores de fornecedor ----
export type Compra = { id: string; project_id: string | null; supplier_id: string | null; item: string | null; fornecedor: string | null; qtd: number | string | null; unidade: string | null; custo: number | string | null; prazo: string | null; status: string | null; recebido_em: string | null; created_at: string; pago_em: string | null; venc_pagto: string | null; categoria?: string | null; nf?: string | null };
export const normItem = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export const precoUn = (c: Compra) => { const q = num(c.qtd), v = num(c.custo); return q > 0 && v > 0 ? v / q : 0; };

export type Memoria = { item: string; ultimo: { preco: number; fornecedor: string; data: string }; menor: { preco: number; fornecedor: string }; media: number; compras: number };
export function memoriaItem(compras: Compra[], nomes: Record<string, string>, item: string): Memoria | null {
  const k = normItem(item); if (!k) return null;
  const l = compras.filter(c => normItem(c.item) === k && precoUn(c) > 0).sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!l.length) return null;
  const nome = (c: Compra) => (c.supplier_id && nomes[c.supplier_id]) || c.fornecedor || "sem fornecedor";
  const menor = l.reduce((m, c) => (precoUn(c) < precoUn(m) ? c : m), l[0]);
  return { item: l[0].item ?? item, ultimo: { preco: precoUn(l[0]), fornecedor: nome(l[0]), data: l[0].created_at.slice(0, 10) }, menor: { preco: precoUn(menor), fornecedor: nome(menor) }, media: soma(l, precoUn) / l.length, compras: l.length };
}

export type StatsFornecedor = { id: string; n: number; gasto: number; ticket: number; abertas: number; atrasadas: number; prazoMedio: number | null; pontualidade: number | null; indicePreco: number | null; margemMedia: number | null; ultima: string | null; aPagar: number; itens: { item: string; n: number; media: number }[] };

// margemProj: margem (0..1) de cada projeto, quando há valor e custos conhecidos.
export function statsFornecedores(compras: Compra[], margemProj: Record<string, number>): Record<string, StatsFornecedor> {
  const por: Record<string, Compra[]> = {};
  compras.forEach(c => { if (c.supplier_id) (por[c.supplier_id] ??= []).push(c); });
  // menor preço por item entre fornecedores (para o índice de preço)
  const menorItem: Record<string, number> = {}; const fornDoItem: Record<string, Set<string>> = {};
  compras.forEach(c => { const k = normItem(c.item), p = precoUn(c); if (!k || !p || !c.supplier_id) return; menorItem[k] = Math.min(menorItem[k] ?? Infinity, p); (fornDoItem[k] ??= new Set()).add(c.supplier_id); });
  const out: Record<string, StatsFornecedor> = {};
  for (const [id, l] of Object.entries(por)) {
    const rec = l.filter(c => c.status === "recebido" && c.recebido_em);
    const prazos = rec.map(c => diasEntre(c.created_at, c.recebido_em!)).filter(d => d >= 0);
    const comPrazo = rec.filter(c => c.prazo); const noPrazo = comPrazo.filter(c => c.recebido_em!.slice(0, 10) <= c.prazo!);
    const idx: number[] = []; const porItem: Record<string, number[]> = {};
    l.forEach(c => { const k = normItem(c.item), p = precoUn(c); if (!k || !p) return; (porItem[k] ??= []).push(p); });
    for (const [k, ps] of Object.entries(porItem)) if ((fornDoItem[k]?.size ?? 0) >= 2 && menorItem[k] > 0) idx.push((soma(ps, x => x) / ps.length) / menorItem[k]);
    let pesoM = 0, somaM = 0; l.forEach(c => { const m = c.project_id ? margemProj[c.project_id] : undefined; if (m !== undefined && num(c.custo) > 0) { pesoM += num(c.custo); somaM += m * num(c.custo); } });
    const itens = Object.entries(porItem).map(([k, ps]) => ({ item: l.find(c => normItem(c.item) === k)?.item ?? k, n: ps.length, media: soma(ps, x => x) / ps.length })).sort((a, b) => b.n - a.n).slice(0, 5);
    out[id] = {
      id, n: l.length, gasto: soma(l, c => num(c.custo)), ticket: l.length ? soma(l, c => num(c.custo)) / l.length : 0,
      abertas: l.filter(c => c.status !== "recebido").length, atrasadas: l.filter(c => c.status !== "recebido" && c.prazo && c.prazo < hoje()).length,
      prazoMedio: prazos.length ? soma(prazos, x => x) / prazos.length : null, pontualidade: comPrazo.length ? noPrazo.length / comPrazo.length : null,
      indicePreco: idx.length ? soma(idx, x => x) / idx.length : null, margemMedia: pesoM > 0 ? somaM / pesoM : null,
      ultima: l.map(c => c.created_at).sort().at(-1)?.slice(0, 10) ?? null, aPagar: soma(l.filter(c => !c.pago_em), c => num(c.custo)), itens,
    };
  }
  return out;
}

// margem por projeto = (valor - custos lançados) / valor; só existe quando há valor e algum custo
export function margensProjetos(projetos: { id: string; value: number | string | null }[], custos: { project_id: string | null; valor: number }[]): Record<string, number> {
  const c: Record<string, number> = {}; custos.forEach(x => { if (x.project_id) c[x.project_id] = (c[x.project_id] ?? 0) + x.valor; });
  const m: Record<string, number> = {}; projetos.forEach(p => { const v = num(p.value); if (v > 0 && c[p.id] > 0) m[p.id] = (v - c[p.id]) / v; }); return m;
}
