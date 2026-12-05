"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { ROLES } from "@/lib/rbac";

// Fase UX: sem o Nav vazio; convite em drawer; toast no lugar de alert().
export default function Equipe() {
  const toast = useToast();
  const { org, email, role } = useOrg(); const [l, setL] = useState<any[]>([]);
  const [em, setEm] = useState(""); const [ro, setRo] = useState<keyof typeof ROLES>("comercial"); const [open, setOpen] = useState(false);
  const load = async () => {
    const m = (await db().from("memberships").select("user_id,role,profiles(email)").eq("org_id", org).order("created_at")).data ?? [];
    const u = m.filter(x => (x.profiles as any)?.email).map(x => ({ email: (x.profiles as any).email, role: x.role }));
    setL(u.length ? u : m.map(x => ({ email: `user:${String(x.user_id).slice(0, 8)}`, role: x.role })));
  };
  useEffect(() => { if (org) load(); }, [org]);
  async function invite() {
    const r = await db().from("invite_tokens").insert({ org_id: org!, email: em.trim(), role: ro }).select("token").single();
    if (r.error) return toast(r.error.message, "err");
    const url = `${location.origin}/convite/${r.data.token}`;
    await navigator.clipboard?.writeText(url).catch(() => {}); setEm(""); setOpen(false);
    toast("Convite criado — o link foi copiado para a área de transferência");
  }
  return <div className="w"><h1>Equipe</h1>
    <p className="m">Acesso: você está como <b>{role}</b> ({email}). {role === "owner" ? "Só o dono convida." : "Convites são feitos pelo dono."}</p>
    <div className="ph" style={{ justifyContent: "flex-end" }}>{role === "owner" && <button onClick={() => setOpen(true)}>+ Convidar</button>}</div>
    {!l.length && <Skeleton lines={3} />}
    <div className="cards">{l.map((m, i) => <div key={i} className="card"><b>{m.email}</b><span className="m">{ROLES[m.role as keyof typeof ROLES] ?? m.role}</span></div>)}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Convidar para a equipe" subtitle="A pessoa entra pelo link do convite e já chega com o acesso escolhido."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={invite} disabled={!em.trim()}>Criar convite</button></>}>
      <label>E-mail<input type="email" value={em} onChange={e => setEm(e.target.value)} placeholder="nome@empresa.com" /></label>
      <label>Papel<select value={ro} onChange={e => setRo(e.target.value as keyof typeof ROLES)}>{Object.keys(ROLES).map(k => <option key={k} value={k}>{ROLES[k as keyof typeof ROLES]}</option>)}</select></label>
    </Drawer>
  </div>;
}
