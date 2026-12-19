"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { db, bearer } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";
import { useToast, DecimalInput } from "@/components/ui";
import { AlertasLista } from "@/components/Alertas";
import VisualizacaoProjeto from "@/components/VisualizacaoProjeto";
import { conferirAlertas } from "@/lib/alertas";
import { brl } from "@/lib/pricing";
import { round2 } from "@/lib/gestao";
import { plan as cutPlan } from "@/lib/cutting";
import { resumoPecas, acentuarRotulo } from "@/lib/visualizacao";
import { diagnosticarImportacaoLegada } from "@/lib/import/legado";
import type { FerragemArquivo } from "@/lib/montagem3d";

// Projetista leitor: lê o projeto feito em outra ferramenta e mostra
// peças, medidas, custos, alertas e o desenho esquemático. O editor 3D
// (public/projetista.html, em iframe) fica desativado atrás da flag
// PROJETISTA_LEITOR — o código continua no arquivo, sem montar.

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
// Foto do ambiente: vive em designs.data.ambiente (nenhuma tabela nova).
// photo é o caminho no bucket project-files (privado — exibido por link assinado);
// marker é o ponto clicado na foto, em % da largura/altura, onde a peça vai ficar.
type AmbienteFoto = { photo: string; ambiente: string; area: string; marker: { x: number; y: number } | null };
const AMBIENTES = ["Cozinha", "Quarto", "Banheiro", "Sala", "Escritório", "Área gourmet", "Lavanderia", "Closet"];
const AMBIENTE_EN: Record<string, string> = { Cozinha: "kitchen", Quarto: "bedroom", Banheiro: "bathroom", Sala: "living room", "Escritório": "home office", "Área gourmet": "gourmet area", Lavanderia: "laundry room", Closet: "walk-in closet" };
type Sim = { id: string; output_path: string | null; created_at: string; url: string };

// Projetista leitor (dez/2026): o Projetista voltou ao menu como leitor
// do projeto feito em outra ferramenta — ele lê o arquivo exportado
// (Promob XML, OpenCutList CSV) e mostra peças, medidas, custos, alertas
// e o desenho esquemático. NÃO é um editor: não cria projeto e não
// desenha. O 3D, a foto do ambiente e a simulação por IA do editor antigo
// ficam desativados (código intacto, atrás desta flag) — a visualização
// do que veio no arquivo é a elevação 2D / blocos 3D do leitor.
const PROJETISTA_LEITOR = true;

// R$/m² do material da peça ("Branco TX 15 mm", "Fundo 6 mm", ...).
function priceM2(material: string | null, s: Settings): number {
  if (!material) return s.acab[0]?.m2 ?? 0;
  if (/^fundo/i.test(material)) return 20;
  return s.acab.find(a => material.startsWith(a.nome))?.m2 ?? s.acab[0]?.m2 ?? 0;
}
const parseEdges = (e: string | null) => { const v = parseFloat(String(e ?? "").replace(",", ".")); return Number.isFinite(v) ? v : 0; };

