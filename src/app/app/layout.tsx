"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { db } from "@/lib/browser";
import { DEFAULT_TABLE } from "@/lib/pricing";
import { BrandLockup, BrandMark, BrandSidebar } from "@/components/Brand";
import { OrgCtx } from "@/lib/useOrg";
import { resolveOrg, rememberOrg, type OrgPick } from "@/lib/org";
import { ToastProvider, useToast } from "@/components/ui";

const P = {
  hoje: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  funil: <><path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" /></>,
  proj: <><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" /></>,
  d3: <><path d="M12 2 2 7l10 5 10-5-10-5Z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" /></>,
  cli: <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>,
  forn: <><path d="M3 21h18" /><path d="M5 21V7l7-4 7 4v14" /><path d="M9 21v-6h6v6" /></>,
  comp: <><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" /><path d="M3 6h18" /><path d="M16 10a4 4 0 0 1-8 0" /></>,
  fin: <><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2" /><path d="M6 12h.01M18 12h.01" /></>,
  res: <><path d="M3 3v18h18" /><path d="M18 17V9" /><path d="M13 17V5" /><path d="M8 17v-3" /></>,
  eq: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
  pain: <><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></>,
  cfg: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></>,
};
const Ic = ({ k }: { k: keyof typeof P }) => <svg viewBox="0 0 24 24" aria-hidden>{P[k]}</svg>;
// Fase UX: navegação única, agrupada pelo trabalho (Operação / Gestão / Análise).
// A Gestão inteira passa a ser alcançável pelo menu principal.
// Projetista leitor (dez/2026): voltou ao menu como leitor do projeto
// feito em outra ferramenta — peças, medidas, custos, alertas e desenho
// esquemático. Não cria projeto nem desenha; o editor 3D continua
// desativado atrás da flag PROJETISTA_LEITOR.
const LINKS: { sec: string; items: { href: string; label: string; ic: keyof typeof P; exact?: boolean }[] }[] = [
  { sec: "Operação", items: [
    { href: "/app/hoje", label: "Hoje", ic: "hoje" },
    { href: "/app", label: "Funil", ic: "funil", exact: true },
    { href: "/app/projetos", label: "Projetos", ic: "proj" },
    { href: "/app/projetista", label: "Projetista", ic: "d3" },
  ] },
  { sec: "Gestão", items: [
    { href: "/app/gestao", label: "Painel", ic: "pain", exact: true },
    { href: "/app/gestao/clientes", label: "Clientes", ic: "cli" },
    { href: "/app/gestao/fornecedores", label: "Fornecedores", ic: "forn" },
    { href: "/app/gestao/materiais", label: "Materiais", ic: "comp" },
    { href: "/app/gestao/compras", label: "Compras", ic: "comp" },
    { href: "/app/gestao/financeiro", label: "Financeiro", ic: "fin" },
  ] },
  { sec: "Análise", items: [
    { href: "/app/resultados", label: "Resultados", ic: "res" },
    { href: "/app/equipe", label: "Equipe", ic: "eq" },
  ] },
  { sec: "Empresa", items: [
    { href: "/app/configuracoes", label: "Configurações", ic: "cfg" },
  ] },
];

