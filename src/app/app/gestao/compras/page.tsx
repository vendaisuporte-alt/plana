"use client";
import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { brl2 } from "@/lib/gestao";
import { num, dataBR, diasEntre, FORMAS } from "@/lib/gestao";
import { avisosEscolha, resumoEscolha, type EscolhaRegistrada } from "@/lib/opcoes";
import { prazoMedioReal, sugerirPrazo, duracaoEntrega, textoAtrasoEntrega, textoPrazoMedio } from "@/lib/prazos-fornecedor";
import { hojeLocal, meioDiaISO } from "@/lib/prazos";
import { agruparNotas, idsNota, type NotaCompra } from "@/lib/compras-nota";
import NfImport from "@/components/NfImport";

const STATUS = { a_comprar: "A comprar", pedido: "Pedido feito", recebido: "Recebido" } as const;
const FILTRO = ["todas", "a_comprar", "pedido", "recebido"] as const;
const empty = { item: "", supplier_id: "", project_id: "", custo: "", prazo: "", pedido_em: "", forma: "", pago: "a_pagar" as "a_pagar" | "pago", venc_pagto: "", nf: "" };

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
  // "Marcar como recebido" com data editável: o usuário confirma o
  // recebimento e informa quando chegou (pré-preenchido com hoje).
  const [recebendo, setRecebendo] = useState<{ id: string; data: string } | null>(null);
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
  // Prazo médio real por fornecedor, calculado das entregas já
  // recebidas (memória de prazos): alimenta a sugestão de previsão no
  // formulário e a informação em cada compra. Sem histórico, não há
  // média — nada é inventado.
  const medias = useMemo(() => {
    const por: Record<string, any[]> = {};
    for (const x of l ?? []) if (x.supplier_id) (por[x.supplier_id] ??= []).push(x);
    const out: Record<string, ReturnType<typeof prazoMedioReal>> = {};
    for (const k of Object.keys(por)) out[k] = prazoMedioReal(por[k]);
    return out;
  }, [l]);
  // A unidade de pagamento é a NOTA (fornecedor + nº da NF): as linhas
  // filtradas são agrupadas em notas e a tela lista as notas, com os
  // itens dentro de cada uma. Compras sem NF são cada uma a sua nota.
  const notas = useMemo(() => agruparNotas(lista, hojeLocal()), [lista]);
  const total = useMemo(() => lista.reduce((s, x) => s + Number(x.custo ?? 0), 0), [lista]);
  // Data local para os selos de vencido/atrasado — nunca UTC (mesma regra
  // do Hoje e do cronograma, PR #44).
  const h = hojeLocal();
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
    // Data do pedido (migration 0017): se a migration ainda não foi
    // aplicada, o insert com a coluna falha — tenta de novo sem ela,
    // sem travar a compra (mesmo padrão do `origin` na NF, PR #16).
    const novo: any = {
      org_id: org, item: f.item, supplier_id: f.supplier_id, project_id: f.project_id || null,
      custo: num(f.custo) || null, prazo: f.prazo || null, status: "a_comprar", qtd: 1,
      forma: f.forma, venc_pagto: f.venc_pagto, pago_em: f.pago === "pago" ? meioDiaISO(hojeLocal()) : null,
      nf: f.nf.trim() || null, nf_foto: foto || null,
      pedido_em: f.pedido_em || hojeLocal(),
    };
    let r = await db().from("purchase_orders").insert(novo);
    if (r.error && /pedido_em/i.test(r.error.message)) {
      const { pedido_em: _omit, ...semPedido } = novo;
      r = await db().from("purchase_orders").insert(semPedido);
    }
    if (r.error) return toast(r.error.message, "err");
    setF(empty); setNfFoto(null); setNfFotoPath(""); setOpen(false); load(); toast("Compra salva — lançamento criado no Financeiro e no projeto");
  }
  const patch = async (x: any, o: any) => {
    let r = await db().from("purchase_orders").update(o).eq("id", x.id);
    // Fallback da data do pedido (migration 0017 ainda não aplicada).
    if (r.error && /pedido_em/i.test(r.error.message)) {
      const { pedido_em: _omit, ...semPedido } = o;
      r = await db().from("purchase_orders").update(semPedido).eq("id", x.id);
    }
    if (r.error) toast(r.error.message, "err"); else load();
    return r;
  };
  // Pagamento por NOTA: o update vai para TODAS as linhas da nota de
  // uma vez, para nenhuma ficar para trás — é isso que mantém v_fluxo,
  // o Financeiro e os lembretes do Hoje certos sem reescrever a view.
  const patchNota = async (nota: NotaCompra, o: any) => {
    const r = await db().from("purchase_orders").update(o).in("id", idsNota(nota));
    if (r.error) toast(r.error.message, "err"); else load();
    return r;
  };
  const pagarNota = async (nota: NotaCompra) => {
    // Data do pagamento em America/Sao_Paulo, nunca UTC: toISOString()
    // às 22h19 -03 gravaria 07/12 em vez de 06/12 (bug do teste do
    // PR #47). O estorno limpa só o pago_em e mantém a forma como
    // último método usado — é o comportamento documentado desta tela.
    const r = await patchNota(nota, { pago_em: meioDiaISO(hojeLocal()) });
    if (!r.error) toast(`Nota ${nota.nf ? `NF ${nota.nf} ` : ""}paga — ${brl2(nota.total)} · ${nota.linhas.length} ${nota.linhas.length === 1 ? "item" : "itens"}`);
  };
  const estornarNota = async (nota: NotaCompra) => {
    const r = await patchNota(nota, { pago_em: null });
    if (!r.error) toast(`Pagamento da nota ${nota.nf ? `NF ${nota.nf} ` : ""}estornado — volta para "a pagar"`);
  };
  // Troca de status: ao marcar "Pedido feito", registra a data do
  // pedido (se ainda não houver) — é ela que alimenta o prazo médio
  // real do fornecedor. Ao marcar "Recebido", registra quando chegou.
  const mudarStatus = async (x: any, s: string) => {
    const o: any = { status: s, recebido_em: s === "recebido" ? meioDiaISO(hojeLocal()) : null };
    if (s === "pedido" && !x.pedido_em) o.pedido_em = hojeLocal();
    await patch(x, o);
  };
  const canSave = f.item.trim() && f.supplier_id && f.forma && f.venc_pagto;
  // Previsão sugerida pelo histórico real do fornecedor escolhido
  // (data do pedido + prazo médio). Só vale quando o usuário ainda não
  // digitou uma previsão — a sugestão nunca sobrescreve o que ele já
  // informou.
  const sugestaoPrazo = f.supplier_id && medias[f.supplier_id]?.media != null
    ? sugerirPrazo(f.pedido_em || hojeLocal(), medias[f.supplier_id].media)
    : null;
  return <div>
    <div className="ph"><div><h1>Compras</h1><p>{l === null ? "Carregando…" : `${notas.length} nota(s) · total ${brl2(total)}.`}</p></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="s" onClick={() => setNf(v => !v)}>{nf ? "Fechar leitura de NF" : "Ler nota fiscal"}</button>
        <button onClick={() => { setF({ ...empty, pedido_em: hojeLocal() }); setOpen(true); }}>+ Nova compra</button>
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
    {l && !notas.length && <p className="m">{busca || st !== "todas" ? "Nada encontrado com esses filtros." : "Nenhuma compra registrada."}</p>}
    <div className="cards">{notas.map(n => { const media = n.supplierId ? medias[n.supplierId] : null; const fotoId = n.fotoNfLinhaId; return <div key={n.chave} className="card">
      <b>{n.nf ? `NF ${n.nf}` : "Compra avulsa"}</b>
      <span className="m">{n.fornecedorNome} · {n.linhas.length} {n.linhas.length === 1 ? "item" : "itens"}</span>
      <span><b>{brl2(n.total)}</b>{n.forma ? ` · ${n.forma}` : ""}</span>
      <span><span className={`tag ${n.status === "pago" ? "g" : n.status === "vencido" ? "r" : "y"}`}>{n.status === "pago" ? `pago ${n.pagoEm ? dataBR(n.pagoEm.slice(0, 10)) : ""}` : n.status === "vencido" ? "vencido" : "a pagar"}</span>{n.vencimento && !n.pago && <span className="m"> · vence {dataBR(n.vencimento)}</span>}</span>
      {n.divergente && <span className="m">As linhas desta nota têm vencimentos ou formas diferentes — ao editar abaixo, todas passam a valer o mesmo.</span>}
      {fotoId && nfUrls[fotoId] && <span className="m">Foto da NF · <a className="lnk" href={nfUrls[fotoId]} target="_blank" rel="noreferrer">ver foto</a></span>}
      {media && media.media !== null && <span className="m">{textoPrazoMedio(media)}</span>}
      {n.linhas.map(x => { const dur = duracaoEntrega(x); const atr = textoAtrasoEntrega(x); const rec = recebendo?.id === x.id ? recebendo : null; return <div key={x.id} style={{ borderTop: "1px solid var(--line, #e5e5e5)", paddingTop: 8, marginTop: 8 }}>
        <b>{x.item}</b> <span className="m">({x.qtd ?? 1} {x.unidade ?? "un"}) · {x.projects?.name ?? x.projects?.title ?? "Sem projeto"}</span>
        <span>{brl2(Number(x.custo ?? 0))}{x.prazo ? ` · entrega ${dataBR(x.prazo)}` : ""}</span>
        {x.pedido_em && <span className="m">Pedido em {dataBR(x.pedido_em)}{x.status === "recebido" && x.recebido_em ? ` · recebido em ${dataBR(x.recebido_em)}${dur !== null ? ` (${dur} ${dur === 1 ? "dia" : "dias"}${atr ? ` — ${atr}` : ""})` : ""}` : ""}</span>}
        {x.prazo && x.status !== "recebido" && <span className={`tag ${x.prazo < h ? "r" : "y"}`}>{x.prazo < h ? "atrasado" : `${diasEntre(h, x.prazo)} dias`}</span>}
        <label className="m" style={{ marginTop: 6 }}>Status<select value={x.status ?? "a_comprar"} onChange={e => mudarStatus(x, e.target.value)}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {x.status !== "recebido" && (rec ? <span style={{ marginTop: 6 }}>
          <label className="m">Recebido em <input type="date" value={rec.data} onChange={e => setRecebendo({ id: x.id, data: e.target.value })} /></label>{" "}
          <button className="s" onClick={async () => { await patch(x, { status: "recebido", recebido_em: `${rec.data || hojeLocal()}T12:00:00.000Z` }); setRecebendo(null); toast("Recebido — o prazo real deste fornecedor foi atualizado"); }}>Confirmar recebimento</button>{" "}
          <button className="s" onClick={() => setRecebendo(null)}>Cancelar</button></span>
          : <button className="s" style={{ marginTop: 6 }} onClick={() => setRecebendo({ id: x.id, data: hojeLocal() })}>Marcar como recebido</button>)}
      </div>; })}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, alignItems: "end" }}>
        <label className="m">Vencimento<input type="date" defaultValue={n.vencimento ?? ""} onBlur={e => e.target.value !== (n.vencimento ?? "") && patchNota(n, { venc_pagto: e.target.value || null })} /></label>
        <label className="m">Forma<select defaultValue={n.forma ?? ""} onChange={e => patchNota(n, { forma: e.target.value || null })}><option value="">—</option>{FORMAS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
        {n.pago
          ? <button className="s" onClick={() => estornarNota(n)}>Estornar pagamento</button>
          : <button className="s" onClick={() => pagarNota(n)}>Marcar nota como paga</button>}
      </div>
    </div>; })}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Nova compra" subtitle="Fornecedor, forma de pagamento e vencimento são obrigatórios."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save} disabled={!canSave}>Salvar</button></>}>
      <label>O que está comprando<input value={f.item} onChange={e => setF({ ...f, item: e.target.value })} placeholder="Ex.: Chapa MDF 18 mm" /></label>
      <label>Fornecedor (obrigatório)<select value={f.supplier_id} onChange={e => {
        const supplier_id = e.target.value;
        const next = { ...f, supplier_id };
        // Sugestão de previsão pelo histórico real do fornecedor: data
        // do pedido + prazo médio. Só preenche quando o usuário ainda
        // não digitou uma previsão.
        if (supplier_id && !next.prazo) {
          const sug = sugerirPrazo(next.pedido_em || hojeLocal(), medias[supplier_id]?.media ?? null);
          if (sug) next.prazo = sug;
        }
        setF(next);
      }}><option value="">Escolha o fornecedor…</option>{sup.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {f.supplier_id && medias[f.supplier_id] && <p className="m">{textoPrazoMedio(medias[f.supplier_id])}</p>}
      {!sup.length && <p className="m">Nenhum fornecedor cadastrado — cadastre um em Fornecedores primeiro.</p>}
      <label>Projeto<select value={f.project_id} onChange={e => setF({ ...f, project_id: e.target.value })}><option value="">—</option>{prj.map(p => <option key={p.id} value={p.id}>{p.name ?? p.title}</option>)}</select></label>
      <label>Valor (R$)<input value={f.custo} onChange={e => setF({ ...f, custo: e.target.value })} inputMode="decimal" /></label>
      <label>Forma de pagamento (obrigatória)<select value={f.forma} onChange={e => setF({ ...f, forma: e.target.value })}><option value="">Escolha…</option>{FORMAS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
      <label>Situação do pagamento<select value={f.pago} onChange={e => setF({ ...f, pago: e.target.value as "a_pagar" | "pago" })}><option value="a_pagar">A pagar</option><option value="pago">Já pago</option></select></label>
      <label>Vencimento do pagamento<input type="date" value={f.venc_pagto} onChange={e => setF({ ...f, venc_pagto: e.target.value })} /></label>
      <label>Data do pedido<input type="date" value={f.pedido_em} onChange={e => setF({ ...f, pedido_em: e.target.value })} /></label>
      <label>Previsão de entrega<input type="date" value={f.prazo} onChange={e => setF({ ...f, prazo: e.target.value })} /></label>
      {sugestaoPrazo && f.prazo === sugestaoPrazo && <p className="m">Sugestão pelo histórico deste fornecedor (média de {medias[f.supplier_id].media} dias) — mude se quiser.</p>}
      <label>Número da nota fiscal<input value={f.nf} onChange={e => setF({ ...f, nf: e.target.value })} placeholder="Ex.: 000123" /></label>
      <label>Foto da nota fiscal<input type="file" accept="image/*" onChange={e => { const file = e.target.files?.[0]; if (file) { setNfFoto(file); setNfFotoPath(""); } e.target.value = ""; }} /></label>
      {nfFoto && <p className="m">Foto selecionada: {nfFoto.name} — será enviada ao salvar.</p>}
    </Drawer>
  </div>;
}
