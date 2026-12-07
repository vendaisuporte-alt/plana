"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { brl2, num } from "@/lib/gestao";
import { calcularOrcadoReal } from "@/lib/orcadoReal";

// Orçado × real do projeto: compara o valor orçado na última proposta com
// o que o projeto realmente custou, a partir só do que está registrado.
//  - Orçado: total e parâmetros da última proposta (qualquer status).
//  - Real: compras com custo (materiais e NF) + horas de produção × custo
//    da hora + lançamentos de saída do Financeiro vinculados ao projeto.
// Sem proposta não há "orçado"; sem registros não há "real" — a tela diz
// isso em vez de mostrar um zero enganoso. Substitui o antigo
// Rentabilidade, que ficava escondido num <details> e só abria depois da
// proposta aprovada; a regra de cálculo é a mesma, acrescida dos
// lançamentos de saída (antes o real ignorava o Financeiro).
const pct1 = (n: number | null) => (n == null ? "—" : `${(n * 100).toFixed(1)}%`);
const dif = (n: number | null, money = true) => {
  if (n == null) return "—";
  const s = money ? brl2(n) : `${(n * 100).toFixed(1)} p.p.`;
  return n > 0 ? `+${s}` : s;
};

export function OrcadoReal({ org, p }: { org: string; p: any }) {
  const [r, setR] = useState<ReturnType<typeof calcularOrcadoReal> | null>(null);
  const [meta, setMeta] = useState({ version: null as number | null, status: null as string | null, quoteTotal: 0, nCompras: 0, nComprasTotal: 0, horas: 0, horaCusto: 0, nOutros: 0 });
  useEffect(() => { (async () => {
    const [q, c, t, o, pj, f] = await Promise.all([
      db().from("quotes").select("total,data,version,status").eq("project_id", p.id).order("version", { ascending: false }).limit(1),
      db().from("purchase_orders").select("custo").eq("project_id", p.id),
      db().from("production_tasks").select("horas").eq("project_id", p.id),
      db().from("orgs").select("hora_custo").eq("id", org).single(),
      db().from("projects").select("value").eq("id", p.id).single(),
      db().from("fin_entries").select("valor").eq("project_id", p.id).eq("kind", "saida"),
    ]);
    const quote = q.data?.[0] ?? null;
    const compras = (c.data ?? []).map(a => num(a.custo));
    const horas = (t.data ?? []).reduce((s, a) => s + num(a.horas), 0);
    const horaCusto = num(o.data?.hora_custo);
    const outros = (f.data ?? []).map(a => num(a.valor));
    // Venda: projects.value (que já inclui os aditivos aprovados) SÓ
    // quando há proposta — sem proposta não há venda conhecida, e o
    // valor estimado que era digitado na criação não pode virar venda
    // (o real sem venda mostra "—", em vez de margem inventada).
    const venda = quote ? (num(pj.data?.value) || num(quote.total)) : 0;
    setMeta({
      version: quote?.version ?? null, status: quote?.status ?? null, quoteTotal: num(quote?.total),
      nCompras: compras.filter(v => v > 0).length, nComprasTotal: (c.data ?? []).length,
      horas, horaCusto, nOutros: outros.length,
    });
    setR(calcularOrcadoReal({
      venda, quoteTotal: quote ? num(quote.total) : null, quoteVersion: quote?.version ?? null, quoteStatus: quote?.status ?? null,
      params: quote?.data?.params ?? null,
      compras: compras.reduce((s, v) => s + v, 0), nCompras: compras.filter(v => v > 0).length,
      horas, horaCusto,
      outros: outros.reduce((s, v) => s + v, 0), nOutros: outros.length,
    }));
  })(); }, [p.id]);
  if (!r) return <p className="m">Carregando…</p>;
  const ruim = (n: number | null) => n != null && n < 0;
  return <div>
    <h3 style={{ marginTop: 0 }}>Orçado × real</h3>
    {meta.version != null
      ? <p className="m">Proposta v{meta.version}{meta.status ? ` · ${meta.status}` : ""} · {brl2(meta.quoteTotal)}</p>
      : <p className="m">Sem proposta gerada ainda — gere uma no Orçamento para comparar o previsto com o real.</p>}
    {!r.temOrcamento && !r.temReal && <p className="m">Ainda não dá para comparar: gere uma proposta no Orçamento e lance as compras e as horas do projeto.</p>}
    {(r.temOrcamento || r.temReal) && <div className="sc"><table><tbody>
      <tr><th></th><th>Orçado</th><th>Real</th><th>Diferença</th></tr>
      <tr><td>Venda</td><td>{r.venda > 0 ? brl2(r.venda) : "—"}</td><td>{r.venda > 0 ? brl2(r.venda) : "—"}</td><td className="m">mesma venda</td></tr>
      <tr><td>Custo</td><td>{r.custoOrcado != null ? brl2(r.custoOrcado) : "sem proposta"}</td><td>{r.temReal ? brl2(r.custoReal) : "sem registro"}</td><td>{r.desvioCusto != null ? `${r.desvioCusto > 0 ? "+" : ""}${(r.desvioCusto * 100).toFixed(0)}%` : "—"}</td></tr>
      <tr><td>Lucro</td><td>{r.lucroOrcado != null ? brl2(r.lucroOrcado) : "—"}</td><td>{r.lucroReal != null ? brl2(r.lucroReal) : "—"}</td><td style={ruim(r.difLucro) ? { color: "#b3392b" } : undefined}>{dif(r.difLucro)}</td></tr>
      <tr><td>Margem</td><td>{pct1(r.margemOrcada)}</td><td>{pct1(r.margemReal)}</td><td style={ruim(r.difMargem) ? { color: "#b3392b" } : undefined}>{dif(r.difMargem, false)}</td></tr>
    </tbody></table></div>}
    {r.temReal && <div style={{ marginTop: 12 }}>
      <b>Como o custo real foi calculado</b>
      <p className="m">Compras (materiais e NF): {brl2(r.detalhe.compras)} · {meta.nCompras} compra(s) com valor, de {meta.nComprasTotal} lançada(s).<br />
      Mão de obra: {meta.horas} h × {brl2(meta.horaCusto)}/h = {brl2(r.detalhe.maoObra)}.{r.horasSemCusto ? ` ${meta.horas} h registradas, mas o custo da hora não está definido em Resultados — a mão de obra não entrou no total.` : ""}<br />
      Outros lançamentos (Financeiro): {brl2(r.detalhe.outros)} · {meta.nOutros} lançamento(s) de saída vinculado(s) ao projeto.</p>
      <p className="m">Só entra no real o que está registrado. Frete e montagem terceirizada entram se lançados em Compras ou como lançamento de saída no Financeiro — não lance nos dois, para não contar duas vezes.</p>
    </div>}
    {!r.temReal && r.temOrcamento && <p className="m">Nenhum custo real registrado ainda — lance as compras em Produção → Compras e as horas em Produção, e os lançamentos de saída no Financeiro, para o real aparecer aqui.</p>}
  </div>;
}
