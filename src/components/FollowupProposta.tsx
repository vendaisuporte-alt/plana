// Follow-up da proposta na aba Orçamento — SEM módulo próprio.
//
// O painel vive dentro do fluxo de follow-up: mostra em que estágio a
// proposta parada está (1º, 2º ou 3º contato), a mensagem pronta do
// estágio (editável na hora, sem salvar por cima do template) e as
// opções de contato: WhatsApp (link wa.me com o texto pré-preenchido,
// abre em nova aba) e Copiar. WhatsApp é SÓ template, sem automação:
// nada é enviado sozinho e nenhuma API é usada.
//
// Registrar o contato grava em `interactions` (kind 'followup', já
// existe desde a migration 0007) + um evento na linha do tempo do
// projeto — e a contagem do próximo lembrete recomeça a partir dele.
// "Cliente respondeu" grava kind 'followup-resposta' e encerra o
// follow-up desta proposta. Sem contato registrado, o sistema mostra
// "nenhum contato registrado" e conta a partir do envio — nunca se
// inventa contato ou resposta.
"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { useToast } from "./ui";
import { hojeLocal, fmtDataBR } from "@/lib/prazos";
import { fmtDataHora } from "@/lib/proposta";
import { proximoPassoDoRegistro, registrosDoProjeto, type RegistroComercial } from "@/lib/registro-comercial";
import {
  estadoFollowup, textoFollowup, mensagemFollowup, linkWhatsApp,
  rotuloProjeto, textoRegistroContato, KIND_FOLLOWUP, KIND_FOLLOWUP_RESPOSTA,
  type FollowupContato,
} from "@/lib/followup";

