"use client";
import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { Fluxo, hoje, num, soma, dataCaixa, dataBR, atrasado, diasEntre, FORMAS } from "@/lib/gestao";

export default function Financeiro() {
  const toast = useToast();
  const { org } = useGestaoOrg(); const [l, setL] = useState<Fluxo[] | null>(null);
  const [f, setF] = useState({ descricao: "", kind: "entrada" as "entrada" | "saida", valor: "", vencimento: hoje(), project_id: "", forma: "" });
  const [open, setOpen] = useState(false); const [tab, setTab] = useState<"todos" | "atrasados" | "a_receber" | "a_pagar">("todos"); const [prj, setPrj] = useState<any[]>([]);
  const load = () => db().from("v_fluxo").select("*").eq("org_id", org!).order("data", { ascending: false }).then(r => setL((r.data ?? []) as Fluxo[]));
  useEffect(() => { if (!org) return; load(); db().from("projects").select("id,title,name").eq("org_id", org).order("created_at", { ascending: false }).then(r => setPrj(r.data ?? [])); }, [org]);
  const lista = useMemo(() => (l ?? []).filter(x => tab === "todos" ? true : tab === "atrasados" ? !x.pago_em && atrasado(x) : tab === "a_receber" ? x.kind === "entrada" && !x.pago_em : x.kind === "saida" && !x.pago_em), [l, tab]);
  const tot = (kind: "entrada" | "saida", pago: boolean) => soma(l ?? [], x => x.kind === kind && !!x.pago_em === pago ? num(x.valor) : 0);
  const saldo = tot("entrada", true) - tot("saida", true);
  const venc = useMemo(() => (l ?? []).filter(x => !x.pago_em && atrasado(x)).reduce((s, x) => s + num(x.valor), 0), [l]);
  async function save() {
    const r = await db().from("fin_entries").insert({ org_id: org, descricao: f.descricao, kind: f.kind, valor: num(f.valor), vencimento: f.vencimento || null, project_id: f.project_id || null, pago_em: null, forma: f.forma || null });
    if (r.error) return toast(r.error.message, "err");
    setF({ descricao: "", kind: "entrada", valor: "", vencimento: hoje(), project_id: "", forma: "" }); setOpen(false); load(); toast("Lançamento salvo");
  }
  const pago = async (x: Fluxo) => { if (x.origem !== "lancamento") return toast("Lançamentos de projetos são marcados como pagos na página do projeto.", "err");
    const r = await db().from("fin_entries").update({ pago_em: new Date().toISOString() }).eq("id", x.id); if (r.error) toast(r.error.message, "err"); else { load(); toast("Baixado como pago"); } };
  const exclui = async (x: Fluxo) => { if (x.origem !== "lancamento") return toast("Lançamentos de projetos só podem ser alterados na página do projeto.", "err");
    const r = await db().from("fin_entries").delete().eq("id", x.id); if (r.error) toast(r.error.message, "err"); else { load(); toast("Lançamento excluído"); } };
  return <div>
    <div className="ph"><div><h1>Financeiro</h1><p>Receitas e despesas da empresa.</p></div>
      <button onClick={() => setOpen(true)}>+ Novo lançamento</button></div>
    {!l ? <Skeleton lines={4} /> : <div className="stats">
      <div className="stat"><div className="l">Saldo em caixa</div><div className="v">R$ {saldo.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></div>
      <div className="stat"><div className="l">A receber</div><div className="v">R$ {tot("entrada", false).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></div>
      <div className="stat"><div className="l">A pagar</div><div className="v">R$ {tot("saida", false).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></div>
      <div className="stat"><div className="l">Vencido</div><div className="v">R$ {venc.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></div>
    </div>}
    <label className="filtro">Mostrar
      <select value={tab} onChange={e => setTab(e.target.value as typeof tab)} aria-label="Filtrar lançamentos">
        {([["todos", "Todos"], ["atrasados", "Atrasados"], ["a_receber", "A receber"], ["a_pagar", "A pagar"]] as const).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
    {!l && <Skeleton lines={4} />}
    {l && !lista.length && <p className="m">Nada por aqui.</p>}
    <div className="cards">{lista.map(x => <div key={x.origem + x.id} className="card">
      <b>{x.descricao}</b>
      <span className="m">{x.kind === "entrada" ? "Entrada" : "Saída"} · {dataBR(dataCaixa(x))}{x.forma ? ` · ${x.forma}` : ""} · {x.origem === "lancamento" ? "Avulso" : x.origem === "recebimento" ? "Parcela de contrato" : "Compra"}</span>
      <span style={{ color: x.kind === "entrada" ? "#33604a" : "#a83a2e", fontWeight: 600 }}>{x.kind === "entrada" ? "+" : "−"} R$ {num(x.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
      <span>{x.pago_em ? <span className="tag g">pago {dataBR(x.pago_em.slice(0, 10))}</span> : atrasado(x) ? <span className="tag r">{diasEntre(dataCaixa(x), hoje())} dias</span> : <span className="tag y">a vencer</span>}</span>
      {!x.pago_em && x.origem === "lancamento" && <button className="s" onClick={() => pago(x)}>Marcar pago</button>}
      {x.origem === "lancamento" && <button className="s" onClick={() => exclui(x)}>Excluir</button>}
    </div>)}</div>
    <Drawer open={open} onClose={() => setOpen(false)} title="Novo lançamento" subtitle="Lançamento avulso — os dos projetos nascem sozinhos, do contrato."
      footer={<><button className="s" onClick={() => setOpen(false)}>Cancelar</button><button onClick={save} disabled={!f.descricao.trim() || !num(f.valor)}>Salvar</button></>}>
      <label>Descrição<input value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} placeholder="Ex.: Aluguel do galpão" /></label>
      <label>Tipo<select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as "entrada" | "saida" })}><option value="entrada">Entrada</option><option value="saida">Saída</option></select></label>
      <label>Valor (R$)<input value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} inputMode="decimal" /></label>
      <label>Vencimento<input type="date" value={f.vencimento} onChange={e => setF({ ...f, vencimento: e.target.value })} /></label>
      <label>Forma de pagamento<select value={f.forma} onChange={e => setF({ ...f, forma: e.target.value })}><option value="">—</option>{FORMAS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
      <label>Projeto (opcional)<select value={f.project_id} onChange={e => setF({ ...f, project_id: e.target.value })}><option value="">—</option>{prj.map(p => <option key={p.id} value={p.id}>{p.name ?? p.title}</option>)}</select></label>
    </Drawer>
  </div>;
}
