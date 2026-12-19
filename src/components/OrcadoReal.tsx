"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { brl2, num } from "@/lib/gestao";
import { calcularOrcadoReal } from "@/lib/orcadoReal";
import { calcularCustoPrevistoReal } from "@/lib/custo-previsto-real";

// Orçado × real do projeto: compara o valor orçado na última proposta com
// o que o projeto realmente custou, a partir só do que está registrado.
//  - Orçado: total e parâmetros da última proposta (qualquer status).
//  - Real: compras realizadas (pedido feito, recebido, pago ou com NF)
//    + horas de produção × custo da hora + lançamentos de saída do
//    Financeiro vinculados ao projeto (custo fixo da empresa fora).
// Abaixo da tabela, o custo previsto × realizado aberto por categoria
// (src/lib/custo-previsto-real.ts): previsto do custo direto da
// importação do Projetista + mão de obra da proposta, realizado das
// mesmas fontes do real acima — os totais reconciliam, nada é contado
// duas vezes. Compra ainda "a comprar" é lista (nasceu do previsto),
// não realizado: aparece à parte, com aviso.
// Sem proposta não há "orçado"; sem registros não há "real" — a tela diz
// isso em vez de mostrar um zero enganoso.
const pct1 = (n: number | null) => (n == null ? "—" : `${(n * 100).toFixed(1)}%`);
const dif = (n: number | null, money = true) => {
  if (n == null) return "—";
  const s = money ? brl2(n) : `${(n * 100).toFixed(1)} p.p.`;
  return n > 0 ? `+${s}` : s;
};

