"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";

export default function Fornecedores() {
  const toast = useToast();
  const { org } = useGestaoOrg(); const [l, setL] = useState<any[] | null>(null);
  const [f, setF] = useState({ name: "", category: "", phone: "", prazo_medio_dias: "", notes: "" });
  const [open, setOpen] = useState(false); const [busca, setBusca] = useState("");
  const load = () => db().from("suppliers").select("*").eq("org_id", org!).order("created_at", { ascending: false }).then(r => setL(r.data ?? []));
  useEffect(() => { if (org) load(); }, [org]);
  const lista = useMemo(() => (l ?? []).filter(s => !busca || `${s.name} ${s.category ?? ""}`.toLowerCase().includes(busca.toLowerCase())), [l, busca]);
  async function save() {
    const r = await db().from("suppliers").insert({ org_id: org, name: f.name, category: f.category || null, phone: f.phone || null, prazo_medio_dias: f.prazo_medio_dias ? Number(f.prazo_medio_dias) : null, notes: f.notes || null });
    if (r.error) return toast(r.error.message, "err");
    setF({ name: "", category: "", phone: "", prazo_medio_dias: "", notes: "" }); setOpen(false); load(); toast("Fornecedor salvo — já aparece na lista e nas compras");
  }
  return <div>
    <div className="ph"><div><h1>Fornecedores</h1><p>{(l ?? []).length} fornecedor(es) cadastrado(s).</p></div>
      <button onClick={() => setOpen(true)}>+ Novo fornecedor</button></div>
    <input className="busca" placeholder="Buscar por nome ou categoria…" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar fornecedores" />
    {!l && <Skeleton lines={4} />}
    {l && !lista.length && <p className="m">{busca ? `Nada encontrado para “${busca}”.` : "Nenhum fornecedor cadastrado."}</p>}
    <div className="cards">{lista.map(s => <Link key={s.id} href={`/app/gestao/fornecedores/${s.id}`} className="card">
      <b>{s.name}</b><span className="m">{[s.category, s.phone].filter(Boolean).join(" · ") || "Sem categoria"}</span>
      <span className="m">{s.prazo_medio_dias ? `Prazo médio: ${s.prazo_medio_dias} dias` : "Prazo médio não informado"}</span></Link>)}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Novo fornecedor" subtitle="Preencha só o essencial — o resto completa depois, no cadastro."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save} disabled={!f.name.trim()}>Salvar</button></>}>
      <label>Razão social<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Categoria<input value={f.category} onChange={e => setF({ ...f, category: e.target.value })} placeholder="Chapas, Ferragens, Tintas…" /></label>
      <label>Telefone<input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
      <label>Prazo médio (dias)<input value={f.prazo_medio_dias} onChange={e => setF({ ...f, prazo_medio_dias: e.target.value })} inputMode="numeric" /></label>
      <label>Observações<textarea rows={3} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
    </Drawer>
  </div>;
}
