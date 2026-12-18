// Registro rápido comercial na aba Orçamento — SEM módulo próprio e
// SEM funil rígido.
//
// O dono toca no que aconteceu (conversou, pediu prazo, pediu
// alteração, comparando, demonstrou interesse), escreve uma
// observação se quiser e, se combinou data com o cliente, informa o
// próximo contato. O Plan.ia sugere a próxima ação, o prazo e uma
// mensagem opcional (editável, WhatsApp só template wa.me ou copiar —
// nada é enviado sozinho). Registrar grava em `interactions` (kind
// comercial-<tipo>, já existe desde a migration 0007) + evento na
// linha do tempo; quando o próximo passo vence, ele aparece no Hoje
// (src/lib/lembretes.ts) e substitui o follow-up genérico da proposta.
"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { useToast } from "./ui";
import { hojeLocal, fmtDataBR } from "@/lib/prazos";
import { linkWhatsApp, rotuloProjeto, diasEntreDatas } from "@/lib/followup";
import { fmtDataHora } from "@/lib/proposta";
import {
  ACONTECIMENTOS, ROTULO_SITUACAO, derivarSituacao, sugerirProximoPasso,
  kindRegistroComercial, textoRegistroComercial, tituloTimelineRegistro,
  proximoPassoDoRegistro, rotuloAcontecimento, tipoDoKind,
  type TipoAcontecimento, type RegistroComercial as Registro,
} from "@/lib/registro-comercial";

