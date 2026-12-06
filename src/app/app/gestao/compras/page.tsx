"use client";
import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { brl } from "@/lib/pricing";
import { num, dataBR, diasEntre, hoje, FORMAS } from "@/lib/gestao";
import { avisosEscolha, resumoEscolha, type EscolhaRegistrada } from "@/lib/opcoes";
import NfImport from "@/components/NfImport";

const STATUS = { a_comprar: "A comprar", pedido: "Pedido feito", recebido: "Recebido" } as const;
const FILTRO = ["todas", "a_comprar", "pedido", "recebido"] as const;
const empty = { item: "", supplier_id: "", project_id: "", custo: "", prazo: "", forma: "", pago: "a_pagar" as "a_pagar" | "pago", venc_pagto: "", nf: "" };

export default function Compras() {
  const toast = useToast();
  const { org } = useGestaoOrg(); const [l, setL] = useState<any[] | null>(null);
  const [sup, setSup] = useState<any[]>([]); const [prj, setPrj] = useState<any[]>([]);
  const [f, setF] = useState(empty);
  const [nfFoto, setNfFoto] = useState<File | null>(null); const [nfFotoPath, setNfFotoPath] = useState("");
  const [nfUrls, setNfUrls] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false); const [busca, setBusca] = useState(""); const [st, setSt] = useState<typeof FILTRO[number]>("todas");
  const [nf, setNf] = useState(false);
  // Propostas aceitas com escolha registrada (opção A/B + com/sem
  // montagem): o aviso diz para comprar só os materiais da opção
  // escolhida. Sem escolha gravada, não há aviso — nada é inventado.
  const [escolhas, setEscolhas] = useState<EscolhaRegistrada[]>([]);
  const [prjF, setPrjF] = useState("");
  const load = async () => {
    const r = await db().from("purchase_orders").select("*, suppliers(name), projects(title,name)").eq("org_id", org!).order("created_at", { ascending: false });
    const rows = r.data ?? []; setL(rows);
    // Foto da NF: link assinado por compra (o bucket é privado).
    const urls: Record<string, string> = {};
    await Promise.all(rows.filter((x: any) => x.nf_foto).map(async (x: any) => {
      const u = (await db().storage.from("project-files").createSignedUrl(x.nf_foto, 3600)).data?.signedUrl;
      if (u) urls[x.id] = u;
    }));
    setNfUrls(urls);
  };
  useEffect(() => { if (!org) return; load(); db().from("suppliers").select("id,name").eq("org_id", org).order("name").then(r => setSup(r.data ?? [])); db().from("projects").select("id,title,name").eq("org_id", org).order("created_at", { ascending: false }).then(r => setPrj(r.data ?? [])); db().from("quotes").select("project_id,data,projects(name,title)").eq("org_id", org).eq("status", "aprovada").then(r => setEscolhas((r.data ?? []).filter((q: any) => q.data?.escolha).map((q: any) => ({ projectId: q.project_id, projectName: q.projects?.name ?? q.projects?.title ?? "Projeto", escolha: q.data.escolha, opcoes: q.data.opcoes ?? null })))); }, [org]);
  const lista = useMemo(() => (l ?? []).filter(x => (st === "todas" || x.status === st) && (!prjF || x.project_id === prjF) && (!busca || `${x.item} ${x.suppliers?.name ?? ""} ${x.projects?.name ?? x.projects?.title ?? ""} ${x.nf ?? ""}`.toLowerCase().includes(busca.toLowerCase()))), [l, busca, st, prjF]);
  // Avisos de escolha: com o projeto filtrado, o aviso aparece mesmo sem
  // nenhuma compra vinculada; sem filtro, aparecem os dos projetos na
  // lista atual ou cujo nome casa com a busca.
  const avisos = useMemo(() => avisosEscolha(escolhas, { projetoId: prjF || null, busca, projetosNaLista: [...new Set(lista.map(x => x.project_id).filter(Boolean))] }), [escolhas, prjF, busca, lista]);
  const total = useMemo(() => lista.reduce((s, x) => s + Number(x.custo ?? 0), 0), [lista]);
  const h = hoje();
  const pagoTag = (x: any) => x.pago_em ? { t: `pago ${dataBR(x.pago_em.slice(0, 10))}`, c: "g" } : x.venc_pagto && x.venc_pagto < h ? { t: "vencido", c: "r" } : { t: "a pagar", c: "y" };
  async function uploadNfFoto(file: File): Promise<string> {
    const ext = file.name.split(".").pop() ?? "jpg";
    const path = `${org}/nfs/${crypto.randomUUID()}.${ext}`;
    const r = await db().storage.from("project-files").upload(path, file);
    if (r.error) throw new Error(r.error.message);
    return path;
  }
  async function save() {
    // Fornecedor, forma de pagamento e vencimento são obrigatórios: compra
    // sem fornecedor não entra no custo por fornecedor nem na memória de
    // preços, e sem forma/vencimento o financeiro não sabe o que pagar.
    if (!f.supplier_id) return toast("Escolha o fornecedor da compra.", "err");
    if (!f.forma) return toast("Escolha a forma de pagamento.", "err");
    if (!f.venc_pagto) return toast("Informe o vencimento do pagamento.", "err");
    let foto = nfFotoPath;
    if (nfFoto && !foto) { try { foto = await uploadNfFoto(nfFoto); } catch (e) { return toast("Falha ao enviar a foto da NF: " + String(e), "err"); } }
    const r = await db().from("purchase_orders").insert({
      org_id: org, item: f.item, supplier_id: f.supplier_id, project_id: f.project_id || null,
      custo: num(f.custo) || null, prazo: f.prazo || null, status: "a_comprar", qtd: 1,
      forma: f.forma, venc_pagto: f.venc_pagto, pago_em: f.pago === "pago" ? new Date().toISOString() : null,
      nf: f.nf.trim() || null, nf_foto: foto || null,
    });
    if (r.error) return toast(r.error.message, "err");
    setF(empty); setNfFoto(null); setNfFotoPath(""); setOpen(false); load(); toast("Compra salva — lançamento criado no Financeiro e no projeto");
  }
  const patch = async (x: any, o: any) => { const r = await db().from("purchase_orders").update(o).eq("id", x.id); if (r.error) toast(r.error.message, "err"); else load(); };
  const canSave = f.item.trim() && f.supplier_id && f.forma && f.venc_pagto;
  return <div>
    <div className="ph"><div><h1>Compras</h1><p>{l === null ? "Carregando…" : `${lista.length} compra(s) · total ${brl(total)}.`}</p></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="s" onClick={() => setNf(v => !v)}>{nf ? "Fechar leitura de NF" : "Ler nota fiscal"}</button>
        <button onClick={() => setOpen(true)}>+ Nova compra</button>
      </div></div>
    {nf && org && <NfImport org={org} onDone={load} />}
    <input className="busca" placeholder="Buscar por item, fornecedor, projeto ou NF…" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar compras" />
    <label className="filtro">Status
      <select value={st} onChange={e => setSt(e.target.value as typeof FILTRO[number])} aria-label="Filtrar compras por status">
        {FILTRO.map(k => <option key={k} value={k}>{k === "todas" ? "Todas" : STATUS[k]}</option>)}
      </select>
    </label>
    <label className="filtro">Projeto
      <select value={prjF} onChange={e => setPrjF(e.target.value)} aria-label="Filtrar compras por projeto">
        <option value="">Todos os projetos</option>
        {prj.map(p => <option key={p.id} value={p.id}>{p.name ?? p.title}</option>)}
      </select>
    </label>
    {avisos.map(a => <p key={a.projectId} className="m">Proposta aceita — <b>{a.projectName}</b>: <b>{resumoEscolha(a.escolha, a.opcoes)}</b>{a.escolha.por ? ` — ${a.escolha.por}` : ""}{a.escolha.em ? ` · ${dataBR(a.escolha.em)}` : ""}. A lista de compras segue essa opção.</p>)}
    {!l && <Skeleton lines={4} />}
    {l && !lista.length && <p className="m">{busca || st !== "todas" ? "Nada encontrado com esses filtros." : "Nenhuma compra registrada."}</p>}
    <div className="cards">{lista.map(x => { const pg = pagoTag(x); return <div key={x.id} className="card">
      <b>{x.item}</b>
      <span className="m">{x.suppliers?.name ?? "Sem fornecedor"} · {x.projects?.name ?? x.projects?.title ?? "Sem projeto"}</span>
      <span>{brl(Number(x.custo ?? 0))} {x.forma ? `· ${x.forma}` : ""} {x.prazo && `· entrega ${dataBR(x.prazo)}`}</span>
      <span><span className={`tag ${pg.c}`}>{pg.t}</span>{x.venc_pagto && !x.pago_em && <span className="m"> · vence {dataBR(x.venc_pagto)}</span>}</span>
      {x.nf && <span className="m">NF {x.nf}{x.nf_foto && nfUrls[x.id] && <> · <a className="lnk" href={nfUrls[x.id]} target="_blank" rel="noreferrer">ver foto da NF</a></>}</span>}
      {x.prazo && x.status !== "recebido" && <span className={`tag ${x.prazo < h ? "r" : "y"}`}>{x.prazo < h ? "atrasado" : `${diasEntre(h, x.prazo)} dias`}</span>}
      <label className="m" style={{ marginTop: 6 }}>Status<select value={x.status} onChange={e => patch(x, { status: e.target.value, recebido_em: e.target.value === "recebido" ? new Date().toISOString() : null })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    </div>; })}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Nova compra" subtitle="Fornecedor, forma de pagamento e vencimento são obrigatórios."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save} disabled={!canSave}>Salvar</button></>}>
      <label>O que está comprando<input value={f.item} onChange={e => setF({ ...f, item: e.target.value })} placeholder="Ex.: Chapa MDF 18 mm" /></label>
      <label>Fornecedor (obrigatório)<select value={f.supplier_id} onChange={e => setF({ ...f, supplier_id: e.target.value })}><option value="">Escolha o fornecedor…</option>{sup.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {!sup.length && <p className="m">Nenhum fornecedor cadastrado — cadastre um em Fornecedores primeiro.</p>}
      <label>Projeto<select value={f.project_id} onChange={e => setF({ ...f, project_id: e.target.value })}><option value="">—</option>{prj.map(p => <option key={p.id} value={p.id}>{p.name ?? p.title}</option>)}</select></label>
      <label>Valor (R$)<input value={f.custo} onChange={e => setF({ ...f, custo: e.target.value })} inputMode="decimal" /></label>
      <label>Forma de pagamento (obrigatória)<select value={f.forma} onChange={e => setF({ ...f, forma: e.target.value })}><option value="">Escolha…</option>{FORMAS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
      <label>Situação do pagamento<select value={f.pago} onChange={e => setF({ ...f, pago: e.target.value as "a_pagar" | "pago" })}><option value="a_pagar">A pagar</option><option value="pago">Já pago</option></select></label>
      <label>Vencimento do pagamento<input type="date" value={f.venc_pagto} onChange={e => setF({ ...f, venc_pagto: e.target.value })} /></label>
      <label>Previsão de entrega<input type="date" value={f.prazo} onChange={e => setF({ ...f, prazo: e.target.value })} /></label>
      <label>Número da nota fiscal<input value={f.nf} onChange={e => setF({ ...f, nf: e.target.value })} placeholder="Ex.: 000123" /></label>
      <label>Foto da nota fiscal<input type="file" accept="image/*" onChange={e => { const file = e.target.files?.[0]; if (file) { setNfFoto(file); setNfFotoPath(""); } e.target.value = ""; }} /></label>
      {nfFoto && <p className="m">Foto selecionada: {nfFoto.name} — será enviada ao salvar.</p>}
    </Drawer>
  </div>;
}
