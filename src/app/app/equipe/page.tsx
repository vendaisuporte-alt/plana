"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";
import Nav from "@/components/Nav";
const ROLES = ["vendedor", "projetista", "producao", "montador", "dono"];
export default function Equipe() {
  const { org, role, ready } = useOrg(); const [m, setM] = useState<any[]>([]); const [inv, setInv] = useState<any[]>([]); const [f, setF] = useState({ email: "", role: "vendedor" });
  const load = async () => {
    if (!org) return;
    setM((await db().from("memberships").select("user_id,role,email").eq("org_id", org)).data ?? []);
    setInv((await db().from("invites").select("*").eq("org_id", org).is("accepted_at", null)).data ?? []);
  };
  useEffect(() => { load(); }, [org]);
  if (!ready) return <div className="w">Carregando…</div>;
  const owner = role === "dono", link = (t: string) => `${location.origin}/convite/${t}`;
  return <div className="w"><h1>Equipe</h1><Nav />
    <div className="card"><h3>Pessoas</h3>{m.map(x => <p key={x.user_id} className="m">{x.email ?? "(sem e-mail)"}: <b>{x.role}</b>
      {owner && x.role !== "dono" && <> <button className="s" onClick={async () => { if (confirm("Remover do acesso?")) { await db().from("memberships").delete().eq("org_id", org!).eq("user_id", x.user_id); load(); } }}>Remover</button></>}</p>)}</div>
    {owner ? <div className="card"><h3>Convidar</h3><div className="g"><input placeholder="E-mail da pessoa" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
      <select value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{ROLES.map(r => <option key={r}>{r}</option>)}</select>
      <button onClick={async () => { if (!f.email) return; const r = await db().from("invites").insert({ org_id: org, email: f.email.trim(), role: f.role }); if (r.error) return alert(r.error.message); setF({ email: "", role: "vendedor" }); load(); }}>Gerar convite</button></div>
      {inv.map(i => <p key={i.id} className="m">{i.email} ({i.role}): <a href={link(i.token)}>{link(i.token)}</a></p>)}
      <p className="m">Envie o link por WhatsApp. A pessoa cria conta com este mesmo e-mail e abre o link para entrar na empresa.</p></div>
      : <p className="m">Só o dono convida ou remove pessoas.</p>}
    <p className="m">Por enquanto todos os papéis veem os mesmos dados da empresa; o papel só controla quem gerencia equipe e custo da hora.</p></div>;
}
