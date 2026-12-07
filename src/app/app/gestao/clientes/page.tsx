"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { CANAIS, CANAIS_COM_LINK } from "@/lib/gestao";

// Fase UX: cadastro em drawer; lista e busca como conteúdo principal;
// linhas em cards no mobile (ver .cards em globals.css).
// Correção: o app usava `origem`/`note`, colunas que nunca existiram em
// contacts — o cadastro falhava no banco. O certo é `source`/`notes`.
// Canais (0008_canais.sql): o canal é contacts.source; "Indicação" registra
// quem indicou e os canais com link registram UTM.
const empty = { name: "", phone: "", email: "", cidade: "", source: "", notes: "", utm_source: "", utm_medium: "", utm_campaign: "", indicado_por: "" };

export default function Clientes() {
  const toast = useToast();
  const { org } = useGestaoOrg(); const [l, setL] = useState<any[] | null>(null);
  const [f, setF] = useState(empty);
  const [open, setOpen] = useState(false); const [busca, setBusca] = useState(""); const [canal, setCanal] = useState(""); const [msg, setMsg] = useState("");
  const load = () => db().from("contacts").select("*").eq("org_id", org!).order("created_at", { ascending: false }).then(r => { if (r.error) setMsg(r.error.message); else { setMsg(""); setL(r.data ?? []); } });
  useEffect(() => { if (org) load(); }, [org]);
  const lista = useMemo(() => (l ?? []).filter(c => (!canal || (c.source ?? "") === canal) && (!busca || `${c.name} ${c.phone ?? ""} ${c.email ?? ""} ${c.cidade ?? ""} ${c.source ?? ""}`.toLowerCase().includes(busca.toLowerCase()))), [l, busca, canal]);
  const porCanal = useMemo(() => {
    const m = new Map<string, number>();
    (l ?? []).forEach(c => { const k = c.source?.trim() || "Sem origem"; m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [l]);
  const comLink = CANAIS_COM_LINK.includes(f.source as any);
  async function save() {
    const r = await db().from("contacts").insert({ org_id: org, ...f, source: f.source || null, notes: f.notes || null, utm_source: f.utm_source || null, utm_medium: f.utm_medium || null, utm_campaign: f.utm_campaign || null, indicado_por: f.source === "Indicação" ? (f.indicado_por || null) : null });
    if (r.error) return toast(r.error.message, "err");
    setF(empty); setOpen(false); load(); toast("Cliente salvo — já aparece na lista e pode virar um projeto");
  }
  return <div>
    <div className="ph"><div><h1>Clientes</h1><p>{l === null ? "Carregando…" : `${l.length} cliente(s) cadastrado(s).`}</p></div>
      <button onClick={() => setOpen(true)}>+ Novo cliente</button></div>
    {msg && <p className="err">{msg}</p>}
    <input className="busca" placeholder="Buscar por nome, telefone, e-mail ou canal…" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar clientes" />
    {porCanal.length > 0 && <label className="filtro">Canal
      <select value={canal} onChange={e => setCanal(e.target.value)} aria-label="Filtrar clientes por canal">
        <option value="">Todos ({(l ?? []).length})</option>
        {porCanal.map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}
      </select>
    </label>}
    {!l && <Skeleton lines={4} />}
    {l && !lista.length && <p className="m">{busca || canal ? "Nada encontrado com esses filtros." : "Nenhum cliente cadastrado."}</p>}
    <div className="cards">{lista.map(c => <Link key={c.id} href={`/app/gestao/clientes/${c.id}`} className="card">
      <b>{c.name}</b><span className="m">{[c.cidade, c.phone, c.email, c.source].filter(Boolean).join(" · ") || "Sem contato"}</span>
      {c.source === "Indicação" && c.indicado_por && <span className="m">Indicado por {c.indicado_por}</span>}</Link>)}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Novo cliente" subtitle="Preencha só o essencial — o resto completa depois, no projeto."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save} disabled={!f.name.trim()}>Salvar</button></>}>
      <label>Nome<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Telefone / WhatsApp<input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
      <label>E-mail<input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
      <label>Cidade<input value={f.cidade} onChange={e => setF({ ...f, cidade: e.target.value })} placeholder="Ex.: Ipatinga" /></label>
      <label>De onde veio esse cliente?<select value={f.source} onChange={e => setF({ ...f, source: e.target.value })}><option value="">—</option>{CANAIS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
      {f.source === "Indicação" && <label>Quem indicou?<input value={f.indicado_por} onChange={e => setF({ ...f, indicado_por: e.target.value })} placeholder="Nome de quem indicou" /></label>}
      {comLink && <>
        <label>UTM — origem do link<input value={f.utm_source} onChange={e => setF({ ...f, utm_source: e.target.value })} placeholder="Ex.: instagram" /></label>
        <label>UTM — meio<input value={f.utm_medium} onChange={e => setF({ ...f, utm_medium: e.target.value })} placeholder="Ex.: social, cpc" /></label>
        <label>UTM — campanha<input value={f.utm_campaign} onChange={e => setF({ ...f, utm_campaign: e.target.value })} placeholder="Ex.: cozinha-junho" /></label>
      </>}
      <label>Observações<textarea rows={3} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
    </Drawer>
  </div>;
}
