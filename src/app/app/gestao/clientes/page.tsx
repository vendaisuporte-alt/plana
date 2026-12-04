"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { num, soma, dataBR, hoje, diasEntre } from "@/lib/gestao";

export default function Clientes() {
  const { org, ready } = useGestaoOrg();
  const [cs, setCs] = useState<any[]>([]); const [ps, setPs] = useState<any[]>([]); const [pg, setPg] = useState<any[]>([]); const [it, setIt] = useState<any[]>([]);
  const [q, setQ] = useState(""); const [kind, setKind] = useState("todos"); const [f, setF] = useState({ name: "", phone: "", email: "", source: "", cidade: "" }); const [err, setErr] = useState("");
  const load = async () => {
    if (!org) return;
    const [a, b, c, d] = await Promise.all([
      db().from("contacts").select("*").eq("org_id", org).order("created_at", { ascending: false }),
      db().from("projects").select("id,contact_id,value,stage").eq("org_id", org),
      db().from("payments").select("project_id,valor,status").eq("org_id", org),
      db().from("interactions").select("contact_id,created_at").eq("org_id", org).not("contact_id", "is", null).order("created_at", { ascending: false }),
    ]);
    const bad = [a, b, c, d].find(x => x.error); setErr(bad?.error?.message ?? "");
    setCs(a.data ?? []); setPs(b.data ?? []); setPg(c.data ?? []); setIt(d.data ?? []);
  };
  useEffect(() => { load(); }, [org]);

  const linhas = useMemo(() => cs.map(c => {
    const mine = ps.filter(p => p.contact_id === c.id), ids = new Set(mine.map(p => p.id)), pays = pg.filter(x => ids.has(x.project_id));
    const ult = it.find(i => i.contact_id === c.id)?.created_at as string | undefined;
    return { c, n: mine.length, contratado: soma(mine, p => num(p.value)), recebido: soma(pays.filter(x => x.status === "pago"), x => num(x.valor)), aberto: soma(pays.filter(x => x.status !== "pago"), x => num(x.valor)), ult };
  }), [cs, ps, pg, it]);
  const vis = linhas.filter(l => (kind === "todos" || (l.c.kind ?? "lead") === kind) && (!q || `${l.c.name} ${l.c.phone ?? ""} ${l.c.email ?? ""} ${l.c.cidade ?? ""}`.toLowerCase().includes(q.toLowerCase())));

  async function add() {
    if (!org || !f.name.trim()) return;
    const r = await db().from("contacts").insert({ org_id: org, name: f.name.trim(), phone: f.phone || null, email: f.email || null, source: f.source || null, cidade: f.cidade || null, kind: "lead" });
    if (r.error) return alert(r.error.message);
    setF({ name: "", phone: "", email: "", source: "", cidade: "" }); load();
  }
  if (!ready) return <div>Carregando…</div>;
  return <div>
    <h1>Clientes</h1>
    {err && <div className="card bad">{err}. Se citar colunas como <code>cidade</code>, rode a migração <code>supabase/0007_gestao.sql</code>.</div>}
    <div className="card"><h3>Novo cliente</h3>
      <div className="row">
        <label>Nome<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label>Telefone<input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
        <label>E-mail<input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
        <label>Como chegou<input placeholder="Instagram, indicação…" value={f.source} onChange={e => setF({ ...f, source: e.target.value })} /></label>
        <label>Cidade<input value={f.cidade} onChange={e => setF({ ...f, cidade: e.target.value })} /></label>
        <button onClick={add}>Cadastrar</button>
      </div>
    </div>
    <div className="row">
      <label>Buscar<input placeholder="nome, telefone, e-mail, cidade" value={q} onChange={e => setQ(e.target.value)} /></label>
      <label>Tipo<select value={kind} onChange={e => setKind(e.target.value)}><option value="todos">Todos</option><option value="lead">Leads</option><option value="cliente">Clientes</option><option value="inativo">Inativos</option></select></label>
    </div>
    <div className="card sc"><table><thead><tr><th>Nome</th><th>Contato</th><th>Tipo</th><th className="n">Projetos</th><th className="n">Contratado</th><th className="n">Recebido</th><th className="n">Em aberto</th><th>Último contato</th></tr></thead><tbody>
      {vis.map(({ c, n, contratado, recebido, aberto, ult }) => <tr key={c.id}>
        <td><Link className="lnk" href={`/app/gestao/clientes/${c.id}`}><b>{c.name}</b></Link>{n > 1 && <span className="tag g" style={{ marginLeft: 6 }}>recompra</span>}</td>
        <td className="m">{c.phone ?? ""}{c.phone && c.email ? " · " : ""}{c.email ?? ""}</td>
        <td><span className="tag">{c.kind ?? "lead"}</span></td><td className="n">{n}</td><td className="n">{brl(contratado)}</td><td className="n">{brl(recebido)}</td>
        <td className={`n ${aberto > 0 ? "" : "m"}`}>{brl(aberto)}</td><td className="m">{ult ? `${dataBR(ult)} (${diasEntre(ult, hoje())}d)` : "sem registro"}</td></tr>)}
      {!vis.length && <tr><td colSpan={8} className="m">Nenhum cliente encontrado.</td></tr>}
    </tbody></table></div>
  </div>;
}
