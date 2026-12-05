"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";

// Fase UX: cadastro em drawer; lista e busca como conteúdo principal;
// linhas em cards no mobile (ver .cards em globals.css).
export default function Clientes() {
  const toast = useToast();
  const { org } = useGestaoOrg(); const [l, setL] = useState<any[] | null>(null);
  const [f, setF] = useState({ name: "", phone: "", email: "", origem: "", note: "" });
  const [open, setOpen] = useState(false); const [busca, setBusca] = useState(""); const [msg, setMsg] = useState("");
  const load = () => db().from("contacts").select("*").eq("org_id", org!).order("created_at", { ascending: false }).then(r => { if (r.error) setMsg(r.error.message); else { setMsg(""); setL(r.data ?? []); } });
  useEffect(() => { if (org) load(); }, [org]);
  const lista = useMemo(() => (l ?? []).filter(c => !busca || `${c.name} ${c.phone ?? ""} ${c.email ?? ""}`.toLowerCase().includes(busca.toLowerCase())), [l, busca]);
  async function save() {
    const r = await db().from("contacts").insert({ org_id: org, ...f });
    if (r.error) return toast(r.error.message, "err");
    setF({ name: "", phone: "", email: "", origem: "", note: "" }); setOpen(false); load(); toast("Cliente salvo — já aparece na lista e pode virar um projeto");
  }
  return <div>
    <div className="ph"><div><h1>Clientes</h1><p>{(l ?? []).length} cliente(s) cadastrado(s).</p></div>
      <button onClick={() => setOpen(true)}>+ Novo cliente</button></div>
    {msg && <p className="err">{msg}</p>}
    <input className="busca" placeholder="Buscar por nome, telefone ou e-mail…" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar clientes" />
    {!l && <Skeleton lines={4} />}
    {l && !lista.length && <p className="m">{busca ? `Nada encontrado para “${busca}”.` : "Nenhum cliente cadastrado."}</p>}
    <div className="cards">{lista.map(c => <Link key={c.id} href={`/app/gestao/clientes/${c.id}`} className="card">
      <b>{c.name}</b><span className="m">{[c.phone, c.email, c.origem].filter(Boolean).join(" · ") || "Sem contato"}</span>
      <span className="m">Criado em {new Date(c.created_at).toLocaleDateString("pt-BR")}</span></Link>)}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Novo cliente" subtitle="Preencha só o essencial — o resto completa depois, no projeto."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save} disabled={!f.name.trim()}>Salvar</button></>}>
      <label>Nome<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Telefone / WhatsApp<input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
      <label>E-mail<input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
      <label>Origem<input value={f.origem} onChange={e => setF({ ...f, origem: e.target.value })} placeholder="Indicação, Instagram, feira…" /></label>
      <label>Observações<textarea rows={3} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></label>
    </Drawer>
  </div>;
}
