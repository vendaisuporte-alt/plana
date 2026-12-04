"use client";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { db } from "@/lib/browser";
import { DEFAULT_TABLE, STAGES, brl } from "@/lib/pricing";
import Project from "@/components/Project";
import Nav from "@/components/Nav";

export default function App() {
  const r = useRouter(); const [org, setOrg] = useState<string | null>(null); const [ready, setReady] = useState(false);
  const [ps, setPs] = useState<any[]>([]); const [sel, setSel] = useState<any>(null); const [orgName, setOrgName] = useState("");
  const [f, setF] = useState({ name: "", phone: "", title: "", source: "" });
  const load = useCallback(async (o: string) => {
    const { data } = await db().from("projects").select("*, contacts(name,phone)").eq("org_id", o).order("created_at", { ascending: false }); setPs(data ?? []);
  }, []);
  useEffect(() => { (async () => {
    const { data: s } = await db().auth.getSession(); if (!s.session) { r.push("/login"); return; }
    const { data } = await db().from("memberships").select("org_id").limit(1); const o = data?.[0]?.org_id ?? null;
    setOrg(o); setReady(true); if (o) load(o);
  })(); }, [load, r]);
  async function createOrg() {
    const { data, error } = await db().rpc("create_org", { n: orgName }); if (error) return alert(error.message);
    await db().from("price_tables").insert({ org_id: data, name: "Padrão", data: DEFAULT_TABLE }); setOrg(data); load(data);
  }
  async function addLead() {
    if (!org || !f.name || !f.title) return;
    const c = await db().from("contacts").insert({ org_id: org, name: f.name, phone: f.phone, source: f.source, kind: "lead" }).select("id").single(); if (c.error) return alert(c.error.message);
    const p = await db().from("projects").insert({ org_id: org, contact_id: c.data.id, title: f.title }).select("id").single();
    if (p.data) await db().from("timeline_events").insert({ org_id: org, project_id: p.data.id, kind: "lead", title: `Lead criado${f.source ? ` (${f.source})` : ""}` });
    setF({ name: "", phone: "", title: "", source: "" }); load(org);
  }
  async function move(p: any, stage: string) {
    if (["producao", "instalacao"].includes(stage)) {
      const m = await db().from("measurements").select("validated").eq("project_id", p.id).maybeSingle();
      const q = await db().from("quotes").select("id").eq("project_id", p.id).eq("status", "aprovada").limit(1);
      if (!m.data?.validated) return alert("Valide a visita técnica antes de enviar para produção.");
      if (!q.data?.length) return alert("Falta proposta aprovada pelo cliente.");
      if (stage === "producao") {
        const c = await db().from("contracts").select("id").eq("project_id", p.id).eq("status", "assinado").limit(1);
        const e = await db().from("payments").select("id").eq("project_id", p.id).like("descricao", "Entrada%").eq("status", "pago").limit(1);
        if (!c.data?.length) return alert("Falta contrato assinado pelo cliente.");
        if (!e.data?.length) return alert("Falta registrar o pagamento da entrada.");
      }
    }
    await db().from("projects").update({ stage }).eq("id", p.id);
    await db().from("timeline_events").insert({ org_id: org, project_id: p.id, kind: "etapa", title: `Etapa: ${STAGES.find(s => s[0] === stage)?.[1]}` });
    load(org!); if (sel?.id === p.id) setSel({ ...p, stage });
  }
  if (!ready) return <div className="w">Carregando…</div>;
  if (!org) return <div className="w" style={{ maxWidth: 420 }}><h1>Sua marcenaria</h1><div className="card"><input placeholder="Nome da empresa" value={orgName} onChange={e => setOrgName(e.target.value)} /><p><button onClick={createOrg}>Criar</button></p></div></div>;
  return <div className="w">
    <div style={{ display: "flex", justifyContent: "space-between" }}><h1>Funil e produção</h1><button className="s" onClick={async () => { await db().auth.signOut(); r.push("/login"); }}>Sair</button></div>
    <Nav />
    <div className="card"><h3>Novo lead</h3><div className="g">
      <input placeholder="Nome" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
      <input placeholder="WhatsApp" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
      <input placeholder="Ambiente (ex.: cozinha)" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
      <input placeholder="Origem (indicação, Instagram…)" value={f.source} onChange={e => setF({ ...f, source: e.target.value })} />
      <button onClick={addLead}>Adicionar</button></div></div>
    <div className="board">{STAGES.map(([k, l]) => <div className="col" key={k}><b>{l}</b> <span className="m">{ps.filter(p => p.stage === k).length}</span>
      {ps.filter(p => p.stage === k).map(p => <div key={p.id} className={"cd" + (sel?.id === p.id ? " on" : "")} onClick={() => setSel(p)}>
        <b>{p.contacts?.name}</b><br />{p.title}{p.value ? <><br />{brl(p.value)}</> : null}
        <select value={p.stage} onClick={e => e.stopPropagation()} onChange={e => move(p, e.target.value)}>{STAGES.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></div>)}</div>)}</div>
    {sel && <div style={{ marginTop: 12 }}><Project key={sel.id} org={org} p={sel} onSaved={() => load(org)} /></div>}
  </div>;
}