function SearchBox({ org }: { org?: string }) {
  const [q, setQ] = useState(""); const [res, setRes] = useState<{ label: string; sub: string; href: string }[]>([]);
  const [open, setOpen] = useState(false); const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const t = q.trim();
    if (t.length < 2 || !org) { setRes([]); return; }
    timer.current = setTimeout(async () => {
      const like = `%${t}%`;
      const [c, p, s] = await Promise.all([
        db().from("contacts").select("id,name").eq("org_id", org).ilike("name", like).limit(4),
        db().from("projects").select("id,title,name,contacts(name)").eq("org_id", org).ilike("title", like).limit(4),
        db().from("suppliers").select("id,name").eq("org_id", org).ilike("name", like).limit(4),
      ]);
      setRes([
        ...(c.data ?? []).map((x: any) => ({ label: x.name, sub: "Cliente", href: `/app/gestao/clientes/${x.id}` })),
        ...(p.data ?? []).map((x: any) => ({ label: x.name ?? x.title, sub: `Projeto · ${x.contacts?.name ?? ""}`, href: `/app/projetos/${x.id}` })),
        ...(s.data ?? []).map((x: any) => ({ label: x.name, sub: "Fornecedor", href: `/app/gestao/fornecedores/${x.id}` })),
      ]);
      setOpen(true);
    }, 300);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [q, org]);
  return <div className="search">
    <input placeholder="Buscar cliente, projeto, fornecedor…" value={q} onChange={e => setQ(e.target.value)}
      onFocus={() => res.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} aria-label="Busca global" />
    {open && res.length > 0 && <ul>{res.map(r => <li key={r.href}><Link href={r.href} onClick={() => { setOpen(false); setQ(""); }}>
      <span>{r.label}</span><span className="m">{r.sub}</span></Link></li>)}</ul>}
    {open && q.trim().length >= 2 && !res.length && <ul><li><span className="m" style={{ padding: "9px 10px", display: "block" }}>Nada encontrado para “{q.trim()}”.</span></li></ul>}
  </div>;
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const r = useRouter(); const path = usePathname();
  const [st, setSt] = useState<{ org?: string; role?: string; orgName?: string }>({}); const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false); const [err, setErr] = useState("");
  const [name, setName] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const { data: s } = await db().auth.getSession();
    if (!s.session) { r.replace("/login"); return; }
    setEmail(s.session.user.email ?? "");
    // Empresa resolvida de forma determinística (src/lib/org.ts): sem
    // ordem, o limit(1) podia devolver qualquer uma das empresas do usuário
    // a cada carregamento e as listas mudavam sozinhas.
    let m: OrgPick | null = null;
    try { m = await resolveOrg(db(), s.session.user.id); }
    catch (e: any) { setErr(e?.message ?? String(e)); setReady(true); return; }
    setErr(""); setSt(m ? { org: m.org, role: m.role, orgName: m.orgName } : {}); setReady(true);
  }, [r]);
  useEffect(() => { load(); }, [load]);

  async function createOrg() {
    if (busy || name.trim().length < 2) return;
    setBusy(true); setMsg("");
    const { data, error } = await db().rpc("create_org", { n: name.trim() });
    if (error) { setBusy(false); return setMsg(error.message); }
    rememberOrg(data);
    const pt = await db().from("price_tables").insert({ org_id: data, name: "Padrão", data: DEFAULT_TABLE });
    if (pt.error) setMsg(`Empresa criada, mas a tabela de custos não foi salva: ${pt.error.message}`);
    await load(); setBusy(false);
  }
  const out = async () => { await db().auth.signOut(); r.replace("/login"); };

  if (!ready) return <div className="center"><div className="skel-wrap" style={{ width: 320 }}><div className="skel" style={{ height: 26 }} /><div className="skel" /><div className="skel" style={{ width: "70%" }} /></div></div>;
  if (err) return <div className="center"><div className="card"><h2>Não foi possível carregar sua empresa</h2>
    <p className="err">{err}</p>
    {/permission denied/i.test(err) && <p className="m">O banco ainda não liberou as tabelas para o app. No Supabase, abra o SQL Editor e rode o arquivo <b>supabase/migrations/0006_grants.sql</b>, depois recarregue.</p>}
    <button onClick={() => { setReady(false); load(); }}>Tentar de novo</button> <button className="s" onClick={out}>Sair</button></div></div>;
  if (!st.org) return <div className="center"><div className="card"><BrandLockup />
    <h2>Crie sua empresa</h2><p className="m">Esse é o nome que aparece nas propostas e contratos.</p>
    <p><input placeholder="Nome da marcenaria" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === "Enter" && createOrg()} /></p>
    <button disabled={busy || name.trim().length < 2} onClick={createOrg}>{busy ? "Criando…" : "Criar empresa"}</button>
    {msg && <p className="err" style={{ marginTop: 12 }}>{msg}</p>}</div></div>;

  const on = (h: string, ex?: boolean) => ex ? path === h : path.startsWith(h);
  return <OrgCtx.Provider value={{ ...st, email, ready: true, reload: load }}>
    <ToastProvider>
      <div className="shell">
        <aside className="side">
          <BrandSidebar />
          <nav className="nav" aria-label="Menu principal">{LINKS.map(g => <div key={g.sec}><div className="sec">{g.sec}</div>
            {g.items.map(i => <Link key={i.href} href={i.href} className={on(i.href, i.exact) ? "on" : ""}><Ic k={i.ic} />{i.label}</Link>)}</div>)}</nav>
          <div className="who"><div className="av">{(st.orgName ?? email)[0]?.toUpperCase()}</div>
            <div><b>{st.orgName}</b><span>{email}</span></div>
            <button className="s" onClick={out} title="Sair" aria-label="Sair"><svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg></button></div>
        </aside>
        <div className="main">
          <div className="topbar"><span className="crumb"><BrandMark size={22} /></span><SearchBox org={st.org} /></div>
          {children}
        </div>
      </div>
    </ToastProvider>
  </OrgCtx.Provider>;
}
export { useToast };
