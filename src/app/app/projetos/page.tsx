"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";
import { Skeleton } from "@/components/ui";
import { estadoPrazo, hojeLocal } from "@/lib/prazos";
import { STAGES } from "@/lib/pricing";
import { linhaResumoProjeto, quoteDeReferencia } from "@/lib/valor-projeto";
import SeloPrazo from "@/components/SeloPrazo";

// Lista vertical de Projetos: cartões enxutos — título, ambiente·cliente,
// etapa formatada, data, selo de prazo e link do Projetista. A lista NÃO
// detalha parcelas: cada cartão mostra, numa única linha, só o valor do
// projeto (calculado da proposta) + o próximo recebimento, quando há.
// O detalhamento do cronograma fica na aba Contrato do projeto.
export default function Projetos() {
  const { org } = useOrg(); const [l, setL] = useState<any[] | null>(null); const [busca, setBusca] = useState("");
  const [qs, setQs] = useState<any[]>([]); const [ads, setAds] = useState<any[]>([]); const [pays, setPays] = useState<any[]>([]);
  const load = useCallback(async () => { if (!org) return;
    const [a, b, c, d] = await Promise.all([
      db().from("projects").select("*, contacts(name,phone)").eq("org_id", org).order("created_at", { ascending: false }),
      db().from("quotes").select("project_id,total,status,version").eq("org_id", org),
      db().from("change_orders").select("project_id,amount").eq("org_id", org).eq("status", "aprovado"),
      db().from("payments").select("project_id,descricao,valor,vencimento").eq("org_id", org).neq("status", "pago").order("vencimento").limit(500),
    ]);
    setL(a.data ?? []); setQs(b.data ?? []); setAds(c.data ?? []); setPays(d.data ?? []);
  }, [org]);
  useEffect(() => { load(); }, [load]);
  const lista = (l ?? []).filter(p => !busca || `${p.name ?? ""} ${p.title} ${p.contacts?.name ?? ""}`.toLowerCase().includes(busca.toLowerCase()));
  // Resumo de um projeto: valor calculado + próximo recebimento (o
  // recebimento não pago com o menor vencimento; as cópias idênticas
  // do cronograma triplicado têm mesma data e valor, então não mudam
  // qual é o próximo).
  const resumo = (p: any) => linhaResumoProjeto({
    quote: quoteDeReferencia(qs.filter(q => q.project_id === p.id)),
    aditivosAprovados: ads.filter(a => a.project_id === p.id).reduce((s, a) => s + Number(a.amount ?? 0), 0),
    proximoRecebimento: pays.find(x => x.project_id === p.id) ?? null,
  });
  const etapa = (p: any) => STAGES.find(s => s[0] === p.stage)?.[1] ?? p.stage;
  return <div className="w">
    <div className="ph"><div><h1>Projetos</h1><p>{l === null ? "Carregando…" : `${l.length} projeto(s).`}</p></div>
      <Link href="/app/projetos/novo" className="btn">+ Novo projeto</Link></div>
    <input className="busca" placeholder="Buscar por projeto ou cliente…" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar projetos" />
    {!l && <Skeleton lines={4} />}
    {l && !lista.length && <p className="m">{busca ? `Nada encontrado para “${busca}”.` : "Nenhum projeto ainda."}</p>}
    <div className="cards">{lista.map(p => <div key={p.id} className="card">
      <Link href={`/app/projetos/${p.id}`} style={{ textDecoration: "none", display: "flex", flexDirection: "column", gap: 4 }}>
        <b>{p.name ?? p.contacts?.name ?? "Sem cliente"}</b><span className="m">{p.name ? `${p.title} · ${p.contacts?.name ?? "Sem cliente"}` : p.title}</span>
        <span className="m">{etapa(p)} · {new Date(p.created_at).toLocaleDateString("pt-BR")}</span>
        <span className="m">{resumo(p)}</span></Link>
      <span style={{ display: "flex", gap: 8, alignItems: "center" }}><SeloPrazo estado={estadoPrazo({ planejada: p.delivery_date ?? null, desejada: p.due_date ?? null, stage: p.stage }, hojeLocal())} /><Link className="lnk" href={`/app/projetista?project=${p.id}`}>Visualizar no Projetista →</Link></span></div>)}</div>
  </div>;
}
