"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { n2, dataBR } from "@/lib/gestao";
import { hojeLocal } from "@/lib/prazos";
import { useToast } from "./ui";
import {
  SITUACOES_RECEBIMENTO, ORIGENS_PENDENCIA, STATUS_PENDENCIA, ITENS_CHECKLIST,
  ehDivergencia, rotuloOrigem, pendenciaAberta, pendenciaVencida, ordenarPendencias,
  deveGerarAditivo, descricaoPendenciaRecebimento, tituloTimelineRecebimento,
  erroRecebimento, erroPendencia, ambientesDoProjeto, linhasChecklistFaltantes,
  ambientesDoChecklist, progressoAmbiente, pendenciasAbertasDoAmbiente, resumoExecucao,
  type SituacaoRecebimento, type OrigemPendencia,
} from "@/lib/execucao";

// Conferência de execução (aba Produção, sem módulo novo): recebimento
// de peças, pendências de obra e checklist de montagem por ambiente —
// pensado para o celular na obra. Regras puras em src/lib/execucao.ts;
// tabelas pendencias_obra e checklist_montagem (migration 0022).
// Recebimento completo é só linha do tempo; divergência vira pendência
// do fornecedor. Adicional do cliente com valor gera aditivo pendente
// (change_orders), aprovado no fluxo que já existe na Visão geral.

type Ev = (kind: string, title: string) => any;

