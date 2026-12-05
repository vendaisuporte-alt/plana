"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { brl, dataBR, diasEntre, hoje } from "@/lib/gestao";

export default function Fornecedor() {
  const toast = useToast();
  const { id } = useParams<{ id: string }>(); const { org } = useGestaoOrg();
  const [s, setS] = useState<any>(null); const [f, setF] = useState({ name: "", category: "", phone: "", prazo_medio_dias: "", notes: "" });
  const [open, setOpen] = useState(false); const [po, setPo] = useState<any[]>([]); const [loaded, setLoaded] = useState(false);
  useEffect(() => { if (org) db().from("suppliers").select("*").eq("id", id).eq("org_id", org).maybeSingle().then(r => { setS(r.data); setF({ name: r.data?.name ?? "", category: r.data?.category ?? "", phone: r.data?.phone ?? "", prazo_medio_dias: r.data?.prazo_medio_dias ?? "", notes: r.data?.notes ?? "" }); setLoaded(true); }); }, [id, org]);
  useEffect(() => { if (org) db().from("purchase_orders").select("*, projects(title,name)").eq("supplier_id", id).eq("org_id", org).order("created_at", { ascending: false }).then(r => setPo(r.data ?? [])); }, [id, org]);
  async function save() {
    const r = await db().from("suppliers").update({ name: f.name, category: f.category || null, phone: f.phone || null, prazo_medio_dias: f.prazo_medio_dias ? Number(f.prazo_medio_dias) : null, notes: f.notes || null }).eq("id", id).eq("org_id", org);
    if (r.error) return toast(r.error.message, "err"); setS({ ...s, ...f }); setOpen(false); toast("Fornecedor atualizado");
  }
  // Hooks sempre antes de qualquer return — o useMemo ficava depois do
  // `if (!s) return <Skeleton/>` e quebrava a página com "client-side
  // exception" quando o fornecedor carregava (mesmo bug da ficha do cliente).
  const total = useMemo(() => po.reduce((a, x) => a + Number(x.custo ?? 0), 0), [po]);
  if (!loaded) return <div><Skeleton lines={5} /></div>;
  if (!s) return <div><Link href="/app/gestao/fornecedores" className="back">← Fornecedores</Link><p className="err">Fornecedor não encontrado.</p></div>;
  return <div>
    <Link href="/app/gestao/fornecedores" className="back">← Fornecedores</Link>
    <div className="ph"><div><h1>{s.name}</h1><p>{[s.category, s.phone].filter(Boolean).join(" · ") || "Sem categoria"}</p></div>
      <button onClick={() => setOpen(true)}>Editar</button></div>
    <div className="stats">
      <div className="stat"><div className="l">Total em compras</div><div className="v">{brl(total)}</div></div>
      <div className="stat"><div className="l">Prazo médio</div><div className="v">{s.prazo_medio_dias ? `${s.prazo_medio_dias} dias` : "—"}</div></div>
      <div className="stat"><div className="l">Compras registradas</div><div className="v">{po.length}</div></div>
    </div>
    <div className="card"><h3>Histórico de compras</h3>
      {!po.length && <p className="m">Nenhuma compra registrada para este fornecedor.</p>}
      {po.map(x => <p key={x.id} style={{ margin: "8px 0" }}><b>{x.item}</b><br /><span className="m">{x.projects?.name ?? x.projects?.title ?? "Projeto"} · {x.prazo ? dataBR(x.prazo) : "sem prazo"} · {x.status} · {brl(Number(x.custo ?? 0))} {x.prazo && x.status !== "recebido" ? `· ${x.prazo < hoje() ? `atrasado há ${diasEntre(x.prazo, hoje())} dias` : `em ${diasEntre(hoje(), x.prazo)} dias`}` : ""}</span></p>)}
      <p style={{ marginTop: 12 }}><Link className="lnk" href="/app/gestao/compras">Ver todas as compras →</Link></p>
    </div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Editar fornecedor" footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save}>Salvar</button></>}>
      <label>Razão social<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Categoria<input value={f.category} onChange={e => setF({ ...f, category: e.target.value })} placeholder="Chapas, Ferragens, Tintas…" /></label>
      <label>Telefone<input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
      <label>Prazo médio (dias)<input value={f.prazo_medio_dias} onChange={e => setF({ ...f, prazo_medio_dias: e.target.value })} inputMode="numeric" /></label>
      <label>Observações<textarea rows={3} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
    </Drawer>
  </div>;
}
