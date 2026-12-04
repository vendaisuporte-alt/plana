"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { db } from "@/lib/browser";
import { BRAND } from "@/lib/brand";
import { DEFAULT_TABLE } from "@/lib/pricing";
import { OrgCtx } from "@/lib/useOrg";

const P = {
  funil: <><path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" /></>,
  proj: <><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" /></>,
  res: <><path d="M3 3v18h18" /><path d="M18 17V9" /><path d="M13 17V5" /><path d="M8 17v-3" /></>,
  eq: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
};
const Ic = ({ k }: { k: keyof typeof P }) => <svg viewBox="0 0 24 24" aria-hidden>{P[k]}</svg>;
const LINKS: { sec: string; items: { href: string; label: string; ic: keyof typeof P; exact?: boolean }[] }[] = [
  { sec: "Vendas", items: [{ href: "/app", label: "Funil", ic: "funil", exact: true }, { href: "/app/projetos", label: "Projetos", ic: "proj" }] },
  { sec: "Gestão", items: [{ href: "/app/resultados", label: "Resultados", ic: "res" }, { href: "/app/equipe", label: "Equipe", ic: "eq" }] },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const r = useRouter(); const path = usePathname();
  const [st, setSt] = useState<{ org?: string; role?: string; orgName?: string }>({}); const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false); const [err, setErr] = useState(""); const [open, setOpen] = useState(false);
  const [name, setName] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const { data: s } = await db().auth.getSession();
    if (!s.session) { r.replace("/login"); return; }
    setEmail(s.session.user.email ?? "");
    const m = await db().from("memberships").select("org_id,role,orgs(name)").eq("user_id", s.session.user.id).limit(1);
    // Erro de leitura NUNCA vira "criar empresa": mostramos o erro para não duplicar empresas.
    if (m.error) { setErr(m.error.message); setReady(true); return; }
    const x: any = m.data?.[0];
    setErr(""); setSt(x ? { org: x.org_id, role: x.role, orgName: x.orgs?.name } : {}); setReady(true);
  }, [r]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setOpen(false); }, [path]);

  async function createOrg() {
    if (busy || name.trim().length < 2) return;
    setBusy(true); setMsg("");
    const { data, error } = await db().rpc("create_org", { n: name.trim() });
    if (error) { setBusy(false); return setMsg(error.message); }
    const pt = await db().from("price_tables").insert({ org_id: data, name: "Padrão", data: DEFAULT_TABLE });
    if (pt.error) setMsg(`Empresa criada, mas a tabela de custos não foi salva: ${pt.error.message}`);
    await load(); setBusy(false);
  }
  const out = async () => { await db().auth.signOut(); r.replace("/login"); };

  if (!ready) return <div className="center"><span className="m">Carregando…</span></div>;
  if (err) return <div className="center"><div className="card"><h2>Não foi possível carregar sua empresa</h2>
    <p className="err">{err}</p>
    {/permission denied/i.test(err) && <p className="m">O banco ainda não liberou as tabelas para o app. No Supabase, abra o SQL Editor e rode o arquivo <b>supabase/migrations/0006_grants.sql</b>, depois recarregue.</p>}
    <button onClick={() => { setReady(false); load(); }}>Tentar de novo</button> <button className="s" onClick={out}>Sair</button></div></div>;
  if (!st.org) return <div className="center"><div className="card"><div className="brand">{BRAND}</div>
    <h2>Crie sua empresa</h2><p className="m">Esse é o nome que aparece nas propostas e contratos.</p>
    <p><input placeholder="Nome da marcenaria" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === "Enter" && createOrg()} /></p>
    <button disabled={busy || name.trim().length < 2} onClick={createOrg}>{busy ? "Criando…" : "Criar empresa"}</button>
    {msg && <p className="err" style={{ marginTop: 12 }}>{msg}</p>}</div></div>;

  const on = (h: string, ex?: boolean) => ex ? path === h : path.startsWith(h);
  return <OrgCtx.Provider value={{ ...st, email, ready: true, reload: load }}>
    <div className="shell">
      <aside className={"side" + (open ? " open" : "")}>
        <div className="brand">{BRAND}</div>
        <nav className="nav">{LINKS.map(g => <div key={g.sec}><div className="sec">{g.sec}</div>
          {g.items.map(i => <Link key={i.href} href={i.href} className={on(i.href, i.exact) ? "on" : ""}><Ic k={i.ic} />{i.label}</Link>)}</div>)}</nav>
        <div className="who"><div className="av">{(st.orgName ?? email)[0]?.toUpperCase()}</div>
          <div><b>{st.orgName}</b><span>{email}</span></div>
          <button className="s" onClick={out} title="Sair" aria-label="Sair"><svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg></button></div>
      </aside>
      <div className="main">
        <div className="top"><div className="brand">{BRAND}</div><button className="s" onClick={() => setOpen(!open)} aria-label="Menu">Menu</button></div>
        {children}
      </div>
    </div>
  </OrgCtx.Provider>;
}
