"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { db } from "@/lib/browser";
import { STAGES } from "@/lib/pricing";
import { moveStage } from "@/lib/stage";
import { useOrg } from "@/lib/useOrg";
import Project from "@/components/Project";

export default function ProjetoPage() {
  const { id } = useParams<{ id: string }>(); const { org } = useOrg(); const [p, setP] = useState<any>(null); const [err, setErr] = useState("");
  const load = useCallback(async () => {
    if (!org) return;
    const { data, error } = await db().from("projects").select("*, contacts(name,phone,email)").eq("id", id).eq("org_id", org).maybeSingle();
    if (error) setErr(error.message); else if (!data) setErr("Projeto não encontrado."); else { setErr(""); setP(data); }
  }, [id, org]);
  useEffect(() => { load(); }, [load]);
  async function move(stage: string) { const e = await moveStage(org!, p, stage); if (e) alert(e); load(); }
  if (err) return <div className="w"><Link href="/app/projetos" className="back">← Projetos</Link><p className="err">{err}</p></div>;
  if (!p) return <div className="w"><span className="m">Carregando…</span></div>;
  return <div className="w"><Link href="/app/projetos" className="back">← Projetos</Link>
    <div className="ph"><div><h1>{p.contacts?.name ?? "Sem cliente"}</h1><p>{p.title}{p.contacts?.phone ? ` · ${p.contacts.phone}` : ""}</p></div>
      <label className="m" style={{ minWidth: 190 }}>Etapa<select value={p.stage} onChange={e => move(e.target.value)}>{STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></div>
    <Project key={p.id} org={org!} p={p} onSaved={load} />
  </div>;
}
