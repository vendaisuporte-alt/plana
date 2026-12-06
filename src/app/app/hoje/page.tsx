"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { STAGES, brl } from "@/lib/pricing";
import { useOrg } from "@/lib/useOrg";
import { Skeleton } from "@/components/ui";
import { Fluxo, hoje, num, soma, dataCaixa, atrasado } from "@/lib/gestao";
import { estadoPrazo, hojeLocal, relevanteNoHoje, fmtDataBR, type EstadoPrazo } from "@/lib/prazos";
import SeloPrazo from "@/components/SeloPrazo";

// Fase UX, passo 2: tela "Hoje" como casa do usuário — o que pede atenção,
// os próximos passos por projeto e a agenda do dia, tudo com dados reais.
const NEXT: Record<string, { t: string; d: string }> = {
  lead: { t: "Agendar a visita técnica", d: "Combine dia e hora com o cliente e confirme o endereço." },
  visita: { t: "Fazer a visita e validar a medição", d: "Checklist, medidas e ao menos uma foto." },
  orcamento: { t: "Enviar a proposta para aprovação", d: "A proposta fica pronta para o cliente aprovar pelo link." },
  aprovado: { t: "Gerar o contrato", d: "Contrato por link e cronograma de pagamentos." },
  producao: { t: "Acompanhar a produção", d: "Corte, fita, furação, pré-montagem, acabamento e expedição." },
  instalacao: { t: "Confirmar a instalação", d: "Checklist de entrega com fotos e aceite do cliente." },
  posvenda: { t: "Agendar a revisão de pós-venda", d: "Garantia, satisfação e pedido de indicação." },
};

