"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { db } from "@/lib/browser";
import { STAGES } from "@/lib/pricing";
import { useOrg } from "@/lib/useOrg";
import { CANAIS, CANAIS_COM_LINK } from "@/lib/gestao";

export default function NovoProjeto() {
  const { org } = useOrg(); const r = useRouter();
  // Cliente: novo, existente ou nenhum (projeto independente — ex.: peças de
  // pronta entrega). O cliente pode ser vinculado depois, na ficha do projeto.
  const [modo, setModo] = useState<"novo" | "existente" | "avulso">("novo"); const [cs, setCs] = useState<any[]>([]); const [cid, setCid] = useState("");
  const [c, setC] = useState({ name: "", phone: "", email: "", source: "", utm_source: "", utm_medium: "", utm_campaign: "", indicado_por: "" });
  const [p, setP] = useState({ title: "", stage: "lead", value: "", due: "" });
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  useEffect(() => { if (org) db().from("contacts").select("id,name").eq("org_id", org).order("name").then(x => setCs(x.data ?? [])); }, [org]);
  const ok = p.title.trim() && (modo === "avulso" || (modo === "novo" ? c.name.trim() : cid));
  async function save() {
    if (!org || !ok || busy) return; setBusy(true); setMsg("");
    let contact: string | null = cid;
    if (modo === "novo") {
      const x = await db().from("contacts").insert({ org_id: org, name: c.name.trim(), phone: c.phone || null, email: c.email || null, source: c.source || null, utm_source: c.utm_source || null, utm_medium: c.utm_medium || null, utm_campaign: c.utm_campaign || null, indicado_por: c.source === "Indicação" ? (c.indicado_por || null) : null, kind: "lead" }).select("id").single();
      if (x.error) { setBusy(false); return setMsg(x.error.message); }
      contact = x.data.id;
    }
    if (modo === "avulso") contact = null;
    const v = parseFloat(p.value.replace(/\./g, "").replace(",", "."));
    const y = await db().from("projects").insert({ org_id: org, contact_id: contact, title: p.title.trim(), stage: p.stage, value: isNaN(v) ? null : v, due_date: p.due || null }).select("id").single();
    if (y.error) { setBusy(false); return setMsg(y.error.message); }
    await db().from("timeline_events").insert({ org_id: org, project_id: y.data.id, kind: "lead", title: modo === "avulso" ? "Projeto independente criado (sem cliente)" : `Projeto criado${c.source && modo === "novo" ? ` (${c.source})` : ""}` });
    r.push(`/app/projetos/${y.data.id}`);
  }
  return <div className="w"><Link href="/app/projetos" className="back">← Projetos</Link>
    <div className="ph"><div><h1>Novo projeto</h1><p>Cadastre o cliente e o ambiente — ou crie um projeto independente, sem cliente. O orçamento vem depois, dentro do projeto.</p></div></div>
    <div className="form">
      <div className="card"><div className="lbl">Cliente</div>
        <div className="seg"><button className={modo === "novo" ? "on" : ""} onClick={() => setModo("novo")}>Novo cliente</button><button className={modo === "existente" ? "on" : ""} onClick={() => setModo("existente")} disabled={!cs.length}>Cliente existente</button><button className={modo === "avulso" ? "on" : ""} onClick={() => setModo("avulso")}>Sem cliente</button></div>
        {modo === "avulso" && <p className="m">Projeto independente — ex.: peças de pronta entrega. O cliente pode ser vinculado depois, na ficha do projeto.</p>}
        {modo === "novo" ? <div className="g">
          <label className="m">Nome*<input value={c.name} onChange={e => setC({ ...c, name: e.target.value })} placeholder="Ex.: Tainá Souza" /></label>
          <label className="m">WhatsApp<input value={c.phone} onChange={e => setC({ ...c, phone: e.target.value })} placeholder="(31) 99999-9999" inputMode="tel" /></label>
          <label className="m">E-mail<input value={c.email} onChange={e => setC({ ...c, email: e.target.value })} type="email" /></label>
          <label className="m">Origem<select value={c.source} onChange={e => setC({ ...c, source: e.target.value })}><option value="">Como chegou até você?</option>{CANAIS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
          {c.source === "Indicação" && <label className="m">Quem indicou?<input value={c.indicado_por} onChange={e => setC({ ...c, indicado_por: e.target.value })} placeholder="Nome de quem indicou" /></label>}
          {CANAIS_COM_LINK.includes(c.source as any) && <>
            <label className="m">UTM — origem do link<input value={c.utm_source} onChange={e => setC({ ...c, utm_source: e.target.value })} placeholder="Ex.: instagram" /></label>
            <label className="m">UTM — campanha<input value={c.utm_campaign} onChange={e => setC({ ...c, utm_campaign: e.target.value })} placeholder="Ex.: cozinha-junho" /></label>
          </>}</div>
          : <label className="m">Cliente<select value={cid} onChange={e => setCid(e.target.value)}><option value="">Selecione…</option>{cs.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
      </div>
      <div className="card"><div className="lbl">Projeto</div><div className="g">
        <label className="m">Ambiente*<input value={p.title} onChange={e => setP({ ...p, title: e.target.value })} placeholder="Ex.: Cozinha, Móvel da sala" /></label>
        <label className="m">Etapa inicial<select value={p.stage} onChange={e => setP({ ...p, stage: e.target.value })}>{STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="m">Valor estimado (R$)<input value={p.value} onChange={e => setP({ ...p, value: e.target.value })} inputMode="decimal" placeholder="Opcional" /></label>
        <label className="m">Entrega desejada<input type="date" value={p.due} onChange={e => setP({ ...p, due: e.target.value })} /></label></div></div>
      {msg && <p className="err">{msg}</p>}
      <button disabled={!ok || busy} onClick={save}>{busy ? "Salvando…" : "Criar projeto"}</button> <Link href="/app/projetos" className="btn s">Cancelar</Link>
    </div></div>;
}
