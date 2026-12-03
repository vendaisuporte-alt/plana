"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";
import { brl } from "@/lib/pricing";
import { rent } from "@/lib/rent";
import Nav from "@/components/Nav";
export default function Resultados() {
  const { org, role, ready } = useOrg(); const [rows, setRows] = useState<any[]>([]); const [hc, setHc] = useState("0");
  const load = async () => {
    if (!org) return;
    const [p, q, c, t, o] = await Promise.all([db().from("projects").select("id,title,value,contacts(name)").eq("org_id", org),
      db().from("quotes").select("project_id,total,data,version").eq("org_id", org).eq("status", "aprovada").order("version"),
      db().from("purchase_orders").select("project_id,custo").eq("org_id", org), db().from("production_tasks").select("project_id,horas").eq("org_id", org),
      db().from("orgs").select("hora_custo").eq("id", org).single()]);
    const h = Number(o.data?.hora_custo ?? 0); setHc(String(h));
    const sum = (a: any[] | null, id: string, k: string) => (a ?? []).filter(x => x.project_id === id).reduce((s, x) => s + Number(x[k] ?? 0), 0);
    setRows((p.data ?? []).map((x: any) => { const qq = (q.data ?? []).filter(y => y.project_id === x.id).at(-1); if (!qq) return null;
      return { ...x, ...rent({ value: Number(x.value ?? 0), quote: { total: Number(qq.total), params: qq.data.params }, compras: sum(c.data, x.id, "custo"), horas: sum(t.data, x.id, "horas"), horaCusto: h }) }; }).filter(Boolean));
  };
  useEffect(() => { load(); }, [org]);
  if (!ready) return <div className="w">Carregando…</div>;
  const com = rows.filter(r => r.custoReal > 0), med = com.length ? com.reduce((s, r) => s + r.desvio, 0) / com.length : 0;
  return <div className="w"><h1>Resultados</h1><Nav />
    <div className="card"><label className="m">Custo da hora de fábrica (R$){role !== "dono" && " (só o dono edita)"}</label>
      <div className="g" style={{ gridTemplateColumns: "160px auto" }}><input disabled={role !== "dono"} value={hc} onChange={e => setHc(e.target.value)} />
        <button disabled={role !== "dono"} onClick={async () => { const r = await db().from("orgs").update({ hora_custo: parseFloat(hc.replace(",", ".")) || 0 }).eq("id", org!); alert(r.error ? r.error.message : "Salvo"); load(); }}>Salvar</button></div></div>
    {com.length > 0 && <div className="card"><b>Desvio médio de custo: {(med * 100).toFixed(0)}%</b> <span className="m">em {com.length} projetos com custos lançados. {med > 0.05 ? "Os custos reais estão acima do orçado: reveja a tabela de custos ou a margem." : "Orçamento dentro do esperado."}</span></div>}
    <div className="card sc"><table><tbody><tr><th>Projeto</th><th>Venda</th><th>Custo orçado</th><th>Custo real</th><th>Margem orçada</th><th>Margem real</th></tr>
      {rows.map(r => <tr key={r.id}><td>{r.contacts?.name}: {r.title}</td><td>{brl(r.venda)}</td><td>{brl(r.custoEst)}</td><td>{brl(r.custoReal)}</td><td>{(r.margemEst * 100).toFixed(1)}%</td>
        <td style={{ color: r.margemReal < r.margemEst ? "#b3392b" : "inherit" }}>{(r.margemReal * 100).toFixed(1)}%</td></tr>)}</tbody></table>
      {!rows.length && <p className="m">Nenhum projeto com proposta aprovada ainda.</p>}</div></div>;
}
