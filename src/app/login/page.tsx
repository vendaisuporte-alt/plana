"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { db } from "@/lib/browser";
import { BRAND } from "@/lib/brand";
export default function Login() {
  const r = useRouter(); const [e, setE] = useState(""); const [p, setP] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  async function go(up: boolean) {
    if (busy || !e || !p) return; setBusy(true); setMsg("");
    const { data, error } = up ? await db().auth.signUp({ email: e, password: p }) : await db().auth.signInWithPassword({ email: e, password: p });
    setBusy(false);
    if (error) return setMsg(error.message);
    if (data.session) r.push(new URLSearchParams(location.search).get("next") || "/app"); else setMsg("Conta criada. Confirme o e-mail (se a confirmação estiver ativa) e entre.");
  }
  return <div className="center"><div className="card">
    <div className="brand">{BRAND}</div>
    <h2 style={{ textAlign: "center" }}>Entrar</h2><p className="m" style={{ textAlign: "center", marginBottom: 18 }}>Use seu e-mail e senha.</p>
    <p><input type="email" placeholder="E-mail" value={e} onChange={x => setE(x.target.value)} autoComplete="email" /></p>
    <p><input type="password" placeholder="Senha" value={p} onChange={x => setP(x.target.value)} onKeyDown={x => x.key === "Enter" && go(false)} autoComplete="current-password" /></p>
    <button style={{ width: "100%" }} disabled={busy} onClick={() => go(false)}>Entrar</button>
    <button className="s" style={{ width: "100%", marginTop: 8 }} disabled={busy} onClick={() => go(true)}>Criar conta</button>
    {msg && <p className="m" style={{ marginTop: 14 }}>{msg}</p>}</div></div>;
}