export default function Hoje() {
  const { org, ready } = useOrg();
  const [ps, setPs] = useState<any[] | null>(null); const [fl, setFl] = useState<Fluxo[]>([]);
  const [cs, setCs] = useState<any[]>([]); const [err, setErr] = useState("");
  useEffect(() => { if (!org) return; (async () => {
    // Sem a migration 0016 a coluna delivery_date não existe e a consulta
    // com ela falha — cai para a consulta antiga (só a desejada) e a tela
    // continua funcionando, com o selo usando a data do cliente.
    let a: any = await db().from("projects").select("id,title,name,stage,value,due_date,delivery_date,contact_id,contacts(name)").eq("org_id", org).order("created_at", { ascending: false });
    if (a.error && a.error.message.includes("delivery_date")) {
      a = await db().from("projects").select("id,title,name,stage,value,due_date,contact_id,contacts(name)").eq("org_id", org).order("created_at", { ascending: false });
    }
    const [b, c] = await Promise.all([
      db().from("v_fluxo").select("*").eq("org_id", org),
      db().from("purchase_orders").select("id,item,prazo,status").eq("org_id", org).neq("status", "recebido"),
    ]);
    const bad = [a, b, c].find(x => x.error); setErr(bad?.error?.message ?? "");
    setPs(a.data ?? []); setFl((b.data ?? []) as Fluxo[]); setCs(c.data ?? []);
  })(); }, [org]);

  const hojeD = hoje();
  const atencao = useMemo(() => {
    const out: { t: string; h: string; cor: "r" | "y" }[] = [];
    const vencRec = fl.filter(f => f.kind === "entrada" && !f.pago_em && atrasado(f));
    const vencPag = fl.filter(f => f.kind === "saida" && !f.pago_em && atrasado(f));
    if (vencRec.length) out.push({ t: `${vencRec.length} recebimento(s) vencido(s): ${brl(soma(vencRec, f => num(f.valor)))}`, h: "/app/gestao/financeiro", cor: "r" });
    if (vencPag.length) out.push({ t: `${vencPag.length} conta(s) a pagar vencida(s): ${brl(soma(vencPag, f => num(f.valor)))}`, h: "/app/gestao/financeiro", cor: "r" });
    const atr = cs.filter(c => c.prazo && c.prazo < hojeD);
    if (atr.length) out.push({ t: `${atr.length} compra(s) com entrega atrasada`, h: "/app/gestao/compras", cor: "y" });
    return out;
  }, [fl, cs, hojeD]);

  const proximos = useMemo(() => (ps ?? []).filter(p => (p.stage ?? "lead") !== "posvenda").slice(0, 5), [ps]);
  // Prazos: só o relevante entra no Hoje — em atraso primeiro, depois em
  // alerta. No prazo, entregue e sem data não aparecem aqui.
  const prazos = useMemo(() => {
    const hojeD = hojeLocal();
    return (ps ?? []).map(p => ({ p, e: estadoPrazo({ planejada: p.delivery_date ?? null, desejada: p.due_date ?? null, stage: p.stage }, hojeD) }))
      .filter((x): x is { p: any; e: Extract<EstadoPrazo, { estado: "atraso" | "alerta" }> } => relevanteNoHoje(x.e))
      .sort((a, b) => {
        if (a.e.estado !== b.e.estado) return a.e.estado === "atraso" ? -1 : 1;
        // Atraso: o mais atrasado primeiro; alerta: o mais perto primeiro.
        return a.e.estado === "atraso" ? b.e.dias - a.e.dias : a.e.dias - b.e.dias;
      });
  }, [ps]);
  const agenda = useMemo(() => {
    const itens: { t: string; h: string }[] = [];
    (ps ?? []).filter(p => p.due_date === hojeD).forEach(p => itens.push({ t: `Prazo do projeto "${p.name ?? p.title}"`, h: `/app/projetos/${p.id}` }));
    fl.filter(f => !f.pago_em && dataCaixa(f) === hojeD).slice(0, 4).forEach(f => itens.push({ t: `${f.kind === "entrada" ? "Receber" : "Pagar"}: ${f.descricao} (${brl(num(f.valor))})`, h: "/app/gestao/financeiro" }));
    return itens;
  }, [ps, fl, hojeD]);

  if (!ready || !ps) return <div className="w"><Skeleton lines={5} /></div>;
  const dataHoje = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return <div className="w">
    <div className="ph"><div><h1>Hoje</h1><p style={{ textTransform: "capitalize" }}>{dataHoje} · {atencao.length ? `${atencao.length} ${atencao.length === 1 ? "item pede" : "itens pedem"} a sua atenção` : "Nada urgente por aqui."}</p></div>
      <Link href="/app/projetos/novo" className="btn">+ Novo projeto</Link></div>
    {err && <p className="err">Erro ao carregar: {err}</p>}

    <div className="card"><h3>Atenção agora</h3>
      {!atencao.length && <p className="m">Nada pendente. Tudo em dia.</p>}
      {atencao.map((a, i) => <p key={i} style={{ margin: "4px 0" }}><span className={`tag ${a.cor}`}>{a.cor === "r" ? "urgente" : "atenção"}</span> <Link className="lnk" href={a.h}>{a.t}</Link></p>)}
    </div>

    <div className="card"><h3>Prazos</h3>
      {!prazos.length && <p className="m">Nenhum prazo em alerta ou atraso.</p>}
      {prazos.map(({ p, e }) => <p key={p.id} style={{ margin: "8px 0" }}><SeloPrazo estado={e} />{" "}
        <Link className="lnk" href={`/app/projetos/${p.id}`}>{p.name ? `${p.name} — ${p.title}` : `${p.contacts?.name ?? "Sem cliente"} — ${p.title}`}</Link>{" "}
        <span className="m">· entrega {e.origem === "planejada" ? "planejada" : "desejada (cliente)"} em {fmtDataBR(e.data)}</span></p>)}
    </div>

    <div className="card"><h3>Próximos passos</h3>
      {!proximos.length && <p className="m">Nenhum projeto em andamento.</p>}
      {proximos.map(p => <p key={p.id} style={{ margin: "8px 0" }}><b>{p.name ? `${p.name} — ${p.title}` : `${p.contacts?.name ?? "Sem cliente"} — ${p.title}`}</b><br />
        <span className="m">{NEXT[p.stage ?? "lead"]?.t} · {STAGES.find(s => s[0] === p.stage)?.[1] ?? p.stage}</span>{" "}
        <Link className="lnk" href={`/app/projetos/${p.id}`}>Abrir →</Link></p>)}
    </div>

    <div className="card"><h3>Agenda de hoje</h3>
      {!agenda.length && <p className="m">Nada agendado para hoje.</p>}
      {agenda.map((a, i) => <p key={i} style={{ margin: "4px 0" }}><Link className="lnk" href={a.h}>{a.t}</Link></p>)}
    </div>

    <div className="card"><h3>Funil</h3>
      <div className="g">{STAGES.map(([k, l]) => { const l2 = ps.filter(p => (p.stage ?? "lead") === k); return <div key={k} className="kpi"><span>{l}</span><b>{l2.length}</b><span>{brl(soma(l2, p => num(p.value)))}</span></div>; })}</div>
      <p style={{ marginTop: 12 }}><Link className="lnk" href="/app">Abrir o funil →</Link></p>
    </div>
  </div>;
}
