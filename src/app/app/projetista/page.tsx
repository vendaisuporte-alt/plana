"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { db, bearer } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";
import { useToast } from "@/components/ui";
import { brl } from "@/lib/pricing";
import { plan as cutPlan } from "@/lib/cutting";

// Projetista como cérebro do projeto: o 3D (public/projetista.html, em iframe)
// continua desenhando e calculando, e esta página é a camada da plataforma:
// mostra a lista de peças com ambiente e custo, os totais do projeto e os
// custos da empresa (catálogo de acabamentos + parâmetros), que alimentam o 3D.

type Acab = { nome: string; m2: number; tipo: "mel" | "wood" | "laca" };
type Settings = { acab: Acab[]; t: number; fita: number; mo: number; mod: number; mg: number; rt: number; im: number; vd: number };
// Mesmos padrões do projetista.html. Usados quando a empresa ainda não
// calibrou os próprios custos (tabela projetista_settings, migration 0009).
const DEFAULT_SETTINGS: Settings = {
  acab: [
    { nome: "Branco TX", m2: 52, tipo: "mel" },
    { nome: "Amadeirado", m2: 78, tipo: "wood" },
    { nome: "Laca ou PU", m2: 210, tipo: "laca" },
  ],
  t: 15, fita: 3, mo: 12, mod: 90, mg: 28, rt: 8, im: 6, vd: 3,
};
const TIPOS: [Acab["tipo"], string][] = [["mel", "Melamina"], ["wood", "Amadeirado"], ["laca", "Laca / PU"]];
const SHEET_M2 = 2750 * 1840 / 1e6;

type PartRow = { id: string; name: string; module: string | null; material: string | null; thickness_mm: number | null; length_mm: number; width_mm: number; qty: number; edges: string | null; raw: { ambiente?: string } | null };
type Costs = { mat: number; fer: number; fita: number; mo: number; custo: number; preco: number; chapas: number; pieces: number; ml: number; byModule?: { mod: string; ambiente: string; pieces: number; areaM2: number; custoMaterial: number }[] };

// R$/m² do material da peça ("Branco TX 15 mm", "Fundo 6 mm", ...).
function priceM2(material: string | null, s: Settings): number {
  if (!material) return s.acab[0]?.m2 ?? 0;
  if (/^fundo/i.test(material)) return 20;
  return s.acab.find(a => material.startsWith(a.nome))?.m2 ?? s.acab[0]?.m2 ?? 0;
}
const parseEdges = (e: string | null) => { const v = parseFloat(String(e ?? "").replace(",", ".")); return Number.isFinite(v) ? v : 0; };