export default function FollowupProposta({ org, p, quote, onRegistrado }: {
  org: string; p: any; quote: any; onRegistrado: () => void;
}) {
  const toast = useToast();
  const [contatos, setContatos] = useState<FollowupContato[] | null>(null);
  const [comerciais, setComerciais] = useState<RegistroComercial[]>([]);
  const [texto, setTexto] = useState("");
  const [canalUsado, setCanalUsado] = useState<"WhatsApp" | "Cópia" | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const carregar = async () => {
    const [r, rc] = await Promise.all([
      db().from("interactions").select("id,project_id,kind,body,created_at")
        .eq("project_id", p.id).like("kind", "followup%").order("created_at", { ascending: true }),
      db().from("interactions").select("id,project_id,kind,body,created_at")
        .eq("project_id", p.id).like("kind", "comercial%").order("created_at", { ascending: true }),
    ]);
    setContatos(r.error ? [] : (r.data ?? []));
    setComerciais(rc.error ? [] : (rc.data ?? []));
  };
  useEffect(() => { carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [p.id, quote?.id]);

  // Todos os hooks antes de qualquer return (regras do React).
  // O project_id vem da proposta; se a consulta que a carregou não o
  // trouxer, usa o do projeto — sem ele os contatos não são atribuídos
  // à proposta e o painel mente ("nenhum contato registrado", resposta
  // sem encerrar o follow-up — bug do teste de 6 dez 2026).
  const estado = quote && contatos !== null
    ? estadoFollowup({ quote: { ...quote, project_id: quote.project_id ?? p.id }, contatos, hoje: hojeLocal() })
    : null;
  const ordem = (estado && estado.estado !== "sem-proposta" && estado.estado !== "respondido" ? estado.ordem : 1) as 1 | 2 | 3;
  // A mensagem pronta do estágio. O texto só é (re)preenchido quando
  // muda a proposta ou o estágio — a edição do dono não é apagada.
  const chave = `${quote?.id}:${ordem}`;
  useEffect(() => {
    if (!quote || quote.status !== "enviada") return;
    setTexto(mensagemFollowup(ordem, { cliente: p.contacts?.name, projeto: rotuloProjeto(p), valor: quote.total }));
    setCanalUsado(null); setCopiado(false);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [chave]);

  if (!quote || quote.status !== "enviada") return null;
  if (contatos === null || !estado) return <p className="m">Carregando follow-up…</p>;

  // Houve conversa registrada depois do envio: o próximo passo
  // contextual do registro rápido (logo abaixo) substitui a cadência
  // genérica 3/7/15 — sem dois painéis pedindo contatos diferentes.
  // Registro anterior ao envio (versão nova) não pausa nada.
  const comerciaisDoProjeto = registrosDoProjeto(comerciais, p.id);
  const ultimoComercial = comerciaisDoProjeto.length ? comerciaisDoProjeto[comerciaisDoProjeto.length - 1] : null;
  const passoComercial = ultimoComercial ? proximoPassoDoRegistro(ultimoComercial.body) : null;
  if (ultimoComercial?.created_at && quote.created_at
      && new Date(ultimoComercial.created_at).getTime() >= new Date(quote.created_at).getTime()) {
    return <p className="m" style={{ marginTop: 6 }}>Follow-up genérico pausado — houve registro comercial depois do envio
      {passoComercial ? <>; próximo passo: {passoComercial.acao} em {fmtDataBR(passoComercial.data)}</> : null}.</p>;
  }

  if (estado.estado === "sem-proposta") return null;
  if (estado.estado === "respondido") {
    return <p className="m" style={{ marginTop: 6 }}>Cliente respondeu{estado.respondidoEm ? ` em ${fmtDataBR(estado.respondidoEm)}` : ""} — follow-up encerrado.</p>;
  }

  const t = textoFollowup(estado, rotuloProjeto(p));
  const linkZap = linkWhatsApp(p.contacts?.phone, texto);

  // O WhatsApp abre como link (<a target="_blank">), não por
  // window.open: no navegador do celular o window.open abria o
  // WhatsApp na MESMA aba (bug do teste de 6 dez 2026) — o link em
  // nova aba mantém o Plana aberto. O wa.me redireciona para
  // api.whatsapp.com por conta do WhatsApp; o link que o sistema gera
  // continua sendo wa.me. Continua só template: nada é enviado sozinho.
  const abrirWhatsApp = () => {
    if (!linkZap) return;
    setCanalUsado("WhatsApp");
    toast("WhatsApp aberto com a mensagem pronta — depois de enviar, registre o contato aqui.");
  };
  const copiar = async () => {
    try { await navigator.clipboard?.writeText(texto); } catch { /* sem clipboard: o dono copia manualmente */ }
    setCanalUsado("Cópia"); setCopiado(true);
    toast("Mensagem copiada — depois de enviar, registre o contato aqui.");
    setTimeout(() => setCopiado(false), 3200);
  };
  const registrar = async () => {
    if (!canalUsado || !p.contact_id || salvando) return;
    setSalvando(true);
    const body = textoRegistroContato({ ordem, canal: canalUsado, texto });
    const r = await db().from("interactions").insert({
      org_id: org, contact_id: p.contact_id, project_id: p.id, kind: KIND_FOLLOWUP, body,
    });
    if (r.error) { setSalvando(false); return toast(r.error.message, "err"); }
    await db().from("timeline_events").insert({ org_id: org, project_id: p.id, kind: "followup", title: body });
    setCanalUsado(null); setSalvando(false);
    await carregar(); onRegistrado();
    toast("Contato registrado — a contagem do próximo lembrete recomeça a partir de hoje.");
  };
  const respondeu = async () => {
    if (!p.contact_id || salvando) return;
    setSalvando(true);
    const body = "Cliente respondeu à proposta.";
    const r = await db().from("interactions").insert({
      org_id: org, contact_id: p.contact_id, project_id: p.id, kind: KIND_FOLLOWUP_RESPOSTA, body,
    });
    if (r.error) { setSalvando(false); return toast(r.error.message, "err"); }
    await db().from("timeline_events").insert({ org_id: org, project_id: p.id, kind: "followup", title: body });
    setSalvando(false);
    await carregar(); onRegistrado();
    toast("Registrado — o follow-up desta proposta foi encerrado.");
  };

  return <div style={{ marginTop: 12, borderTop: "1px solid var(--line, #e5e5e5)", paddingTop: 10 }}>
    <h3 style={{ marginTop: 0 }}>Follow-up da proposta</h3>
    <p><b>{t.titulo}</b><br /><span className="m">{t.detalhe}</span></p>
    <label className="m">Mensagem pronta ({ordem}º contato) — edite antes de enviar, se quiser
      <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={3} style={{ width: "100%", display: "block", marginTop: 4 }} />
    </label>
    <p style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
      {linkZap
        ? <a href={linkZap} target="_blank" rel="noopener noreferrer" onClick={abrirWhatsApp} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", font: "inherit", fontWeight: 500, background: "var(--btn)", color: "var(--btnink)", border: "1px solid var(--btn)", borderRadius: 10, padding: "8px 16px", minHeight: 40, cursor: "pointer", textDecoration: "none" }}>WhatsApp</a>
        : <button disabled title="O cliente não tem telefone cadastrado">WhatsApp — sem telefone do cliente</button>}
      <button onClick={copiar}>Copiar{copiado ? " ✓ copiado" : ""}</button>
      <button disabled={!canalUsado || !p.contact_id || salvando} onClick={registrar}>
        Registrar contato{canalUsado ? ` (${canalUsado})` : ""}
      </button>
      <button className="s" disabled={!p.contact_id || salvando} onClick={respondeu}>Cliente respondeu</button>
    </p>
    <p className="m">Depois de enviar a mensagem, clique em "Registrar contato" — o próximo lembrete conta a partir de hoje. O WhatsApp só abre com o texto pronto; nada é enviado sozinho.</p>
    {!p.contact_id && <p className="m">Sem cliente vinculado ao projeto — o contato não pode ser registrado.</p>}
    {contatos.length > 0 && <div>
      <p className="m" style={{ marginBottom: 2 }}>Contatos registrados:</p>
      {contatos.map(c => <p key={c.id} className="m" style={{ margin: "2px 0" }}>{fmtDataHora(c.created_at)} — {c.body}</p>)}
    </div>}
  </div>;
}
