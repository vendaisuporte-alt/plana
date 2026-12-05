"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { STAGES, brl } from "@/lib/pricing";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Skeleton } from "@/components/ui";
import { Fluxo, hoje, num, soma, dataCaixa, atrasado } from "@/lib/gestao";

export default function GestaoPainel() {
  const { org } = useGestaoOrg();
  const [l, setL] = useState<Fluxo[] | null>(null); const [contatos, setContatos] = useState(0);
  const [ps, setPs] = useState<any[]>([]); const [msg, setMsg] = useState("");
  useEffect(() => { if (!org) return;
    Promise.all([
      db().from("v_fluxo").select("*").eq("org_id", org).order("data", { ascending: false }).limit(200),
      db().from("contacts").select("id", { count: "exact", head: true }).eq("org_id", org),
      db().from("projects").select("id,title,stage,contacts(name)").eq("org_id", org).order("created_at", { ascending: false }).limit(8),
    ]).then(([a, b, c]) => {
      if (a.error) setMsg(a.error.message); setL((a.data ?? []) as Fluxo[]); setContatos(b.count ?? 0); setPs(c.data ?? []);
    });
  }, [org]);
  const h = hoje(); const prox = (d: number) => { const r = new Date(h); r.setDate(r.getDate() + d); return r.toISOString().slice(0, 10); };
  const soma30 = (kind: "entrada" | "saida") => soma(l ?? [], x => x.kind === kind && !x.pago_em && dataCaixa(x) >= h && dataCaixa(x) <= prox(30) ? num(x.valor) : 0);
  const atraso = useMemo(() => (l ?? []).filter(x => !x.pago_em && atrasado(x)).reduce((s, x) => s + num(x.valor), 0), [l]);
  const saldo = useMemo(() => soma(l ?? [], x => x.pago_em ? (x.kind === "entrada" ? num(x.valor) : -num(x.valor)) : 0), [l]);
  if (!l) return <div><Skeleton lines={5} /></div>;
  return <div>
    <h1>Gestão</h1>
    <p className="m">Painel da empresa — clientes, fornecedores, compras e financeiro em um só lugar.</p>
    {msg && <p className="err">{msg}</p>}
    <div className="stats">
      <div className="stat"><div className="l">Clientes</div><div className="v">{contatos}</div></div>
      <div className="stat"><div className="l">A receber (30 dias)</div><div className="v">R$ {soma30("entrada").toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></div>
      <div className="stat"><div className="l">A pagar (30 dias)</div><div className="v">R$ {soma30("saida").toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></div>
      <div className="stat"><div className="l">Em atraso</div><div className="v">R$ {atraso.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></div>
      <div className="stat"><div className="l">Saldo em caixa</div><div className="v">R$ {saldo.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></div>
    </div>
    <div className="card"><h3>Projetos recentes</h3>
      {!ps.length && <p className="m">Nenhum projeto ainda.</p>}
      {ps.map(x => <p key={x.id} style={{ margin: "8px 0" }}><b>{x.contacts?.name ?? "Sem cliente"} — {x.title}</b><br />
        <span className="m">{STAGES.find(s => s[0] === x.stage)?.[1] ?? x.stage}</span>{" "}<Link className="lnk" href={`/app/projetos/${x.id}`}>Abrir →</Link></p>)}
      <p style={{ marginTop: 12 }}><Link className="lnk" href="/app">Ver o funil →</Link></p>
    </div>
    <div className="card"><h3>Próximos vencimentos</h3>
      {!l.filter(x => !x.pago_em && dataCaixa(x) >= h).slice(0, 6).length && <p className="m">Nada a vencer por aqui.</p>}
      {l.filter(x => !x.pago_em && dataCaixa(x) >= h).slice(0, 6).map(x => <p key={x.origem + x.id} style={{ margin: "8px 0" }}>
        <b>{x.descricao}</b><br /><span className="m">{dataCaixa(x).split("-").reverse().join("/")} · {x.kind === "entrada" ? "+" : "−"}{brl(num(x.valor))}</span></p>)}
      <p style={{ marginTop: 12 }}><Link className="lnk" href="/app/gestao/financeiro">Ver o financeiro →</Link></p>
    </div>
  </div>;
}
