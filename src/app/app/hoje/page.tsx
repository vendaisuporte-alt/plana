"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { STAGES } from "@/lib/pricing";
import { brl2, round2 } from "@/lib/gestao";
import { valorProjeto, quoteDeReferencia } from "@/lib/valor-projeto";
import { useOrg } from "@/lib/useOrg";
import { Skeleton } from "@/components/ui";
import { Fluxo } from "@/lib/gestao";
import { estadoPrazo, hojeLocal, relevanteNoHoje, fmtDataBR, type EstadoPrazo } from "@/lib/prazos";
import { montarAtencao, rotuloProjeto, resumoHoje } from "@/lib/lembretes";
import { montarAgenda } from "@/lib/agenda";
import { somarDias } from "@/lib/prazos-fornecedor";
import {
  ocorrenciasNoPeriodo, ocorrenciaParaFluxo, LIMITE_ATRASO_CUSTO_FIXO_DIAS,
  type CustoFixo, type PagamentoCustoFixo,
} from "@/lib/custos-fixos";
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
  const [cs, setCs] = useState<any[]>([]); const [ct, setCt] = useState<any[] | null>(null); const [err, setErr] = useState("");
  const [qs, setQs] = useState<any[]>([]); const [fw, setFw] = useState<any[]>([]); const [rc, setRc] = useState<any[]>([]);
  // Custos fixos (migration 0020): sem a tabela, o lembrete some.
  const [fixos, setFixos] = useState<CustoFixo[]>([]); const [pagosFixos, setPagosFixos] = useState<PagamentoCustoFixo[]>([]);
  // Todas as propostas + aditivos aprovados: o resumo do Funil soma o
  // valor CALCULADO de cada projeto (proposta + aditivos), nunca o
  // projects.value cru, que já guardou valor estimado digitado à mão.
  const [qsAll, setQsAll] = useState<any[]>([]); const [adsAll, setAdsAll] = useState<any[]>([]); const [carregado, setCarregado] = useState(false);
  useEffect(() => { if (!org) return; (async () => {
    // Sem a migration 0016 a coluna delivery_date não existe e a consulta
    // com ela falha — cai para a consulta antiga (só a desejada) e a tela
    // continua funcionando, com o selo usando a data do cliente.
    let a: any = await db().from("projects").select("id,title,name,stage,value,due_date,delivery_date,contact_id,contacts(name)").eq("org_id", org).order("created_at", { ascending: false });
    if (a.error && a.error.message.includes("delivery_date")) {
      a = await db().from("projects").select("id,title,name,stage,value,due_date,contact_id,contacts(name)").eq("org_id", org).order("created_at", { ascending: false });
    }
    const [b, c, d] = await Promise.all([
      db().from("v_fluxo").select("*").eq("org_id", org),
      db().from("purchase_orders").select("id,item,prazo,status,suppliers(name),projects(title,name)").eq("org_id", org).neq("status", "recebido"),
      // Contratos por projeto, para o lembrete "contrato sem assinar".
      // Se a consulta falhar, ct fica null e o lembrete some (um falso
      // "sem contrato" seria pior que o silêncio) — ver lembretes.ts.
      db().from("contracts").select("project_id,status").eq("org_id", org),
    ]);
    const bad = [a, b, c, d].find(x => x.error); setErr(bad?.error?.message ?? "");
    setPs(a.data ?? []); setFl((b.data ?? []) as Fluxo[]); setCs(c.data ?? []); setCt(d.error ? null : (d.data ?? []));
    // Follow-up de propostas paradas (src/lib/followup.ts): propostas
    // enviadas + contatos de follow-up registrados. Best-effort: se a
    // consulta falhar, o lembrete some — nunca se inventa pendência.
    const [e, f, f2, g, h] = await Promise.all([
      db().from("quotes").select("id,project_id,status,total,version,created_at,projects(title,name)").eq("org_id", org).eq("status", "enviada"),
      db().from("interactions").select("id,project_id,kind,body,created_at").eq("org_id", org).like("kind", "followup%"),
      // Registros comerciais rápidos, para o próximo passo vencido no Hoje.
      db().from("interactions").select("id,project_id,kind,body,created_at").eq("org_id", org).like("kind", "comercial%"),
      db().from("quotes").select("project_id,total,status,version").eq("org_id", org),
      db().from("change_orders").select("project_id,amount").eq("org_id", org).eq("status", "aprovado"),
    ]);
    setQs((e.data ?? []).map((row: any) => ({ ...row, project: row.projects ?? null })));
    setFw(f.error ? [] : (f.data ?? []));
    setRc(f2.error ? [] : (f2.data ?? []));
    setQsAll(g.error ? [] : (g.data ?? []));
    setAdsAll(h.error ? [] : (h.data ?? []));
    // Custos fixos vencidos (src/lib/custos-fixos.ts): sem a migration
    // 0020 a tabela não existe e o lembrete some — nunca se inventa
    // pendência. Best-effort como o follow-up acima.
    const [i, j] = await Promise.all([
      db().from("custos_fixos").select("*").eq("org_id", org).eq("ativo", true),
      db().from("fin_entries").select("id,descricao,vencimento,pago_em,custo_fixo_id,forma").eq("org_id", org).eq("kind", "saida").not("pago_em", "is", null),
    ]);
    setFixos(i.error ? [] : ((i.data ?? []) as CustoFixo[]));
    if (!j.error) setPagosFixos((j.data ?? []) as PagamentoCustoFixo[]);
    else {
      const j2 = await db().from("fin_entries").select("id,descricao,vencimento,pago_em,forma").eq("org_id", org).eq("kind", "saida").not("pago_em", "is", null);
      if (!j2.error) setPagosFixos((j2.data ?? []) as PagamentoCustoFixo[]);
    }
    // Só libera a tela com TODAS as consultas prontas: antes o contador
    // do subtítulo mudava sozinho (8 -> 6) conforme cada consulta chegava.
    setCarregado(true);
  })(); }, [org]);

  // "Hoje" em data LOCAL (hojeLocal), nunca UTC: o hoje() de gestao usa
  // toISOString() e, no fuso -03, viraria o dia seguinte depois das 21h.
  const hojeD = hojeLocal();
  // Custos fixos vencidos (e os que vencem hoje): entram no fluxo do
  // Hoje como contas a pagar — o lembrete "contas a pagar vencidas"
  // passa a contá-los, com a mesma regra das outras contas, e a Agenda
  // mostra os que vencem hoje. Só as ocorrências não pagas entram: a
  // paga já está no v_fluxo como o lançamento pago.
  const custosHoje = useMemo(() => {
    if (!fixos.length) return [];
    const inicio = somarDias(hojeD, -LIMITE_ATRASO_CUSTO_FIXO_DIAS);
    return ocorrenciasNoPeriodo(fixos, inicio, hojeD, pagosFixos).filter(o => !o.pago).map(ocorrenciaParaFluxo);
  }, [fixos, pagosFixos, hojeD]);
  const fluxoHoje = useMemo(() => [...fl, ...custosHoje], [fl, custosHoje]);
  // "Atenção agora" é o resumo de TODOS os lembretes (src/lib/lembretes.ts):
  // prazos em atraso/alerta, contas e recebimentos vencidos, entregas de
  // fornecedor atrasadas e contratos sem assinar. Antes os prazos não
  // entravam aqui — o cabeçalho dizia "Nada urgente por aqui." mesmo com
  // um projeto em atraso na seção "Prazos" logo abaixo (bug do teste do
  // PR #36). Os prazos entram como resumo; o detalhe por projeto continua
  // na seção "Prazos", sem card duplicado.
  const atencao = useMemo(() => montarAtencao({
    projetos: ps ?? [], contratos: ct, compras: cs, fluxo: fluxoHoje, hoje: hojeD,
    propostas: qs, contatosFollowup: fw, registrosComerciais: rc,
  }), [ps, ct, cs, fluxoHoje, qs, fw, rc, hojeD]);

  const proximos = useMemo(() => (ps ?? []).filter(p => (p.stage ?? "lead") !== "posvenda").slice(0, 5), [ps]);
  // Prazos: só o relevante entra no Hoje — em atraso primeiro, depois em
  // alerta. No prazo, entregue e sem data não aparecem aqui.
  const prazos = useMemo(() => {
    return (ps ?? []).map(p => ({ p, e: estadoPrazo({ planejada: p.delivery_date ?? null, desejada: p.due_date ?? null, stage: p.stage }, hojeD) }))
      .filter((x): x is { p: any; e: Extract<EstadoPrazo, { estado: "atraso" | "alerta" }> } => relevanteNoHoje(x.e))
      .sort((a, b) => {
        if (a.e.estado !== b.e.estado) return a.e.estado === "atraso" ? -1 : 1;
        // Atraso: o mais atrasado primeiro; alerta: o mais perto primeiro.
        return a.e.estado === "atraso" ? b.e.dias - a.e.dias : a.e.dias - b.e.dias;
      });
  }, [ps, hojeD]);
  // Agenda de hoje (src/lib/agenda.ts): prazos de projeto que vencem
  // hoje + financeiro de hoje, deduplicado e identificado. Antes, as 3
  // cópias idênticas do cronograma no banco viravam 3 linhas iguais sem
  // dizer de qual projeto, com link para o Financeiro genérico — e a
  // ordem variava entre carregamentos (achado do teste de 6 dez 2026).
  const agenda = useMemo(() => montarAgenda({ projetos: ps ?? [], fluxo: fluxoHoje, hoje: hojeD }), [ps, fluxoHoje, hojeD]);

  if (!ready || !ps || !carregado) return <div className="w"><Skeleton lines={5} /></div>;
  const dataHoje = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return <div className="w">
    <div className="ph"><div><h1>Hoje</h1><p>{dataHoje.charAt(0).toUpperCase() + dataHoje.slice(1)} · {resumoHoje({ n: atencao.length, erro: !!err })}</p></div>
      <Link href="/app/projetos/novo" className="btn">+ Novo projeto</Link></div>
    {err && <p className="err">Não foi possível carregar tudo agora. Recarregue a página.</p>}

    <div className="card"><h3>Atenção agora</h3>
      {err ? <p className="m">Não foi possível verificar as pendências — recarregue a página.</p>
        : !atencao.length ? <p className="m">Nada pendente. Tudo em dia.</p>
        : atencao.map((a) => <p key={a.id} style={{ margin: "4px 0" }}><span className={`tag ${a.cor}`}>{a.cor === "r" ? "urgente" : "atenção"}</span> <Link className="lnk" href={a.href}>{a.titulo}</Link>{a.detalhe ? <span className="m"> · {a.detalhe}</span> : null}</p>)}
    </div>

    <div className="card" id="prazos"><h3>Prazos</h3>
      {!prazos.length && <p className="m">Nenhum prazo em alerta ou atraso.</p>}
      {prazos.map(({ p, e }) => <p key={p.id} style={{ margin: "8px 0" }}><SeloPrazo estado={e} />{" "}
        <Link className="lnk" href={`/app/projetos/${p.id}`}>{rotuloProjeto(p)}</Link>{" "}
        <span className="m">· {p.contacts?.name ? `${p.contacts.name} · ` : ""}entrega {e.origem === "planejada" ? "planejada" : "desejada (cliente)"} em {fmtDataBR(e.data)}</span></p>)}
    </div>

    <div className="card"><h3>Próximos passos</h3>
      {!proximos.length && <p className="m">Nenhum projeto em andamento.</p>}
      {proximos.map(p => <p key={p.id} style={{ margin: "8px 0" }}><b>{rotuloProjeto(p)}</b>{p.contacts?.name ? <span className="m"> · {p.contacts.name}</span> : null}<br />
        <span className="m">{NEXT[p.stage ?? "lead"]?.t} · {STAGES.find(s => s[0] === p.stage)?.[1] ?? p.stage}</span>{" "}
        <Link className="lnk" href={`/app/projetos/${p.id}`}>Abrir →</Link></p>)}
    </div>

    <div className="card"><h3>Agenda de hoje</h3>
      {!agenda.length && <p className="m">Nada agendado para hoje.</p>}
      {agenda.map((a) => <p key={a.id} style={{ margin: "4px 0" }}><Link className="lnk" href={a.href}>{a.titulo}</Link>{a.detalhe ? <span className="m"> · {a.detalhe}</span> : null}</p>)}
    </div>

    <div className="card"><h3>Funil</h3>
      <div className="g">{STAGES.map(([k, l]) => {
        const l2 = ps.filter(p => (p.stage ?? "lead") === k);
        // Soma dos valores calculados da etapa (round2 por projeto
        // antes de somar); projeto sem orçamento soma zero — nunca
        // valor digitado ou inventado.
        const somaEtapa = l2.reduce((s, p) => s + round2(valorProjeto({
          quote: quoteDeReferencia(qsAll.filter(q => q.project_id === p.id)),
          aditivosAprovados: adsAll.filter(a => a.project_id === p.id).reduce((t, a) => t + Number(a.amount ?? 0), 0),
        }).valor ?? 0), 0);
        return <div key={k} className="kpi"><span>{l}</span><b>{l2.length}</b><span>{brl2(somaEtapa)}</span></div>;
      })}</div>
      <p style={{ marginTop: 12 }}><Link className="lnk" href="/app">Abrir o funil →</Link></p>
    </div>
  </div>;
}
