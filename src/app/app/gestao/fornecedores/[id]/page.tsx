"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Compra, Fluxo, KINDS_INTERACAO, margensProjetos, statsFornecedores, normItem, precoUn, num, soma, pct, dataBR, brl2 } from "@/lib/gestao";

const CAMPOS: [string, string][] = [["name", "Nome"], ["category", "Categoria"], ["contact_name", "Pessoa de contato"], ["phone", "Telefone"], ["email", "E-mail"], ["doc", "CNPJ/CPF"], ["city", "Cidade"], ["cond_pagto", "Condição de pagamento"]];

export default function Fornecedor() {
  const { id } = useParams<{ id: string }>(); const { org, ready } = useGestaoOrg();
  const [s, setS] = useState<any>(null); const [cs, setCs] = useState<Compra[]>([]); const [nomes, setNomes] = useState<Record<string, string>>({}); const [ps, setPs] = useState<any[]>([]); const [fl, setFl] = useState<Fluxo[]>([]); const [it, setIt] = useState<any[]>([]);
  const [nota, setNota] = useState({ kind: "nota", body: "" }); const [erro, setErro] = useState("");
  const load = async () => {
    if (!org || !id) return;
    const a = await db().from("suppliers").select("*").eq("id", id).eq("org_id", org).maybeSingle(); setS(a.data); if (a.error) setErro(a.error.message);
    const [b, c, d, e, g] = await Promise.all([
      db().from("purchase_orders").select("*").eq("org_id", org).order("created_at", { ascending: false }),
      db().from("projects").select("id,title,value").eq("org_id", org), db().from("v_fluxo").select("*").eq("org_id", org).eq("kind", "saida"),
      db().from("interactions").select("*").eq("supplier_id", id).order("created_at", { ascending: false }), db().from("suppliers").select("id,name").eq("org_id", org),
    ]);
    setCs((b.data ?? []) as Compra[]); setPs(c.data ?? []); setFl((d.data ?? []) as Fluxo[]); setIt(e.data ?? []);
    setNomes(Object.fromEntries((g.data ?? []).map((x: any) => [x.id, x.name])));
  };
  useEffect(() => { load(); }, [org, id]);

  const minhas = useMemo(() => cs.filter(c => c.supplier_id === id), [cs, id]);
  const margens = useMemo(() => margensProjetos(ps, fl.map(x => ({ project_id: x.project_id, valor: num(x.valor) }))), [ps, fl]);
  const st = useMemo(() => statsFornecedores(cs, margens)[id], [cs, margens, id]);
  // memória: por item, meu preço médio vs. melhor preço de outro fornecedor
  const memoria = useMemo(() => {
    const ks = Array.from(new Set(minhas.map(c => normItem(c.item)).filter(Boolean)));
    return ks.map(k => {
      const meus = minhas.filter(c => normItem(c.item) === k && precoUn(c) > 0), outros = cs.filter(c => normItem(c.item) === k && c.supplier_id && c.supplier_id !== id && precoUn(c) > 0);
      const media = meus.length ? soma(meus, precoUn) / meus.length : 0, melhor = outros.length ? outros.reduce((m, c) => (precoUn(c) < precoUn(m) ? c : m), outros[0]) : null;
      return { k, item: minhas.find(c => normItem(c.item) === k)?.item ?? k, n: minhas.filter(c => normItem(c.item) === k).length, media, ultima: meus[0]?.created_at, melhor };
    }).sort((a, b) => b.n - a.n);
  }, [minhas, cs, id]);

  const patch = async (o: any) => { const r = await db().from("suppliers").update(o).eq("id", id); if (r.error) return alert(r.error.code === "23505" ? "Já existe um fornecedor com esse nome." : r.error.message); setS({ ...s, ...o }); };
  async function pagar(c: Compra) { const r = await db().from("purchase_orders").update({ pago_em: new Date().toISOString() }).eq("id", c.id); if (r.error) return alert(r.error.message); load(); }
  async function addNota() {
    if (!org || !nota.body.trim()) return;
    const r = await db().from("interactions").insert({ org_id: org, supplier_id: id, kind: nota.kind, body: nota.body.trim() }); if (r.error) return alert(r.error.message); setNota({ ...nota, body: "" }); load();
  }
  if (!ready) return <div>Carregando…</div>;
  if (!s) return <div className="card">{erro || "Fornecedor não encontrado."} <Link className="lnk" href="/app/gestao/fornecedores">Voltar</Link></div>;
  const proj = (pid: string | null) => ps.find(p => p.id === pid)?.title;
  const abertas = minhas.filter(c => !c.pago_em && num(c.custo) > 0);

  return <div>
    <p><Link className="lnk" href="/app/gestao/fornecedores">← Fornecedores</Link></p>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <h1>{s.name} {!s.ativo && <span className="tag">inativo</span>}</h1>
      <button className="s" onClick={() => patch({ ativo: !s.ativo })}>{s.ativo ? "Marcar como inativo" : "Reativar"}</button>
    </div>
    <div className="g" style={{ marginBottom: 12 }}>
      <div className="kpi"><span>Compras</span><b>{st?.n ?? 0}</b></div><div className="kpi"><span>Gasto total</span><b>{brl(st?.gasto ?? 0)}</b></div>
      <div className="kpi"><span>Ticket médio</span><b>{brl(st?.ticket ?? 0)}</b></div>
      <div className="kpi"><span>Pontualidade</span><b>{st?.pontualidade != null ? pct(st.pontualidade) : "-"}</b></div>
      <div className="kpi"><span>Prazo médio</span><b>{st?.prazoMedio != null ? `${st.prazoMedio.toFixed(0)} dias` : "-"}</b></div>
      <div className="kpi"><span>Índice de preço</span><b>{st?.indicePreco != null ? st.indicePreco.toFixed(2).replace(".", ",") : "-"}</b></div>
      <div className="kpi"><span>A pagar a ele</span><b>{brl(st?.aPagar ?? 0)}</b></div>
    </div>

    <div className="card"><h3>Dados</h3>
      <div className="row">{CAMPOS.map(([k, l]) => <label key={k}>{l}<input defaultValue={s[k] ?? ""} onBlur={e => e.target.value !== (s[k] ?? "") && patch({ [k]: e.target.value || null })} /></label>)}</div>
      <label className="m">Observações<textarea rows={2} defaultValue={s.notes ?? ""} onBlur={e => e.target.value !== (s.notes ?? "") && patch({ notes: e.target.value || null })} /></label>
    </div>

    <div className="card sc"><h3>O que compramos dele (memória de preços)</h3>
      <table><thead><tr><th>Item</th><th className="n">Vezes</th><th className="n">Preço médio / un</th><th>Última</th><th>Comparação</th></tr></thead><tbody>
        {memoria.map(m => <tr key={m.k}><td>{m.item}</td><td className="n">{m.n}</td><td className="n">{m.media ? brl2(m.media) : "-"}</td><td className="m">{dataBR(m.ultima)}</td>
          <td>{m.melhor && m.media && precoUn(m.melhor) < m.media * 0.97 ? <span className="tag y">{nomes[m.melhor.supplier_id!] ?? "outro"} vende a {brl2(precoUn(m.melhor))} ({pct(1 - precoUn(m.melhor) / m.media)} menos)</span> : m.melhor ? <span className="tag g">preço competitivo</span> : <span className="m">sem comparação</span>}</td></tr>)}
        {!memoria.length && <tr><td colSpan={5} className="m">Registre compras com quantidade e custo para formar a memória de preços.</td></tr>}
      </tbody></table>
    </div>

    {abertas.length > 0 && <div className="card sc"><h3>Contas a pagar a este fornecedor</h3>
      <table><tbody>{abertas.map(c => <tr key={c.id}><td>{c.item}</td><td className="n">{brl2(num(c.custo))}</td><td className="m">venc. {dataBR(c.venc_pagto ?? c.prazo)}</td><td className="n"><button className="s" onClick={() => pagar(c)}>Marcar pago</button></td></tr>)}</tbody></table></div>}

    <div className="card sc"><h3>Histórico de compras</h3>
      <table><thead><tr><th>Data</th><th>Item</th><th>Projeto</th><th className="n">Qtd</th><th className="n">Custo</th><th>Status</th><th>Prazo</th><th>Recebido</th></tr></thead><tbody>
        {minhas.map(c => <tr key={c.id}><td className="m">{dataBR(c.created_at)}</td><td>{c.item}</td><td className="m">{proj(c.project_id) ?? "Estoque"}</td><td className="n">{c.qtd ?? ""} {c.unidade ?? ""}</td><td className="n">{c.custo ? brl2(num(c.custo)) : "-"}</td><td><span className="tag">{c.status}</span></td><td className="m">{dataBR(c.prazo)}</td><td className="m">{dataBR(c.recebido_em)}</td></tr>)}
        {!minhas.length && <tr><td colSpan={8} className="m">Sem compras ainda.</td></tr>}
      </tbody></table>
    </div>

    <div className="card"><h3>Contatos e negociações</h3>
      <div className="row">
        <label style={{ maxWidth: 150 }}>Tipo<select value={nota.kind} onChange={e => setNota({ ...nota, kind: e.target.value })}>{KINDS_INTERACAO.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label style={{ flex: 3 }}>Registro<input value={nota.body} onChange={e => setNota({ ...nota, body: e.target.value })} placeholder="Ex.: negociou 5% de desconto acima de 20 chapas" /></label><button onClick={addNota}>Registrar</button>
      </div>
      {it.map(i => <p key={i.id} style={{ margin: "6px 0" }}><span className="m">{dataBR(i.created_at)}</span> <span className="tag">{KINDS_INTERACAO.find(k => k[0] === i.kind)?.[1] ?? i.kind}</span> {i.body}</p>)}
      {!it.length && <p className="m">Sem registros.</p>}
    </div>
  </div>;
}
