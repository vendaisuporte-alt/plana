// Validação da visita técnica — FONTE ÚNICA da regra.
//
// A mesma regra vale nos dois caminhos que avançam o projeto para além da
// visita: o botão "Validar medição" (Visita) e o seletor de etapa
// (moveStage). Antes cada um tinha a sua: o botão exigia checklist +
// medidas + foto, e o seletor deixava pular tudo — o projeto chegava a
// Aprovado com a medição sem validar. Agora os dois consultam isto aqui.
export const MEDICAO_CHECK = ["Pontos de água conferidos", "Pontos de luz e tomadas conferidos", "Gás e exaustão conferidos", "Parede no esquadro e no prumo", "Piso nivelado", "Vãos medidos em 3 alturas", "Obra civil concluída (piso, pintura, pedras)"];

// Etapas que só existem depois da visita: entrar em qualquer uma delas
// exige a medição validada (mesmo voltando, ex.: Aprovado → Orçamento —
// sem visita validada o projeto não deveria estar além da visita).
export const ETAPAS_APOS_VISITA = ["orcamento", "aprovado", "producao", "instalacao", "posvenda"];
export const exigeMedicaoValidada = (stage: string) => ETAPAS_APOS_VISITA.includes(stage);

// O que falta para a medição ser válida, em linguagem simples — usado
// tanto no botão quanto no bloqueio da mudança de etapa, para a mensagem
// ser sempre a mesma. `items` é o checklist (boolean[]), `photos` os
// caminhos das fotos anexadas.
export function faltasMedicao(items: boolean[] | undefined | null, medidas: string | undefined | null, photos: string[] | undefined | null): string[] {
  const faltas: string[] = [];
  const marcados = (items ?? []).filter(Boolean).length;
  const total = MEDICAO_CHECK.length;
  if (marcados < total) faltas.push(`${total - marcados} ${total - marcados === 1 ? "item" : "itens"} do checklist`);
  if (!String(medidas ?? "").trim()) faltas.push("a descrição das medidas");
  if (!(photos ?? []).length) faltas.push("ao menos uma foto");
  return faltas;
}

export function mensagemMedicao(faltas: string[]): string {
  return `Para validar a medição, falta: ${faltas.join("; ")}.`;
}