export default function Projetista() {
  const { org, ready } = useOrg(); const toast = useToast();
  const fr = useRef<HTMLIFrameElement>(null);
  const [pid, setPid] = useState(""); const [title, setTitle] = useState(""); const [h, setH] = useState(1100);
  const [parts, setParts] = useState<PartRow[]>([]);
  const [costs, setCosts] = useState<Costs | null>(null);
  const [sheets, setSheets] = useState<number | null>(null);
  const [quote, setQuote] = useState<{ version: number; status: string; total: number } | null>(null);
  const [panelReady, setPanelReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [settingsSaved, setSettingsSaved] = useState(false); // false = tabela 0009 ainda não aplicada ou nunca salva
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => { setPid(new URLSearchParams(location.search).get("project") ?? ""); }, []);

  // Custos da empresa (migration 0009). Sem a tabela, usa os padrões e avisa.
  useEffect(() => {
    if (!org) return;
    db().from("projetista_settings").select("data").eq("org_id", org).maybeSingle().then(r => {
      if (r.error || !r.data?.data || typeof r.data.data !== "object") return;
      const d = r.data.data as Partial<Settings>;
      if (Array.isArray(d.acab) && d.acab.length) { setSettings({ ...DEFAULT_SETTINGS, ...d, acab: d.acab }); setSettingsSaved(true); }
    });
  }, [org]);

  // Painel de peças e custos: lê as peças enviadas pelo 3D, o último
  // instantâneo de custos gravado no desenho e a última proposta.
  async function loadPanel() {
    if (!org || !pid) return;
    const [pr, dg, cp, qt] = await Promise.all([
      db().from("parts").select("id,name,module,material,thickness_mm,length_mm,width_mm,qty,edges,raw").eq("project_id", pid).order("module").order("name"),
      db().from("designs").select("data").eq("project_id", pid).maybeSingle(),
      db().from("cutting_plans").select("sheets").eq("project_id", pid).order("created_at", { ascending: false }).limit(1),
      db().from("quotes").select("version,status,total").eq("project_id", pid).order("version", { ascending: false }).limit(1),
    ]);
    setParts((pr.data ?? []) as PartRow[]);
    setCosts((dg.data?.data as { costs?: Costs } | null)?.costs ?? null);
    setSheets(cp.data?.[0]?.sheets ?? null);
    setQuote(qt.data?.[0] ? { version: qt.data[0].version, status: qt.data[0].status, total: Number(qt.data[0].total ?? 0) } : null);
    setPanelReady(true);
  }
  useEffect(() => { loadPanel(); }, [org, pid]);

  useEffect(() => {
    if (!org || !pid) return;
    db().from("projects").select("title,contacts(name)").eq("id", pid).single().then(r => setTitle(`${(r.data as any)?.contacts?.name ?? ""}: ${r.data?.title ?? ""}`));
    const post = (m: any) => fr.current?.contentWindow?.postMessage(m, location.origin);
    const say = (msg: string) => post({ t: "status", msg });
    const ev = (kind: string, t: string) => db().from("timeline_events").insert({ org_id: org, project_id: pid, kind, title: t });
    const saveDesign = async (design: any) => (await db().from("designs").upsert({ org_id: org, project_id: pid, data: design, updated_at: new Date().toISOString() }, { onConflict: "project_id" })).error?.message;
    const loadSettings = async (): Promise<Settings> => {
      const r = await db().from("projetista_settings").select("data").eq("org_id", org).maybeSingle();
      if (!r.error && r.data?.data && typeof r.data.data === "object") {
        const d = r.data.data as Partial<Settings>;
        if (Array.isArray(d.acab) && d.acab.length) return { ...DEFAULT_SETTINGS, ...d, acab: d.acab };
      }
      return DEFAULT_SETTINGS;
    };
    async function onMsg(e: MessageEvent) {
      if (e.origin !== location.origin || e.source !== fr.current?.contentWindow) return;
      const d = e.data ?? {};
      if (d.t === "size") { if (Number.isFinite(d.h)) setH(Math.max(700, Math.ceil(d.h) + 8)); return; }
      if (d.t === "ready") {
        const [r, s] = await Promise.all([
          db().from("designs").select("data").eq("project_id", pid).maybeSingle(),
          loadSettings(),
        ]);
        setSettings(s);
        post({ t: "load", design: r.data?.data ?? null, settings: s });
        return;
      }
      if (d.t === "save") { say((await saveDesign(d.design)) ?? "Projeto salvo."); loadPanel(); return; }
      if (d.t === "parts") {
        const s = d.summary; if (!s?.parts?.length) return say("Não há peças para enviar.");
        const er = await saveDesign(d.design); if (er) return say(er);
        await db().from("imports").delete().eq("project_id", pid).eq("source", "projetista");
        const imp = await db().from("imports").insert({ org_id: org, project_id: pid, source: "projetista", filename: "projetista-3d", unit: "mm", rows: s.parts.length, warnings: s.warnings }).select("id").single();
        if (imp.error) return say(imp.error.message);
        const rows = s.parts.map((p: any) => ({ org_id: org, project_id: pid, import_id: imp.data.id, ...p, raw: { ambiente: p.ambiente ?? "Cozinha" } }));
        for (let i = 0; i < rows.length; i += 500) { const x = (await db().from("parts").insert(rows.slice(i, i + 500))).error; if (x) return say(x.message); }
        await db().from("cutting_plans").insert({ org_id: org, project_id: pid, import_id: imp.data.id, sheet_w: 2750, sheet_h: 1840, sheets: s.plan.total, utilization: s.plan.utilization, data: s.plan.groups });
        await ev("projeto3d", `Projeto 3D enviado: ${s.parts.length} linhas de peças, ${s.plan.total} chapas`);
        say(`Enviado: ${s.parts.length} linhas de peças e ${s.plan.total} chapas. Em Compras, use "Gerar chapas do plano de corte".`);
        loadPanel(); return;
      }
      if (d.t === "quote") {
        const q = d.summary?.quote; if (!q || !Number.isFinite(q.total)) return say("Preço inválido: confira os percentuais.");
        const er = await saveDesign(d.design); if (er) return say(er);
        const v = (await db().from("quotes").select("version").eq("project_id", pid).order("version", { ascending: false }).limit(1)).data?.[0]?.version ?? 0;
        const r = await db().from("quotes").insert({ org_id: org, project_id: pid, version: v + 1, status: "enviada", total: q.total, margin_pct: q.params.mg, data: { rooms: [], params: { ...q.params, dias: 45 }, rows: q.rows, origem: "projetista" } });
        if (r.error) return say(r.error.message);
        await db().from("projects").update({ value: q.total }).eq("id", pid); await ev("orcamento", `Proposta v${v + 1} gerada pelo projetista 3D`);
        say(`Proposta v${v + 1} criada. Abra o projeto no funil, aba Orçamento, para copiar o link do cliente (prazo padrão de 45 dias úteis).`);
        loadPanel(); return;
      }
      if (d.t === "renderlocal") {
        // Render realista feito no navegador (sem IA): sobe o JPG para o mesmo bucket e registra no histórico do projeto.
        if (!(d.blob instanceof Blob)) return say("Imagem inválida.");
        const id = crypto.randomUUID(), path = `${org}/renders/${id}.jpg`;
        const up = await db().storage.from("project-files").upload(path, d.blob, { contentType: "image/jpeg" });
        if (up.error) return say(up.error.message);
        await db().from("ai_jobs").insert({ id, org_id: org, project_id: pid, kind: "render-realista", provider: "plana-local", prompt: String(d.q ?? ""), output_path: path, status: "ok" });
        await ev("render", "Render realista salvo (gerado no navegador, sem IA)");
        say("Render salvo no projeto."); return;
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

  async function saveSettings() {
    setSavingSettings(true);
    const r = await db().from("projetista_settings").upsert({ org_id: org, data: settings, updated_at: new Date().toISOString() }, { onConflict: "org_id" });
    setSavingSettings(false);
    if (r.error) { toast(`Não foi possível salvar os custos da empresa: ${r.error.message}. Rode a migration supabase/0009_projetista.sql no Supabase e tente de novo.`, "err"); return; }
    setSettingsSaved(true);
    fr.current?.contentWindow?.postMessage({ t: "settings", settings }, location.origin);
    toast("Custos da empresa salvos. Valem para os próximos projetos e para o 3D aberto ao salvar.", "ok");
  }

  if (!ready) return <div className="w">Carregando…</div>;
  if (!pid) return <div className="w"><p>Abra o projetista a partir de um projeto no <Link href="/app">funil</Link>.</p></div>;

  // ---- Painel: custos calculados a partir das peças enviadas ----
  const totalPieces = parts.reduce((s, p) => s + (p.qty || 0), 0);
  const modules = [...new Set(parts.map(p => p.module ?? "Módulo"))];
  const fitaM = parts.reduce((s, p) => s + parseEdges(p.edges) * (p.qty || 0), 0);
  const fitaCost = fitaM * settings.fita;
  const moCost = totalPieces * settings.mo + modules.length * settings.mod;
  // Chapas pelo mesmo algoritmo de encaixe do 3D (src/lib/cutting.ts).
  let matSheets = 0;
  try {
    const pl = cutPlan(parts.map(p => ({ name: p.name, module: p.module ?? undefined, material: p.material ?? undefined, thickness_mm: p.thickness_mm ?? undefined, length_mm: p.length_mm, width_mm: p.width_mm, qty: p.qty, edges: p.edges ?? undefined, raw: {} })), 2750, 1840, 4);
    matSheets = pl.groups.reduce((s, g) => s + g.count * priceM2(g.key.split(" | ")[0], settings) * SHEET_M2, 0);
  } catch { matSheets = 0; }
  const pct = 1 - (settings.mg + settings.rt + settings.im + settings.vd) / 100;
  const computedCost = matSheets + fitaCost + moCost; // sem ferragens: elas vêm do instantâneo do 3D
  const computedPrice = pct > 0.05 ? computedCost / pct : NaN;
  const tot = costs ? { mat: costs.mat, fer: costs.fer, fita: costs.fita, mo: costs.mo, custo: costs.custo, preco: costs.preco, chapas: costs.chapas, pieces: costs.pieces }
    : { mat: matSheets, fer: null as number | null, fita: fitaCost, mo: moCost, custo: computedCost, preco: computedPrice, chapas: sheets ?? null, pieces: totalPieces };
  const byAmb = new Map<string, PartRow[]>();
  parts.forEach(p => { const a = p.raw?.ambiente ?? "Cozinha"; const l = byAmb.get(a) ?? []; l.push(p); byAmb.set(a, l); });
  const partCost = (p: PartRow) => (p.length_mm * p.width_mm / 1e6) * (p.qty || 0) * priceM2(p.material, settings);

  return <div className="w"><Link href="/app" className="back">← Voltar ao funil</Link>
    <div className="ph"><div><h1>Projetista 3D</h1><p>{title}</p></div>
      <Link className="btn s" href={`/app/projetos/${pid}`}>Ver projeto →</Link></div>
    <iframe ref={fr} src="/projetista.html" title="Projetista 3D" style={{ width: "100%", height: h, border: 0, display: "block", background: "transparent" }} />

    <div className="card" style={{ marginTop: 18 }}>
      <div className="lbl">Peças e custos do projeto</div>
      {!panelReady ? <p className="m">Carregando peças…</p> : parts.length === 0 ? (
        <p className="m">Nenhuma peça enviada ainda. Monte os módulos no 3D acima e clique em “Enviar peças e corte ao projeto” — a lista de peças, com ambiente e custo, aparece aqui e alimenta o plano de corte e as compras.</p>
      ) : (<>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 12, marginBottom: 16 }}>
          <div className="kpi"><span>Preço final</span><b>{Number.isFinite(tot.preco) ? brl(tot.preco) : "—"}</b></div>
          <div className="kpi"><span>Custo direto</span><b>{brl(tot.custo)}</b></div>
          <div className="kpi"><span>Chapas</span><b>{tot.chapas ?? "—"}</b></div>
          <div className="kpi"><span>Peças</span><b>{tot.pieces}</b></div>
        </div>
        <div className="sc"><table>
          <thead><tr><th>Ambiente</th><th>Peça</th><th>Módulo</th><th>Material</th><th>Medida (mm)</th><th>Qtd</th><th>Área (m²)</th><th>Custo material</th></tr></thead>
          <tbody>{[...byAmb.entries()].map(([amb, rows]) => (<>
            <tr key={`h-${amb}`}><td colSpan={8} style={{ fontWeight: 600 }}>{amb} · {rows.reduce((s, p) => s + (p.qty || 0), 0)} peças · {brl(rows.reduce((s, p) => s + partCost(p), 0))} de material</td></tr>
            {rows.map(p => <tr key={p.id}>
              <td></td><td>{p.name}</td><td>{p.module}</td><td>{p.material}</td>
              <td>{Math.max(p.length_mm, p.width_mm)} × {Math.min(p.length_mm, p.width_mm)}</td>
              <td>{p.qty}</td><td>{((p.length_mm * p.width_mm / 1e6) * (p.qty || 0)).toFixed(2)}</td><td>{brl(partCost(p))}</td>
            </tr>)}
          </>))}
          </tbody>
        </table></div>
        <div className="l" style={{ marginTop: 16 }}>{[
          ["Chapas", tot.mat != null ? brl(tot.mat) : "—"],
          ["Ferragens", tot.fer != null ? brl(tot.fer) : "—"],
          ["Fita de borda (" + fitaM.toFixed(1) + " m)", brl(tot.fita)],
          ["Mão de obra (" + totalPieces + " peças, " + modules.length + " módulos)", brl(tot.mo)],
          ["Custo direto", brl(tot.custo)],
          ["Impostos", Number.isFinite(tot.preco) ? brl(tot.preco * settings.im / 100) : "—"],
          ["Comissão do arquiteto (RT)", Number.isFinite(tot.preco) ? brl(tot.preco * settings.rt / 100) : "—"],
          ["Comissão do vendedor", Number.isFinite(tot.preco) ? brl(tot.preco * settings.vd / 100) : "—"],
          ["Margem líquida", Number.isFinite(tot.preco) ? brl(tot.preco * settings.mg / 100) : "—"],
          ["Preço final", Number.isFinite(tot.preco) ? brl(tot.preco) : "—"],
        ].map(([a, b]) => <div key={a}><span>{a}</span><span>{b}</span></div>)}</div>
        {!costs && <p className="m" style={{ marginTop: 10 }}>Ferragens e totais finais são calculados pelo 3D: envie as peças pelo botão do 3D para gravar o instantâneo completo. Chapas, fita e mão de obra acima já são calculadas aqui, na plataforma.</p>}
        {quote && <p style={{ marginTop: 12 }}>Última proposta: <b>v{quote.version} · {quote.status} · {brl(quote.total)}</b> — <Link className="lnk" href={`/app/projetos/${pid}`}>abrir o projeto</Link></p>}
      </>)}
    </div>

    <div className="card">
      <div className="lbl">Custos e acabamentos da empresa</div>
      <p className="m">Estes valores alimentam a calculadora do 3D e o painel acima. Antes eles eram fixos e iguais para todo mundo; agora são os custos reais da sua marcenaria. Valem para os próximos projetos e para o 3D aberto, ao salvar.</p>
      {!settingsSaved && <p className="warn" style={{ borderLeft: "3px solid var(--bad)", padding: "2px 10px", color: "var(--bad)" }}>Usando os valores de exemplo — a tabela de custos ainda não existe no banco. Rode a migration supabase/0009_projetista.sql no Supabase para salvar os custos da empresa.</p>}
      <div className="sc"><table>
        <thead><tr><th>Acabamento</th><th>R$/m²</th><th>Tipo</th><th></th></tr></thead>
        <tbody>{settings.acab.map((a, i) => <tr key={i}>
          <td><input value={a.nome} onChange={e => setSettings(s => ({ ...s, acab: s.acab.map((x, j) => j === i ? { ...x, nome: e.target.value } : x) }))} /></td>
          <td><input type="number" step="any" value={a.m2} onChange={e => setSettings(s => ({ ...s, acab: s.acab.map((x, j) => j === i ? { ...x, m2: +e.target.value || 0 } : x) }))} /></td>
          <td><select value={a.tipo} onChange={e => setSettings(s => ({ ...s, acab: s.acab.map((x, j) => j === i ? { ...x, tipo: e.target.value as Acab["tipo"] } : x) }))}>{TIPOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
          <td><button onClick={() => setSettings(s => ({ ...s, acab: s.acab.filter((_, j) => j !== i) }))} disabled={settings.acab.length <= 1}>Remover</button></td>
        </tr>)}
        </tbody>
      </table></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>
        <button className="btn s" onClick={() => setSettings(s => ({ ...s, acab: [...s.acab, { nome: "Novo acabamento", m2: 100, tipo: "mel" }] }))}>+ Acabamento</button>
      </div>
      <div className="f">
        <label>Espessura (mm)<select value={settings.t} onChange={e => setSettings(s => ({ ...s, t: +e.target.value }))}><option value={15}>15</option><option value={18}>18</option></select></label>
        <label>Fita de borda (R$/m)<input type="number" step="any" value={settings.fita} onChange={e => setSettings(s => ({ ...s, fita: +e.target.value || 0 }))} /></label>
        <label>Mão de obra (R$/peça)<input type="number" step="any" value={settings.mo} onChange={e => setSettings(s => ({ ...s, mo: +e.target.value || 0 }))} /></label>
        <label>Instalação (R$/módulo)<input type="number" step="any" value={settings.mod} onChange={e => setSettings(s => ({ ...s, mod: +e.target.value || 0 }))} /></label>
        <label>Margem (%)<input type="number" step="any" value={settings.mg} onChange={e => setSettings(s => ({ ...s, mg: +e.target.value || 0 }))} /></label>
        <label>RT arquiteto (%)<input type="number" step="any" value={settings.rt} onChange={e => setSettings(s => ({ ...s, rt: +e.target.value || 0 }))} /></label>
        <label>Impostos (%)<input type="number" step="any" value={settings.im} onChange={e => setSettings(s => ({ ...s, im: +e.target.value || 0 }))} /></label>
        <label>Vendedor (%)<input type="number" step="any" value={settings.vd} onChange={e => setSettings(s => ({ ...s, vd: +e.target.value || 0 }))} /></label>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        <button className="btn" onClick={saveSettings} disabled={savingSettings}>{savingSettings ? "Salvando…" : "Salvar custos da empresa"}</button>
        <button className="btn s" onClick={() => setSettings(DEFAULT_SETTINGS)}>Restaurar padrões</button>
      </div>
      <p className="m" style={{ marginTop: 12 }}>Os preços de ferragens (dobradiças, corrediças, puxadores) seguem os kits padrão/premium do 3D por enquanto — a edição por item fica para a próxima etapa.</p>
    </div>
  </div>;
}
