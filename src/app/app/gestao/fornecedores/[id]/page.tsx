"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { brl, dataBR, diasEntre, hoje } from "@/lib/gestao";
import { prazoMedioReal, resumoAtrasos, duracaoEntrega, textoAtrasoEntrega, textoPrazoMedio, textoAtrasosRepetidos } from "@/lib/prazos-fornecedor";

export default function Fornecedor() {
  const toast = useToast();
  const { id } = useParams<{ id: string }>(); const { org } = useGestaoOrg();
  const [s, setS] = useState<any>(null); const [f, setF] = useState({ name: "", category: "", phone: "", notes: "" });
  const [open, setOpen] = useState(false); const [po, setPo] = useState<any[]>([]); const [loaded, setLoaded] = useState(false);
  useEffect(() => { if (org) db().from("suppliers").select("*").eq("id", id).eq("org_id", org).maybeSingle().then(r => { setS(r.data); setF({ name: r.data?.name ?? "", category: r.data?.category ?? "", phone: r.data?.phone ?? "", notes: r.data?.notes ?? "" }); setLoaded(true); }); }, [id, org]);
  useEffect(() => { if (org) db().from("purchase_orders").select("*, projects(title,name)").eq("supplier_id", id).eq("org_id", org).order("created_at", { ascending: false }).then(r => setPo(r.data ?? [])); }, [id, org]);
  async function save() {
    const r = await db().from("suppliers").update({ name: f.name, category: f.category || null, phone: f.phone || null, notes: f.notes || null }).eq("id", id).eq("org_id", org);
    if (r.error) return toast(r.error.message, "err"); setS({ ...s, ...f }); setOpen(false); toast("Fornecedor atualizado");
  }
  // Hooks sempre antes de qualquer return — o useMemo ficava depois do
  // `if (!s) return <Skeleton/>` e quebrava a página com "client-side
  // exception" quando o fornecedor carregava (mesmo bug da ficha do cliente).
  const total = useMemo(() => po.reduce((a, x) => a + Number(x.custo ?? 0), 0), [po]);
  // Prazo médio REAL: calculado das entregas já recebidas deste
  // fornecedor (pedido -> recebimento). Sem histórico, não há média —
  // a tela diz isso, em vez de inventar número. O campo manual antigo
  // ("Prazo médio (dias)") escrevia numa coluna que não existe no
  // banco, então a edição do fornecedor falhava; ele foi removido.
  const media = useMemo(() => prazoMedioReal(po), [po]);
  const atrasos = useMemo(() => resumoAtrasos(po), [po]);
  const sinalAtrasos = textoAtrasosRepetidos(atrasos);
  if (!loaded) return <div><Skeleton lines={5} /></div>;
  if (!s) return <div><Link href="/app/gestao/fornecedores" className="back">← Fornecedores</Link><p className="err">Fornecedor não encontrado.</p></div>;
  return <div>
    <Link href="/app/gestao/fornecedores" className="back">← Fornecedores</Link>
    <div className="ph"><div><h1>{s.name}</h1><p>{[s.category, s.phone].filter(Boolean).join(" · ") || "Sem categoria"}</p></div>
      <button onClick={() => setOpen(true)}>Editar</button></div>
    <div className="stats">
      <div className="stat"><div className="l">Total em compras</div><div className="v">{brl(total)}</div></div>
      <div className="stat"><div className="l">Prazo médio real</div><div className="v">{media.media === null ? "sem histórico" : `${media.media} dias`}</div></div>
      <div className="stat"><div className="l">Compras registradas</div><div className="v">{po.length}</div></div>
    </div>
    <div className="card"><h3>Histórico de compras e entregas</h3>
      <p className="m">{textoPrazoMedio(media)}{media.curto ? " — com mais entregas, a média fica mais confiável." : ""}</p>
      {sinalAtrasos && <p className="m" style={{ color: "var(--bad)" }}>Atenção: {sinalAtrasos.toLowerCase()}.</p>}
      {!po.length && <p className="m">Nenhuma compra registrada para este fornecedor.</p>}
      {po.map(x => { const dur = duracaoEntrega(x); const atr = textoAtrasoEntrega(x); return <p key={x.id} style={{ margin: "8px 0" }}><b>{x.item}</b><br /><span className="m">{x.projects?.name ?? x.projects?.title ?? "Projeto"} · {x.pedido_em ? `pedido em ${dataBR(x.pedido_em)}` : "sem data do pedido"}{x.prazo ? ` · previsto ${dataBR(x.prazo)}` : " · sem previsão"}{x.status === "recebido" && x.recebido_em ? ` · recebido em ${dataBR(x.recebido_em)}${dur !== null ? ` (${dur} ${dur === 1 ? "dia" : "dias"}${atr ? ` — ${atr}` : ""})` : ""}` : ""} · {x.status} · {brl(Number(x.custo ?? 0))} {x.prazo && x.status !== "recebido" ? `· ${x.prazo < hoje() ? `atrasado há ${diasEntre(x.prazo, hoje())} dias` : `em ${diasEntre(hoje(), x.prazo)} dias`}` : ""}</span></p>; })}
      <p style={{ marginTop: 12 }}><Link className="lnk" href="/app/gestao/compras">Ver todas as compras →</Link></p>
    </div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Editar fornecedor" footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save}>Salvar</button></>}>
      <label>Razão social<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Categoria<input value={f.category} onChange={e => setF({ ...f, category: e.target.value })} placeholder="Chapas, Ferragens, Tintas…" /></label>
      <label>Telefone<input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
      <p className="m">O prazo médio de entrega não é digitado: ele é calculado das entregas já recebidas deste fornecedor.</p>
      <label>Observações<textarea rows={3} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
    </Drawer>
  </div>;
}
