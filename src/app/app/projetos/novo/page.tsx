"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { db } from "@/lib/browser";
import { STAGES } from "@/lib/pricing";
import { useOrg } from "@/lib/useOrg";
import { CANAIS, CANAIS_COM_LINK } from "@/lib/gestao";
import { Skeleton, DataInput } from "@/components/ui";

// useSearchParams exige Suspense no App Router (pré-render estático).
export default function NovoProjeto() {
  return <Suspense fallback={<div className="w"><Skeleton lines={4} /></div>}><NovoProjetoForm /></Suspense>;
}

function NovoProjetoForm() {
  const { org } = useOrg(); const r = useRouter(); const sp = useSearchParams();
  // Cliente: novo, existente ou nenhum (projeto independente — ex.: peças de
  // pronta entrega). O cliente pode ser vinculado depois, na ficha do projeto.
  const [modo, setModo] = useState<"novo" | "existente" | "avulso">("novo"); const [cs, setCs] = useState<any[]>([]); const [csLoaded, setCsLoaded] = useState(false); const [cid, setCid] = useState("");
  const [c, setC] = useState({ name: "", phone: "", email: "", cidade: "", source: "", utm_source: "", utm_medium: "", utm_campaign: "", indicado_por: "" });
  const [p, setP] = useState({ name: "", title: "", stage: "lead", due: "", plan: "" });
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  useEffect(() => { if (org) db().from("contacts").select("id,name").eq("org_id", org).order("name").then(x => { setCs(x.data ?? []); setCsLoaded(true); }); }, [org]);
  // "Novo projeto" de dentro da ficha do cliente (?cliente=<id>): já chega
  // com o cliente existente pré-selecionado.
  useEffect(() => { const q = sp.get("cliente"); if (q && csLoaded && cs.some(x => x.id === q)) { setModo("existente"); setCid(q); } }, [sp, csLoaded, cs]);
  const ok = p.title.trim() && (modo === "avulso" || (modo === "novo" ? c.name.trim() : cid));
  async function save() {
    if (!org || !ok || busy) return; setBusy(true); setMsg("");
    let contact: string | null = cid;
    if (modo === "novo") {
      const x = await db().from("contacts").insert({ org_id: org, name: c.name.trim(), phone: c.phone || null, email: c.email || null, cidade: c.cidade.trim() || null, source: c.source || null, utm_source: c.utm_source || null, utm_medium: c.utm_medium || null, utm_campaign: c.utm_campaign || null, indicado_por: c.source === "Indicação" ? (c.indicado_por || null) : null, kind: "lead" }).select("id").single();
      if (x.error) { setBusy(false); return setMsg(x.error.message); }
      contact = x.data.id;
    }
    if (modo === "avulso") contact = null;
    // O valor do projeto NÃO é digitado aqui: o Plan.ia calcula a
    // partir do orçamento (e, depois do aceite, da proposta aceita).
    // Antes havia um campo "Valor estimado" e o valor digitado antes
    // de qualquer medida virava "o" valor do projeto; sem orçamento
    // o projeto fica "sem orçamento" — nunca um número inventado.
    const base = { org_id: org, contact_id: contact, title: p.title.trim(), stage: p.stage, due_date: p.due || null };
    // Nome do projeto (opcional, migration 0013) e entrega planejada
    // (migration 0016). Enquanto a migration não for aplicada a coluna não
    // existe: o insert tenta com o campo e, se o banco recusar por falta
    // da coluna, grava sem ele para não travar a criação do projeto.
    const comNome = { ...base, name: p.name.trim() || null, delivery_date: p.plan || null };
    const semNome = { ...base, delivery_date: p.plan || null };
    const semPlanejada = { ...base, name: p.name.trim() || null };
    let y = await db().from("projects").insert(comNome).select("id").single();
    // PostgREST: "Could not find the 'name' column of 'projects' in the schema cache".
    if (y.error && (y.error.message.includes("Could not find the 'name' column") || /column "name" of relation "projects" does not exist/.test(y.error.message))) {
      y = await db().from("projects").insert(semNome).select("id").single();
      if (!y.error) setMsg("Projeto criado, mas o nome não foi salvo: aplique a migration 0013_projeto_nome.sql no Supabase e o campo passa a funcionar.");
    }
    if (y.error && (y.error.message.includes("Could not find the 'delivery_date' column") || /column "delivery_date" of relation "projects" does not exist/.test(y.error.message))) {
      y = await db().from("projects").insert(p.name.trim() ? semPlanejada : base).select("id").single();
      if (!y.error) setMsg("Projeto criado, mas a entrega planejada não foi salva: aplique a migration 0016_entrega_planejada.sql no Supabase e o campo passa a funcionar.");
    }
    if (y.error) { setBusy(false); return setMsg(y.error.message); }
    await db().from("timeline_events").insert({ org_id: org, project_id: y.data.id, kind: "lead", title: modo === "avulso" ? "Projeto independente criado (sem cliente)" : `Projeto criado${c.source && modo === "novo" ? ` (${c.source})` : ""}` });
    r.push(`/app/projetos/${y.data.id}`);
  }
  return <div className="w"><Link href="/app/projetos" className="back">← Projetos</Link>
    <div className="ph"><div><h1>Novo projeto</h1><p>Cadastre o cliente e o ambiente — ou crie um projeto independente, sem cliente. O orçamento vem depois, dentro do projeto.</p></div></div>
    <div className="form">
      <div className="card"><div className="lbl">Cliente</div>
        <div className="seg"><button className={modo === "novo" ? "on" : ""} onClick={() => setModo("novo")}>Novo cliente</button><button className={modo === "existente" ? "on" : ""} onClick={() => setModo("existente")} disabled={csLoaded && !cs.length} title={csLoaded && !cs.length ? "Nenhum cliente cadastrado ainda — cadastre um como “Novo cliente”." : "Escolher um cliente já cadastrado"}>Cliente existente</button><button className={modo === "avulso" ? "on" : ""} onClick={() => setModo("avulso")}>Sem cliente</button></div>
        {modo === "avulso" && <p className="m">Projeto independente — ex.: peças de pronta entrega. O cliente pode ser vinculado depois, na ficha do projeto.</p>}
        {modo === "novo" && <div className="g">
          <label className="m">Nome*<input value={c.name} onChange={e => setC({ ...c, name: e.target.value })} placeholder="Ex.: Tainá Souza" /></label>
          <label className="m">WhatsApp<input value={c.phone} onChange={e => setC({ ...c, phone: e.target.value })} placeholder="(31) 99999-9999" inputMode="tel" /></label>
          <label className="m">E-mail<input value={c.email} onChange={e => setC({ ...c, email: e.target.value })} type="email" /></label>
          <label className="m">Cidade<input value={c.cidade} onChange={e => setC({ ...c, cidade: e.target.value })} placeholder="Ex.: Ipatinga" /></label>
          <label className="m">Origem<select value={c.source} onChange={e => setC({ ...c, source: e.target.value })}><option value="">Como chegou até você?</option>{CANAIS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
          {c.source === "Indicação" && <label className="m">Quem indicou?<input value={c.indicado_por} onChange={e => setC({ ...c, indicado_por: e.target.value })} placeholder="Nome de quem indicou" /></label>}
          {CANAIS_COM_LINK.includes(c.source as any) && <>
            <label className="m">UTM — origem do link<input value={c.utm_source} onChange={e => setC({ ...c, utm_source: e.target.value })} placeholder="Ex.: instagram" /></label>
            <label className="m">UTM — campanha<input value={c.utm_campaign} onChange={e => setC({ ...c, utm_campaign: e.target.value })} placeholder="Ex.: cozinha-junho" /></label>
          </>}</div>}
        {modo === "existente" && <label className="m">Cliente<select value={cid} onChange={e => setCid(e.target.value)}><option value="">Selecione…</option>{cs.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
        {modo === "existente" && csLoaded && !cs.length && <p className="m">Nenhum cliente cadastrado ainda — use “Novo cliente” acima.</p>}
      </div>
      <div className="card"><div className="lbl">Projeto</div><div className="g">
        <label className="m">Nome do projeto (opcional)<input value={p.name} onChange={e => setP({ ...p, name: e.target.value })} placeholder="Ex.: Cozinha Planejada — Teste" /></label>
        <label className="m">Ambiente*<input value={p.title} onChange={e => setP({ ...p, title: e.target.value })} placeholder="Ex.: Cozinha, Móvel da sala" /></label>
        <label className="m">Etapa inicial<select value={p.stage} onChange={e => setP({ ...p, stage: e.target.value })}>{STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="m">Entrega desejada<DataInput value={p.due || null} onChange={iso => setP(prev => ({ ...prev, due: iso ?? "", plan: prev.plan || iso || "" }))} onInvalid={() => setMsg("Data inválida — use o formato DD/MM/AAAA, com ano de 4 dígitos (ex.: 20/01/2027).")} ariaLabel="Entrega desejada" /></label>
        <label className="m">Entrega planejada<DataInput value={p.plan || null} onChange={iso => setP(prev => ({ ...prev, plan: iso ?? "" }))} onInvalid={() => setMsg("Data inválida — use o formato DD/MM/AAAA, com ano de 4 dígitos (ex.: 20/01/2027).")} ariaLabel="Entrega planejada" /></label>
        <p className="m" style={{ gridColumn: "1 / -1" }}>A desejada é a data que o cliente pediu; a planejada é o compromisso da marcenaria — é ela que alimenta o sinalizador de prazo. Ao informar a desejada, a planejada já vem preenchida e pode ser ajustada. O valor do projeto não é digitado aqui: o Plan.ia calcula a partir do orçamento — sem orçamento, o projeto fica "sem orçamento".</p></div></div>
      {msg && <p className="err">{msg}</p>}
      <button disabled={!ok || busy} onClick={save}>{busy ? "Salvando…" : "Criar projeto"}</button> <Link href="/app/projetos" className="btn s">Cancelar</Link>
    </div></div>;
}
