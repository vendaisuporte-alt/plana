"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { db } from "@/lib/browser";
export default function Convite() {
  const { token } = useParams<{ token: string }>(); const r = useRouter(); const [d, setD] = useState<any>(null); const [logged, setLogged] = useState(false); const [msg, setMsg] = useState("");
  useEffect(() => { (async () => { setD((await db().rpc("get_invite", { t: token })).data ?? false); setLogged(!!(await db().auth.getSession()).data.session); })(); }, [token]);
  if (d === null) return <div className="w">Carregando…</div>;
  if (!d || d.accepted) return <div className="w">Convite inválido ou já utilizado.</div>;
  return <div className="w" style={{ maxWidth: 440 }}><h1>Convite</h1><div className="card"><p><b>{d.org}</b> convidou <b>{d.email}</b> como <b>{d.role}</b>.</p>
    {logged ? <button onClick={async () => { const a = await db().rpc("accept_invite", { t: token }); if (a.data) r.push("/app"); else setMsg(`Não foi possível aceitar. Entre com o e-mail ${d.email}.`); }}>Aceitar convite</button>
      : <a href={`/login?next=/convite/${token}`}>Entrar ou criar conta com {d.email}</a>}<p className="m">{msg}</p></div></div>;
}
