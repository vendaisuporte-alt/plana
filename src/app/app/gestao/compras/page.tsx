"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Compra, CAT_SAIDA, STATUS_COMPRA, hoje, n2, num, soma, dataBR, brl2, memoriaItem, normItem } from "@/lib/gestao";

const VAZIO = { item: "", project_id: "", supplier_id: "", novo: "", qtd: "", unidade: "un", custo: "", prazo: "", venc_pagto: "", categoria: "Materiais", nf: "" };

export default function Compras() {
  const { org, ready } = useGestaoOrg();
  const [cs, setCs] = useState<Compra[]>([]); const [fs, setFs] = useState<any[]>([]); const [ps, setPs] = useState<any[]>([]); const [err, setErr] = useState("");
  const [f, setF] = useState(VAZIO); const [fSt, setFSt] = useState("abertas"); const [fForn, setFForn] = useState(""); const [q, setQ] = useState("");
  const load = async () => {
    if (!org) return;
    const [a, b, c] = await Promise.all([
      db().from("purchase_orders").select("*").eq("org_id", org).order("created_at", { ascending: false }),
      db().from("suppliers").select("id,name").eq("org_id", org).order("name"), db().from("projects").select("id,title").eq("org_id", org),
    ]);
    const bad = [a, b, c].find(x => x.error); setErr(bad?.error?.message ?? "");
    setCs((a.data ?? []) as Compra[]); setFs(b.data ?? []); setPs(c.data ?? []);
  };
  useEffect(() => { load(); }, [org]);

  const nomes = useMemo(() => Object.fromEntries(fs.map((x: any) => [x.id, x.name])) as Record<string, string>, [fs]);
  const mem = useMemo(() => memoriaItem(cs, nomes, f.item), [cs, nomes, f.item]);
  const itens = useMemo(() => Array.from(new Map(cs.filter(c => c.item).map(c => [normItem(c.item), c.item as string])).values()), [cs]);
  const precoNovo = n2(f.qtd) > 0 && n2(f.custo) > 0 ? n2(f.custo) / n2(f.qtd) : 0;

  async function fornecedorDe(): Promise<{ id: string | null; nome: string | null }> {
    if (f.supplier_id) return { id: f.supplier_id, nome: nomes[f.supplier_id] ?? null };
    const nome = f.novo.trim(); if (!nome) return { id: null, nome: null };
    const ex = fs.find((x: any) => x.name.toLowerCase() === nome.toLowerCase()); if (ex) return { id: ex.id, nome: ex.name };
    const r = await db().from("suppliers").insert({ org_id: org, name: nome }).select("id").single(); if (r.error) throw r.error;
    return { id: r.data.id, nome };
  }
  async function add() {
    if (!org || !f.item.trim()) return alert("Informe o item.");
    try {
      const forn = await fornecedorDe();
      const r = await db().from("purchase_orders").insert({ org_id: org, project_id: f.project_id || null, supplier_id: forn.id, fornecedor: forn.nome, item: f.item.trim(), qtd: n2(f.qtd) || 1, unidade: f.unidade || "un", custo: n2(f.custo) || null, prazo: f.prazo || null, venc_pagto: f.venc_pagto || null, categoria: f.categoria, nf: f.nf || null });
      if (r.error) return alert(r.error.message);
      if (f.project_id) await db().from("timeline_events").insert({ org_id: org, project_id: f.project_id, kind: "compras", title: `Compra registrada: ${f.item.trim()}` });
      setF(VAZIO); load();
    } catch (e: any) { alert(e.message ?? "Erro ao salvar"); }
  }
  async function patch(c: Compra, o: any, evento?: string) {
    const r = await db().from("purchase_orders").update(o).eq("id", c.id); if (r.error) return alert(r.error.message);
    if (evento && c.project_id) await db().from("timeline_events").insert({ org_id: org, project_id: c.project_id, kind: "compras", title: evento });
    load();
  }
  async function trocaForn(c: Compra, id: string) { await patch(c, { supplier_id: id || null, fornecedor: id ? nomes[id] : null }); }
  async function apagar(c: Compra) { if (!confirm(`Apagar a compra "${c.item}"?`)) return; const r = await db().from("purchase_orders").delete().eq("id", c.id); if (r.error) return alert(r.error.message); load(); }

  const vis = cs.filter(c => (fSt === "todas" || (fSt === "abertas" ? c.status !== "recebido" : fSt === "apagar" ? !c.pago_em && num(c.custo) > 0 : c.status === fSt)) && (!fForn || c.supplier_id === fForn) && (!q || (c.item ?? "").toLowerCase().includes(q.toLowerCase())));
  const atrasadas = cs.filter(c => c.status !== "recebido" && c.prazo && c.prazo < hoje());
  const aPagar = cs.filter(c => !c.pago_em && num(c.custo) > 0);
  if (!ready) return <div>Carregando…</div>;

  return <div>
    <h1>Compras</h1>
    {err && <div className="card bad">{err}. Se citar colunas novas, rode a migração <code>supabase/0007_gestao.sql</code>.</div>}
    <div className="g" style={{ marginBottom: 12 }}>
      <div className="kpi"><span>A comprar</span><b>{cs.filter(c => c.status === "a_comprar").length}</b></div>
      <div className="kpi"><span>Pedidos em andamento</span><b>{cs.filter(c => c.status === "pedido").length}</b></div>
      <div className="kpi"><span>Entregas atrasadas</span><b className={atrasadas.length ? "bad" : ""}>{atrasadas.length}</b></div>
      <div className="kpi"><span>A pagar a fornecedores</span><b>{brl(soma(aPagar, c => num(c.custo)))}</b></div>
    </div>

    <div className="card"><h3>Nova compra</h3>
      <div className="row">
        <label style={{ flex: 2 }}>Item<input list="itens-conhecidos" placeholder="Ex.: MDF BP branco 18mm" value={f.item} onChange={e => setF({ ...f, item: e.target.value })} /></label>
        <datalist id="itens-conhecidos">{itens.map(i => <option key={i} value={i} />)}</datalist>
        <label>Projeto<select value={f.project_id} onChange={e => setF({ ...f, project_id: e.target.value })}><option value="">Estoque / sem projeto</option>{ps.map((p: any) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
        <label>Fornecedor<select value={f.supplier_id} onChange={e => setF({ ...f, supplier_id: e.target.value })}><option value="">{f.novo ? "(novo, digitado ao lado)" : "Selecione"}</option>{fs.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>Ou novo fornecedor<input value={f.novo} onChange={e => setF({ ...f, novo: e.target.value, supplier_id: e.target.value ? "" : f.supplier_id })} /></label>
      </div>
      {mem && <p className="m" style={{ margin: "0 0 8px" }}>Memória: última vez {brl2(mem.ultimo.preco)}/un em {mem.ultimo.fornecedor} ({dataBR(mem.ultimo.data)}). Menor preço {brl2(mem.menor.preco)} em {mem.menor.fornecedor}. Média {brl2(mem.media)} em {mem.compras} compra(s).
        {precoNovo > 0 && <b className={precoNovo > mem.media * 1.05 ? "bad" : "ok"}> Este pedido: {brl2(precoNovo)}/un ({precoNovo >= mem.media ? "+" : "-"}{Math.abs((precoNovo / mem.media - 1) * 100).toFixed(0)}% vs. a média).</b>}</p>}
      <div className="row">
        <label>Quantidade<input value={f.qtd} onChange={e => setF({ ...f, qtd: e.target.value })} /></label>
        <label>Unidade<input value={f.unidade} onChange={e => setF({ ...f, unidade: e.target.value })} /></label>
        <label>Custo total (R$)<input value={f.custo} onChange={e => setF({ ...f, custo: e.target.value })} /></label>
        <label>Entrega prevista<input type="date" value={f.prazo} onChange={e => setF({ ...f, prazo: e.target.value })} /></label>
        <label>Vencimento do pagamento<input type="date" value={f.venc_pagto} onChange={e => setF({ ...f, venc_pagto: e.target.value })} /></label>
        <label>Categoria<select value={f.categoria} onChange={e => setF({ ...f, categoria: e.target.value })}>{CAT_SAIDA.map(c => <option key={c}>{c}</option>)}</select></label>
        <label>Nota fiscal<input value={f.nf} onChange={e => setF({ ...f, nf: e.target.value })} /></label>
        <button onClick={add}>Registrar compra</button>
      </div>
    </div>

    <div className="row">
      <label>Mostrar<select value={fSt} onChange={e => setFSt(e.target.value)}><option value="abertas">Em aberto</option><option value="a_comprar">A comprar</option><option value="pedido">Pedido feito</option><option value="recebido">Recebidas</option><option value="apagar">A pagar</option><option value="todas">Todas</option></select></label>
      <label>Fornecedor<select value={fForn} onChange={e => setFForn(e.target.value)}><option value="">Todos</option>{fs.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label>Buscar item<input value={q} onChange={e => setQ(e.target.value)} /></label>
    </div>
    <div className="card sc"><table><thead><tr><th>Item</th><th>Projeto</th><th>Fornecedor</th><th className="n">Qtd</th><th className="n">Custo</th><th>Entrega</th><th>Status</th><th>Pagamento</th><th></th></tr></thead><tbody>
      {vis.map(c => { const atr = c.status !== "recebido" && c.prazo && c.prazo < hoje(); return <tr key={c.id}>
        <td>{c.item}{c.categoria ? <span className="m"> · {c.categoria}</span> : null}</td>
        <td className="m">{c.project_id ? <Link className="lnk" href={`/app/projetos/${c.project_id}`}>{ps.find((p: any) => p.id === c.project_id)?.title ?? "projeto"}</Link> : "Estoque"}</td>
        <td><select value={c.supplier_id ?? ""} onChange={e => trocaForn(c, e.target.value)}><option value="">{c.fornecedor ? `${c.fornecedor} (vincular)` : "-"}</option>{fs.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
        <td className="n">{c.qtd} {c.unidade ?? ""}</td><td className="n">{c.custo ? brl2(num(c.custo)) : "-"}</td>
        <td className={atr ? "bad" : "m"}>{dataBR(c.prazo)}{atr ? " (atrasada)" : ""}</td>
        <td><select value={c.status ?? "a_comprar"} onChange={e => { const st = e.target.value; patch(c, { status: st, recebido_em: st === "recebido" ? new Date().toISOString() : null }, st === "recebido" ? `Recebido: ${c.item}` : undefined); }}>{STATUS_COMPRA.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
        <td>{!c.custo ? <span className="m">sem valor</span> : c.pago_em ? <span className="tag g">pago {dataBR(c.pago_em)}</span> : <button className="s" onClick={() => patch(c, { pago_em: new Date().toISOString() })}>Marcar pago</button>}</td>
        <td><button className="s" onClick={() => apagar(c)} title="Apagar">×</button></td></tr>; })}
      {!vis.length && <tr><td colSpan={9} className="m">Nenhuma compra neste filtro.</td></tr>}
    </tbody></table></div>
    <p className="m">As compras feitas dentro de cada projeto aparecem aqui também. Itens sem projeto entram como estoque e contam nas despesas da empresa.</p>
  </div>;
}
