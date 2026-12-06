"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";
import { Skeleton } from "@/components/ui";
import { estadoPrazo, hojeLocal } from "@/lib/prazos";
import SeloPrazo from "@/components/SeloPrazo";

export default function Projetos() {
  const { org } = useOrg(); const [l, setL] = useState<any[] | null>(null); const [busca, setBusca] = useState("");
  const load = useCallback(async () => { if (!org) return;
    setL((await db().from("projects").select("*, contacts(name,phone)").eq("org_id", org).order("created_at", { ascending: false })).data ?? []); }, [org]);
  useEffect(() => { load(); }, [load]);
  const lista = (l ?? []).filter(p => !busca || `${p.name ?? ""} ${p.title} ${p.contacts?.name ?? ""}`.toLowerCase().includes(busca.toLowerCase()));
  return <div className="w">
    <div className="ph"><div><h1>Projetos</h1><p>{l === null ? "Carregando…" : `${l.length} projeto(s).`}</p></div>
      <Link href="/app/projetos/novo" className="btn">+ Novo projeto</Link></div>
    <input className="busca" placeholder="Buscar por projeto ou cliente…" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar projetos" />
    {!l && <Skeleton lines={4} />}
    {l && !lista.length && <p className="m">{busca ? `Nada encontrado para “${busca}”.` : "Nenhum projeto ainda."}</p>}
    <div className="cards">{lista.map(p => <div key={p.id} className="card">
      <Link href={`/app/projetos/${p.id}`} style={{ textDecoration: "none", display: "flex", flexDirection: "column", gap: 4 }}>
        <b>{p.name ?? p.contacts?.name ?? "Sem cliente"}</b><span className="m">{p.name ? `${p.title} · ${p.contacts?.name ?? "Sem cliente"}` : p.title}</span>
        <span className="m">{p.stage} · {new Date(p.created_at).toLocaleDateString("pt-BR")}</span></Link>
      <span style={{ display: "flex", gap: 8, alignItems: "center" }}><SeloPrazo estado={estadoPrazo({ planejada: p.delivery_date ?? null, desejada: p.due_date ?? null, stage: p.stage }, hojeLocal())} /><Link className="lnk" href={`/app/projetista?project=${p.id}`}>Visualizar no Projetista →</Link></span></div>)}</div>
  </div>;
}