export default function ConferenciaExecucao({ org, p, ev }: { org: string; p: any; ev: Ev }) {
  const toast = useToast();
  const [pendencias, setPendencias] = useState<any[]>([]);
  const [itens, setItens] = useState<any[]>([]);
  const [ambientes, setAmbientes] = useState<string[]>([]);
  const [urlsFoto, setUrlsFoto] = useState<Record<string, string>>({});
  const [carregando, setCarregando] = useState(true);
  const [semMigration, setSemMigration] = useState(false);
  const [salvando, setSalvando] = useState(false);

  // Recebimento
  const [recAmbiente, setRecAmbiente] = useState("");
  const [recSituacao, setRecSituacao] = useState<SituacaoRecebimento>("completo");
  const [recObs, setRecObs] = useState("");
  const [recFoto, setRecFoto] = useState<File | null>(null);

  // Nova pendência
  const [nova, setNova] = useState({ ambiente: "", descricao: "", origem: "interna" as OrigemPendencia, responsavel: "", prazo: "", custo: "" });
  const [novaFoto, setNovaFoto] = useState<File | null>(null);

  // Ambiente manual do checklist (sem peças/orçamento, ou ambiente a mais)
  const [ambienteManual, setAmbienteManual] = useState("");

  const load = async () => {
    const [pend, check, pecas, quote] = await Promise.all([
      db().from("pendencias_obra").select("*").eq("project_id", p.id).order("created_at"),
      db().from("checklist_montagem").select("*").eq("project_id", p.id).order("ambiente").order("ordem"),
      db().from("parts").select("module").eq("project_id", p.id),
      db().from("quotes").select("data").eq("project_id", p.id).order("version", { ascending: false }).limit(1),
    ]);
    if (pend.error || check.error) { setSemMigration(true); setCarregando(false); return; }
    setSemMigration(false);
    setPendencias(pend.data ?? []);
    setItens(check.data ?? []);
    const rooms = ((quote.data?.[0]?.data?.rooms ?? []) as any[]).map(r => r?.n);
    setAmbientes(ambientesDoProjeto(pecas.data ?? [], rooms));
    const paths = (pend.data ?? []).map((x: any) => x.foto_path).filter(Boolean) as string[];
    if (paths.length) {
      const signed = (await db().storage.from("project-files").createSignedUrls(paths, 3600)).data ?? [];
      const map: Record<string, string> = {};
      for (const s of signed) if (s.signedUrl && s.path) map[s.path] = s.signedUrl;
      setUrlsFoto(map);
    }
    setCarregando(false);
  };
  useEffect(() => { load(); }, [p.id]);

  // Foto no mesmo bucket/padrão das fotos da visita e dos arquivos.
  async function subirFoto(f: File | null): Promise<string | null | undefined> {
    if (!f) return null;
    if (f.size > 25 * 1024 * 1024) { toast("A foto precisa ter menos de 25 MB.", "err"); return undefined; }
    const path = `${org}/${p.id}/execucao/${Date.now()}-${f.name.replace(/[^\w.]/g, "_")}`;
    const up = await db().storage.from("project-files").upload(path, f);
    if (up.error) { toast(up.error.message, "err"); return undefined; }
    return path;
  }

  async function registrarRecebimento() {
    const erro = erroRecebimento(recSituacao, recObs, !!recFoto);
    if (erro) return toast(erro, "err");
    if (salvando) return;
    setSalvando(true);
    try {
      const fotoPath = await subirFoto(recFoto);
      if (fotoPath === undefined) return;
      const titulo = tituloTimelineRecebimento(recSituacao, recAmbiente, recObs);
      if (!ehDivergencia(recSituacao)) {
        // Entrega normal sem burocracia: só a linha do tempo.
        const r = await db().from("timeline_events").insert({
          org_id: org, project_id: p.id, kind: "recebimento", title: titulo,
          data: fotoPath ? { foto_path: fotoPath } : {},
        });
        if (r.error) return toast(r.error.message, "err");
        toast("Recebimento conferido: completo.");
      } else {
        const r = await db().from("pendencias_obra").insert({
          org_id: org, project_id: p.id, ambiente: recAmbiente.trim() || null,
          descricao: descricaoPendenciaRecebimento(recSituacao, recObs),
          origem: "fornecedor", foto_path: fotoPath,
        });
        if (r.error) return toast(r.error.message, "err");
        await ev("recebimento", titulo);
        toast("Divergência registrada — pendência do fornecedor criada abaixo.");
      }
      setRecSituacao("completo"); setRecObs(""); setRecFoto(null);
      load();
    } finally { setSalvando(false); }
  }

  // Aditivo do adicional do cliente: mesmo registro dos Aditivos da
  // Visão geral (pendente até o cliente aprovar lá).
  async function gerarAditivo(pendenciaId: string, descricao: string, custo: number): Promise<boolean> {
    const r = await db().from("change_orders").insert({
      org_id: org, project_id: p.id, description: `Adicional: ${descricao}`, amount: custo, days_impact: 0,
    }).select("id").single();
    if (r.error) { toast(`Pendência salva, mas o aditivo não foi gerado: ${r.error.message}`, "err"); return false; }
    await db().from("pendencias_obra").update({ change_order_id: r.data.id }).eq("id", pendenciaId);
    await ev("aditivo", `Aditivo registrado: Adicional: ${descricao} (${brl(custo)}, +0 dias)`);
    return true;
  }

  async function adicionarPendencia() {
    const erro = erroPendencia(nova.descricao);
    if (erro) return toast(erro, "err");
    if (salvando) return;
    setSalvando(true);
    try {
      const fotoPath = await subirFoto(novaFoto);
      if (fotoPath === undefined) return;
      const custo = nova.custo.trim() ? n2(nova.custo) : null;
      const r = await db().from("pendencias_obra").insert({
        org_id: org, project_id: p.id, ambiente: nova.ambiente.trim() || null,
        descricao: nova.descricao.trim(), origem: nova.origem,
        responsavel: nova.responsavel.trim() || null, prazo: nova.prazo || null,
        custo_adicional: custo, foto_path: fotoPath,
      }).select("id").single();
      if (r.error) return toast(r.error.message, "err");
      await ev("pendencia", `Pendência de obra (${rotuloOrigem(nova.origem).toLowerCase()}): ${nova.descricao.trim()}`);
      let msg = "Pendência registrada.";
      if (deveGerarAditivo(nova.origem, custo) && await gerarAditivo(r.data.id, nova.descricao.trim(), custo as number))
        msg = "Pendência registrada e aditivo gerado (pendente de aprovação na Visão geral).";
      setNova({ ambiente: "", descricao: "", origem: "interna", responsavel: "", prazo: "", custo: "" });
      setNovaFoto(null);
      toast(msg);
      load();
    } finally { setSalvando(false); }
  }

  async function atualizarPendencia(x: any, o: any) {
    const r = await db().from("pendencias_obra").update({ ...o, updated_at: new Date().toISOString() }).eq("id", x.id);
    if (r.error) return toast(r.error.message, "err");
    if (o.status) await ev("pendencia", `Pendência ${o.status === "resolvida" ? "resolvida" : o.status === "cancelada" ? "cancelada" : "atualizada"}: ${x.descricao}`);
    load();
  }

  async function gerarChecklist(ambientesNovos: string[]) {
    const linhas = linhasChecklistFaltantes(ambientesNovos, itens)
      .map(l => ({ ...l, org_id: org, project_id: p.id }));
    if (!linhas.length) return toast("O checklist desses ambientes já existe.");
    const r = await db().from("checklist_montagem").insert(linhas);
    if (r.error) return toast(r.error.message, "err");
    await ev("montagem", `Checklist de montagem gerado: ${[...new Set(linhas.map(l => l.ambiente))].join(", ")}`);
    toast("Checklist de montagem gerado.");
    load();
  }

  async function marcarItem(x: any, feito: boolean) {
    const r = await db().from("checklist_montagem").update({ feito, updated_at: new Date().toISOString() }).eq("id", x.id);
    if (r.error) return toast(r.error.message, "err");
    if (x.item === "conclusao") {
      const abertas = pendenciasAbertasDoAmbiente(pendencias, x.ambiente);
      await ev("montagem", feito
        ? `Montagem concluída (${x.ambiente})${abertas ? ` com ${abertas} pendência(s) aberta(s)` : ""}`
        : `Montagem reaberta (${x.ambiente})`);
      if (feito && abertas) toast(`Montagem concluída com ${abertas} pendência(s) aberta(s) em ${x.ambiente} — elas continuam na lista acima.`);
    }
    load();
  }

  if (carregando) return <p className="m">Carregando conferência de execução…</p>;
  if (semMigration) return <div>
    <p><b>Conferência de execução</b></p>
    <p className="m">Recebimento de peças, pendências de obra e checklist de montagem entram com a migration 0022 (pendencias_obra e checklist_montagem), ainda não aplicada neste banco. O resto da aba Produção continua igual.</p>
  </div>;

  const hoje = hojeLocal();
  const resumo = resumoExecucao(pendencias, itens, hoje);
  const ordenadas = ordenarPendencias(pendencias);
  const abertas = ordenadas.filter(pendenciaAberta);
  const encerradas = ordenadas.filter(x => !pendenciaAberta(x));
  const faltantes = linhasChecklistFaltantes(ambientes, itens);
  const ambientesNovos = [...new Set(faltantes.map(l => l.ambiente))];
  const custoNovo = nova.custo.trim() ? n2(nova.custo) : null;
  const datalistId = `ambientes-execucao-${p.id}`;

  const linhaPendencia = (x: any) => {
    const vencida = pendenciaVencida(x, hoje);
    return <div key={x.id} style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <b style={{ minWidth: 0, overflowWrap: "anywhere" }}>{x.descricao}</b>
        {x.ambiente && <span className="tag">{x.ambiente}</span>}
        <span className={`tag ${x.origem === "cliente" ? "y" : x.origem === "fornecedor" ? "r" : ""}`}>{rotuloOrigem(x.origem)}</span>
        {vencida && <span className="tag r">vencida</span>}
        {x.change_order_id && <span className="tag g">aditivo gerado</span>}
        {x.foto_path && urlsFoto[x.foto_path] && <a className="lnk" href={urlsFoto[x.foto_path]} target="_blank" rel="noreferrer">foto</a>}
      </div>
      <div className="g" style={{ marginTop: 8 }}>
        <label className="m">Situação<select value={x.status} onChange={e => atualizarPendencia(x, {
          status: e.target.value,
          resolvida_em: e.target.value === "resolvida" ? new Date().toISOString() : null,
        })}>{STATUS_PENDENCIA.map(s => <option key={s.tipo} value={s.tipo}>{s.rotulo}</option>)}</select></label>
        <label className="m">Responsável<input placeholder="Quem resolve" defaultValue={x.responsavel ?? ""}
          onBlur={e => e.target.value.trim() !== (x.responsavel ?? "") && atualizarPendencia(x, { responsavel: e.target.value.trim() || null })} /></label>
        <label className="m">Prazo<input type="date" defaultValue={x.prazo ?? ""}
          onBlur={e => (e.target.value || null) !== (x.prazo ?? null) && atualizarPendencia(x, { prazo: e.target.value || null })} /></label>
        <label className="m">Custo adicional (R$)<input inputMode="decimal" placeholder="Opcional" defaultValue={x.custo_adicional ?? ""}
          onBlur={e => { const v = e.target.value.trim() ? n2(e.target.value) : null; if (v !== (x.custo_adicional != null ? Number(x.custo_adicional) : null)) atualizarPendencia(x, { custo_adicional: v }); }} /></label>
      </div>
      {x.prazo && <p className="m" style={{ margin: "6px 0 0" }}>Prazo: {dataBR(x.prazo)}{vencida ? " — vencido" : ""}{x.custo_adicional != null && Number(x.custo_adicional) > 0 ? ` · custo adicional ${brl(Number(x.custo_adicional))}` : ""}</p>}
      {deveGerarAditivo(x.origem, x.custo_adicional != null ? Number(x.custo_adicional) : null) && !x.change_order_id &&
        <p style={{ margin: "6px 0 0" }}><button className="s" onClick={async () => { if (await gerarAditivo(x.id, x.descricao, Number(x.custo_adicional))) { toast("Aditivo gerado (pendente de aprovação na Visão geral)."); load(); } }}>Gerar aditivo para o cliente aprovar</button></p>}
    </div>;
  };

  return <div>
    <p><b>Conferência de execução</b> <span className="m">
      {resumo.abertas ? `${resumo.abertas} pendência(s) aberta(s)${resumo.vencidas ? `, ${resumo.vencidas} vencida(s)` : ""}` : "sem pendências abertas"}
      {resumo.checklistTotal ? ` · checklist ${resumo.checklistFeitos}/${resumo.checklistTotal} · ${resumo.ambientesConcluidos}/${resumo.ambientesTotal} ambiente(s) concluído(s)` : ""}
    </span></p>
    <datalist id={datalistId}>{ambientes.map(a => <option key={a} value={a} />)}</datalist>

    <h3 style={{ marginTop: 14 }}>Recebimento de peças</h3>
    <p className="m">Completo é só registrar. Divergência vira pendência do fornecedor, com observação e foto.</p>
    <div className="g">
      <label className="m">Ambiente<input list={datalistId} placeholder={ambientes.length ? ambientes.join(", ") : "Ex.: Cozinha"} value={recAmbiente} onChange={e => setRecAmbiente(e.target.value)} /></label>
      <label className="m">Situação<select value={recSituacao} onChange={e => setRecSituacao(e.target.value as SituacaoRecebimento)}>
        {SITUACOES_RECEBIMENTO.map(s => <option key={s.tipo} value={s.tipo}>{s.rotulo}</option>)}</select></label>
      <label className="m">Observação<input placeholder={ehDivergencia(recSituacao) ? "Qual peça, o que veio errado" : "Opcional"} value={recObs} onChange={e => setRecObs(e.target.value)} /></label>
      <label className="m">Foto (opcional)<input type="file" accept="image/*" onChange={e => setRecFoto(e.target.files?.[0] ?? null)} /></label>
    </div>
    <p><button onClick={registrarRecebimento} disabled={salvando}>{ehDivergencia(recSituacao) ? "Registrar divergência" : "Confirmar recebimento completo"}</button></p>

    <h3 style={{ marginTop: 18 }}>Pendências de obra</h3>
    {abertas.length ? abertas.map(linhaPendencia) : <p className="m">Nenhuma pendência aberta.</p>}
    {!!encerradas.length && <details style={{ marginTop: 8 }}><summary className="m">Resolvidas e canceladas ({encerradas.length})</summary>{encerradas.map(linhaPendencia)}</details>}
    <div className="g" style={{ marginTop: 12 }}>
      <label className="m">Nova pendência<input placeholder="O que falta resolver" value={nova.descricao} onChange={e => setNova({ ...nova, descricao: e.target.value })} /></label>
      <label className="m">Ambiente<input list={datalistId} placeholder="Ex.: Cozinha" value={nova.ambiente} onChange={e => setNova({ ...nova, ambiente: e.target.value })} /></label>
      <label className="m">Origem<select value={nova.origem} onChange={e => setNova({ ...nova, origem: e.target.value as OrigemPendencia })}>
        {ORIGENS_PENDENCIA.map(o => <option key={o.tipo} value={o.tipo}>{o.rotulo}</option>)}</select></label>
      <label className="m">Responsável<input placeholder="Quem resolve" value={nova.responsavel} onChange={e => setNova({ ...nova, responsavel: e.target.value })} /></label>
      <label className="m">Prazo<input type="date" value={nova.prazo} onChange={e => setNova({ ...nova, prazo: e.target.value })} /></label>
      <label className="m">Custo adicional (R$)<input inputMode="decimal" placeholder="Opcional" value={nova.custo} onChange={e => setNova({ ...nova, custo: e.target.value })} /></label>
      <label className="m">Foto (opcional)<input type="file" accept="image/*" onChange={e => setNovaFoto(e.target.files?.[0] ?? null)} /></label>
    </div>
    {deveGerarAditivo(nova.origem, custoNovo) && <p className="m">Adicional do cliente com valor: ao registrar, gera um aditivo de {brl(custoNovo as number)} pendente de aprovação (Visão geral › Aditivos).</p>}
    <p><button className="s" onClick={adicionarPendencia} disabled={salvando}>Adicionar pendência</button></p>

    <h3 style={{ marginTop: 18 }}>Checklist de montagem por ambiente</h3>
    {!itens.length && !ambientes.length && <p className="m">Sem peças importadas nem ambientes no orçamento: digite o ambiente para gerar o checklist dele.</p>}
    {!!ambientesNovos.length && <p><button className="s" onClick={() => gerarChecklist(ambientesNovos)}>
      Gerar checklist: {ambientesNovos.join(", ")}</button> <span className="m">ambientes das peças importadas/orçamento</span></p>}
    <div className="g">
      <label className="m">Outro ambiente<input placeholder="Ex.: Lavanderia" value={ambienteManual} onChange={e => setAmbienteManual(e.target.value)} /></label>
      <button className="s" disabled={!ambienteManual.trim()} onClick={async () => { await gerarChecklist([ambienteManual.trim()]); setAmbienteManual(""); }}>Gerar checklist do ambiente</button>
    </div>
    {ambientesDoChecklist(itens).map(ambiente => {
      const prog = progressoAmbiente(itens, ambiente);
      const abertasAmbiente = pendenciasAbertasDoAmbiente(pendencias, ambiente);
      const doAmbiente = itens.filter(x => x.ambiente.trim().toLowerCase() === ambiente.toLowerCase())
        .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
      return <div key={ambiente} style={{ borderTop: "1px solid var(--line)", padding: "10px 0" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <b>{ambiente}</b> <span className="m">{prog.feitos}/{prog.total}</span>
          {prog.concluido && <span className={`tag ${abertasAmbiente ? "y" : "g"}`}>{abertasAmbiente ? `concluído com ${abertasAmbiente} pendência(s)` : "concluído"}</span>}
          {!prog.concluido && !!abertasAmbiente && <span className="tag r">{abertasAmbiente} pendência(s) aberta(s)</span>}
        </div>
        {doAmbiente.map(x => <label key={x.id} style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 40, cursor: "pointer" }}>
          <input type="checkbox" style={{ width: "auto" }} checked={!!x.feito} onChange={e => marcarItem(x, e.target.checked)} />
          <span style={x.feito ? { textDecoration: "line-through", color: "var(--mut)" } : undefined}>
            {ITENS_CHECKLIST.find(i => i.chave === x.item)?.rotulo ?? x.item}</span>
        </label>)}
      </div>;
    })}
  </div>;
}
