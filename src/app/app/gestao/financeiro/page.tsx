"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Fluxo, CAT_ENTRADA, CAT_SAIDA, FORMAS, hoje, n2, num, soma, mesDe, addMeses, addMesData, dataBR, brl2, dataCaixa, atrasado, pct } from "@/lib/gestao";

const PER: [string, string][] = [["mes", "Mês atual"], ["ant", "Mês anterior"], ["tri", "Últimos 3 meses"], ["ano", "Ano atual"], ["tudo", "Tudo"]];
const faixa = (p: string): [string, string] => {
  const m = mesDe(hoje());
  if (p === "mes") return [`${m}-01`, `${m}-31`]; if (p === "ant") { const a = addMeses(m, -1); return [`${a}-01`, `${a}-31`]; }
  if (p === "tri") return [`${addMeses(m, -2)}-01`, `${m}-31`]; if (p === "ano") return [`${m.slice(0, 4)}-01-01`, `${m.slice(0, 4)}-12-31`];
  return ["0000-01-01", "9999-12-31"];
};
const NOVO = { kind: "saida", categoria: "Aluguel e condomínio", descricao: "", valor: "", vencimento: hoje(), forma: "", pago: false, project_id: "", contact_id: "", supplier_id: "", repete: "1" };

export default function Financeiro() {
  const { org, ready } = useGestaoOrg();
  const [fl, setFl] = useState<Fluxo[]>([]); const [ps, setPs] = useState<any[]>([]); const [cs, setCs] = useState<any[]>([]); const [fs, setFs] = useState<any[]>([]); const [err, setErr] = useState("");
  const [per, setPer] = useState("mes"); const [tipo, setTipo] = useState("todos"); const [sit, setSit] = useState("todos"); const [f, setF] = useState(NOVO);
  const load = async () => {
    if (!org) return;
    const [a, b, c, d] = await Promise.all([
      db().from("v_fluxo").select("*").eq("org_id", org), db().from("projects").select("id,title,value").eq("org_id", org),
      db().from("contacts").select("id,name").eq("org_id", org), db().from("suppliers").select("id,name").eq("org_id", org),
    ]);
    const bad = [a, b, c, d].find(x => x.error); setErr(bad?.error?.message ?? "");
    setFl((a.data ?? []) as Fluxo[]); setPs(b.data ?? []); setCs(c.data ?? []); setFs(d.data ?? []);
  };
  useEffect(() => { load(); }, [org]);

  const [de, ate] = faixa(per);
  const vis = useMemo(() => fl.filter(x => { const d = dataCaixa(x); return d >= de && d <= ate && (tipo === "todos" || x.kind === tipo) && (sit === "todos" || (sit === "abertos" ? !x.pago_em : !!x.pago_em)); }).sort((a, b) => dataCaixa(b).localeCompare(dataCaixa(a))), [fl, de, ate, tipo, sit]);
  const ent = vis.filter(x => x.kind === "entrada"), sai = vis.filter(x => x.kind === "saida");
  const recebido = soma(ent.filter(x => x.pago_em), x => num(x.valor)), pagoV = soma(sai.filter(x => x.pago_em), x => num(x.valor));
  const prevM = addMeses(mesDe(hoje()), -1); const prev = (k: string) => soma(fl.filter(x => x.kind === k && x.pago_em && mesDe(dataCaixa(x)) === prevM), x => num(x.valor));
  const cats = useMemo(() => { const m: Record<string, number> = {}; sai.forEach(x => { m[x.categoria] = (m[x.categoria] ?? 0) + num(x.valor); }); return Object.entries(m).sort((a, b) => b[1] - a[1]); }, [sai]);
  const totSai = soma(sai, x => num(x.valor)), maxCat = Math.max(1, ...cats.map(c => c[1]));
  const nome = (l: any[], id: string | null) => l.find(x => x.id === id)?.name as string | undefined;

  const rent = useMemo(() => ps.map(p => {
    const doP = fl.filter(x => x.project_id === p.id), custos = soma(doP.filter(x => x.kind === "saida"), x => num(x.valor)), rec = soma(doP.filter(x => x.kind === "entrada" && x.pago_em), x => num(x.valor));
    const v = num(p.value); return { p, v, custos, rec, aReceber: soma(doP.filter(x => x.kind === "entrada" && !x.pago_em), x => num(x.valor)), margem: v > 0 && custos > 0 ? (v - custos) / v : null, caixa: rec - soma(doP.filter(x => x.kind === "saida" && x.pago_em), x => num(x.valor)) };
  }).filter(r => r.v > 0 || r.custos > 0 || r.rec > 0).sort((a, b) => (a.margem ?? 9) - (b.margem ?? 9)), [ps, fl]);

  async function baixa(x: Fluxo, desfazer = false) {
    const agora = desfazer ? null : new Date().toISOString();
    const r = x.origem === "recebimento" ? await db().from("payments").update({ status: desfazer ? "pendente" : "pago", pago_em: agora }).eq("id", x.id)
      : x.origem === "compra" ? await db().from("purchase_orders").update({ pago_em: agora }).eq("id", x.id) : await db().from("fin_entries").update({ pago_em: agora }).eq("id", x.id);
    if (r.error) return alert(r.error.message);
    if (x.origem === "recebimento" && !desfazer && x.project_id) await db().from("timeline_events").insert({ org_id: org, project_id: x.project_id, kind: "pagamento", title: `Pago: ${x.descricao} (${brl(num(x.valor))})` });
    load();
  }
  async function apagar(x: Fluxo) { if (!confirm(`Apagar o lançamento "${x.descricao}"?`)) return; const r = await db().from("fin_entries").delete().eq("id", x.id); if (r.error) return alert(r.error.message); load(); }
  async function add() {
    const v = n2(f.valor), n = Math.min(60, Math.max(1, parseInt(f.repete) || 1));
    if (!org || !f.descricao.trim() || v <= 0) return alert("Informe descrição e valor maior que zero.");
    const rows = Array.from({ length: n }, (_, i) => ({ org_id: org, kind: f.kind, categoria: f.categoria, descricao: n > 1 ? `${f.descricao.trim()} (${i + 1}/${n})` : f.descricao.trim(), valor: v, vencimento: addMesData(f.vencimento, i), forma: f.forma || null,
      pago_em: i === 0 && f.pago ? new Date().toISOString() : null, project_id: f.project_id || null, contact_id: f.kind === "entrada" && f.contact_id ? f.contact_id : null, supplier_id: f.kind === "saida" && f.supplier_id ? f.supplier_id : null }));
    const r = await db().from("fin_entries").insert(rows); if (r.error) return alert(r.error.message);
    setF({ ...NOVO, kind: f.kind, categoria: f.categoria }); load();
  }
  function csv() {
    const esc = (s: any) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const linhas = [["Data", "Tipo", "Categoria", "Descrição", "Valor", "Situação", "Vencimento", "Pago em"].map(esc).join(";"),
      ...vis.map(x => [dataCaixa(x), x.kind, x.categoria, x.descricao, num(x.valor).toFixed(2).replace(".", ","), x.pago_em ? "pago" : atrasado(x) ? "vencido" : "em aberto", x.vencimento, x.pago_em?.slice(0, 10) ?? ""].map(esc).join(";"))];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + linhas.join("\n")], { type: "text/csv;charset=utf-8" })); a.download = `financeiro-${per}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }
  if (!ready) return <div>Carregando…</div>;
  const catsForm = f.kind === "entrada" ? CAT_ENTRADA : CAT_SAIDA;

  return <div>
    <h1>Financeiro</h1>
    {err && <div className="card bad">{err}. Se citar <code>v_fluxo</code> ou <code>fin_entries</code>, rode a migração <code>supabase/0007_gestao.sql</code>.</div>}
    <div className="row">
      <label>Período<select value={per} onChange={e => setPer(e.target.value)}>{PER.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Tipo<select value={tipo} onChange={e => setTipo(e.target.value)}><option value="todos">Entradas e saídas</option><option value="entrada">Só entradas</option><option value="saida">Só saídas</option></select></label>
      <label>Situação<select value={sit} onChange={e => setSit(e.target.value)}><option value="todos">Todas</option><option value="abertos">Em aberto</option><option value="pagos">Pagas</option></select></label>
      <button className="s" onClick={csv}>Exportar CSV</button>
    </div>
    <div className="g" style={{ marginBottom: 12 }}>
      <div className="kpi"><span>Recebido</span><b className="ok">{brl(recebido)}</b><span>previsto no período: {brl(soma(ent, x => num(x.valor)))}</span></div>
      <div className="kpi"><span>Pago</span><b>{brl(pagoV)}</b><span>previsto no período: {brl(totSai)}</span></div>
      <div className="kpi"><span>Resultado realizado</span><b className={recebido - pagoV < 0 ? "bad" : "ok"}>{brl(recebido - pagoV)}</b>{per === "mes" && <span>mês anterior: {brl(prev("entrada") - prev("saida"))}</span>}</div>
      <div className="kpi"><span>Margem realizada</span><b>{recebido > 0 ? pct((recebido - pagoV) / recebido) : "-"}</b></div>
    </div>

    <div className="card"><h3>Novo lançamento</h3>
      <div className="row">
        <label>Tipo<select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value, categoria: (e.target.value === "entrada" ? CAT_ENTRADA : CAT_SAIDA)[0] })}><option value="saida">Despesa (saída)</option><option value="entrada">Receita (entrada)</option></select></label>
        <label>Categoria<select value={f.categoria} onChange={e => setF({ ...f, categoria: e.target.value })}>{catsForm.map(c => <option key={c}>{c}</option>)}</select></label>
        <label style={{ flex: 2 }}>Descrição<input value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} placeholder="Ex.: aluguel da oficina" /></label>
        <label>Valor (R$)<input value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} /></label>
        <label>Vencimento<input type="date" value={f.vencimento} onChange={e => setF({ ...f, vencimento: e.target.value })} /></label>
      </div>
      <div className="row">
        <label>Forma<select value={f.forma} onChange={e => setF({ ...f, forma: e.target.value })}><option value="">-</option>{FORMAS.map(c => <option key={c}>{c}</option>)}</select></label>
        <label>Projeto (opcional)<select value={f.project_id} onChange={e => setF({ ...f, project_id: e.target.value })}><option value="">Despesa geral</option>{ps.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
        {f.kind === "entrada" ? <label>Cliente (opcional)<select value={f.contact_id} onChange={e => setF({ ...f, contact_id: e.target.value })}><option value="">-</option>{cs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          : <label>Fornecedor (opcional)<select value={f.supplier_id} onChange={e => setF({ ...f, supplier_id: e.target.value })}><option value="">-</option>{fs.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        <label>Repetir por (meses)<input value={f.repete} onChange={e => setF({ ...f, repete: e.target.value })} /></label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: "0 0 auto" }}><input type="checkbox" style={{ width: "auto" }} checked={f.pago} onChange={e => setF({ ...f, pago: e.target.checked })} /> já foi pago</label>
        <button onClick={add}>Lançar</button>
      </div>
    </div>

    <div className="card sc"><h3>Lançamentos ({vis.length})</h3>
      <table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Vínculo</th><th className="n">Valor</th><th>Situação</th><th></th></tr></thead><tbody>
        {vis.map(x => <tr key={`${x.origem}-${x.id}`}>
          <td className="m">{dataBR(dataCaixa(x))}</td><td>{x.descricao} <span className="tag">{x.origem === "recebimento" ? "projeto" : x.origem === "compra" ? "compra" : "avulso"}</span></td><td className="m">{x.categoria}</td>
          <td className="m">{x.project_id ? <Link className="lnk" href={`/app/projetos/${x.project_id}`}>{nome(ps.map(p => ({ id: p.id, name: p.title })), x.project_id) ?? "projeto"}</Link> : ""}{nome(cs, x.contact_id) ?? nome(fs, x.supplier_id) ?? ""}</td>
          <td className={`n ${x.kind === "entrada" ? "ok" : ""}`}>{x.kind === "entrada" ? "+" : "-"}{brl2(num(x.valor))}</td>
          <td>{x.pago_em ? <span className="tag g">{x.kind === "entrada" ? "recebido" : "pago"}</span> : atrasado(x) ? <span className="tag r">vencido</span> : <span className="tag y">em aberto</span>}</td>
          <td className="n">{x.pago_em ? <button className="s" onClick={() => baixa(x, true)}>Desfazer</button> : <button className="s" onClick={() => baixa(x)}>{x.kind === "entrada" ? "Receber" : "Pagar"}</button>} {x.origem === "lancamento" && <button className="s" onClick={() => apagar(x)} title="Apagar">×</button>}</td></tr>)}
        {!vis.length && <tr><td colSpan={7} className="m">Nada neste filtro.</td></tr>}
      </tbody></table>
    </div>

    <div className="card"><h3>Para onde vai o dinheiro (saídas do período)</h3>
      {cats.map(([c, v]) => <div key={c} style={{ margin: "6px 0" }}><div style={{ display: "flex", justifyContent: "space-between" }}><span>{c}</span><span>{brl2(v)} <span className="m">({pct(v / (totSai || 1))})</span></span></div><div className="bar s" style={{ width: `${(v / maxCat) * 100}%` }} /></div>)}
      {!cats.length && <p className="m">Sem saídas no período.</p>}
    </div>

    <div className="card sc"><h3>Rentabilidade por projeto</h3>
      <p className="m" style={{ margin: 0 }}>Margem = (valor do projeto − todos os custos ligados a ele) ÷ valor. Mostra onde o dinheiro está sobrando ou faltando.</p>
      <table><thead><tr><th>Projeto</th><th className="n">Valor</th><th className="n">Custos</th><th className="n">Margem</th><th className="n">Recebido</th><th className="n">A receber</th><th className="n">Caixa do projeto</th></tr></thead><tbody>
        {rent.map(r => <tr key={r.p.id}><td><Link className="lnk" href={`/app/projetos/${r.p.id}`}>{r.p.title}</Link></td><td className="n">{brl(r.v)}</td><td className="n">{brl(r.custos)}</td>
          <td className={`n ${r.margem !== null && r.margem < 0.15 ? "bad" : ""}`}>{r.margem !== null ? pct(r.margem) : "-"}</td><td className="n">{brl(r.rec)}</td><td className="n">{brl(r.aReceber)}</td><td className={`n ${r.caixa < 0 ? "bad" : ""}`}>{brl(r.caixa)}</td></tr>)}
        {!rent.length && <tr><td colSpan={7} className="m">Sem dados ainda.</td></tr>}
      </tbody></table>
    </div>
  </div>;
}
