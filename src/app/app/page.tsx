"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { STAGES } from "@/lib/pricing";
import { brl2, round2 } from "@/lib/gestao";
import { valorProjeto, quoteDeReferencia } from "@/lib/valor-projeto";
import { moveStage } from "@/lib/stage";
import { useOrg } from "@/lib/useOrg";
import { Skeleton, useToast } from "@/components/ui";

export default function Funil() {
  const toast = useToast();
  const { org } = useOrg(); const [ps, setPs] = useState<any[] | null>(null); const [err, setErr] = useState(""); const [movingId, setMovingId] = useState<string | null>(null);
  const [qs, setQs] = useState<any[]>([]); const [ads, setAds] = useState<any[]>([]);
  const load = useCallback(async () => {
    if (!org) return;
    const [a, b, c] = await Promise.all([
      db().from("projects").select("*, contacts(name,phone)").eq("org_id", org).order("created_at", { ascending: false }),
      db().from("quotes").select("project_id,total,status,version").eq("org_id", org),
      db().from("change_orders").select("project_id,amount").eq("org_id", org).eq("status", "aprovado"),
    ]);
    setErr(a.error?.message ?? ""); setPs(a.data ?? []); setQs(b.data ?? []); setAds(c.data ?? []);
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
  // Valor do projeto: calculado da proposta (aceita, ou último
  // orçamento) + aditivos aprovados — nunca o projects.value cru, que
  // já guardou valor estimado digitado à mão. Sem orçamento, o projeto
  // não soma nada no "Em negociação": nunca se soma valor inventado.
  const valorDe = (p: any) => valorProjeto({
    quote: quoteDeReferencia(qs.filter(q => q.project_id === p.id)),
    aditivosAprovados: ads.filter(a => a.project_id === p.id).reduce((s, a) => s + Number(a.amount ?? 0), 0),
  });
  const aberto = at("lead", "visita", "orcamento").reduce((s, p) => s + round2(valorDe(p).valor ?? 0), 0);
  return <div className="w">
    <div className="ph"><div><h1>Funil</h1><p>Acompanhe cada projeto da primeira conversa até a instalação.</p></div>
      <Link href="/app/projetos/novo" className="btn"><svg viewBox="0 0 24 24"><path d="M5 12h14" /><path d="M12 5v14" /></svg>Novo projeto</Link></div>
    {err && <p className="err">Erro ao carregar projetos: {err}</p>}
    {!ps ? <Skeleton lines={4} /> : <>
    <div className="stats">
      <div className="stat"><div className="l">Projetos</div><div className="v">{list.length}</div></div>
      <div className="stat"><div className="l">Em negociação</div><div className="v">{brl2(aberto)}</div></div>
      <div className="stat"><div className="l">Aprovados</div><div className="v">{at("aprovado").length}</div></div>
      <div className="stat"><div className="l">Em produção</div><div className="v">{at("producao").length}</div></div>
    </div>
    {ps && !ps.length && !err && <div className="card" style={{ textAlign: "center", padding: 40 }}><h3>Nenhum projeto ainda</h3><p className="m">Cadastre o primeiro cliente para começar o funil.</p>
      <Link href="/app/projetos/novo" className="btn">Criar primeiro projeto</Link></div>}
    <div className="board">{STAGES.map(([k, l]) => { const col = at(k); return <div className="col" key={k}>
      <div className="h"><b>{l}</b><span>{col.length}</span></div>
      {col.map(p => { const v = valorDe(p); return <div key={p.id} className="cd">
        <Link href={`/app/projetos/${p.id}`}><b>{p.name ?? p.contacts?.name ?? "Sem cliente"}</b><span className="m">{p.name ? `${p.title} · ${p.contacts?.name ?? "Sem cliente"}` : p.title}</span>{v.valor != null ? <><br /><span style={{ fontWeight: 500 }}>{brl2(v.valor)}</span></> : <><br /><span className="m">Sem orçamento</span></>}</Link>
        <select value={p.stage} aria-label="Etapa" disabled={movingId === p.id} onChange={e => move(p, e.target.value)}>{STAGES.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></div>; })}
      {!col.length && <div className="empty">Vazio</div>}</div>; })}</div>
    </>}
  </div>;
}
