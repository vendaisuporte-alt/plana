"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Compra, Fluxo, margensProjetos, statsFornecedores, num, soma, pct, dataBR } from "@/lib/gestao";

const ORDEM: [string, string][] = [["gasto", "Maior gasto"], ["indicePreco", "Melhor preço"], ["pontualidade", "Mais pontual"], ["margemMedia", "Maior margem nos projetos"], ["n", "Mais compras"]];

export default function Fornecedores() {
  const { org, ready } = useGestaoOrg();
  const [fs, setFs] = useState<any[]>([]); const [cs, setCs] = useState<Compra[]>([]); const [ps, setPs] = useState<any[]>([]); const [fl, setFl] = useState<Fluxo[]>([]);
  const [ord, setOrd] = useState("gasto"); const [f, setF] = useState({ name: "", category: "", phone: "", email: "", cond_pagto: "" }); const [err, setErr] = useState("");
  const load = async () => {
    if (!org) return;
    const [a, b, c, d] = await Promise.all([
      db().from("suppliers").select("*").eq("org_id", org).order("name"),
      db().from("purchase_orders").select("*").eq("org_id", org),
      db().from("projects").select("id,value").eq("org_id", org),
      db().from("v_fluxo").select("*").eq("org_id", org).eq("kind", "saida"),
    ]);
    const bad = [a, b, c, d].find(x => x.error); setErr(bad?.error?.message ?? "");
    setFs(a.data ?? []); setCs((b.data ?? []) as Compra[]); setPs(c.data ?? []); setFl((d.data ?? []) as Fluxo[]);
  };
  useEffect(() => { load(); }, [org]);

  const margens = useMemo(() => margensProjetos(ps, fl.map(x => ({ project_id: x.project_id, valor: num(x.valor) }))), [ps, fl]);
  const st = useMemo(() => statsFornecedores(cs, margens), [cs, margens]);
  const total = soma(Object.values(st), s => s.gasto);
  const linhas = fs.map(x => ({ x, s: st[x.id] })).sort((a, b) => {
    const k = ord as keyof NonNullable<typeof a.s>; const va = a.s ? (a.s[k] as number | null) : null, vb = b.s ? (b.s[k] as number | null) : null;
    if (va === null || va === undefined) return 1; if (vb === null || vb === undefined) return -1;
    return ord === "indicePreco" ? va - vb : vb - va; // índice menor é melhor
  });
  const comDados = linhas.filter(l => l.s);
  const maior = [...comDados].sort((a, b) => b.s.gasto - a.s.gasto)[0];
  const pontual = [...comDados].filter(l => l.s.pontualidade !== null && l.s.n >= 2).sort((a, b) => (b.s.pontualidade as number) - (a.s.pontualidade as number))[0];
  const barato = [...comDados].filter(l => l.s.indicePreco !== null).sort((a, b) => (a.s.indicePreco as number) - (b.s.indicePreco as number))[0];

  async function add() {
    if (!org || !f.name.trim()) return;
    const r = await db().from("suppliers").insert({ org_id: org, name: f.name.trim(), category: f.category || null, phone: f.phone || null, email: f.email || null, cond_pagto: f.cond_pagto || null });
    if (r.error) return alert(r.error.code === "23505" ? "Já existe um fornecedor com esse nome." : r.error.message);
    setF({ name: "", category: "", phone: "", email: "", cond_pagto: "" }); load();
  }
  if (!ready) return <div>Carregando…</div>;
  return <div>
    <h1>Fornecedores</h1>
    {err && <div className="card bad">{err}. Se citar <code>suppliers</code> ou <code>v_fluxo</code>, rode a migração <code>supabase/0007_gestao.sql</code>.</div>}

    {comDados.length > 0 && <div className="g" style={{ marginBottom: 12 }}>
      <div className="kpi"><span>Maior gasto</span><b>{maior?.x.name}</b><span>{brl(maior?.s.gasto ?? 0)} ({total ? pct((maior?.s.gasto ?? 0) / total) : "0%"} das compras)</span></div>
      <div className="kpi"><span>Mais pontual</span><b>{pontual?.x.name ?? "-"}</b><span>{pontual ? `${pct(pontual.s.pontualidade as number)} no prazo` : "precisa de 2+ entregas com prazo"}</span></div>
      <div className="kpi"><span>Melhor preço médio</span><b>{barato?.x.name ?? "-"}</b><span>{barato ? `${(((barato.s.indicePreco ?? 1) - 1) * 100).toFixed(0)}% sobre o menor preço visto` : "precisa de itens comprados de 2+ fornecedores"}</span></div>
    </div>}
    {maior && total > 0 && maior.s.gasto / total > 0.5 && comDados.length > 1 && <div className="card"><span className="tag y">atenção</span> {maior.x.name} concentra {pct(maior.s.gasto / total)} das compras. Cotar com um segundo fornecedor reduz risco de prazo e dá poder de negociação.</div>}

    <div className="card"><h3>Novo fornecedor</h3>
      <div className="row">
        <label>Nome<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label>Categoria<input placeholder="Chapas, ferragens, vidro…" value={f.category} onChange={e => setF({ ...f, category: e.target.value })} /></label>
        <label>Telefone<input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
        <label>E-mail<input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
        <label>Condição de pagamento<input placeholder="28 dias, à vista…" value={f.cond_pagto} onChange={e => setF({ ...f, cond_pagto: e.target.value })} /></label>
        <button onClick={add}>Cadastrar</button>
      </div>
    </div>

    <div className="row"><label style={{ maxWidth: 260 }}>Ordenar por<select value={ord} onChange={e => setOrd(e.target.value)}>{ORDEM.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></div>
    <div className="card sc"><table><thead><tr><th>Fornecedor</th><th>Categoria</th><th className="n">Compras</th><th className="n">Gasto total</th><th className="n" title="1,00 = menor preço visto nos itens que ele vende. 1,15 = 15% acima.">Índice de preço</th><th className="n">Pontualidade</th><th className="n">Prazo médio</th><th className="n" title="Margem média dos projetos onde ele foi usado, ponderada pelo gasto.">Margem dos projetos</th><th>Última compra</th></tr></thead><tbody>
      {linhas.map(({ x, s }) => <tr key={x.id}>
        <td><Link className="lnk" href={`/app/gestao/fornecedores/${x.id}`}><b>{x.name}</b></Link>{s?.atrasadas ? <span className="tag r" style={{ marginLeft: 6 }}>{s.atrasadas} atrasada(s)</span> : null}</td>
        <td className="m">{x.category ?? ""}</td><td className="n">{s?.n ?? 0}</td><td className="n">{brl(s?.gasto ?? 0)}</td>
        <td className="n">{s?.indicePreco != null ? s.indicePreco.toFixed(2).replace(".", ",") : "-"}</td><td className="n">{s?.pontualidade != null ? pct(s.pontualidade) : "-"}</td>
        <td className="n">{s?.prazoMedio != null ? `${s.prazoMedio.toFixed(0)} d` : "-"}</td><td className="n">{s?.margemMedia != null ? pct(s.margemMedia) : "-"}</td><td className="m">{dataBR(s?.ultima)}</td></tr>)}
      {!linhas.length && <tr><td colSpan={9} className="m">Nenhum fornecedor ainda. Os que você já digitou nas compras dos projetos foram importados automaticamente.</td></tr>}
    </tbody></table></div>
    <p className="m">Os indicadores aparecem conforme as compras são registradas e recebidas. Margem dos projetos = (valor do projeto − custos lançados) ÷ valor, só onde há valor e custo informados.</p>
  </div>;
}
