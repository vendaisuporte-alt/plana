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
  const { org } = useOrg(); const [ps, setPs] = useState<any[] | null>(null); const [err, setErr] = useState(""); const [movingId, setMovingId] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!org) return;
    const { data, error } = await db().from("projects").select("*, contacts(name,phone)").eq("org_id", org).order("created_at", { ascending: false });
    setErr(error?.message ?? ""); setPs(data ?? []);
  }, [org]);
  useEffect(() => { load(); }, [load]);
  // O Funil é a tela que o usuário abre e reabre o dia todo: recarrega
  // quando volta a ficar visível, para nunca mostrar uma primeira
  // renderização defasada (etapa/valor antigos).
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [load]);
  // Igual ao detalhe do projeto: otimista e sem sobreposição, para o cartão
  // mostrar a etapa escolhida na hora e não voltar para a antiga no meio
  // da gravação. O cartão só muda de coluna depois que a gravação confirma.
  async function move(p: any, stage: string) {
    if (movingId || stage === p.stage) return;
    const prev = p.stage; setPs(list => (list ?? []).map(x => x.id === p.id ? { ...x, stage } : x)); setMovingId(p.id);
    const e = await moveStage(org!, p, stage); setMovingId(null);
    if (e) { setPs(list => (list ?? []).map(x => x.id === p.id ? { ...x, stage: prev } : x)); toast(e, "err"); } else { toast("Etapa atualizada"); load(); }
  }

  const list = ps ?? [], at = (...k: string[]) => list.filter(p => k.includes(p.stage));
  const aberto = at("lead", "visita", "orcamento").reduce((s, p) => s + Number(p.value ?? 0), 0);
  return <div className="w">
    <div className="ph"><div><h1>Funil</h1><p>Acompanhe cada projeto da primeira conversa até a instalação.</p></div>
      <Link href="/app/projetos/novo" className="btn"><svg viewBox="0 0 24 24"><path d="M5 12h14" /><path d="M12 5v14" /></svg>Novo projeto</Link></div>
    {err && <p className="err">Erro ao carregar projetos: {err}</p>}
    {!ps ? <Skeleton lines={4} /> : <>
    <div className="stats">
      <div className="stat"><div className="l">Projetos</div><div className="v">{list.length}</div></div>
      <div className="stat"><div className="l">Em negociação</div><div className="v">{brl(aberto)}</div></div>
      <div className="stat"><div className="l">Aprovados</div><div className="v">{at("aprovado").length}</div></div>
      <div className="stat"><div className="l">Em produção</div><div className="v">{at("producao").length}</div></div>
    </div>
    {ps && !ps.length && !err && <div className="card" style={{ textAlign: "center", padding: 40 }}><h3>Nenhum projeto ainda</h3><p className="m">Cadastre o primeiro cliente para começar o funil.</p>
      <Link href="/app/projetos/novo" className="btn">Criar primeiro projeto</Link></div>}
    <div className="board">{STAGES.map(([k, l]) => { const col = at(k); return <div className="col" key={k}>
      <div className="h"><b>{l}</b><span>{col.length}</span></div>
      {col.map(p => <div key={p.id} className="cd">
        <Link href={`/app/projetos/${p.id}`}><b>{p.name ?? p.contacts?.name ?? "Sem cliente"}</b><span className="m">{p.name ? `${p.title} · ${p.contacts?.name ?? "Sem cliente"}` : p.title}</span>{p.value ? <><br /><span style={{ fontWeight: 500 }}>{brl(p.value)}</span></> : null}</Link>
        <select value={p.stage} aria-label="Etapa" disabled={movingId === p.id} onChange={e => move(p, e.target.value)}>{STAGES.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></div>)}
      {!col.length && <div className="empty">Vazio</div>}</div>; })}</div>
    </>}
  </div>;
}
