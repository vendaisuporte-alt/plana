"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";

// Fase UX: lista e busca são o conteúdo principal; o cadastro sai da parte
// de cima da página e vai para um drawer lateral.
export default function Cliente() {
  const toast = useToast();
  const { id } = useParams<{ id: string }>(); const { org } = useGestaoOrg();
  const [c, setC] = useState<any>(null); const [hist, setHist] = useState<any[]>([]);
  const [f, setF] = useState({ name: "", phone: "", email: "", origem: "", note: "" });
  const [open, setOpen] = useState(false);
  useEffect(() => { if (org) db().from("contacts").select("*").eq("id", id).eq("org_id", org).maybeSingle().then(r => { setC(r.data); setF({ name: r.data?.name ?? "", phone: r.data?.phone ?? "", email: r.data?.email ?? "", origem: r.data?.origem ?? "", note: r.data?.note ?? "" }); }); }, [id, org]);
  useEffect(() => { if (org) db().from("projects").select("*,quotes(total)").eq("contact_id", id).eq("org_id", org).order("created_at", { ascending: false }).then(r => setHist(r.data ?? [])); }, [id, org]);
  async function save() {
    const r = await db().from("contacts").update({ name: f.name, phone: f.phone || null, email: f.email || null, origem: f.origem || null, note: f.note || null }).eq("id", id).eq("org_id", org);
    if (r.error) return toast(r.error.message, "err"); setC({ ...c, ...f }); setOpen(false); toast("Cliente atualizado");
  }
  if (!c) return <div><Skeleton lines={5} /></div>;
  const val = (x: any) => x.value ?? x.quotes?.[0]?.total ?? 0;
  const tot = useMemo(() => hist.reduce((s, x) => s + Number(val(x)), 0), [hist]);
  return <div>
    <Link href="/app/gestao/clientes" className="back">← Clientes</Link>
    <div className="ph"><div><h1>{c.name}</h1><p>{[c.phone, c.email, c.origem].filter(Boolean).join(" · ") || "Sem contato registrado"}</p></div>
      <button onClick={() => setOpen(true)}>Editar</button></div>
    <div className="stats">
      <div className="stat"><div className="l">Projetos</div><div className="v">{hist.length}</div></div>
      <div className="stat"><div className="l">Total dos projetos</div><div className="v">{tot ? `R$ ${tot.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "—"}</div></div>
      <div className="stat"><div className="l">Interações</div><div className="v">{c.interactions_count ?? 0}</div></div>
    </div>
    <div className="card"><h3>Histórico de projetos</h3>
      {!hist.length && <p className="m">Nenhum projeto. O primeiro projeto nasce do Funil.</p>}
      {hist.map(x => <p key={x.id} style={{ margin: "8px 0" }}><b>{x.title}</b><br /><span className="m">{x.stage} {val(x) ? ` · R$ ${Number(val(x)).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : ""}</span>{" "}<Link className="lnk" href={`/app/projetos/${x.id}`}>Abrir →</Link></p>)}
      <p style={{ marginTop: 12 }}><Link className="lnk" href="/app/projetos/novo">+ Novo projeto para este cliente</Link></p>
    </div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Editar cliente" footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save}>Salvar</button></>}>
      <label>Nome<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Telefone / WhatsApp<input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
      <label>E-mail<input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
      <label>Origem<input value={f.origem} onChange={e => setF({ ...f, origem: e.target.value })} placeholder="Indicação, Instagram, feira…" /></label>
      <label>Observações<textarea rows={3} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></label>
    </Drawer>
  </div>;
}
