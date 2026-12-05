"use client";
import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { brl } from "@/lib/pricing";
import { num, dataBR, diasEntre, hoje } from "@/lib/gestao";

const STATUS = { a_comprar: "A comprar", pedido: "Pedido feito", recebido: "Recebido" } as const;
const FILTRO = ["todas", "a_comprar", "pedido", "recebido"] as const;

export default function Compras() {
  const toast = useToast();
  const { org } = useGestaoOrg(); const [l, setL] = useState<any[] | null>(null);
  const [sup, setSup] = useState<any[]>([]); const [prj, setPrj] = useState<any[]>([]);
  const [f, setF] = useState({ item: "", supplier_id: "", project_id: "", custo: "", prazo: "" });
  const [open, setOpen] = useState(false); const [busca, setBusca] = useState(""); const [st, setSt] = useState<typeof FILTRO[number]>("todas");
  const load = () => db().from("purchase_orders").select("*, suppliers(name), projects(title)").eq("org_id", org!).order("created_at", { ascending: false }).then(r => setL(r.data ?? []));
  useEffect(() => { if (!org) return; load(); db().from("suppliers").select("id,name").eq("org_id", org).order("name").then(r => setSup(r.data ?? [])); db().from("projects").select("id,title").eq("org_id", org).order("created_at", { ascending: false }).then(r => setPrj(r.data ?? [])); }, [org]);
  const lista = useMemo(() => (l ?? []).filter(x => (st === "todas" || x.status === st) && (!busca || `${x.item} ${x.suppliers?.name ?? ""} ${x.projects?.title ?? ""}`.toLowerCase().includes(busca.toLowerCase()))), [l, busca, st]);
  const total = useMemo(() => lista.reduce((s, x) => s + Number(x.custo ?? 0), 0), [lista]);
  const h = hoje();
  async function save() {
    const r = await db().from("purchase_orders").insert({ org_id: org, item: f.item, supplier_id: f.supplier_id || null, project_id: f.project_id || null, custo: num(f.custo) || null, prazo: f.prazo || null, status: "a_comprar", qtd: 1 });
    if (r.error) return toast(r.error.message, "err");
    setF({ item: "", supplier_id: "", project_id: "", custo: "", prazo: "" }); setOpen(false); load(); toast("Compra salva — lançamento criado no Financeiro e no projeto");
  }
  const patch = async (x: any, o: any) => { const r = await db().from("purchase_orders").update(o).eq("id", x.id); if (r.error) toast(r.error.message, "err"); else load(); };
  return <div>
    <div className="ph"><div><h1>Compras</h1><p>{lista.length} compra(s) · total {brl(total)}.</p></div>
      <button onClick={() => setOpen(true)}>+ Nova compra</button></div>
    <input className="busca" placeholder="Buscar por item, fornecedor ou projeto…" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar compras" />
    <div className="filtros">{FILTRO.map(k => <button key={k} className={st === k ? "on" : ""} onClick={() => setSt(k)}>{k === "todas" ? "Todas" : STATUS[k]}</button>)}</div>
    {!l && <Skeleton lines={4} />}
    {l && !lista.length && <p className="m">{busca || st !== "todas" ? "Nada encontrado com esses filtros." : "Nenhuma compra registrada."}</p>}
    <div className="cards">{lista.map(x => <div key={x.id} className="card">
      <b>{x.item}</b>
      <span className="m">{x.suppliers?.name ?? "Sem fornecedor"} · {x.projects?.title ?? "Sem projeto"}</span>
      <span>{brl(Number(x.custo ?? 0))} {x.prazo && `· entrega ${dataBR(x.prazo)}`}</span>
      {x.prazo && x.status !== "recebido" && <span className={`tag ${x.prazo < h ? "r" : "y"}`}>{x.prazo < h ? "atrasado" : `${diasEntre(h, x.prazo)} dias`}</span>}
      <label className="m" style={{ marginTop: 6 }}>Status<select value={x.status} onChange={e => patch(x, { status: e.target.value, recebido_em: e.target.value === "recebido" ? new Date().toISOString() : null })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    </div>)}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Nova compra" subtitle="Preencha só o essencial — o resto completa depois, na compra."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save} disabled={!f.item.trim()}>Salvar</button></>}>
      <label>O que está comprando<input value={f.item} onChange={e => setF({ ...f, item: e.target.value })} placeholder="Ex.: Chapa MDF 18 mm" /></label>
      <label>Fornecedor<select value={f.supplier_id} onChange={e => setF({ ...f, supplier_id: e.target.value })}><option value="">—</option>{sup.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Projeto<select value={f.project_id} onChange={e => setF({ ...f, project_id: e.target.value })}><option value="">—</option>{prj.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      <label>Valor (R$)<input value={f.custo} onChange={e => setF({ ...f, custo: e.target.value })} inputMode="decimal" /></label>
      <label>Previsão de entrega<input type="date" value={f.prazo} onChange={e => setF({ ...f, prazo: e.target.value })} /></label>
    </Drawer>
  </div>;
}