export default function Projetista() {
  const { org, ready } = useOrg(); const toast = useToast(); const router = useRouter();
  const fr = useRef<HTMLIFrameElement>(null);
  const [pid, setPid] = useState(""); const [title, setTitle] = useState(""); const [h, setH] = useState(1100);
  // Projetista avulso: sem pid, o desenho vive neste aparelho (localStorage)
  // até ser vinculado a um projeto — designs.project_id não aceita nulo.
  const AVULSO_KEY = "plana:projetista-avulso:v1";
  const [linkPid, setLinkPid] = useState(""); const [linkTitle, setLinkTitle] = useState(""); const [linkCid, setLinkCid] = useState("");
  const [allProjects, setAllProjects] = useState<{ id: string; title: string; name?: string | null }[]>([]);
  const [allClients, setAllClients] = useState<{ id: string; name: string }[]>([]);
  const [busyLink, setBusyLink] = useState(false);
  const [parts, setParts] = useState<PartRow[]>([]);
  const [costs, setCosts] = useState<Costs | null>(null);
  const [sheets, setSheets] = useState<number | null>(null);
  const [quote, setQuote] = useState<{ version: number; status: string; total: number } | null>(null);
  const [panelReady, setPanelReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [settingsSaved, setSettingsSaved] = useState(false); const [settingsErro, setSettingsErro] = useState(false); // tabela existe; sem linha salva = valores de exemplo
  const [savingSettings, setSavingSettings] = useState(false);
  // Foto do ambiente + simulações (ver tipos no topo).
  const [amb, setAmb] = useState<AmbienteFoto | null>(null);
  const ambRef = useRef<AmbienteFoto | null>(null);
  const [ambUrl, setAmbUrl] = useState("");
  const [newAmbiente, setNewAmbiente] = useState("Cozinha");
  const [uploading, setUploading] = useState(false);
  const [sims, setSims] = useState<Sim[]>([]);
  const [simResult, setSimResult] = useState<{ url: string; jobId: string } | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [strength, setStrength] = useState(0.6);
  // Alertas inteligentes: largura da parede por ambiente (informada aqui,
  // guardada em designs.data.paredes — JSON, sem migration), medição da
  // visita, última proposta e materiais (espessura cadastrada).
  const [paredes, setParedes] = useState<Record<string, number>>({});
  const [medicao, setMedicao] = useState<{ validated: boolean; temMedidas: boolean } | null>(null);
  const [materiais, setMateriais] = useState<{ name: string; thickness_mm: number | null }[]>([]);
  // Importação de projeto (Projetista em pausa): arquivo vindo de Promob,
  // SketchUp ou outra ferramenta, guardado no bucket e ligado ao projeto.
  const [imports, setImports] = useState<any[]>([]);
  // Ferragens do arquivo (puxador, dobradiça, corrediça…): vêm de
  // imports.data.hardware da última importação com peças — o 3D usa os
  // puxadores e a legenda mostra o resto.
  const [hardware, setHardware] = useState<FerragemArquivo[]>([]);
  // Última importação com peças (para o diagnóstico de importação antiga:
  // ver src/lib/import/legado.ts — sem a ferragem guardada ou sem as
  // medidas de corte no raw, o Projetista mostra o aviso com o reparo).
  const [importacaoAtual, setImportacaoAtual] = useState<any>(null);
  const [reparando, setReparando] = useState(false);
  const [importing, setImporting] = useState(false);
  useEffect(() => { ambRef.current = amb; }, [amb]);

  useEffect(() => { setPid(new URLSearchParams(location.search).get("project") ?? ""); }, []);

  // Custos da empresa (migration 0009). Sem a tabela, usa os padrões e avisa.
  useEffect(() => {
    if (!org) return;
    db().from("projetista_settings").select("data").eq("org_id", org).maybeSingle().then(r => {
      if (r.error) { setSettingsErro(true); return; }
      if (!r.data?.data || typeof r.data.data !== "object") return;
      const d = r.data.data as Partial<Settings>;
      if (Array.isArray(d.acab) && d.acab.length) { setSettings({ ...DEFAULT_SETTINGS, ...d, acab: d.acab }); setSettingsSaved(true); }
    });
  }, [org]);

  // Listas para vincular o desenho avulso a um projeto/cliente existente.
  useEffect(() => {
    if (!org) return;
    db().from("projects").select("id,title,name").eq("org_id", org).order("created_at", { ascending: false }).limit(50).then(r => setAllProjects((r.data ?? []) as { id: string; title: string; name?: string | null }[]));
    db().from("contacts").select("id,name").eq("org_id", org).order("name").then(r => setAllClients((r.data ?? []) as { id: string; name: string }[]));
  }, [org]);

  // ---- Projetista avulso: vincular o desenho a um projeto ou criar um ----
  // O desenho avulso fica no localStorage até aqui; ao vincular, ele vai
  // para designs (do projeto) e a tela recarrega já dentro do projeto.
  function avulsoDesign(): Record<string, unknown> | null {
    try { const raw = localStorage.getItem(AVULSO_KEY); return raw ? JSON.parse(raw) as Record<string, unknown> : null; } catch { return null; }
  }
  async function linkToProject(targetPid: string) {
    if (!org || !targetPid || busyLink) return; setBusyLink(true);
    const design = avulsoDesign();
    if (design) {
      const r = await db().from("designs").upsert({ org_id: org, project_id: targetPid, data: design, updated_at: new Date().toISOString() }, { onConflict: "project_id" });
      if (r.error) { setBusyLink(false); toast(r.error.message, "err"); return; }
      try { localStorage.removeItem(AVULSO_KEY); } catch { /* sem storage */ }
    }
    router.push(`/app/projetista?project=${targetPid}`);
  }
  async function createProjectFromDesign() {
    if (!org || !linkTitle.trim() || busyLink) return; setBusyLink(true);
    const y = await db().from("projects").insert({ org_id: org, contact_id: linkCid || null, title: linkTitle.trim(), stage: "lead" }).select("id").single();
    if (y.error) { setBusyLink(false); toast(y.error.message, "err"); return; }
    await db().from("timeline_events").insert({ org_id: org, project_id: y.data.id, kind: "lead", title: linkCid ? "Projeto criado a partir do Projetista" : "Projeto independente criado a partir do Projetista (sem cliente)" });
    const design = avulsoDesign();
    if (design) {
      await db().from("designs").upsert({ org_id: org, project_id: y.data.id, data: design, updated_at: new Date().toISOString() }, { onConflict: "project_id" });
      try { localStorage.removeItem(AVULSO_KEY); } catch { /* sem storage */ }
    }
    router.push(`/app/projetista?project=${y.data.id}`);
  }

  // Painel de peças e custos: lê as peças enviadas pelo 3D, o último
  // instantâneo de custos gravado no desenho e a última proposta.
  async function loadPanel() {
    if (!org || !pid) return;
    const [pr, dg, cp, qt, aj, ms, mt, hw] = await Promise.all([
      db().from("parts").select("id,name,module,material,thickness_mm,length_mm,width_mm,qty,edges,raw").eq("project_id", pid).order("module").order("name"),
      db().from("designs").select("data").eq("project_id", pid).maybeSingle(),
      db().from("cutting_plans").select("sheets").eq("project_id", pid).order("created_at", { ascending: false }).limit(1),
      db().from("quotes").select("version,status,total").eq("project_id", pid).order("version", { ascending: false }).limit(1),
      db().from("ai_jobs").select("id,output_path,created_at").eq("project_id", pid).in("kind", ["img2img", "inpaint"]).order("created_at", { ascending: false }).limit(6),
      db().from("measurements").select("validated,data").eq("project_id", pid).maybeSingle(),
      db().from("materials").select("name,thickness_mm").eq("org_id", org).eq("active", true),
      db().from("imports").select("id,filename,kind,rows,created_at,data").eq("project_id", pid).gt("rows", 0).order("created_at", { ascending: false }).limit(1),
    ]);
    setParts((pr.data ?? []) as PartRow[]);
    setHardware((((hw.data?.[0]?.data as { hardware?: FerragemArquivo[] } | null)?.hardware ?? []) as FerragemArquivo[]));
    setImportacaoAtual(hw.data?.[0] ?? null);
    setCosts((dg.data?.data as { costs?: Costs } | null)?.costs ?? null);
    setSheets(cp.data?.[0]?.sheets ?? null);
    setQuote(qt.data?.[0] ? { version: qt.data[0].version, status: qt.data[0].status, total: Number(qt.data[0].total ?? 0) } : null);
    setParedes(((dg.data?.data as { paredes?: Record<string, number> } | null)?.paredes ?? {}) as Record<string, number>);
    setMedicao(ms.data ? { validated: !!ms.data.validated, temMedidas: !!String(ms.data.data?.medidas ?? "").trim() } : null);
    setMateriais(((mt.data ?? []) as { name: string; thickness_mm: number | null }[]));
    // Foto do ambiente salva no desenho + histórico de simulações da foto.
    const a = (dg.data?.data as { ambiente?: AmbienteFoto } | null)?.ambiente ?? null;
    if (a?.photo) {
      setAmb(a); ambRef.current = a;
      const u = await db().storage.from("project-files").createSignedUrl(a.photo, 3600);
      setAmbUrl(u.data?.signedUrl ?? "");
    }
    const jobs = (aj.data ?? []) as { id: string; output_path: string | null; created_at: string }[];
    const paths = jobs.map(j => j.output_path).filter((p): p is string => !!p);
    const signed = paths.length ? (await db().storage.from("project-files").createSignedUrls(paths, 3600)).data ?? [] : [];
    const byPath = new Map(signed.map(s => [s.path, s.signedUrl ?? ""]));
    setSims(jobs.map(j => ({ ...j, url: j.output_path ? (byPath.get(j.output_path) ?? "") : "" })).filter(s => s.url));
    setPanelReady(true);
  }
  useEffect(() => { loadPanel(); if (org && pid) db().from("imports").select("id,source,filename,rows,created_at,data").eq("project_id", pid).order("created_at", { ascending: false }).then(r => setImports(r.data ?? [])); }, [org, pid]);

  // Importar o projeto feito em outra ferramenta (Promob, SketchUp…): o
  // arquivo fica guardado no bucket e registrado no projeto. A leitura do
  // arquivo (lista de peças, medidas) é a próxima etapa — por enquanto o
  // projeto importado aparece aqui e alimenta a calculadora quando as peças
  // entram pela importação de lista de peças do projeto.
  async function uploadImport(file: File) {
    if (!org || !pid || importing) return;
    setImporting(true);
    const path = `${org}/imports/${pid}/${Date.now()}-${file.name.replace(/[^\w.]/g, "_")}`;
    const up = await db().storage.from("project-files").upload(path, file);
    if (up.error) { setImporting(false); toast(up.error.message, "err"); return; }
    // O arquivo fica guardado no bucket e o caminho vai para imports.data,
    // para a aba Arquivos do projeto conseguir abrir o original. Antes,
    // só o registro era gravado e o arquivo se perdia.
    const r = await db().from("imports").insert({ org_id: org, project_id: pid, source: file.name, filename: file.name, unit: null, rows: 0, warnings: [], data: { path } }).select("id,source,filename,rows,created_at").single();
    setImporting(false);
    if (r.error) { toast(r.error.message, "err"); return; }
    setImports([r.data, ...imports]);
    await db().from("timeline_events").insert({ org_id: org, project_id: pid, kind: "importacao", title: `Projeto importado: ${file.name}` });
    toast("Arquivo importado e ligado ao projeto.");
  }

  useEffect(() => {
    if (!org) return; // sem pid = projetista avulso: o 3D abre mesmo assim
    db().from("projects").select("title,name,contacts(name)").eq("id", pid).single().then(r => setTitle(`${(r.data as any)?.contacts?.name ?? ""}: ${(r.data as any)?.name ?? r.data?.title ?? ""}`));
    const post = (m: any) => fr.current?.contentWindow?.postMessage(m, location.origin);
    const say = (msg: string) => post({ t: "status", msg });
    const ev = (kind: string, t: string) => pid ? db().from("timeline_events").insert({ org_id: org, project_id: pid, kind, title: t }) : Promise.resolve();
    // A foto do ambiente vive em designs.data.ambiente; o 3D não a conhece,
    // então ela é fundida aqui a cada salvamento para não se perder.
    const saveDesign = async (design: any) => (await db().from("designs").upsert({ org_id: org, project_id: pid, data: { ...design, ...(ambRef.current ? { ambiente: ambRef.current } : {}) }, updated_at: new Date().toISOString() }, { onConflict: "project_id" })).error?.message;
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
        const s = await loadSettings();
        setSettings(s);
        // Avulso: o desenho vem deste aparelho; com projeto, vem do banco.
        const design = pid
          ? (await db().from("designs").select("data").eq("project_id", pid).maybeSingle()).data?.data ?? null
          : avulsoDesign();
        post({ t: "load", design, settings: s });
        return;
      }
      if (d.t === "save") {
        if (!pid) {
          try { localStorage.setItem(AVULSO_KEY, JSON.stringify(d.design)); say("Desenho salvo neste aparelho (projetista avulso). Vincule a um projeto acima para guardar na nuvem."); }
          catch { say("Não foi possível salvar neste aparelho."); }
          return;
        }
        say((await saveDesign(d.design)) ?? "Projeto salvo."); loadPanel(); return;
      }
      if (d.t === "parts") {
        if (!pid) return say("Para enviar as peças ao projeto, primeiro vincule este desenho a um projeto (acima) ou crie um projeto a partir dele.");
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
        if (!pid) return say("Para gerar a proposta, primeiro vincule este desenho a um projeto (acima) ou crie um projeto a partir dele.");
        const q = d.summary?.quote; if (!q || !Number.isFinite(q.total)) return say("Preço inválido: confira os percentuais.");
        const er = await saveDesign(d.design); if (er) return say(er);
        const v = (await db().from("quotes").select("version").eq("project_id", pid).order("version", { ascending: false }).limit(1)).data?.[0]?.version ?? 0;
        const r = await db().from("quotes").insert({ org_id: org, project_id: pid, version: v + 1, status: "enviada", total: round2(q.total), margin_pct: q.params.mg, data: { rooms: [], params: { ...q.params, dias: 45 }, rows: q.rows, origem: "projetista" } });
        if (r.error) return say(r.error.message);
        await db().from("projects").update({ value: round2(q.total) }).eq("id", pid); await ev("orcamento", `Proposta v${v + 1} gerada pelo projetista 3D`);
        say(`Proposta v${v + 1} criada. Abra o projeto no funil, aba Orçamento, para copiar o link do cliente (prazo padrão de 45 dias úteis).`);
        loadPanel(); return;
      }
      if (d.t === "renderlocal") {
        // Render realista feito no navegador (sem IA): sobe o JPG para o mesmo bucket e registra no histórico do projeto.
        // Funciona também no projetista avulso (project_id nulo); a linha do tempo só existe com projeto.
        if (!(d.blob instanceof Blob)) return say("Imagem inválida.");
        const id = crypto.randomUUID(), path = `${org}/renders/${id}.jpg`;
        const up = await db().storage.from("project-files").upload(path, d.blob, { contentType: "image/jpeg" });
        if (up.error) return say(up.error.message);
        await db().from("ai_jobs").insert({ id, org_id: org, project_id: pid || null, kind: "render-realista", provider: "plana-local", prompt: String(d.q ?? ""), output_path: path, status: "ok" });
        await ev("render", "Render realista salvo (gerado no navegador, sem IA)");
        say("Render salvo no projeto."); return;
      }
      if (d.t === "render") {
        if (!d.image) return say("3D indisponível neste navegador.");
        const blob = await (await fetch(d.image)).blob(), fd = new FormData();
        fd.set("photo", new File([blob], "3d.png", { type: "image/png" })); fd.set("prompt", d.prompt); fd.set("org_id", org as string); fd.set("project_id", pid || ""); fd.set("strength", String(d.strength));
        say("Gerando render, pode levar alguns segundos…");
        const r = await fetch("/api/ai/render", { method: "POST", headers: { Authorization: `Bearer ${await bearer()}` }, body: fd }); const j = await r.json().catch(() => ({}));
        if (j.url) { post({ t: "render", url: j.url }); say("Render pronto."); } else say(`${j.error ?? "Falha no render."}${j.dica ? ` ${j.dica}` : ""}`);
      }
    }
    window.addEventListener("message", onMsg); return () => window.removeEventListener("message", onMsg);
  }, [org, pid]);

  async function saveSettings() {
    setSavingSettings(true);
    const r = await db().from("projetista_settings").upsert({ org_id: org, data: settings, updated_at: new Date().toISOString() }, { onConflict: "org_id" });
    setSavingSettings(false);
    if (r.error) { toast("Não foi possível salvar os custos da empresa agora. Tente de novo em instantes.", "err"); return; }
    setSettingsSaved(true);
    fr.current?.contentWindow?.postMessage({ t: "settings", settings }, location.origin);
    toast("Custos da empresa salvos. Valem para os próximos projetos.", "ok");
  }

  // ---- Foto do ambiente ----
  // Grava a foto/marcação no desenho (designs.data.ambiente), fundindo com
  // o resto do desenho para não apagar o 3D. Sem tabela nova, sem migration.
  async function saveAmbiente(next: AmbienteFoto | null) {
    if (!org || !pid) return;
    const cur = ((await db().from("designs").select("data").eq("project_id", pid).maybeSingle()).data?.data ?? {}) as Record<string, unknown>;
    const data = { ...cur, ...(next ? { ambiente: next } : {}) };
    if (!next) delete data.ambiente;
    const r = await db().from("designs").upsert({ org_id: org, project_id: pid, data, updated_at: new Date().toISOString() }, { onConflict: "project_id" });
    if (r.error) toast(r.error.message, "err");
  }
  // Largura da parede por ambiente (para o alerta de módulo): guarda em
  // designs.data.paredes, fundindo com o resto do desenho — sem tabela nova.
  async function saveParedes(next: Record<string, number>) {
    if (!org || !pid) return;
    setParedes(next);
    const cur = ((await db().from("designs").select("data").eq("project_id", pid).maybeSingle()).data?.data ?? {}) as Record<string, unknown>;
    const r = await db().from("designs").upsert({ org_id: org, project_id: pid, data: { ...cur, paredes: next }, updated_at: new Date().toISOString() }, { onConflict: "project_id" });
    if (r.error) toast(r.error.message, "err");
  }
  async function uploadPhoto(f: File) {
    if (!org || !pid) return;
    if (!/^image\//.test(f.type)) { toast("Envie uma foto (JPG ou PNG).", "err"); return; }
    if (f.size > 10 * 1024 * 1024) { toast("A foto precisa ter menos de 10 MB.", "err"); return; }
    setUploading(true);
    const path = `${org}/${pid}/ambiente/${Date.now()}-${f.name.replace(/[^\w.]/g, "_")}`;
    const up = await db().storage.from("project-files").upload(path, f);
    setUploading(false);
    if (up.error) { toast(up.error.message, "err"); return; }
    const next: AmbienteFoto = { photo: path, ambiente: amb?.ambiente ?? newAmbiente, area: amb?.area ?? "", marker: null };
    await saveAmbiente(next);
    setAmb(next); ambRef.current = next; setSimResult(null);
    setAmbUrl((await db().storage.from("project-files").createSignedUrl(path, 3600)).data?.signedUrl ?? "");
    await db().from("timeline_events").insert({ org_id: org, project_id: pid, kind: "foto-ambiente", title: `Foto do ambiente enviada (${next.ambiente})` });
    toast("Foto do ambiente salva no projeto.");
  }
  async function removePhoto() {
    if (!org || !pid || !amb) return;
    await saveAmbiente(null);
    setAmb(null); ambRef.current = null; setAmbUrl(""); setSimResult(null);
    toast("Foto do ambiente removida.");
  }
  // Clique na foto marca onde a peça vai ficar (em %); a marcação entra no
  // prompt da simulação e fica salva junto com a foto.
  function onPhotoClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!amb) return;
    const r = e.currentTarget.getBoundingClientRect();
    const next: AmbienteFoto = { ...amb, marker: { x: Math.round(((e.clientX - r.left) / r.width) * 100), y: Math.round(((e.clientY - r.top) / r.height) * 100) } };
    setAmb(next); ambRef.current = next;
    saveAmbiente(next);
  }
  function buildSimPrompt(): string {
    if (!amb) return "";
    const rows = parts.filter(p => (p.raw?.ambiente ?? "Cozinha") === amb.ambiente);
    const mods = [...new Set(rows.map(p => p.module ?? "módulo"))];
    const mats = [...new Set(rows.map(p => p.material).filter((m): m is string => !!m))];
    const acab = settings.acab.map(a => a.nome).join(", ");
    const onde = amb.area ? ` on the wall described as "${amb.area}"` : " on the main empty wall";
    const ponto = amb.marker ? `, centered around ${amb.marker.x}% from the left and ${amb.marker.y}% from the top of the photo` : "";
    return `custom built-in cabinetry for a ${AMBIENTE_EN[amb.ambiente] ?? amb.ambiente.toLowerCase()}${mods.length ? ` (${mods.join(", ")})` : ""}${mats.length ? ` in ${mats.join(", ")}` : ` in ${acab}`}, installed${onde}${ponto}, keep the rest of the room, floor, windows and lighting exactly as in the photo`;
  }
  // A API de render aceita foto ideal de ~512px e < 4 MB: reduz a cópia
  // enviada para no máximo 1024 px (a original guardada não muda).
  async function downscalePhoto(blob: Blob): Promise<Blob> {
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Não foi possível ler a foto.")); i.src = url; });
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      if (scale >= 1 && blob.type === "image/jpeg" && blob.size < 4 * 1024 * 1024) return blob;
      const cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round(img.width * scale)); cv.height = Math.max(1, Math.round(img.height * scale));
      cv.getContext("2d")?.drawImage(img, 0, 0, cv.width, cv.height);
      return await new Promise<Blob>((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error("Falha ao preparar a foto.")), "image/jpeg", 0.85));
    } finally { URL.revokeObjectURL(url); }
  }
  async function simulate() {
    if (!org || !pid || !amb || !ambUrl || simulating) return;
    setSimulating(true); setSimResult(null);
    try {
      const photo = await downscalePhoto(await (await fetch(ambUrl)).blob());
      const fd = new FormData();
      fd.set("photo", new File([photo], "ambiente.jpg", { type: "image/jpeg" }));
      fd.set("prompt", buildSimPrompt());
      fd.set("org_id", org); fd.set("project_id", pid); fd.set("strength", String(strength));
      // URL pública da foto (link assinado): o fallback Pollinations recebe a
      // imagem por URL, não por bytes — sem ela, ele não consegue rodar.
      fd.set("image_url", ambUrl);
      const r = await fetch("/api/ai/render", { method: "POST", headers: { Authorization: `Bearer ${await bearer()}` }, body: fd });
      const j = await r.json().catch(() => ({}));
      if (!j.url) { toast(`${j.error ?? "Falha na simulação."}${j.dica ? ` ${j.dica}` : ""}`, "err"); return; }
      // Liga o trabalho de IA à foto de entrada, para o histórico mostrar
      // de qual foto saiu cada simulação (ai_jobs.input_path já existe).
      if (j.job_id) await db().from("ai_jobs").update({ input_path: amb.photo }).eq("id", j.job_id);
      setSimResult({ url: j.url, jobId: j.job_id ?? "" });
      await db().from("timeline_events").insert({ org_id: org, project_id: pid, kind: "simulacao", title: `Simulação da peça na foto do ambiente (${amb.ambiente})` });
      toast("Simulação pronta. Ilustração comercial — não é projeto executivo.", "ok");
      loadPanel();
    } catch (e) { toast("Falha na simulação: " + String(e), "err"); }
    finally { setSimulating(false); }
  }

  if (!ready) return <div className="w">Carregando…</div>;
  // Sem pid, a página continua: é o projetista avulso (banner abaixo). Só as
  // seções que dependem de projeto (foto, peças) ficam escondidas.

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
  // Alertas inteligentes sobre as peças importadas do projeto (nunca sobre
  // desenho: o Projetista só lê o que veio de outra ferramenta). O teto do
  // custo é a última proposta; sem proposta não há teto — o valor estimado
  // que era digitado na criação do projeto não é orçamento.
  const alertas = pid && panelReady && parts.length ? conferirAlertas({
    parts: parts.map(p => ({ name: p.name, module: p.module, material: p.material, thickness_mm: p.thickness_mm, length_mm: p.length_mm, width_mm: p.width_mm, qty: p.qty, ambiente: p.raw?.ambiente ?? "Cozinha", raw: p.raw ?? null })),
    paredesMm: paredes,
    precoFinal: Number.isFinite(tot.preco) ? tot.preco : null,
    orcamento: quote?.total ?? null,
    medicao,
    materiais,
  }) : [];

  // Importação antiga: larguras, puxadores e alertas já são recalculados
  // na leitura a partir das peças guardadas — mas a importação feita
  // antes da correção pode não ter guardado a ferragem nem as medidas de
  // corte, e aí a leitura não tem como acertar sozinha. O diagnóstico
  // (src/lib/import/legado.ts) avisa e oferece o reparo em um clique —
  // ou o link para reimportar, quando o arquivo original não ficou
  // guardado. Sem isso, o usuário veria um móvel sem puxadores e com
  // medidas erradas sem saber por quê (teste de 6 dez 2026).
  const diagnosticoLegado = useMemo(() => {
    if (!pid || !panelReady || !parts.length) return null;
    return diagnosticarImportacaoLegada(
      importacaoAtual ? { id: importacaoAtual.id, kind: importacaoAtual.kind, filename: importacaoAtual.filename, rows: importacaoAtual.rows, data: importacaoAtual.data ?? null } : null,
      parts.map(p => ({ id: p.id, name: p.name, module: p.module, length_mm: p.length_mm, width_mm: p.width_mm, thickness_mm: p.thickness_mm, qty: p.qty, raw: p.raw as unknown as Record<string, string> | null })),
    );
  }, [pid, panelReady, parts, importacaoAtual]);

  async function repararImportacao() {
    if (!org || !pid || reparando) return;
    setReparando(true);
    try {
      const r = await fetch("/api/import/reparar", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await bearer()}` }, body: JSON.stringify({ org_id: org, project_id: pid }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.error ?? "Falha ao reparar a importação.", "err"); return; }
      toast(`Importação reparada — ${j.rawAtualizados} peça(s) com medidas recuperadas e ${j.hardware?.length ?? 0} ferragem(ns) do arquivo.`, "ok");
      loadPanel();
    } catch (e) { toast("Falha ao reparar a importação: " + String(e), "err"); }
    finally { setReparando(false); }
  }

  return <div className="w">{pid ? <Link href="/app" className="back">← Voltar ao funil</Link> : <Link href="/app/projetos" className="back">← Projetos</Link>}
    <div className="ph"><div><h1>{PROJETISTA_LEITOR ? "Projetista — leitura do projeto" : "Projetista 3D"}</h1><p>{PROJETISTA_LEITOR ? "Leia o projeto feito em outra ferramenta: peças, medidas, custos, alertas e o desenho esquemático — sem editor de desenho." : pid ? title : "Projeto avulso — desenhe à vontade, sem cliente e sem projeto"}</p></div>
      {pid && <Link className="btn s" href={`/app/projetos/${pid}`}>Ver projeto →</Link>}</div>
    {PROJETISTA_LEITOR && <div className="card" style={{ borderLeft: "3px solid var(--acc)" }}>
      <div className="lbl">Leitor de projeto</div>
      <p className="m">O Projetista lê o arquivo exportado do Promob, SketchUp ou outra ferramenta e mostra o que veio nele — peças, medidas, custos, alertas e o desenho esquemático. Ele não cria projeto e não é um editor de desenho: o projeto em si (cliente, orçamento, produção) continua sendo criado no Plan.ia normalmente. Arquivos nativos .promob/.skp são fechados e entram só como anexo, com a orientação de exportar o XML ou o CSV.</p>
    </div>}
    {PROJETISTA_LEITOR && pid && <div className="card">
      <div className="lbl">Importar projeto</div>
      <p className="m">Suba o arquivo do projeto feito em Promob, SketchUp ou outra ferramenta (o arquivo fica guardado e ligado a este projeto). Para o sistema ler as peças e calcular o custo, abra a aba <b>Importar projeto</b> dentro do projeto. Todos os arquivos do projeto ficam na aba <b>Arquivos</b>.</p>
      <label className="btn s" style={{ cursor: "pointer" }}>{importing ? "Enviando…" : "Enviar arquivo do projeto"}<input type="file" style={{ display: "none" }} disabled={importing} onChange={e => { const f = e.target.files?.[0]; if (f) uploadImport(f); e.target.value = ""; }} /></label>
      {imports.length > 0 && <div style={{ marginTop: 12 }}>{imports.map((x: any) => <p key={x.id} className="m" style={{ margin: "4px 0" }}><b>{x.filename}</b> · {new Date(x.created_at).toLocaleDateString("pt-BR")}{x.data?.substituida_em ? ` · substituída em ${new Date(x.data.substituida_em).toLocaleDateString("pt-BR")}` : ""}</p>)}</div>}
      {pid && <p style={{ marginTop: 8 }}><Link className="lnk" href={`/app/projetos/${pid}`}>Ver todos os arquivos do projeto →</Link></p>}
    </div>}
    {PROJETISTA_LEITOR && !pid && <div className="card">
      <div className="lbl">Escolha o projeto</div>
      <p className="m">A leitura, a calculadora e a importação são por projeto — escolha um para continuar.</p>
      <label>Projeto<select value={linkPid} onChange={e => { setLinkPid(e.target.value); if (e.target.value) router.push(`/app/projetista?project=${e.target.value}`); }}><option value="">Selecione o projeto…</option>{allProjects.map(p => <option key={p.id} value={p.id}>{p.name ?? p.title}</option>)}</select></label>
    </div>}
    {/* Editor 3D desativado no modo leitor: o iframe só monta fora do
        modo leitor (código do editor intacto, atrás da flag). */}
    {!PROJETISTA_LEITOR && <iframe ref={fr} src="/projetista.html" title="Projetista 3D" style={{ width: "100%", height: h, border: 0, display: "block", background: "transparent" }} />}

    {pid && !PROJETISTA_LEITOR && <div className="card" style={{ marginTop: 18 }}>
      <div className="lbl">Foto do ambiente</div>
      <p className="m">Envie a foto do cômodo do cliente e simule a peça nela com IA, antes de fechar o orçamento — o cliente vê o móvel no ambiente dele. A foto fica salva no projeto; a simulação é uma ilustração comercial, não é projeto executivo.</p>
      {!amb ? (
        <div className="f">
          <label>Ambiente da foto
            <select value={newAmbiente} onChange={e => setNewAmbiente(e.target.value)}>{AMBIENTES.map(a => <option key={a} value={a}>{a}</option>)}</select>
          </label>
          <label>Foto do cômodo
            <input type="file" accept="image/*" disabled={uploading} onChange={e => { const f = e.target.files?.[0]; if (f) uploadPhoto(f); e.target.value = ""; }} />
          </label>
        </div>
      ) : (<>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 16 }}>
          <div>
            <div style={{ position: "relative", cursor: "crosshair" }} onClick={onPhotoClick} title="Clique na parede onde a peça vai ficar">
              {ambUrl ? <img src={ambUrl} alt={`Foto do ambiente (${amb.ambiente})`} style={{ width: "100%", height: "auto", borderRadius: 10, display: "block" }} /> : <p className="m">Carregando foto…</p>}
              {amb.marker && <span style={{ position: "absolute", left: `${amb.marker.x}%`, top: `${amb.marker.y}%`, transform: "translate(-50%,-50%)", width: 22, height: 22, borderRadius: "50%", background: "var(--acc)", border: "2px solid #fff", boxShadow: "0 1px 6px rgba(0,0,0,.4)", pointerEvents: "none" }} />}
            </div>
            <p className="m">Clique na foto para marcar onde a peça vai ficar{amb.marker ? ` — marcado em ${amb.marker.x}% da esquerda e ${amb.marker.y}% do topo.` : "."}</p>
          </div>
          <div>
            <div className="f">
              <label>Ambiente
                <select value={amb.ambiente} onChange={e => { const next = { ...amb, ambiente: e.target.value }; setAmb(next); ambRef.current = next; saveAmbiente(next); }}>{AMBIENTES.map(a => <option key={a} value={a}>{a}</option>)}</select>
              </label>
              <label>Onde fica a peça (parede/área)
                <input value={amb.area} placeholder="ex.: parede da pia, lado esquerdo" onChange={e => { const next = { ...amb, area: e.target.value }; setAmb(next); ambRef.current = next; }} onBlur={() => saveAmbiente(ambRef.current)} />
              </label>
              <label>Fidelidade da IA
                <select value={strength} onChange={e => setStrength(+e.target.value)}>
                  <option value={0.45}>IA fiel à foto</option>
                  <option value={0.6}>IA equilibrada</option>
                  <option value={0.75}>IA mais criativa</option>
                </select>
              </label>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              <button className="btn" onClick={simulate} disabled={simulating || !ambUrl}>{simulating ? "Simulando…" : "Simular peça nesta foto"}</button>
              <label className="btn s" style={{ cursor: "pointer" }}>{uploading ? "Enviando…" : "Trocar foto"}<input type="file" accept="image/*" style={{ display: "none" }} disabled={uploading} onChange={e => { const f = e.target.files?.[0]; if (f) uploadPhoto(f); e.target.value = ""; }} /></label>
              <button className="btn s" onClick={removePhoto}>Remover foto</button>
            </div>
            {parts.filter(p => (p.raw?.ambiente ?? "Cozinha") === amb.ambiente).length === 0 && <p className="m" style={{ marginTop: 10 }}>Ainda não há peças enviadas para {amb.ambiente} — a simulação usa os acabamentos da empresa. Monte os módulos no 3D e envie as peças para simular o projeto exato.</p>}
          </div>
        </div>
        {simResult && <div style={{ marginTop: 16 }}>
          <div className="lbl">Simulação pronta</div>
          <img src={simResult.url} alt="Simulação da peça na foto do ambiente" style={{ width: "100%", height: "auto", borderRadius: 10 }} />
          <p className="m" style={{ marginTop: 8 }}>Ilustração comercial gerada por IA. Não é projeto executivo. <a className="lnk" href={simResult.url} target="_blank" rel="noreferrer">Abrir em tamanho cheio</a></p>
        </div>}
        {sims.length > 0 && <div style={{ marginTop: 16 }}>
          <div className="lbl">Simulações anteriores</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{sims.map(s => <a key={s.id} href={s.url} target="_blank" rel="noreferrer" title={new Date(s.created_at).toLocaleString("pt-BR")}><img src={s.url} alt={`Simulação de ${new Date(s.created_at).toLocaleDateString("pt-BR")}`} width={96} height={96} style={{ objectFit: "cover", borderRadius: 8 }} /></a>)}</div>
        </div>}
      </>)}
    </div>}

    {pid && panelReady && parts.length > 0 && diagnosticoLegado?.legada && <div className="card" style={{ marginTop: 18, borderLeft: "3px solid var(--warn, #d97706)" }}>
      <div className="lbl">Importação de antes da correção</div>
      <p className="m">Esta importação{diagnosticoLegado.arquivo ? ` (${diagnosticoLegado.arquivo})` : ""} foi feita antes de uma correção do Projetista — por isso os puxadores podem não aparecer e as medidas podem estar erradas. {diagnosticoLegado.motivos.join(" ")}</p>
      {diagnosticoLegado.podeReparar ? (
        <p style={{ margin: "8px 0 0" }}><button className="btn" disabled={reparando} onClick={repararImportacao}>{reparando ? "Reparando…" : "Reparar importação"}</button> <span className="m">Lê de novo o arquivo original guardado e recupera os puxadores e as medidas — sem reenviar nada e sem apagar o projeto.</span></p>
      ) : (
        <p style={{ margin: "8px 0 0" }}><Link className="lnk" href={`/app/projetos/${pid}`}>Reimportar o arquivo na aba Importar projeto →</Link> <span className="m">O arquivo original não ficou guardado — reimporte para ver os puxadores e as medidas certas.</span></p>
      )}
    </div>}

    {pid && panelReady && parts.length > 0 && <div className="card" style={{ marginTop: 18 }}>
      <div className="lbl">Visualização do projeto importado</div>
      <VisualizacaoProjeto parts={parts.map(p => ({ name: p.name, module: p.module, material: p.material, thickness_mm: p.thickness_mm, length_mm: p.length_mm, width_mm: p.width_mm, qty: p.qty, ambiente: p.raw?.ambiente ?? "Cozinha", descricao: (p.raw as any)?.DESCRICAO ?? (p.raw as any)?.descricao ?? null, raw: p.raw as any }))} paredes={paredes} hardware={hardware} />
    </div>}

    {pid && <div className="card" style={{ marginTop: 18 }}>
      <div className="lbl">Peças e custos do projeto</div>
      {!panelReady ? <p className="m">Carregando peças…</p> : parts.length === 0 ? (
        <p className="m">Nenhuma peça importada ainda. Importe o projeto na aba <b>Importar projeto</b> dentro do projeto — a lista de peças, com ambiente e custo, aparece aqui e alimenta o plano de corte e as compras.</p>
      ) : (<>
        <div style={{ marginBottom: 16 }}>
          <div className="lbl">Alertas inteligentes</div>
          <p className="m">Conferência automática das peças que vieram da importação: módulo na parede, peça maior que a medida, ferragem, custo e medidas. O alerta diz quanto falta, não só que está errado.</p>
          <div className="f">
            {[...byAmb.keys()].map(amb => (
              <label key={amb}>Largura da parede — {amb} (m)
                <DecimalInput value={paredes[amb] ? paredes[amb] / 1000 : null} nullable placeholder="Ex.: 2,40" ariaLabel={`Largura da parede da ${amb} em metros`} onChange={v => { const next = { ...paredes }; if (v == null || !(v > 0)) delete next[amb]; else next[amb] = Math.round(v * 1000); saveParedes(next); }} />
              </label>
            ))}
          </div>
          <AlertasLista alertas={alertas} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 12, marginBottom: 16 }}>
          <div className="kpi"><span>Preço final (por peças)</span><b>{Number.isFinite(tot.preco) ? brl(tot.preco) : "—"}</b></div>
          <div className="kpi"><span>Custo direto</span><b>{brl(tot.custo)}</b></div>
          <div className="kpi"><span>Chapas</span><b>{tot.chapas ?? "—"}</b></div>
          <div className="kpi"><span>Peças · {resumoPecas(parts).tipos} tipos</span><b>{tot.pieces}</b></div>
        </div>
        <p className="m">Preço por peças (materiais, ferragens, fita e mão de obra da importação). O valor do projeto é outro número: o do orçamento por metro / proposta aceita — são bases diferentes, não confunda os dois.</p>
        <div className="sc"><table>
          <thead><tr><th>Ambiente</th><th>Peça</th><th>Módulo</th><th>Material</th><th>Medida (mm)</th><th>Qtd</th><th>Área (m²)</th><th>Custo material</th></tr></thead>
          <tbody>{[...byAmb.entries()].map(([amb, rows]) => (<>
            <tr key={`h-${amb}`}><td colSpan={8} style={{ fontWeight: 600 }}>{amb} · {rows.length} tipos · {rows.reduce((s, p) => s + (p.qty || 0), 0)} peças · {brl(rows.reduce((s, p) => s + partCost(p), 0))} de material</td></tr>
            {rows.map(p => <tr key={p.id}>
              <td></td><td>{p.name}</td><td>{p.module ? acentuarRotulo(p.module) : p.module}</td><td>{p.material}</td>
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
          ["Preço final (por peças)", Number.isFinite(tot.preco) ? brl(tot.preco) : "—"],
        ].map(([a, b]) => <div key={a}><span>{a}</span><span>{b}</span></div>)}</div>
        {!costs && <p className="m" style={{ marginTop: 10 }}>Chapas, fita e mão de obra acima já são calculadas aqui, na plataforma. O custo completo com os preços reais está no resultado da importação (aba Importar projeto).</p>}
        {quote && <p style={{ marginTop: 12 }}>Valor do projeto (última proposta, orçamento por metro): <b>v{quote.version} · {quote.status} · {brl(quote.total)}</b> — <Link className="lnk" href={`/app/projetos/${pid}`}>abrir o projeto</Link></p>}
      </>)}
    </div>}

    <div className="card">
      <div className="lbl">Custos e acabamentos da empresa</div>
      <p className="m">Estes valores alimentam a calculadora de custos e o painel acima. Antes eles eram fixos e iguais para todo mundo; agora são os custos reais da sua marcenaria. Valem para os próximos projetos.</p>
      {settingsErro ? <p className="warn" style={{ borderLeft: "3px solid var(--bad)", padding: "2px 10px", color: "var(--bad)" }}>Não foi possível ler os custos salvos da empresa — os valores abaixo são de exemplo e não devem ser usados como reais.</p> : !settingsSaved && <p className="warn" style={{ borderLeft: "3px solid var(--bad)", padding: "2px 10px", color: "var(--bad)" }}>Valores de exemplo — ainda não são os custos reais da sua empresa. Ajuste abaixo e salve para valerem nos próximos projetos.</p>}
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
      <p className="m" style={{ marginTop: 12 }}>Os preços de ferragens (dobradiças, corrediças, puxadores) seguem os kits padrão/premium por enquanto — a edição por item fica para a próxima etapa.</p>
    </div>
  </div>;
}
