"use client";
import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { brl2 } from "@/lib/gestao";
import { hojeLocal } from "@/lib/prazos";
import { montarCronograma } from "@/lib/cronograma";
import { fmtDataHora } from "@/lib/proposta";
import { variantesDaProposta, resumoEscolha, type VarianteProposta } from "@/lib/opcoes";

export default function Proposal() {
  const { token } = useParams<{ token: string }>(); const [d, setD] = useState<any>(null); const [nome, setNome] = useState(""); const [msg, setMsg] = useState("");
  const [variante, setVariante] = useState<VarianteProposta | null>(null);
  const [semRegistroEscolha, setSemRegistroEscolha] = useState(false);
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
  // Opção A/B: quando a proposta tem opções, o cliente escolhe uma variante
  // (opção + com/sem montagem) e o preço da tabela é o da variante escolhida.
  // Sem opções (proposta antiga), a página é a de antes, com um só preço.
  const variantes = variantesDaProposta(d.data.opcoes);
  const sel = variante ?? variantes[0] ?? null;
  const opcaoSel = sel ? (d.data.opcoes as any[]).find((o: any) => o.id === sel.opcao) : null;
  const rowsSel = (opcaoSel?.rows ?? rows) as { n: string; ml: number; price: number }[];
  const totalSel = sel ? sel.preco : d.total;
  // Prévia do cronograma com a MESMA regra da aba Contrato
  // (src/lib/cronograma.ts): entrada de 50% + 4 parcelas mensais, cada
  // linha com 2 casas, somando exatamente o total — a prévia antiga
  // mostrava R$ 11.823 + 4 × R$ 2.956 = R$ 23.647 para um total de
  // R$ 23.645,45. Os vencimentos do cronograma nascem no aceite.
  const prevCron = montarCronograma(totalSel, hojeLocal());
  const escolha = d.data.escolha as { opcao?: string; comMontagem?: boolean; por?: string; em?: string } | undefined;
  async function ok() {
    if (!sel) { const r = await db().rpc("approve_proposal", { t: token, nome }); setMsg(r.data ? "Proposta aceita. A marcenaria foi avisada." : "Não foi possível aceitar."); load(); return; }
    const r = await db().rpc("choose_proposal_option", { t: token, opcao: sel.opcao, com_montagem: sel.comMontagem, nome });
    if (r.data) { setMsg(""); load(); return; }
    // Sem a migration 0015 a função não existe: o aceite com escolha não
    // pode ser registrado. Oferece o aceite antigo (Opção A, com montagem)
    // deixando claro o que ele significa, em vez de falhar em silêncio.
    if (/function .* does not exist|42883/i.test(r.error?.message ?? "")) { setSemRegistroEscolha(true); setMsg("A escolha da opção ainda não pode ser registrada — a atualização do sistema não foi aplicada. Você pode aceitar a proposta padrão (Opção A, com montagem)."); return; }
    setMsg("Não foi possível aceitar. Tente novamente.");
  }
  async function okPadrao() { const r = await db().rpc("approve_proposal", { t: token, nome }); setMsg(r.data ? "Proposta aceita. A marcenaria foi avisada." : "Não foi possível aceitar."); load(); }
  return <div className="w" style={{ maxWidth: 680 }}><p className="m">{d.org}</p><h1>Proposta: {d.title}</h1>
    {variantes.length > 1 && d.status !== "aprovada" && <div className="card">
      <p><b>Escolha a opção</b></p>
      {variantes.map((v, i) => <label key={i} className="m" style={{ display: "block", marginTop: 6 }}>
        <input type="radio" name="variante" checked={sel?.opcao === v.opcao && sel?.comMontagem === v.comMontagem} onChange={() => setVariante(v)} /> {v.nome} · {v.comMontagem ? "com montagem" : "sem montagem"} — <b>{brl(v.preco)}</b></label>)}
      <p className="m">Sem montagem, o valor já sai com o desconto aplicado. A escolha vale para a proposta inteira.</p>
    </div>}
    <div className="card sc"><table><tbody>{rowsSel.map((r, i) => <tr key={i}><td>{r.n}</td><td>{r.ml} m</td><td align="right">{brl(r.price)}</td></tr>)}
      {sel && !sel.comMontagem && opcaoSel && <tr><td colSpan={2}>Desconto sem montagem (−{opcaoSel.descontoSemMontagem ?? 20}%)</td><td align="right">−{brl(opcaoSel.precoComMontagem - opcaoSel.precoSemMontagem)}</td></tr>}
      <tr><td colSpan={2}><b>Total{sel ? ` · ${sel.nome} · ${sel.comMontagem ? "com montagem" : "sem montagem"}` : ""}</b></td><td align="right"><b>{brl(totalSel)}</b></td></tr></tbody></table></div>
    <div className="card">{prevCron.length === 5
      ? <p>Entrada de 50%: <b>{brl2(prevCron[0].valor)}</b>. Saldo em 4 parcelas mensais de <b>{brl2(prevCron[1].valor)}</b>{prevCron[4].valor !== prevCron[1].valor ? <> (última de <b>{brl2(prevCron[4].valor)}</b>)</> : ""}.</p>
      : <p>Entrada de 50%: <b>{brl(totalSel / 2)}</b>. Saldo em 4 parcelas de <b>{brl(totalSel / 8)}</b>.</p>}
      <p>Prazo de entrega e montagem: <b>{pr.dias} dias úteis</b> a partir da aprovação do projeto e da medição validada.</p>
      <p className="m">Alterações depois da aprovação geram aditivo com valor e prazo, aprovado por você.</p></div>
    {d.status === "aprovada" ? <div className="card"><b>Aceita</b>{escolha ? ` · ${resumoEscolha({ opcao: escolha.opcao as "A" | "B", comMontagem: escolha.comMontagem ?? true })}` : ""}{d.data.aprovado_por ? ` por ${d.data.aprovado_por}` : ""}{d.data.aprovado_em ? ` em ${fmtDataHora(d.data.aprovado_em)}` : ""}.</div> :
      <div className="card"><input placeholder="Seu nome completo" value={nome} onChange={e => setNome(e.target.value)} /><p><button disabled={nome.length < 3} onClick={ok}>Aceitar proposta</button></p><p className="m">{msg}</p>
        {semRegistroEscolha && <p><button disabled={nome.length < 3} onClick={okPadrao}>Aceitar proposta padrão (Opção A · com montagem)</button></p>}</div>}
  </div>;
}
