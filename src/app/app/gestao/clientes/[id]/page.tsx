"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { CANAIS, CANAIS_COM_LINK, brl2 } from "@/lib/gestao";
import { STAGES } from "@/lib/pricing";
import { quoteDeReferencia } from "@/lib/valor-projeto";

// Fase UX: lista e busca são o conteúdo principal; o cadastro sai da parte
// de cima da página e vai para um drawer lateral.
// Correção: o app usava `origem`/`note`, colunas que nunca existiram em
// contacts — a edição falhava no banco. O certo é `source`/`notes`.
// Canais (0008_canais.sql): canal em contacts.source, UTM do link e quem
// indicou quando o canal é Indicação.
const empty = { name: "", phone: "", email: "", cidade: "", source: "", notes: "", utm_source: "", utm_medium: "", utm_campaign: "", indicado_por: "" };

export default function Cliente() {
  const toast = useToast();
  const { id } = useParams<{ id: string }>(); const { org } = useGestaoOrg();
  const [c, setC] = useState<any>(null); const [hist, setHist] = useState<any[]>([]); const [loaded, setLoaded] = useState(false);
  const [f, setF] = useState(empty);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (org) db().from("contacts").select("*").eq("id", id).eq("org_id", org).maybeSingle().then(r => { setC(r.data); setF({ name: r.data?.name ?? "", phone: r.data?.phone ?? "", email: r.data?.email ?? "", cidade: r.data?.cidade ?? "", source: r.data?.source ?? "", notes: r.data?.notes ?? "", utm_source: r.data?.utm_source ?? "", utm_medium: r.data?.utm_medium ?? "", utm_campaign: r.data?.utm_campaign ?? "", indicado_por: r.data?.indicado_por ?? "" }); setLoaded(true); }); }, [id, org]);
  useEffect(() => { if (org) db().from("projects").select("*,quotes(total,version,status)").eq("contact_id", id).eq("org_id", org).order("created_at", { ascending: false }).then(r => setHist(r.data ?? [])); }, [id, org]);
  const comLink = CANAIS_COM_LINK.includes(f.source as any);
  // Hooks sempre antes de qualquer return: o useMemo ficava depois do
  // `if (!c) return <Skeleton/>`, então na primeira renderização ele não
  // era chamado e, quando o cliente carregava, o React via um hook a mais —
  // "Rendered more hooks than during the previous render" — e a página
  // quebrava com "Application error: a client-side exception has occurred"
  // toda vez que se abria um cliente.
  // Valor do projeto: total da proposta de referência (aceita, ou a
  // mais recente) — nunca o projects.value cru, que já guardou valor
  // estimado digitado à mão. Sem proposta, o projeto não soma nada.
  const val = (x: any) => quoteDeReferencia(x.quotes ?? [])?.total ?? null;
  const tot = useMemo(() => hist.reduce((s, x) => s + Number(val(x) ?? 0), 0), [hist]);
  const etapa = (x: any) => STAGES.find(s => s[0] === x.stage)?.[1] ?? x.stage;
  async function save() {
    const r = await db().from("contacts").update({ name: f.name, phone: f.phone || null, email: f.email || null, cidade: f.cidade.trim() || null, source: f.source || null, notes: f.notes || null, utm_source: f.utm_source || null, utm_medium: f.utm_medium || null, utm_campaign: f.utm_campaign || null, indicado_por: f.source === "Indicação" ? (f.indicado_por || null) : null }).eq("id", id).eq("org_id", org);
    if (r.error) return toast(r.error.message, "err"); setC({ ...c, ...f }); setOpen(false); toast("Cliente atualizado");
  }
  if (!loaded) return <div><Skeleton lines={5} /></div>;
  if (!c) return <div><Link href="/app/gestao/clientes" className="back">← Clientes</Link><p className="err">Cliente não encontrado.</p></div>;
  const utm = [c.utm_source, c.utm_medium, c.utm_campaign].filter(Boolean).join(" · ");
  return <div>
    <Link href="/app/gestao/clientes" className="back">← Clientes</Link>
    <div className="ph"><div><h1>{c.name}</h1><p>{[c.cidade, c.phone, c.email, c.source].filter(Boolean).join(" · ") || "Sem contato registrado"}</p>
      {c.source === "Indicação" && c.indicado_por && <p className="m">Indicado por {c.indicado_por}</p>}</div>
      <button onClick={() => setOpen(true)}>Editar</button></div>
    <div className="stats">
      <div className="stat"><div className="l">Projetos</div><div className="v">{hist.length}</div></div>
      <div className="stat"><div className="l">Total dos projetos</div><div className="v">{tot ? brl2(tot) : "—"}</div></div>
      <div className="stat"><div className="l">Interações</div><div className="v">{c.interactions_count ?? 0}</div></div>
    </div>
    <div className="card"><h3>Origem do cliente</h3>
      <p><b>Canal:</b> {c.source || "Não informado"}</p>
      {c.cidade && <p><b>Cidade:</b> {c.cidade}</p>}
      {utm && <p className="m">UTM: {utm}</p>}
      {c.source === "Indicação" && <p className="m">Indicado por: {c.indicado_por || "não registrado"}</p>}
      {c.notes && <p className="m">{c.notes}</p>}
      {!c.source && <p className="m">Sem canal registrado — edite a ficha e escolha de onde ele veio.</p>}
    </div>
    <div className="card"><h3>Histórico de projetos</h3>
      {!hist.length && <p className="m">Nenhum projeto. O primeiro projeto nasce do Funil.</p>}
      {hist.map(x => <p key={x.id} style={{ margin: "8px 0" }}><b>{x.name ?? x.title}</b>{x.name && <><br /><span className="m">{x.title}</span></>}<br /><span className="m">{etapa(x)} {val(x) ? ` · ${brl2(Number(val(x)))}` : ""}</span>{" "}<Link className="lnk" href={`/app/projetos/${x.id}`}>Abrir →</Link></p>)}
      <p style={{ marginTop: 12 }}><Link className="lnk" href={`/app/projetos/novo?cliente=${id}`}>+ Novo projeto para este cliente</Link></p>
    </div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Editar cliente" footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save}>Salvar</button></>}>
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
