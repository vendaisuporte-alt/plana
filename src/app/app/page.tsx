"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { STAGES, brl } from "@/lib/pricing";
import { moveStage } from "@/lib/stage";
import { useOrg } from "@/lib/useOrg";
import { Skeleton, useToast } from "@/components/ui";

export default function Funil() {
  const toast = useToast();
  const { org } = useOrg(); const [ps, setPs] = useState<any[] | null>(null); const [err, setErr] = useState("");
  const load = useCallback(async () => {
    if (!org) return;
    const { data, error } = await db().from("projects").select("*, contacts(name,phone)").eq("org_id", org).order("created_at", { ascending: false });
    setErr(error?.message ?? ""); setPs(data ?? []);
  }, [org]);
  useEffect(() => { load(); }, [load]);
  async function move(p: any, stage: string) { const e = await moveStage(org!, p, stage); if (e) toast(e, "err"); else toast("Etapa atualizada"); load(); }

  const list = ps ?? [], at = (...k: string[]) => list.filter(p => k.includes(p.stage));
  const aberto = at("lead", "visita", "orcamento").reduce((s, p) => s + Number(p.value ?? 0), 0);
  return <div className="w">
    <div className="ph"><div><h1>Funil</h1><p>Acompanhe cada projeto da primeira conversa até a instalação.</p></div>
      <Link href="/app/projetos/novo" className="btn"><svg viewBox="0 0 24 24"><path d="M5 12h14" /><path d="M12 5v14" /></svg>Novo projeto</Link></div>
    {err && <p className="err">Erro ao carregar projetos: {err}</p>}
    <div className="stats">
      <div className="stat"><div className="l">Projetos</div><div className="v">{list.length}</div></div>
      <div className="stat"><div className="l">Em negociação</div><div className="v">{brl(aberto)}</div></div>
      <div className="stat"><div className="l">Aprovados</div><div className="v">{at("aprovado").length}</div></div>
      <div className="stat"><div className="l">Em produção</div><div className="v">{at("producao").length}</div></div>
    </div>
    {!ps && <Skeleton lines={4} />}
    {ps && !ps.length && !err && <div className="card" style={{ textAlign: "center", padding: 40 }}><h3>Nenhum projeto ainda</h3><p className="m">Cadastre o primeiro cliente para começar o funil.</p>
      <Link href="/app/projetos/novo" className="btn">Criar primeiro projeto</Link></div>}
    <div className="board">{STAGES.map(([k, l]) => { const col = at(k); return <div className="col" key={k}>
      <div className="h"><b>{l}</b><span>{col.length}</span></div>
      {col.map(p => <div key={p.id} className="cd">
        <Link href={`/app/projetos/${p.id}`}><b>{p.contacts?.name ?? "Sem cliente"}</b><span className="m">{p.title}</span>{p.value ? <><br /><span style={{ fontWeight: 500 }}>{brl(p.value)}</span></> : null}</Link>
        <select value={p.stage} aria-label="Etapa" onChange={e => move(p, e.target.value)}>{STAGES.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></div>)}
      {!col.length && <div className="empty">Vazio</div>}</div>; })}</div>
  </div>;
}
