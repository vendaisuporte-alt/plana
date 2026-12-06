"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { prazoMedioReal, textoPrazoMedio } from "@/lib/prazos-fornecedor";

export default function Fornecedores() {
  const toast = useToast();
  const { org } = useGestaoOrg(); const [l, setL] = useState<any[] | null>(null);
  const [f, setF] = useState({ name: "", category: "", phone: "", notes: "" });
  const [open, setOpen] = useState(false); const [busca, setBusca] = useState("");
  // Prazo médio real por fornecedor, calculado das entregas recebidas
  // (memória de prazos). Sem histórico, não há média — nada é inventado.
  const [medias, setMedias] = useState<Record<string, ReturnType<typeof prazoMedioReal>>>({});
  const load = () => db().from("suppliers").select("*").eq("org_id", org!).order("created_at", { ascending: false }).then(r => setL(r.data ?? []));
  useEffect(() => { if (org) load(); }, [org]);
  useEffect(() => {
    if (!org) return;
    db().from("purchase_orders").select("supplier_id,pedido_em,recebido_em,prazo,status").eq("org_id", org).then(r => {
      const por: Record<string, any[]> = {};
      for (const x of r.data ?? []) if (x.supplier_id) (por[x.supplier_id] ??= []).push(x);
      const out: Record<string, ReturnType<typeof prazoMedioReal>> = {};
      for (const k of Object.keys(por)) out[k] = prazoMedioReal(por[k]);
      setMedias(out);
    });
  }, [org]);
  const lista = useMemo(() => (l ?? []).filter(s => !busca || `${s.name} ${s.category ?? ""}`.toLowerCase().includes(busca.toLowerCase())), [l, busca]);
  async function save() {
    const r = await db().from("suppliers").insert({ org_id: org, name: f.name, category: f.category || null, phone: f.phone || null, notes: f.notes || null });
    if (r.error) return toast(r.error.message, "err");
    setF({ name: "", category: "", phone: "", notes: "" }); setOpen(false); load(); toast("Fornecedor salvo — já aparece na lista e nas compras");
  }
  return <div>
    <div className="ph"><div><h1>Fornecedores</h1><p>{l === null ? "Carregando…" : `${l.length} fornecedor(es) cadastrado(s).`}</p></div>
      <button onClick={() => setOpen(true)}>+ Novo fornecedor</button></div>
    <input className="busca" placeholder="Buscar por nome ou categoria…" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar fornecedores" />
    {!l && <Skeleton lines={4} />}
    {l && !lista.length && <p className="m">{busca ? `Nada encontrado para “${busca}”.` : "Nenhum fornecedor cadastrado."}</p>}
    <div className="cards">{lista.map(s => <Link key={s.id} href={`/app/gestao/fornecedores/${s.id}`} className="card">
      <b>{s.name}</b><span className="m">{[s.category, s.phone].filter(Boolean).join(" · ") || "Sem categoria"}</span>
      {medias[s.id] && medias[s.id].media !== null && <span className="m">{textoPrazoMedio(medias[s.id])}</span>}</Link>)}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Novo fornecedor" subtitle="Preencha só o essencial — o resto completa depois, no cadastro."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save} disabled={!f.name.trim()}>Salvar</button></>}>
      <label>Razão social<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Categoria<input value={f.category} onChange={e => setF({ ...f, category: e.target.value })} placeholder="Chapas, Ferragens, Tintas…" /></label>
      <label>Telefone<input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
      <label>Observações<textarea rows={3} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
    </Drawer>
  </div>;
}
