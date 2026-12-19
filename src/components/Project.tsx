"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { Visita, Aditivos } from "./Extras";
import { Contrato, Compras, Producao } from "./Gestao";
import { OrcadoReal } from "./OrcadoReal";
import { Room, Table, Params, DEFAULT_TABLE, DEFAULT_PARAMS, calc, brl, STAGES } from "@/lib/pricing";
import { round2, brl2 } from "@/lib/gestao";
import { valorProjeto } from "@/lib/valor-projeto";
import { statusProposta } from "@/lib/proposta";
import { calcularOpcao, resumoEscolha, descontoValido, DESCONTO_SEM_MONTAGEM_PADRAO, type OpcaoOrcamento } from "@/lib/opcoes";
import { useToast, DecimalInput } from "./ui";
import ImportWizard from "./ImportWizard";
import ExportarCorteCloud from "./ExportarCorteCloud";
import ArquivosProjeto from "./ArquivosProjeto";
import PrazosProjeto from "./PrazosProjeto";
import { abaInicialProjeto, lerAbaSalva, salvarAba, abaDaUrl, ABAS_PROJETO } from "@/lib/abas";
import FollowupProposta from "./FollowupProposta";
import RegistroComercial from "./RegistroComercial";
import ConferenciaExecucao from "./ConferenciaExecucao";

// Fase UX: a página do projeto deixa de ser uma rolagem única e passa a ser
// stepper + cartão de próximo passo + abas guiadas pela etapa. Nenhuma
// regra de negócio mudou: orçamento, visita, contrato, compras, produção
// e rentabilidade usam os mesmos componentes e as mesmas tabelas.
const TABS: [string, string][] = [
  ["visao", "Visão geral"], ["orcamento", "Orçamento"], ["visita", "Visita técnica"],
  ["contrato", "Contrato e pagamentos"], ["producao", "Produção"], ["financeiro", "Financeiro"],
  ["importar", "Importar projeto"], ["arquivos", "Arquivos"],
];
const NEXT: Record<string, { t: string; d: string; tab: string; cta: string }> = {
  lead: { t: "Agendar a visita técnica", d: "Combine dia e hora com o cliente e confirme o endereço.", tab: "visita", cta: "Ir para a visita" },
  visita: { t: "Fazer a visita e validar a medição", d: "Checklist, medidas e ao menos uma foto.", tab: "visita", cta: "Validar a medição" },
  orcamento: { t: "Enviar a proposta para aprovação", d: "A proposta fica pronta para o cliente aprovar pelo link.", tab: "orcamento", cta: "Ir para o orçamento" },
  aprovado: { t: "Gerar o contrato", d: "Contrato por link e cronograma de pagamentos.", tab: "contrato", cta: "Ir para o contrato" },
  producao: { t: "Acompanhar a produção", d: "Corte, fita, furação, pré-montagem, acabamento e expedição.", tab: "producao", cta: "Ir para a produção" },
  instalacao: { t: "Confirmar a instalação", d: "Recebimento das peças, pendências de obra e checklist de montagem por ambiente.", tab: "producao", cta: "Ir para a instalação" },
  posvenda: { t: "Agendar a revisão de pós-venda", d: "Garantia, satisfação e pedido de indicação.", tab: "financeiro", cta: "Ver o financeiro" },
};

