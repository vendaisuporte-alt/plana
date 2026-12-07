"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { db } from "@/lib/browser";
import { STAGES } from "@/lib/pricing";
import { brl2 } from "@/lib/gestao";
import { valorProjeto, quoteDeReferencia } from "@/lib/valor-projeto";
import { moveStage } from "@/lib/stage";
import { useOrg } from "@/lib/useOrg";
import Project from "@/components/Project";
import { Skeleton, useToast } from "@/components/ui";

// useSearchParams exige Suspense no App Router (pré-render estático) —
// mesmo padrão de novo/page.tsx. O ?aba= permite a um link pedir a aba
// (ex.: o lembrete "Contrato sem assinar" do Hoje abre a aba Contrato).
export default function ProjetoPage() {
  return <Suspense fallback={<div className="w"><Skeleton lines={5} /></div>}><ProjetoPageConteudo /></Suspense>;
}

function ProjetoPageConteudo() {
  const toast = useToast();
  const sp = useSearchParams();
  const { id } = useParams<{ id: string }>(); const { org } = useOrg(); const [p, setP] = useState<any>(null); const [err, setErr] = useState(""); const [moving, setMoving] = useState(false);
  const [valor, setValor] = useState<{ valor: number | null; rotulo: string } | null>(null);
  const load = useCallback(async () => {
    if (!org) return;
    const { data, error } = await db().from("projects").select("*, contacts(name,phone,email)").eq("id", id).eq("org_id", org).maybeSingle();
    if (error) setErr(error.message); else if (!data) setErr("Projeto não encontrado."); else { setErr(""); setP(data); }
    // Valor do projeto no cabeçalho: calculado da proposta (aceita, ou
    // último orçamento) + aditivos aprovados — nunca o projects.value
    // cru, que já guardou valor estimado digitado à mão.
    const [q, a] = await Promise.all([
      db().from("quotes").select("total,status,version").eq("project_id", id).eq("org_id", org),
      db().from("change_orders").select("amount").eq("project_id", id).eq("org_id", org).eq("status", "aprovado"),
    ]);
    const v = valorProjeto({
      quote: quoteDeReferencia(q.data ?? []),
      aditivosAprovados: (a.data ?? []).reduce((s, x) => s + Number(x.amount ?? 0), 0),
    });
    setValor({ valor: v.valor, rotulo: v.rotulo });
  }, [id, org]);
  useEffect(() => { load(); }, [load]);
  // Mudança de etapa otimista e sem sobreposição: a tela mostra a etapa
  // escolhida na hora e o seletor trava enquanto grava. Antes, como o valor
  // exibido só mudava depois do reload, o seletor voltava a mostrar a etapa
  // antiga no meio da gravação — e mudanças sobrepostas podiam resolver
  // fora de ordem, deixando a tela numa etapa que o usuário não escolheu
  // (ex.: escolher "Orçamento" e a tela ficar em "Aprovado").
  async function move(stage: string) {
    if (moving || !p || stage === p.stage) return;
    const prev = p.stage; setP({ ...p, stage }); setMoving(true);
    const e = await moveStage(org!, p, stage); setMoving(false);
    if (e) { setP({ ...p, stage: prev }); toast(e, "err"); } else { toast("Etapa atualizada"); load(); }
  }
  if (err) return <div className="w"><Link href="/app/projetos" className="back">← Projetos</Link><p className="err">{err}</p></div>;
  if (!p) return <div className="w"><Skeleton lines={5} /></div>;
  return <div className="w"><Link href="/app/projetos" className="back">← Projetos</Link>
    <div className="ph"><div><h1>{p.contacts?.name ?? "Sem cliente"}</h1><p>{p.name ? `${p.name} · ${p.title}` : p.title}{p.contacts?.phone ? ` · ${p.contacts.phone}` : ""}{valor ? ` · ${valor.valor != null ? `Valor do projeto: ${brl2(valor.valor)} (${valor.rotulo.toLowerCase()})` : "Sem orçamento"}` : ""} · <Link href={`/app/projetista?project=${p.id}`}>Visualizar no Projetista →</Link></p></div>
      <label className="m" style={{ minWidth: 190 }}>Etapa<select value={p.stage} disabled={moving} onChange={e => move(e.target.value)}>{STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></div>
    {/* O stepper aparece uma só vez, dentro do Project.tsx, junto do cartão
        de próximo passo — a cópia que havia aqui foi removida (duplicada). */}
    <Project key={p.id} org={org!} p={p} onSaved={load} abaInicial={sp.get("aba")} />
  </div>;
}
