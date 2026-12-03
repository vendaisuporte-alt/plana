"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { rent } from "@/lib/rent";
export function Rentabilidade({ org, p }: { org: string; p: any }) {
  const [r, setR] = useState<any>(null); const [x, setX] = useState({ compras: 0, horas: 0, hc: 0 });
  useEffect(() => { (async () => {
    const [q, c, t, o, pj] = await Promise.all([
      db().from("quotes").select("total,data").eq("project_id", p.id).eq("status", "aprovada").order("version", { ascending: false }).limit(1),
      db().from("purchase_orders").select("custo").eq("project_id", p.id), db().from("production_tasks").select("horas").eq("project_id", p.id),
      db().from("orgs").select("hora_custo").eq("id", org).single(), db().from("projects").select("value").eq("id", p.id).single()]);
    const compras = (c.data ?? []).reduce((s, a) => s + Number(a.custo ?? 0), 0), horas = (t.data ?? []).reduce((s, a) => s + Number(a.horas ?? 0), 0), hc = Number(o.data?.hora_custo ?? 0);
    setX({ compras, horas, hc });
    setR(q.data?.[0] ? rent({ value: Number(pj.data?.value ?? 0), quote: { total: Number(q.data[0].total), params: q.data[0].data.params }, compras, horas, horaCusto: hc }) : false);
  })(); }, [p.id]);
  return <details style={{ marginTop: 16 }}><summary><b>Rentabilidade</b> {r && <span className="m">margem real {(r.margemReal * 100).toFixed(1)}%</span>}</summary>
    {r === false ? <p className="m">Disponível depois da proposta aprovada.</p> : r && <>
      <p>Venda (com aditivos): <b>{brl(r.venda)}</b><br />Custo orçado: {brl(r.custoEst)}<br />Custo real: {brl(r.custoReal)} <span className="m">(compras {brl(x.compras)} + {x.horas} h × {brl(x.hc)})</span></p>
      <p>Margem orçada {(r.margemEst * 100).toFixed(1)}%, real <b style={{ color: r.margemReal < r.margemEst ? "#b3392b" : "inherit" }}>{(r.margemReal * 100).toFixed(1)}%</b>, desvio de custo {(r.desvio * 100).toFixed(0)}%.</p>
      <p className="m">Lance frete e montagem terceirizada em Compras, e defina o custo da hora em Resultados, para o número ficar completo.</p></>}</details>;
}