// Tabela de ambientes de uma opção do orçamento (A ou B): os mesmos
// campos do orçamento por metro linear, com o preço da linha calculado.
function TabelaAmbientes({ rooms, setRooms, t, pr }: { rooms: Room[]; setRooms: (r: Room[]) => void; t: Table; pr: Params }) {
  const c = calc(rooms, t, pr);
  const upd = (i: number, k: keyof Room, v: any) => setRooms(rooms.map((r, j) => j === i ? { ...r, [k]: v } : r));
  return <div>
    <div className="sc"><table><tbody>
      <tr><th>Ambiente</th><th>Metros lineares</th><th>Acabamento</th><th>Ferragem premium</th><th>LED</th><th>Gavetas</th><th>Preço</th></tr>
      {rooms.map((r, i) => <tr key={i}>
        <td><input value={r.n} onChange={e => upd(i, "n", e.target.value)} /></td>
        <td><DecimalInput value={r.ml} onChange={v => upd(i, "ml", v ?? 0)} ariaLabel="Metros lineares" /></td>
        <td><select value={r.ac} onChange={e => upd(i, "ac", e.target.value)}>{Object.keys(t.ac).map(k => <option key={k}>{k}</option>)}</select></td>
        <td><input type="checkbox" checked={r.fp} onChange={e => upd(i, "fp", e.target.checked)} /></td>
        <td><input type="checkbox" checked={r.led} onChange={e => upd(i, "led", e.target.checked)} /></td>
        <td><DecimalInput value={r.gav} onChange={v => upd(i, "gav", v ?? 0)} ariaLabel="Gavetas" /></td>
        <td>{c ? brl(c.rows[i].price) : "-"}</td></tr>)}</tbody></table></div>
    <p><button className="s" onClick={() => setRooms([...rooms, { n: "Novo ambiente", ml: 2, ac: Object.keys(t.ac)[0], fp: false, led: false, gav: 0 }])}>Adicionar ambiente</button></p>
  </div>;
}

