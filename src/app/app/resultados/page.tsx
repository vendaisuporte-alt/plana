"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { useOrg } from "@/lib/useOrg";
import { Skeleton } from "@/components/ui";

// Fase UX: sem o Nav vazio; números com skeleton enquanto carregam.
export default function Resultados() {
  const { org } = useOrg(); const [s, setS] = useState<any>(null);
  useEffect(() => { if (!org) return; (async () => {
    const [a, b, c, d] = await Promise.all([
      db().from("projects").select("stage,value,created_at").eq("org_id", org),
      db().from("projects").select("id").eq("org_id", org).eq("stage", "posvenda"),
      db().from("payments").select("valor,status,pago_em").eq("org_id", org),
      db().from("production_tasks").select("status").eq("org_id", org),
    ]);
    const ap = (a.data ?? []).filter((x: any) => x.stage === "aprovado" || x.stage === "producao" || x.stage === "instalacao" || x.stage === "posvenda");
    const rec = (c.data ?? []).filter((x: any) => x.status === "pago").reduce((t: number, x: any) => t + Number(x.valor ?? 0), 0);
    const pend = (c.data ?? []).filter((x: any) => x.status !== "pago").reduce((t: number, x: any) => t + Number(x.valor ?? 0), 0);
    const t = (d.data ?? []).length, f = (d.data ?? []).filter((x: any) => x.status === "feito").length;
    const now = new Date(); const m0 = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    setS({ total: a.data?.length ?? 0, aprovados: ap.length, entregues: b.data?.length ?? 0, mes: (a.data ?? []).filter((x: any) => x.created_at >= m0).length, recebido: rec, pendente: pend, tarefas: `${f}/${t}`, aprovacao: ap.length && a.data?.length ? Math.round(ap.length / a.data.length * 100) : 0 });
  })(); }, [org]);
  return <div className="w"><h1>Resultados</h1>
    {!s ? <Skeleton lines={4} /> : <>
      <div className="stats">
        <div className="stat"><div className="l">Projetos no mês</div><div className="v">{s.mes}</div></div>
        <div className="stat"><div className="l">Projetos</div><div className="v">{s.total}</div></div>
        <div className="stat"><div className="l">Taxa de aprovação</div><div className="v">{s.aprovacao}%</div></div>
        <div className="stat"><div className="l">Entregues</div><div className="v">{s.entregues}</div></div>
      </div>
      <div className="stats">
        <div className="stat"><div className="l">Recebido</div><div className="v">{brl(s.recebido)}</div></div>
        <div className="stat"><div className="l">A receber</div><div className="v">{brl(s.pendente)}</div></div>
        <div className="stat"><div className="l">Etapas de produção concluídas</div><div className="v">{s.tarefas}</div></div>
      </div>
    </>}
  </div>;
}
