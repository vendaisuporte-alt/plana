import { db } from "./browser";
import { STAGES } from "./pricing";
import { exigeMedicaoValidada, faltasMedicao } from "./visita";

// Muda a etapa do projeto aplicando as travas. Devolve a mensagem de erro, ou null se deu certo.
// Idempotente: mudar para a etapa em que o projeto já está não grava nada
// nem registra evento na linha do tempo (o seletor disparava a mudança
// várias vezes seguidas e cada disparo virava um "Etapa: X" — dezenas de
// eventos iguais em segundos — e a última gravação podia ser de um valor
// antigo, deixando a tela numa etapa que o usuário não escolheu).
export async function moveStage(org: string, p: { id: string; stage?: string }, stage: string): Promise<string | null> {
  if (p.stage && p.stage === stage) return null;
  // Trava da visita (mesma regra do botão "Validar medição" — ver
  // src/lib/visita.ts): para ir para além da visita a medição tem que estar
  // validada, com checklist, medidas e ao menos uma foto.
  if (exigeMedicaoValidada(stage)) {
    const m = await db().from("measurements").select("data,photos,validated").eq("project_id", p.id).maybeSingle();
    if (!m.data?.validated) {
      const faltas = faltasMedicao(m.data?.data?.items, m.data?.data?.medidas, m.data?.photos);
      const rotulo = STAGES.find(s => s[0] === stage)?.[1] ?? stage;
      return `Para ir para ${rotulo}, valide a visita técnica: ${faltas.length ? `falta ${faltas.join("; ")}.` : "a medição ainda não foi validada."}`;
    }
  }
  if (["producao", "instalacao"].includes(stage)) {
    const q = await db().from("quotes").select("id").eq("project_id", p.id).eq("status", "aprovada").limit(1);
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