export default function RegistroComercial({ org, p, quote, onRegistrado }: {
  org: string; p: any; quote: any; onRegistrado: () => void;
}) {
  const toast = useToast();
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [tipo, setTipo] = useState<TipoAcontecimento | null>(null);
  const [obs, setObs] = useState("");
  const [proximoContato, setProximoContato] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const carregar = async () => {
    const r = await db().from("interactions").select("id,project_id,kind,body,created_at")
      .eq("project_id", p.id).like("kind", "comercial%").order("created_at", { ascending: true });
    setRegistros(r.error ? [] : (r.data ?? []));
  };
  useEffect(() => { carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [p.id]);

  const hoje = hojeLocal();
  const situacao = derivarSituacao({
    quoteStatus: quote?.status, quoteCreatedAt: quote?.created_at, tipo, hoje,
  });
  const sugestao = tipo ? sugerirProximoPasso({
    tipo, situacao, hoje, proximoContato: proximoContato || null,
    cliente: p.contacts?.name, projeto: rotuloProjeto(p),
  }) : null;

  // A mensagem sugerida é (re)preenchida quando muda o acontecimento
  // ou a data combinada — a edição do dono não é apagada ao digitar a
  // observação.
  const chave = tipo ? `${tipo}:${sugestao?.data}` : "";
  useEffect(() => {
    if (sugestao) setMensagem(sugestao.mensagem);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [chave]);

  const ultimo = registros?.length ? registros[registros.length - 1] : null;
  const passoUltimo = ultimo ? proximoPassoDoRegistro(ultimo.body) : null;
  const tipoUltimo = ultimo ? tipoDoKind(ultimo.kind) : null;
  const atrasoUltimo = passoUltimo ? diasEntreDatas(passoUltimo.data, hoje) : 0;

  const registrar = async () => {
    if (!tipo || !sugestao || !p.contact_id || salvando) return;
    setSalvando(true);
    const body = textoRegistroComercial({ tipo, observacao: obs, sugestao, mensagem });
    const r = await db().from("interactions").insert({
      org_id: org, contact_id: p.contact_id, project_id: p.id,
      kind: kindRegistroComercial(tipo), body,
    });
    if (r.error) { setSalvando(false); return toast(r.error.message, "err"); }
    await db().from("timeline_events").insert({
      org_id: org, project_id: p.id, kind: "comercial",
      title: tituloTimelineRegistro({ tipo, sugestao }),
    });
    setTipo(null); setObs(""); setProximoContato(""); setMensagem("");
    setSalvando(false);
    await carregar(); onRegistrado();
    toast(`Registrado — próximo passo em ${fmtDataBR(sugestao.data)}: ${sugestao.acao}.`);
  };

  const copiar = async () => {
    try { await navigator.clipboard?.writeText(mensagem); } catch { /* sem clipboard: o dono copia manualmente */ }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 3200);
  };
  const linkZap = sugestao ? linkWhatsApp(p.contacts?.phone, mensagem) : null;

  return <div style={{ marginTop: 12, borderTop: "1px solid var(--line, #e5e5e5)", paddingTop: 10, minWidth: 0 }}>
    <h3 style={{ marginTop: 0 }}>Registro rápido comercial</h3>
    {registros === null
      ? <p className="m">Carregando registros…</p>
      : ultimo && passoUltimo && tipoUltimo
        ? <p><b>Último registro:</b> {rotuloAcontecimento(tipoUltimo)} em {fmtDataHora(ultimo.created_at)}<br />
            <span className="m">Próximo passo: {passoUltimo.acao} — {atrasoUltimo > 0
              ? `venceu em ${fmtDataBR(passoUltimo.data)} (${atrasoUltimo === 1 ? "há 1 dia" : `há ${atrasoUltimo} dias`})`
              : atrasoUltimo === 0 ? "vence hoje" : `em ${fmtDataBR(passoUltimo.data)}`}</span></p>
        : <p className="m">Nenhum registro comercial ainda. Registre só o que importa — sem funil obrigatório.</p>}

    <p className="m" style={{ marginBottom: 4 }}>O que aconteceu? <span>· situação: {ROTULO_SITUACAO[situacao]}</span></p>
    <p style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 0 }}>
      {ACONTECIMENTOS.map(a => (
        <button key={a.tipo} className={tipo === a.tipo ? "" : "s"} aria-pressed={tipo === a.tipo}
          onClick={() => setTipo(tipo === a.tipo ? null : a.tipo)}>{a.rotulo}</button>
      ))}
    </p>

    {tipo && sugestao && <>
      <div className="g" style={{ gridTemplateColumns: "1fr auto", minWidth: 0 }}>
        <label className="m">Observação (opcional)
          <input value={obs} onChange={e => setObs(e.target.value)} placeholder="Ex.: volta de viagem dia 20" style={{ width: "100%", display: "block", marginTop: 4 }} />
        </label>
        <label className="m">Próximo contato (se combinou data)
          <input type="date" value={proximoContato} min={hoje} onChange={e => setProximoContato(e.target.value)} style={{ display: "block", marginTop: 4 }} />
        </label>
      </div>
      <p><b>Próximo passo sugerido:</b> {sugestao.acao} — {sugestao.prazoDias === 0 ? "hoje" : sugestao.prazoDias === 1 ? "amanhã" : `em ${sugestao.prazoDias} dias`} ({fmtDataBR(sugestao.data)}).
        <span className="m"> Quando vencer, aparece no Hoje.</span></p>
      <label className="m">Mensagem opcional para o próximo contato — edite antes de enviar, se quiser
        <textarea value={mensagem} onChange={e => setMensagem(e.target.value)} rows={3} style={{ width: "100%", display: "block", marginTop: 4 }} />
      </label>
      <p style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        <button disabled={!p.contact_id || salvando} onClick={registrar}>Registrar</button>
        {linkZap
          ? <a href={linkZap} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", font: "inherit", fontWeight: 500, background: "var(--btn)", color: "var(--btnink)", border: "1px solid var(--btn)", borderRadius: 10, padding: "8px 16px", minHeight: 40, cursor: "pointer", textDecoration: "none" }}>WhatsApp</a>
          : <button disabled title="O cliente não tem telefone cadastrado">WhatsApp — sem telefone do cliente</button>}
        <button className="s" onClick={copiar}>Copiar mensagem{copiado ? " ✓ copiado" : ""}</button>
      </p>
      <p className="m">O WhatsApp só abre com o texto pronto; nada é enviado sozinho. Registrar não envia mensagem nenhuma.</p>
      {!p.contact_id && <p className="m">Sem cliente vinculado ao projeto — o registro não pode ser salvo.</p>}
    </>}
  </div>;
}
