"use client";
import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { fmtDataHora } from "@/lib/proposta";

export default function Proposal() {
  const { token } = useParams<{ token: string }>(); const [d, setD] = useState<any>(null); const [nome, setNome] = useState(""); const [msg, setMsg] = useState("");
  const load = async () => setD((await db().rpc("get_proposal", { t: token })).data ?? false);
  useEffect(() => { load(); }, [token]);
  // Aviso de abertura: registra que o cliente abriu o link (primeira abertura
  // com data/hora + total de aberturas). Falha silenciosamente sem a migration
  // 0014 — a proposta continua funcionando normalmente.
  const viewed = useRef(false);
  useEffect(() => { if (d && !viewed.current) { viewed.current = true; db().rpc("register_proposal_view", { t: token }).then(() => { }, () => { }); } }, [d, token]);
  if (d === null) return <div className="w">Carregando…</div>;
  if (!d) return <div className="w">Proposta não encontrada.</div>;
  const pr = d.data.params, rows = d.data.rows as { n: string; ml: number; price: number }[];
  async function ok() { const r = await db().rpc("approve_proposal", { t: token, nome }); setMsg(r.data ? "Proposta aceita. A marcenaria foi avisada." : "Não foi possível aceitar."); load(); }
  return <div className="w" style={{ maxWidth: 680 }}><p className="m">{d.org}</p><h1>Proposta: {d.title}</h1>
    <div className="card sc"><table><tbody>{rows.map((r, i) => <tr key={i}><td>{r.n}</td><td>{r.ml} m</td><td align="right">{brl(r.price)}</td></tr>)}
      <tr><td colSpan={2}><b>Total</b></td><td align="right"><b>{brl(d.total)}</b></td></tr></tbody></table></div>
    <div className="card"><p>Entrada de 50%: <b>{brl(d.total / 2)}</b>. Saldo em 4 parcelas de <b>{brl(d.total / 8)}</b>.</p>
      <p>Prazo de entrega e montagem: <b>{pr.dias} dias úteis</b> a partir da aprovação do projeto e da medição validada.</p>
      <p className="m">Alterações depois da aprovação geram aditivo com valor e prazo, aprovado por você.</p></div>
    {d.status === "aprovada" ? <div className="card"><b>Aceita</b>{d.data.aprovado_por ? ` por ${d.data.aprovado_por}` : ""}{d.data.aprovado_em ? ` em ${fmtDataHora(d.data.aprovado_em)}` : ""}.</div> :
      <div className="card"><input placeholder="Seu nome completo" value={nome} onChange={e => setNome(e.target.value)} /><p><button disabled={nome.length < 3} onClick={ok}>Aceitar proposta</button></p><p className="m">{msg}</p></div>}
  </div>;
}
