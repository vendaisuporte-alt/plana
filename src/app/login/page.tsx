"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { db } from "@/lib/browser";
export default function Login() {
  const r = useRouter(); const [e, setE] = useState(""); const [p, setP] = useState(""); const [msg, setMsg] = useState("");
  async function go(up: boolean) {
    const { data, error } = up ? await db().auth.signUp({ email: e, password: p }) : await db().auth.signInWithPassword({ email: e, password: p });
    if (error) return setMsg(error.message);
    if (data.session) r.push(new URLSearchParams(location.search).get("next") || "/app"); else setMsg("Conta criada. Confirme o e-mail (se a confirmação estiver ativa) e entre.");
  }
  return <div className="w" style={{ maxWidth: 380 }}><h1>PLANA</h1><div className="card">
    <p><input placeholder="E-mail" value={e} onChange={x => setE(x.target.value)} /></p>
    <p><input type="password" placeholder="Senha" value={p} onChange={x => setP(x.target.value)} /></p>
    <button onClick={() => go(false)}>Entrar</button> <button className="s" onClick={() => go(true)}>Criar conta</button>
    <p className="m">{msg}</p></div></div>;
}
