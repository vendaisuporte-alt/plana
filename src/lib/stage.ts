import { db } from "./browser";
import { STAGES } from "./pricing";
// Muda a etapa do projeto aplicando as travas. Devolve a mensagem de erro, ou null se deu certo.
export async function moveStage(org: string, p: { id: string }, stage: string): Promise<string | null> {
  if (["producao", "instalacao"].includes(stage)) {
    const m = await db().from("measurements").select("validated").eq("project_id", p.id).maybeSingle();
    const q = await db().from("quotes").select("id").eq("project_id", p.id).eq("status", "aprovada").limit(1);
    if (!m.data?.validated) return "Valide a visita técnica antes de enviar para produção.";
    if (!q.data?.length) return "Falta proposta aprovada pelo cliente.";
    if (stage === "producao") {
      const c = await db().from("contracts").select("id").eq("project_id", p.id).eq("status", "assinado").limit(1);
      const e = await db().from("payments").select("id").eq("project_id", p.id).like("descricao", "Entrada%").eq("status", "pago").limit(1);
      if (!c.data?.length) return "Falta contrato assinado pelo cliente.";
      if (!e.data?.length) return "Falta registrar o pagamento da entrada.";
    }
  }
  const u = await db().from("projects").update({ stage }).eq("id", p.id);
  if (u.error) return u.error.message;
  await db().from("timeline_events").insert({ org_id: org, project_id: p.id, kind: "etapa", title: `Etapa: ${STAGES.find(s => s[0] === stage)?.[1]}` });
  return null;
}
