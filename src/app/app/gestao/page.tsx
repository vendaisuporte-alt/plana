"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { brl, STAGES } from "@/lib/pricing";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Fluxo, hoje, mesDe, addMeses, nomeMes, num, soma, dataCaixa, atrasado, dataBR, diasEntre } from "@/lib/gestao";

export default function Painel() {
  const { org, ready } = useGestaoOrg();
  const [fl, setFl] = useState<Fluxo[]>([]); const [ps, setPs] = useState<any[]>([]); const [cs, setCs] = useState<any[]>([]); const [it, setIt] = useState<any[]>([]); const [err, setErr] = useState("");
  useEffect(() => { if (!org) return; (async () => {
    const [a, b, c, e] = await Promise.all([
      db().from("v_fluxo").select("*").eq("org_id", org),
      db().from("projects").select("id,title,stage,value,due_date,contact_id,contacts(name)").eq("org_id", org),
      db().from("purchase_orders").select("id,item,prazo,status,fornecedor").eq("org_id", org).neq("status", "recebido"),
      db().from("interactions").select("contact_id,created_at").eq("org_id", org).not("contact_id", "is", null).order("created_at", { ascending: false }),
    ]);
    const bad = [a, b, c, e].find(x => x.error); if (bad?.error) setErr(bad.error.message);
    setFl((a.data ?? []) as Fluxo[]); setPs(b.data ?? []); setCs(c.data ?? []); setIt(e.data ?? []);
  })(); }, [org]);
  if (!ready) return <div>Carregando…</div>;
  if (!org) return <div className="card">Crie sua empresa primeiro em <Link href="/app">/app</Link>.</div>;

  const mes = mesDe(hoje());
  const noMes = (f: Fluxo) => mesDe(dataCaixa(f)) === mes;
  const recebido = soma(fl.filter(f => f.kind === "entrada" && f.pago_em && noMes(f)), f => num(f.valor));
  const pagoMes = soma(fl.filter(f => f.kind === "saida" && f.pago_em && noMes(f)), f => num(f.valor));
  const abertoRec = fl.filter(f => f.kind === "entrada" && !f.pago_em), abertoPag = fl.filter(f => f.kind === "saida" && !f.pago_em);
  const vencRec = abertoRec.filter(atrasado), vencPag = abertoPag.filter(atrasado);
  const pipeline = soma(ps.filter(p => ["lead", "visita", "orcamento"].includes(p.stage ?? "lead")), p => num(p.value));

  const meses = [-3, -2, -1, 0, 1, 2].map(n => addMeses(mes, n));
  const serie = meses.map(m => ({ m, e: soma(fl.filter(f => f.kind === "entrada" && mesDe(dataCaixa(f)) === m), f => num(f.valor)), s: soma(fl.filter(f => f.kind === "saida" && mesDe(dataCaixa(f)) === m), f => num(f.valor)) }));
  const max = Math.max(1, ...serie.flatMap(x => [x.e, x.s]));

  const alertas: { t: string; h: string; cor: "r" | "y" }[] = [];
  if (vencRec.length) alertas.push({ t: `${vencRec.length} recebimento(s) vencido(s): ${brl(soma(vencRec, f => num(f.valor)))}`, h: "/app/gestao/financeiro", cor: "r" });
  if (vencPag.length) alertas.push({ t: `${vencPag.length} conta(s) a pagar vencida(s): ${brl(soma(vencPag, f => num(f.valor)))}`, h: "/app/gestao/financeiro", cor: "r" });
  const comprasAtr = cs.filter(c => c.prazo && c.prazo < hoje());
  if (comprasAtr.length) alertas.push({ t: `${comprasAtr.length} compra(s) com entrega atrasada (${comprasAtr.slice(0, 2).map(c => c.item).join(", ")}${comprasAtr.length > 2 ? "…" : ""})`, h: "/app/gestao/compras", cor: "y" });
  const prazoProx = ps.filter(p => p.due_date && p.stage !== "posvenda" && diasEntre(hoje(), p.due_date) <= 7);
  prazoProx.slice(0, 4).forEach(p => alertas.push({ t: `Projeto "${p.title}" com prazo ${dataBR(p.due_date)}${p.due_date < hoje() ? " (vencido)" : ""}`, h: `/app/projetos/${p.id}`, cor: p.due_date < hoje() ? "r" : "y" }));
  const ultimo: Record<string, string> = {}; it.forEach(i => { if (i.contact_id && !ultimo[i.contact_id]) ultimo[i.contact_id] = i.created_at; });
  ps.filter(p => p.contact_id && p.stage !== "posvenda" && ultimo[p.contact_id] && diasEntre(ultimo[p.contact_id], hoje()) > 30).slice(0, 4)
    .forEach(p => alertas.push({ t: `${p.contacts?.name ?? "Cliente"} sem contato há ${diasEntre(ultimo[p.contact_id], hoje())} dias (projeto "${p.title}")`, h: `/app/gestao/clientes/${p.contact_id}`, cor: "y" }));

  return <div>
    <h1>Gestão do negócio</h1>
    {err && <div className="card bad">Não foi possível carregar tudo: {err}. Se a mensagem citar <code>v_fluxo</code>, rode a migração <code>supabase/0007_gestao.sql</code> no Supabase.</div>}
    <div className="g" style={{ marginBottom: 12 }}>
      <div className="kpi"><span>Recebido no mês</span><b className="ok">{brl(recebido)}</b></div>
      <div className="kpi"><span>Pago no mês</span><b>{brl(pagoMes)}</b></div>
      <div className="kpi"><span>Resultado do mês</span><b className={recebido - pagoMes < 0 ? "bad" : "ok"}>{brl(recebido - pagoMes)}</b></div>
      <div className="kpi"><span>A receber (em aberto)</span><b>{brl(soma(abertoRec, f => num(f.valor)))}</b><span className={vencRec.length ? "bad" : ""}>{vencRec.length ? `${brl(soma(vencRec, f => num(f.valor)))} vencido` : "nada vencido"}</span></div>
      <div className="kpi"><span>A pagar (em aberto)</span><b>{brl(soma(abertoPag, f => num(f.valor)))}</b><span className={vencPag.length ? "bad" : ""}>{vencPag.length ? `${brl(soma(vencPag, f => num(f.valor)))} vencido` : "nada vencido"}</span></div>
      <div className="kpi"><span>Pipeline (lead a orçamento)</span><b>{brl(pipeline)}</b></div>
    </div>

    <div className="card"><h3>Atenção agora</h3>
      {!alertas.length && <p className="m">Nada pendente. Tudo em dia.</p>}
      {alertas.map((a, i) => <p key={i} style={{ margin: "4px 0" }}><span className={`tag ${a.cor}`}>{a.cor === "r" ? "urgente" : "atenção"}</span> <Link className="lnk" href={a.h}>{a.t}</Link></p>)}
    </div>

    <div className="card"><h3>Fluxo de caixa: 3 meses atrás, mês atual e 2 à frente</h3>
      <p className="m">Verde: entradas. Vermelho: saídas. Meses pagos usam a data do pagamento; o que está em aberto usa o vencimento (previsão).</p>
      <div className="sc"><table><thead><tr><th>Mês</th><th style={{ width: "46%" }}>Entradas e saídas</th><th className="n">Entradas</th><th className="n">Saídas</th><th className="n">Saldo</th></tr></thead><tbody>
        {serie.map(x => <tr key={x.m}><td>{nomeMes(x.m)}{x.m > mes ? <span className="m"> (previsto)</span> : x.m === mes ? <b> (atual)</b> : ""}</td>
          <td><div className="bar" style={{ width: `${(x.e / max) * 100}%` }} /><div className="bar s" style={{ width: `${(x.s / max) * 100}%`, marginTop: 2 }} /></td>
          <td className="n">{brl(x.e)}</td><td className="n">{brl(x.s)}</td><td className={`n ${x.e - x.s < 0 ? "bad" : "ok"}`}>{brl(x.e - x.s)}</td></tr>)}
      </tbody></table></div>
    </div>

    <div className="card"><h3>Funil de projetos</h3>
      <div className="g">{STAGES.map(([k, l]) => { const l2 = ps.filter(p => (p.stage ?? "lead") === k); return <div key={k} className="kpi"><span>{l}</span><b>{l2.length}</b><span>{brl(soma(l2, p => num(p.value)))}</span></div>; })}</div>
    </div>
  </div>;
}
