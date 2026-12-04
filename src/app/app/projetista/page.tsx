"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { db, bearer } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";

// Hospeda public/projetista.html em um iframe e grava no Supabase o que ele envia (postMessage, mesma origem).
export default function Projetista() {
  const { org, ready } = useOrg(); const fr = useRef<HTMLIFrameElement>(null); const [pid, setPid] = useState(""); const [title, setTitle] = useState("");
  useEffect(() => { setPid(new URLSearchParams(location.search).get("project") ?? ""); }, []);
  useEffect(() => {
    if (!org || !pid) return;
    db().from("projects").select("title,contacts(name)").eq("id", pid).single().then(r => setTitle(`${(r.data as any)?.contacts?.name ?? ""}: ${r.data?.title ?? ""}`));
    const post = (m: any) => fr.current?.contentWindow?.postMessage(m, location.origin);
    const say = (msg: string) => post({ t: "status", msg });
    const ev = (kind: string, t: string) => db().from("timeline_events").insert({ org_id: org, project_id: pid, kind, title: t });
    const saveDesign = async (design: any) => (await db().from("designs").upsert({ org_id: org, project_id: pid, data: design, updated_at: new Date().toISOString() }, { onConflict: "project_id" })).error?.message;
    async function onMsg(e: MessageEvent) {
      if (e.origin !== location.origin || e.source !== fr.current?.contentWindow) return;
      const d = e.data ?? {};
      if (d.t === "ready") { const r = await db().from("designs").select("data").eq("project_id", pid).maybeSingle(); if (r.data) post({ t: "load", design: r.data.data }); return; }
      if (d.t === "save") { say((await saveDesign(d.design)) ?? "Projeto salvo."); return; }
      if (d.t === "parts") {
        const s = d.summary; if (!s?.parts?.length) return say("Não há peças para enviar.");
        const er = await saveDesign(d.design); if (er) return say(er);
        await db().from("imports").delete().eq("project_id", pid).eq("source", "projetista");
        const imp = await db().from("imports").insert({ org_id: org, project_id: pid, source: "projetista", filename: "projetista-3d", unit: "mm", rows: s.parts.length, warnings: s.warnings }).select("id").single();
        if (imp.error) return say(imp.error.message);
        const rows = s.parts.map((p: any) => ({ org_id: org, project_id: pid, import_id: imp.data.id, ...p, raw: {} }));
        for (let i = 0; i < rows.length; i += 500) { const x = (await db().from("parts").insert(rows.slice(i, i + 500))).error; if (x) return say(x.message); }
        await db().from("cutting_plans").insert({ org_id: org, project_id: pid, import_id: imp.data.id, sheet_w: 2750, sheet_h: 1840, sheets: s.plan.total, utilization: s.plan.utilization, data: s.plan.groups });
        await ev("projeto3d", `Projeto 3D enviado: ${s.parts.length} linhas de peças, ${s.plan.total} chapas`);
        say(`Enviado: ${s.parts.length} linhas de peças e ${s.plan.total} chapas. Em Compras, use "Gerar chapas do plano de corte".`); return;
      }
      if (d.t === "quote") {
        const q = d.summary?.quote; if (!q || !Number.isFinite(q.total)) return say("Preço inválido: confira os percentuais.");
        const er = await saveDesign(d.design); if (er) return say(er);
        const v = (await db().from("quotes").select("version").eq("project_id", pid).order("version", { ascending: false }).limit(1)).data?.[0]?.version ?? 0;
        const r = await db().from("quotes").insert({ org_id: org, project_id: pid, version: v + 1, status: "enviada", total: q.total, margin_pct: q.params.mg, data: { rooms: [], params: { ...q.params, dias: 45 }, rows: q.rows, origem: "projetista" } });
        if (r.error) return say(r.error.message);
        await db().from("projects").update({ value: q.total }).eq("id", pid); await ev("orcamento", `Proposta v${v + 1} gerada pelo projetista 3D`);
        say(`Proposta v${v + 1} criada. Abra o projeto no funil, aba Orçamento, para copiar o link do cliente (prazo padrão de 45 dias úteis).`); return;
      }
      if (d.t === "render") {
        if (!d.image) return say("3D indisponível neste navegador.");
        const blob = await (await fetch(d.image)).blob(), fd = new FormData();
        fd.set("photo", new File([blob], "3d.png", { type: "image/png" })); fd.set("prompt", d.prompt); fd.set("org_id", org as string); fd.set("project_id", pid); fd.set("strength", String(d.strength));
        say("Gerando render, pode levar alguns segundos…");
        const r = await fetch("/api/ai/render", { method: "POST", headers: { Authorization: `Bearer ${await bearer()}` }, body: fd }); const j = await r.json().catch(() => ({}));
        if (j.url) { post({ t: "render", url: j.url }); say("Render pronto."); } else say(j.error ?? "Falha no render.");
      }
    }
    window.addEventListener("message", onMsg); return () => window.removeEventListener("message", onMsg);
  }, [org, pid]);
  if (!ready) return <div className="w">Carregando…</div>;
  if (!pid) return <div className="w"><p>Abra o projetista a partir de um projeto no <Link href="/app">funil</Link>.</p></div>;
  return <div className="w"><p><Link href="/app">Voltar ao funil</Link> <b>{title}</b></p>
    <iframe ref={fr} src="/projetista.html" title="Projetista 3D" style={{ width: "100%", height: "calc(100vh - 120px)", minHeight: 760, border: "1px solid var(--line)" }} /></div>;
}
