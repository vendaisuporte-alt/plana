"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { ROLES, isOwner, normalizeRole, roleLabel } from "@/lib/rbac";

// Correções:
// - O papel no banco é "dono", mas a página comparava com "owner": o botão
//   de convite nunca aparecia para o dono. A checagem agora usa isOwner().
// - O padrão do convite era "comercial", papel que nenhum outro código
//   reconhece; volta a ser "vendedor". Convites antigos com "owner" ou
//   "comercial" continuam válidos: a leitura normaliza os dois.
// - O skeleton aparecia sempre que a lista estava vazia, mesmo depois de
//   carregada (ou com erro): a página ficava "carregando" para sempre. Agora
//   há um estado `loaded` — skeleton só durante o carregamento, mensagem de
//   vazio depois, e erro de leitura vira toast.
export default function Equipe() {
  const toast = useToast();
  const { org, email, role } = useOrg(); const [l, setL] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [em, setEm] = useState(""); const [ro, setRo] = useState<keyof typeof ROLES>("vendedor"); const [open, setOpen] = useState(false);
  const dono = isOwner(role);
  const load = async () => {
    const m = await db().from("memberships").select("user_id,role,profiles(email)").eq("org_id", org).order("created_at");
    if (m.error) { toast(m.error.message, "err"); setL([]); setLoaded(true); return; }
    const data = m.data ?? [];
    const u = data.filter(x => (x.profiles as any)?.email).map(x => ({ email: (x.profiles as any).email, role: normalizeRole(x.role) }));
    setL(u.length ? u : data.map(x => ({ email: `user:${String(x.user_id).slice(0, 8)}`, role: normalizeRole(x.role) })));
    setLoaded(true);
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
    <p className="m">Acesso: você está como <b>{roleLabel(role)}</b> ({email}). {dono ? "Só o dono convida." : "Convites são feitos pelo dono."}</p>
    <div className="ph" style={{ justifyContent: "flex-end" }}>{dono && <button onClick={() => setOpen(true)}>+ Convidar</button>}</div>
    {!loaded && <Skeleton lines={3} />}
    {loaded && !l.length && <p className="m">Nenhum membro na equipe ainda. O dono pode convidar pelo botão acima.</p>}
    <div className="cards">{l.map((m, i) => <div key={i} className="card"><b>{m.email}</b><span className="m">{roleLabel(m.role)}</span></div>)}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Convidar para a equipe" subtitle="A pessoa entra pelo link do convite e já chega com o acesso escolhido."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={invite} disabled={!em.trim()}>Criar convite</button></>}>
      <label>E-mail<input type="email" value={em} onChange={e => setEm(e.target.value)} placeholder="nome@empresa.com" /></label>
      <label>Papel<select value={ro} onChange={e => setRo(e.target.value as keyof typeof ROLES)}>{Object.keys(ROLES).map(k => <option key={k} value={k}>{ROLES[k as keyof typeof ROLES]}</option>)}</select></label>
    </Drawer>
  </div>;
}
