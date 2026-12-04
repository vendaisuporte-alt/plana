"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { db } from "@/lib/browser";
import { STAGES, brl } from "@/lib/pricing";
import { useOrg } from "@/lib/useOrg";

export default function Projetos() {
  const { org } = useOrg(); const r = useRouter(); const [ps, setPs] = useState<any[] | null>(null); const [err, setErr] = useState("");
  const [tab, setTab] = useState("todos"); const [q, setQ] = useState("");
  useEffect(() => { if (!org) return; (async () => {
    const { data, error } = await db().from("projects").select("*, contacts(name,phone)").eq("org_id", org).order("created_at", { ascending: false });
    setErr(error?.message ?? ""); setPs(data ?? []); })(); }, [org]);
  const all = ps ?? [], n = (k: string) => k === "todos" ? all.length : all.filter(p => p.stage === k).length;
  const t = q.trim().toLowerCase();
  const rows = all.filter(p => (tab === "todos" || p.stage === tab) && (!t || `${p.contacts?.name ?? ""} ${p.title}`.toLowerCase().includes(t)));
  return <div className="w">
    <div className="ph"><div><h1>Projetos</h1><p>Todos os projetos da empresa, de lead a pós-venda.</p></div>
      <Link href="/app/projetos/novo" className="btn"><svg viewBox="0 0 24 24"><path d="M5 12h14" /><path d="M12 5v14" /></svg>Novo projeto</Link></div>
    <div className="tabs">{[["todos", "Todos"], ...STAGES].map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}<i>{n(k)}</i></button>)}</div>
    <p><input placeholder="Buscar por cliente ou ambiente" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 340 }} /></p>
    {err && <p className="err">Erro ao carregar: {err}</p>}
    <div className="card sc" style={{ padding: 6 }}><table><thead><tr><th>Cliente</th><th>Projeto</th><th>Etapa</th><th>Valor</th><th>Criado em</th></tr></thead><tbody>
      {rows.map(p => <tr key={p.id} className="row" onClick={() => r.push(`/app/projetos/${p.id}`)}>
        <td><Link href={`/app/projetos/${p.id}`} onClick={e => e.stopPropagation()}>{p.contacts?.name ?? "Sem cliente"}</Link></td><td>{p.title}</td>
        <td><span className="tag">{STAGES.find(s => s[0] === p.stage)?.[1] ?? p.stage}</span></td><td>{p.value ? brl(p.value) : "—"}</td>
        <td className="m">{new Date(p.created_at).toLocaleDateString("pt-BR")}</td></tr>)}</tbody></table>
      {ps && !rows.length && <div className="empty" style={{ padding: 32 }}>{all.length ? "Nenhum projeto neste filtro." : "Nenhum projeto ainda. Clique em Novo projeto para começar."}</div>}</div>
  </div>;
}
