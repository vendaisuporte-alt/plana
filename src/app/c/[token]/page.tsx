"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { db } from "@/lib/browser";
export default function Contract() {
  const { token } = useParams<{ token: string }>(); const [d, setD] = useState<any>(null); const [nome, setNome] = useState(""); const [ack, setAck] = useState(false); const [msg, setMsg] = useState("");
  const load = async () => setD((await db().rpc("get_contract", { t: token })).data ?? false);
  useEffect(() => { load(); }, [token]);
  if (d === null) return <div className="w">Carregando…</div>;
  if (!d) return <div className="w">Contrato não encontrado.</div>;
  async function sign() { const r = await db().rpc("sign_contract", { t: token, nome }); setMsg(r.data ? "Contrato assinado. Obrigado!" : "Não foi possível assinar."); load(); }
  return <div className="w" style={{ maxWidth: 720 }}><p className="m">{d.org}</p><h1>Contrato: {d.title}</h1>
    <div className="card" style={{ whiteSpace: "pre-wrap" }}>{d.body}</div>
    {d.status === "assinado" ? <div className="card"><b>Assinado</b> por {d.signed_by} em {new Date(d.signed_at).toLocaleString("pt-BR")}.</div> :
      <div className="card"><label><input type="checkbox" style={{ width: "auto" }} checked={ack} onChange={e => setAck(e.target.checked)} /> Li e concordo com os termos acima.</label>
        <p><input placeholder="Seu nome completo" value={nome} onChange={e => setNome(e.target.value)} /></p><button disabled={!ack || nome.length < 3} onClick={sign}>Assinar contrato</button><p className="m">{msg}</p></div>}</div>;
}