export default function Project({ org, p, onSaved, abaInicial }: { org: string; p: any; onSaved: () => void; abaInicial?: string | null }) {
  const toast = useToast();
  // A aba ativa fica guardada (localStorage, por projeto): ao recarregar,
  // a página volta na mesma aba (antes, voltava para a aba da etapa — quem
  // estava no meio de uma importação tinha de clicar de novo). O
  // inicializador pode ter rodado na pré-renderização do servidor, sem
  // acesso ao storage — por isso o efeito de montagem relê a aba guardada
  // no cliente e aplica; ele é declarado antes do efeito que grava.
  // A aba pedida na URL (?aba=contrato) tem precedência sobre a guardada:
  // um link pode pedir uma aba — ex.: o lembrete "Contrato sem assinar"
  // do Hoje abre a aba Contrato (achado do teste de 6 dez 2026: o link
  // abria a Visão geral). Depois de aplicada, ela é guardada como as
  // outras (o efeito que grava roda em seguida), então o reload
  // continua nela.
  const [tab, setTab] = useState(() => abaDaUrl(abaInicial) ?? abaInicialProjeto(p.stage ?? "lead", lerAbaSalva(p.id)));
  useEffect(() => {
    const daUrl = abaDaUrl(abaInicial);
    if (daUrl) { setTab(daUrl); return; }
    const salva = lerAbaSalva(p.id);
    if (salva && ABAS_PROJETO.includes(salva)) setTab(salva);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id, abaInicial]);
  useEffect(() => { salvarAba(p.id, tab); }, [tab, p.id]);
  const [tl, setTl] = useState<any[]>([]); const [note, setNote] = useState("");
  const [rooms, setRooms] = useState<Room[]>([{ n: "Cozinha", ml: 6, ac: Object.keys(DEFAULT_TABLE.ac)[0], fp: false, led: false, gav: 4 }]);
  const [t, setT] = useState<Table>(DEFAULT_TABLE); const [tid, setTid] = useState<string>(); const [pr, setPr] = useState<Params>(DEFAULT_PARAMS);
  const [link, setLink] = useState("");
  const [quote, setQuote] = useState<any>(null);
  // Soma dos aditivos aprovados: entra no valor calculado do projeto
  // (ver valorProjeto). Carregada junto com a proposta.
  const [aditivos, setAditivos] = useState(0);
  // Opção A/B e com/sem montagem: a opção A é o orçamento atual; a B é
  // opcional (null = não oferecida). O desconto sem montagem vem da
  // empresa (padrão 20%) e pode ser ajustado por proposta.
  const [nomeA, setNomeA] = useState("Opção A"); const [montA, setMontA] = useState(true);
  const [roomsB, setRoomsB] = useState<Room[] | null>(null); const [nomeB, setNomeB] = useState("Opção B"); const [montB, setMontB] = useState(true);
  const [desc, setDesc] = useState(DESCONTO_SEM_MONTAGEM_PADRAO);
  // Última proposta do projeto, com o status de abertura/aceite. Sem a
  // migration 0014 as colunas viewed_at/view_count não existem: a consulta
  // com elas falha e cai para a consulta antiga (viewsTracked: false) — a
  // tela continua funcionando e só não mostra a abertura.
  const loadQuote = async () => {
    // id e project_id são obrigatórios no select: o painel de follow-up
    // (FollowupProposta) atribui os contatos registrados à proposta pelo
    // project_id — sem ele, todo contato sumia do filtro e o painel
    // dizia "nenhum contato registrado" com contatos registrados, e a
    // resposta do cliente não encerrava o follow-up (bug do teste de
    // 6 dez 2026, PR #42). O id faz o painel recarregar quando a
    // proposta muda (useEffect de FollowupProposta depende dele).
    const cols = "id,project_id,data,share_token,status,viewed_at,view_count,total,version,created_at";
    let tracked = true;
    let q: any = await db().from("quotes").select(cols).eq("project_id", p.id).order("version", { ascending: false }).limit(1);
    if (q.error) { tracked = false; q = await db().from("quotes").select("id,project_id,data,share_token,status,total,version,created_at").eq("project_id", p.id).order("version", { ascending: false }).limit(1); }
    const row = q.data?.[0] ?? null;
    setQuote(row ? { ...row, viewsTracked: tracked } : null);
    if (row) {
      const d = row.data;
      // A última proposta carrega as opções: restaura A e B (nome, ambientes,
      // montagem) e o desconto, para gerar uma nova versão a partir delas.
      // Proposta antiga (sem opcoes) restaura só os ambientes e parâmetros.
      const op = (d.opcoes ?? []) as any[];
      setRooms(op[0]?.rooms ?? d.rooms); setPr(d.params);
      setNomeA(op[0]?.nome ?? "Opção A"); setMontA(op[0]?.comMontagem ?? true);
      setRoomsB(op[1] ? op[1].rooms : null); setNomeB(op[1]?.nome ?? "Opção B"); setMontB(op[1]?.comMontagem ?? true);
      setDesc(descontoValido(d.descontoSemMontagem));
      setLink(`${location.origin}/p/${row.share_token}`);
    }
  };
  const loadTl = async () => setTl((await db().from("timeline_events").select("*").eq("project_id", p.id).order("created_at", { ascending: false })).data ?? []);
  const ev = (kind: string, title: string) => db().from("timeline_events").insert({ org_id: org, project_id: p.id, kind, title });
  useEffect(() => { loadTl(); (async () => {
    const a = await db().from("price_tables").select("id,data").eq("org_id", org).eq("active", true).limit(1); if (a.data?.[0]) { setT(a.data[0].data); setTid(a.data[0].id); }
    // Desconto padrão sem montagem, configurado na empresa. Sem a migration
    // 0015 a coluna não existe e a consulta falha — fica o padrão 20%.
    const d = await db().from("orgs").select("desconto_sem_montagem").eq("id", org).single();
    if (!d.error && d.data?.desconto_sem_montagem != null) setDesc(descontoValido(Number(d.data.desconto_sem_montagem)));
    loadQuote();
    db().from("change_orders").select("amount").eq("project_id", p.id).eq("status", "aprovado").then(r => setAditivos((r.data ?? []).reduce((s, x) => s + Number(x.amount ?? 0), 0)));
  })(); }, [p.id]);

  // Preços das opções (A sempre; B quando oferecida), com e sem montagem.
  const calcA = calcularOpcao({ id: "A", nome: nomeA.trim() || "Opção A", rooms, params: pr, comMontagem: montA, descontoSemMontagem: desc }, t);
  const calcB = roomsB ? calcularOpcao({ id: "B", nome: nomeB.trim() || "Opção B", rooms: roomsB, params: pr, comMontagem: montB, descontoSemMontagem: desc }, t) : null;
  async function saveQuote() {
    if (!calcA || (roomsB && !calcB)) return toast("Os percentuais somam mais de 95%.", "err");
    const opcoes = [calcA, ...(calcB ? [calcB] : [])];
    const v = (await db().from("quotes").select("version").eq("project_id", p.id).order("version", { ascending: false }).limit(1)).data?.[0]?.version ?? 0;
    // Campos legados (rooms/params/rows) espelham a opção A, para o código
    // antigo (página pública sem opções, orçado × real) continuar igual.
    // O total da proposta é o preço vigente da opção A.
    const r = await db().from("quotes").insert({ org_id: org, project_id: p.id, version: v + 1, status: "enviada", total: round2(calcA.preco), margin_pct: pr.mg, data: { rooms, params: pr, rows: calcA.rows, opcoes, descontoSemMontagem: desc } }).select("share_token").single();
    if (r.error) return toast(r.error.message, "err");
    setLink(`${location.origin}/p/${r.data.share_token}`); await db().from("projects").update({ value: round2(calcA.preco) }).eq("id", p.id);
    loadQuote(); await ev("orcamento", `Proposta v${v + 1} gerada: ${brl(calcA.preco)}${calcB ? ` (${calcA.nome} / ${calcB.nome})` : ""}`); loadTl(); onSaved(); toast(`Proposta v${v + 1} gerada: ${brl(calcA.preco)}`);
  }
  async function saveTable() { const r = tid ? await db().from("price_tables").update({ data: t }).eq("id", tid) : await db().from("price_tables").insert({ org_id: org, name: "Padrão", data: t }); toast(r.error ? r.error.message : "Tabela salva", r.error ? "err" : "ok"); }
  // Os campos numéricos usam DecimalInput (texto enquanto se digita,
  // confirmação ao sair do campo): o parse direto com estado numérico
  // engolia a vírgula/o ponto — "2,5" virava "25" e o preço ia a 10×.
  const stageIdx = STAGES.findIndex(s => s[0] === (p.stage ?? "lead"));
  const nx = NEXT[p.stage ?? "lead"] ?? NEXT.lead;
  const stageLabel = STAGES.find(s => s[0] === (p.stage ?? "lead"))?.[1] ?? p.stage;
  // Valor do projeto, calculado: proposta aceita (ou último orçamento)
  // + aditivos aprovados. Sem proposta, "Sem orçamento" — nunca R$ 0
  // nem o valor estimado que era digitado na criação do projeto.
  const valor = valorProjeto({ quote, aditivosAprovados: aditivos });

  return <div>
    <div className="stepper" aria-label="Etapas do projeto">{STAGES.map(([k, l], i) => <div key={k} className={`st ${i < stageIdx ? "done" : i === stageIdx ? "now" : ""}`}>{i < stageIdx ? "✓ " : ""}{l}</div>)}</div>
    <div className="nextstep"><div><span className="m">Próximo passo · {stageLabel}</span><b>{nx.t}</b><span className="m">{nx.d}</span></div>
      <button onClick={() => setTab(nx.tab)}>{nx.cta}</button></div>
    <div className="tabs" role="tablist" aria-label="Seções do projeto">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>

    {tab === "visao" && <div className="card">
      <div className="stats">
        <div className="stat"><div className="l">Valor do projeto{valor.origem !== "sem-orcamento" ? ` · ${valor.rotulo.toLowerCase()}` : ""}</div><div className="v" style={valor.valor == null ? { fontSize: 20 } : undefined}>{valor.valor != null ? brl2(valor.valor) : "Sem orçamento"}</div></div>
        <div className="stat"><div className="l">Etapa</div><div className="v" style={{ fontSize: 20 }}>{stageLabel}</div></div>
        <div className="stat"><div className="l">Prazo</div><div className="v" style={{ fontSize: 20 }}>{pr.dias} dias úteis</div></div>
      </div>
      {aditivos > 0 && <p className="m">Inclui {brl2(aditivos)} de aditivos aprovados.</p>}
      <PrazosProjeto org={org} p={p} onSaved={onSaved} />
      <Aditivos org={org} p={p} ev={ev} onSaved={onSaved} />
      <h3 style={{ marginTop: 16 }}>Linha do tempo</h3>
      <div className="g" style={{ gridTemplateColumns: "1fr auto" }}><input placeholder="Anotação (combinado com o cliente, medição…)" value={note} onChange={e => setNote(e.target.value)} />
        <button onClick={async () => { if (note) { await ev("nota", note); setNote(""); loadTl(); toast("Anotação registrada"); } }}>Registrar</button></div>
      {tl.map(e => <p key={e.id} className="m"><b>{new Date(e.created_at).toLocaleString("pt-BR")}</b> {e.title}</p>)}
    </div>}

    {tab === "orcamento" && <div className="card">
      <p><a href={`/app/projetista?project=${p.id}`}>Projetista — leitura do projeto, custos e importação</a></p>
      <h3>Orçamento por metro linear</h3>
      <div className="g" style={{ gridTemplateColumns: "1fr auto auto" }}>
        <label className="m">Nome da opção A<input value={nomeA} onChange={e => setNomeA(e.target.value)} placeholder="Opção A" /></label>
        <label className="m">Inclui montagem<input type="checkbox" checked={montA} onChange={e => setMontA(e.target.checked)} /></label>
        <label className="m">Desconto sem montagem (%)<DecimalInput value={desc} onChange={v => setDesc(descontoValido(v ?? DESCONTO_SEM_MONTAGEM_PADRAO))} ariaLabel="Desconto sem montagem em porcentagem" /></label>
      </div>
      <TabelaAmbientes rooms={rooms} setRooms={setRooms} t={t} pr={pr} />
      {calcA && <p><b>{calcA.nome}: {brl(calcA.precoComMontagem)} com montagem</b> <span className="m">· {brl(calcA.precoSemMontagem)} sem montagem (−{calcA.descontoSemMontagem}%) · custo {brl(calcA.custo)}, {calcA.rows.reduce((s, r) => s + r.ml, 0).toFixed(1)} m</span></p>}
      {roomsB ? <div>
        <h3 style={{ marginTop: 16 }}>Opção B</h3>
        <div className="g" style={{ gridTemplateColumns: "1fr auto auto" }}>
          <label className="m">Nome da opção B<input value={nomeB} onChange={e => setNomeB(e.target.value)} placeholder="Opção B" /></label>
          <label className="m">Inclui montagem<input type="checkbox" checked={montB} onChange={e => setMontB(e.target.checked)} /></label>
          <button className="s" onClick={() => setRoomsB(null)}>Remover opção B</button>
        </div>
        <TabelaAmbientes rooms={roomsB} setRooms={setRoomsB} t={t} pr={pr} />
        {calcB && <p><b>{calcB.nome}: {brl(calcB.precoComMontagem)} com montagem</b> <span className="m">· {brl(calcB.precoSemMontagem)} sem montagem (−{calcB.descontoSemMontagem}%) · custo {brl(calcB.custo)}</span></p>}
      </div> : <p><button className="s" onClick={() => setRoomsB(rooms.map(r => ({ ...r })))}>Adicionar opção B</button> <span className="m">O cliente escolhe entre as duas na proposta — por exemplo, acabamento A ou B.</span></p>}
      <p className="m">Sem montagem, o desconto é comercial sobre o preço final; o custo não muda, porque fábrica e montagem compartilham o mesmo valor por metro na tabela. O desconto padrão da empresa está em Configurações › Empresa.</p>
      <div className="g">{([["mg", "Margem %"], ["rt", "RT arquiteto %"], ["im", "Impostos %"], ["vd", "Vendedor %"], ["dias", "Prazo (dias úteis)"]] as const).map(([k, l]) =>
        <label key={k} className="m">{l}<DecimalInput value={pr[k]} onChange={v => setPr({ ...pr, [k]: v ?? 0 })} ariaLabel={l} /></label>)}</div>
      <button onClick={saveQuote}>Gerar proposta com link</button> {link && <span className="m"> <a href={link} target="_blank">{link}</a></span>}
      {quote && <p className="m" style={{ marginTop: 6 }}>Proposta v{quote.version} · {brl(Number(quote.total))} · {statusProposta(quote).texto} <button className="s" onClick={loadQuote}>Atualizar</button></p>}
      {quote?.data?.escolha && <p className="m">Escolha do cliente: <b>{resumoEscolha(quote.data.escolha, quote.data.opcoes)}</b>{quote.data.escolha.por ? ` — ${quote.data.escolha.por}` : ""}. A lista de compras segue essa opção.</p>}
      {/* Follow-up de propostas paradas + mensagens prontas: vive aqui,
        na aba Orçamento — sem módulo próprio. O lembrete no Hoje aponta
        para cá (?aba=orcamento). */}
      {quote && <FollowupProposta org={org} p={p} quote={quote} onRegistrado={() => { loadQuote(); loadTl(); }} />}
      {/* Registro rápido comercial + próximo passo sugerido: vive na
        mesma aba, sem funil rígido — funciona com ou sem proposta. */}
      <RegistroComercial org={org} p={p} quote={quote} onRegistrado={() => { loadQuote(); loadTl(); }} />
      <details style={{ marginTop: 10 }}><summary>Tabela de custos da empresa</summary><div className="g">
        {Object.entries(t.ac).map(([k, v]) => <label key={k} className="m">{k} (R$/m)<DecimalInput value={v} onChange={n => setT({ ...t, ac: { ...t.ac, [k]: n ?? 0 } })} ariaLabel={`${k} em reais por metro`} /></label>)}
        {(["fp", "led", "gav", "mo"] as const).map(k => <label key={k} className="m">{{ fp: "Ferragem premium R$/m", led: "LED R$/m", gav: "Gaveta R$/un", mo: "Fábrica e montagem R$/m" }[k]}<DecimalInput value={t[k]} onChange={n => setT({ ...t, [k]: n ?? 0 })} ariaLabel={{ fp: "Ferragem premium em reais por metro", led: "LED em reais por metro", gav: "Gaveta em reais por unidade", mo: "Fábrica e montagem em reais por metro" }[k]} /></label>)}
      </div><p><button className="s" onClick={saveTable}>Salvar tabela</button></p></details>
      <p className="m">Projeto feito no Promob ou no SketchUp? <button className="s" onClick={() => setTab("importar")}>Importar projeto →</button> O sistema lê as peças, concilia os materiais e calcula o custo com os preços reais.</p>
    </div>}

    {tab === "importar" && <div><div className="card"><ImportWizard org={org} projectId={p.id} /></div>
      {/* Ponte CorteCloud v1: exporta as peças lidas na importação. */}
      <ExportarCorteCloud org={org} projectId={p.id} /></div>}

    {tab === "arquivos" && <div className="card"><ArquivosProjeto org={org} projectId={p.id} onIrParaTab={setTab} /></div>}

    {tab === "visita" && <div className="card"><Visita org={org} p={p} ev={ev} /></div>}

    {tab === "contrato" && <div className="card"><Contrato org={org} p={p} ev={ev} /></div>}

    {tab === "producao" && <div>
      {stageIdx < 3 && <div className="locked"><b>Produção começa na etapa Aprovado.</b><p className="m" style={{ margin: "6px 0 0" }}>Antes disso, finalize a visita, o orçamento e o contrato. As compras e a produção abaixo já podem ser consultadas, mas só fazem sentido depois da aprovação.</p></div>}
      {/* Ponte CorteCloud v1: o corte na central começa por aqui. */}
      <ExportarCorteCloud org={org} projectId={p.id} />
      <div className="card"><Compras org={org} p={p} ev={ev} /></div>
      <div className="card"><Producao org={org} p={p} ev={ev} /></div>
      {/* Conferência de execução: recebimento, pendências e checklist
        de montagem por ambiente — mesma aba, sem módulo novo. */}
      <div className="card"><ConferenciaExecucao org={org} p={p} ev={ev} /></div>
    </div>}

    {tab === "financeiro" && <div className="card"><OrcadoReal org={org} p={p} /></div>}
  </div>;
}