export function OrcadoReal({ org, p }: { org: string; p: any }) {
  const [r, setR] = useState<ReturnType<typeof calcularOrcadoReal> | null>(null);
  const [cp, setCp] = useState<ReturnType<typeof calcularCustoPrevistoReal> | null>(null);
  const [meta, setMeta] = useState({ version: null as number | null, status: null as string | null, quoteTotal: 0, nCompras: 0, nComprasTotal: 0, horas: 0, horaCusto: 0, nOutros: 0, fonteImportacao: "" });
  useEffect(() => { (async () => {
    const [q, c, t, o, pj, imp, pend] = await Promise.all([
      db().from("quotes").select("total,data,version,status").eq("project_id", p.id).order("version", { ascending: false }).limit(1),
      db().from("purchase_orders").select("item,categoria,unidade,custo,status,nf,pago_em").eq("project_id", p.id),
      db().from("production_tasks").select("horas").eq("project_id", p.id),
      db().from("orgs").select("hora_custo").eq("id", org).single(),
      db().from("projects").select("value").eq("id", p.id).single(),
      db().from("imports").select("data").eq("project_id", p.id).gt("rows", 0).order("created_at", { ascending: false }).limit(1),
      db().from("pendencias_obra").select("custo_adicional").eq("project_id", p.id),
    ]);
    // custo_fixo_id existe desde a migration 0020; sem ela, a consulta
    // falha e a tela segue sem a coluna (nenhum lançamento é fixo então).
    let f = await db().from("fin_entries").select("valor,descricao,categoria,custo_fixo_id").eq("project_id", p.id).eq("kind", "saida");
    if (f.error) f = await db().from("fin_entries").select("valor,descricao,categoria").eq("project_id", p.id).eq("kind", "saida");
    const quote = q.data?.[0] ?? null;
    const compras = c.data ?? [];
    const lancamentos = f.data ?? [];
    const horas = (t.data ?? []).reduce((s, a) => s + num(a.horas), 0);
    const horaCusto = num(o.data?.hora_custo);
    // Previsto direto: o custo da importação que gerou a proposta é o
    // previsto original; sem ele, o da última importação do Projetista.
    const custoQuote = quote?.data?.cost ?? null;
    const importacao = custoQuote ?? imp.data?.[0]?.data?.cost ?? null;
    const laborPrevisto = quote?.data?.labor != null ? num(quote.data.labor) : null;
    const pendenciasAdicional = (pend.data ?? []).reduce((s, x) => s + num(x.custo_adicional), 0);
    // Primeira passada só para separar o realizado (compras realizadas,
    // lançamentos do projeto) que alimenta o orçado × real; a segunda
    // recebe o custo orçado da proposta como previsto de reserva.
    const parcial = calcularCustoPrevistoReal({ importacao, laborPrevisto, custoOrcadoProposta: null, compras, lancamentos, horas, horaCusto, pendenciasAdicional });
    // Venda: projects.value (que já inclui os aditivos aprovados) SÓ
    // quando há proposta — sem proposta não há venda conhecida, e o
    // valor estimado que era digitado na criação não pode virar venda
    // (o real sem venda mostra "—", em vez de margem inventada).
    const venda = quote ? (num(pj.data?.value) || num(quote.total)) : 0;
    const orcado = calcularOrcadoReal({
      venda, quoteTotal: quote ? num(quote.total) : null, quoteVersion: quote?.version ?? null, quoteStatus: quote?.status ?? null,
      params: quote?.data?.params ?? null,
      compras: parcial.comprasRealizadas, nCompras: parcial.nComprasRealizadas,
      horas, horaCusto,
      outros: parcial.lancamentosTotal, nOutros: parcial.nLancamentos,
    });
    setMeta({
      version: quote?.version ?? null, status: quote?.status ?? null, quoteTotal: num(quote?.total),
      nCompras: parcial.nComprasRealizadas, nComprasTotal: compras.length,
      horas, horaCusto, nOutros: parcial.nLancamentos,
      fonteImportacao: custoQuote ? "custo direto da importação que gerou a proposta" : "custo direto da última importação do Projetista",
    });
    setR(orcado);
    setCp(calcularCustoPrevistoReal({ importacao, laborPrevisto, custoOrcadoProposta: orcado.custoOrcado, compras, lancamentos, horas, horaCusto, pendenciasAdicional }));
  })(); }, [p.id]);
  if (!r || !cp) return <p className="m">Carregando…</p>;
  const ruim = (n: number | null) => n != null && n < 0;
  const linhas = cp.categorias.filter(l => l.previsto != null || l.realizado > 0);
  const difPrevistoProposta = cp.previstoFonte === "importacao" && cp.previstoTotal != null && r.custoOrcado != null && Math.abs(cp.previstoTotal - r.custoOrcado) > 1
    ? cp.previstoTotal - r.custoOrcado : null;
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

    {(cp.temPrevisto || cp.temRealizado || cp.aComprar.n > 0) && <div style={{ marginTop: 16 }}>
      <b>Custo previsto × realizado por categoria</b>
      <p className="m">{cp.previstoFonte === "importacao"
        ? `Previsto: ${meta.fonteImportacao}${cp.laborPrevistoInformado ? " + mão de obra da proposta" : ""}.`
        : cp.previstoFonte === "proposta"
          ? "Sem importação do Projetista neste projeto: o previsto é o custo orçado da proposta, sem abertura por categoria."
          : "Sem proposta nem importação: ainda não há custo previsto para comparar."}
      {difPrevistoProposta != null && <> O previsto direto ({brl2(cp.previstoTotal!)}) difere do custo orçado da proposta ({brl2(r.custoOrcado!)}) em {dif(difPrevistoProposta)} — a margem acima segue a proposta.</>}</p>
      <div className="sc"><table><tbody>
        <tr><th>Categoria</th><th>Previsto</th><th>Realizado</th><th>Desvio</th></tr>
        {linhas.map(l => <tr key={l.id}>
          <td>{l.rotulo}</td>
          <td>{l.previsto != null ? brl2(l.previsto) : "—"}</td>
          <td>{l.realizado > 0 ? brl2(l.realizado) : "—"}</td>
          <td style={l.desvio != null && l.desvio > 0 ? { color: "#b3392b" } : undefined}>{l.desvio != null ? `${dif(l.desvio)} (${l.desvioPct! > 0 ? "+" : ""}${(l.desvioPct! * 100).toFixed(0)}%)` : "—"}</td>
        </tr>)}
        <tr><td><b>Total</b></td>
          <td><b>{cp.previstoTotal != null ? brl2(cp.previstoTotal) : "—"}</b></td>
          <td><b>{cp.temRealizado ? brl2(cp.realizadoTotal) : "sem registro"}</b></td>
          <td style={cp.desvioTotal != null && cp.desvioTotal > 0 ? { color: "#b3392b" } : undefined}><b>{cp.desvioTotal != null ? `${dif(cp.desvioTotal)} (${cp.desvioPctTotal! > 0 ? "+" : ""}${(cp.desvioPctTotal! * 100).toFixed(0)}%)` : "—"}</b></td></tr>
      </tbody></table></div>
      {cp.previstoParcial && <p className="m">⚠ Previsto parcial: {cp.semPreco.length ? `sem preço cadastrado para ${cp.semPreco.join(", ")}` : ""}{cp.semPreco.length && cp.fitaSemPreco ? " e " : ""}{cp.fitaSemPreco ? "fita de borda sem preço por metro" : ""} — esse custo não entrou no previsto, então o desvio pode parecer maior. Cadastre os preços em Gestão → Materiais.</p>}
      {cp.previstoFonte === "importacao" && !cp.laborPrevistoInformado && <p className="m">Mão de obra prevista não informada na proposta — o previsto é só o custo direto da importação.</p>}
      {cp.aComprar.n > 0 && <p className="m">{brl2(cp.aComprar.total)} em {cp.aComprar.n} compra(s) ainda “a comprar” não entraram no realizado — é a lista de compras, ainda não é custo. Ao fazer o pedido ou receber, mude o status em Produção → Compras e o valor passa a contar (ajuste o custo para o valor real da compra).</p>}
      {cp.comprasSemCusto > 0 && <p className="m">{cp.comprasSemCusto} compra(s) sem custo lançado — não entraram no realizado.</p>}
      {cp.horasSemCusto && !r.temReal && <p className="m">{meta.horas} h registradas, mas o custo da hora não está definido em Resultados — a mão de obra não entrou no realizado.</p>}
      {cp.fixosExcluidos.n > 0 && <p className="m">{brl2(cp.fixosExcluidos.total)} de custo fixo da empresa ficou fora do custo do projeto.</p>}
      {cp.pendenciasAdicional > 0 && <p className="m">{brl2(cp.pendenciasAdicional)} de custo adicional em pendências de obra não entrou aqui — ele vira custo quando virar compra ou lançamento, e aditivo aprovado entra na venda. Contar os dois seria contar duas vezes.</p>}
      <p className="m">Terceirização/corte (central, CorteCloud) só entra quando o valor é registrado em Compras ou como lançamento de saída no Financeiro — a exportação para a central não guarda custo. Não lance o mesmo custo nos dois lugares.</p>
    </div>}

    {r.temReal && <div style={{ marginTop: 12 }}>
      <b>Como o custo real foi calculado</b>
      <p className="m">Compras realizadas (pedido feito, recebido, pago ou com NF): {brl2(r.detalhe.compras)} · {meta.nCompras} de {meta.nComprasTotal} compra(s) lançada(s).<br />
      Mão de obra: {meta.horas} h × {brl2(meta.horaCusto)}/h = {brl2(r.detalhe.maoObra)}.{r.horasSemCusto ? ` ${meta.horas} h registradas, mas o custo da hora não está definido em Resultados — a mão de obra não entrou no total.` : ""}<br />
      Outros lançamentos (Financeiro): {brl2(r.detalhe.outros)} · {meta.nOutros} lançamento(s) de saída vinculado(s) ao projeto.</p>
      <p className="m">Só entra no real o que está registrado. Frete e montagem terceirizada entram se lançados em Compras ou como lançamento de saída no Financeiro — não lance nos dois, para não contar duas vezes.</p>
    </div>}
    {!r.temReal && r.temOrcamento && <p className="m">Nenhum custo real registrado ainda — lance as compras em Produção → Compras (e mude o status para pedido feito/recebido), as horas em Produção, e os lançamentos de saída no Financeiro, para o real aparecer aqui.</p>}
  </div>;
}
