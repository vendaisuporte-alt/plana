// Teste da conferência de execução (src/lib/execucao.ts) — Node puro.
// Compilar: npx tsc src/lib/execucao.ts src/lib/test-execucao.ts --outDir /tmp/execucao-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: TZ=America/Sao_Paulo node /tmp/execucao-teste/test-execucao.js
import {
  SITUACOES_RECEBIMENTO, ehDivergencia, rotuloRecebimento, rotuloOrigem, rotuloStatus,
  pendenciaAberta, pendenciaVencida, ordenarPendencias, deveGerarAditivo,
  descricaoPendenciaRecebimento, tituloTimelineRecebimento, erroRecebimento, erroPendencia,
  ambientesDoProjeto, ITENS_CHECKLIST, linhasChecklistFaltantes, ambientesDoChecklist,
  progressoAmbiente, pendenciasAbertasDoAmbiente, resumoExecucao,
} from "./execucao";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}
const HOJE = "2026-12-18";

// 1 · Recebimento: completo não é divergência; as outras 4 são.
{
  check("5 situações de recebimento", SITUACOES_RECEBIMENTO.length === 5);
  check("completo não gera pendência", !ehDivergencia("completo"));
  check("faltante/danificada/medida/material geram pendência",
    (["faltante", "danificada", "medida-divergente", "material-incorreto"] as const).every(ehDivergencia));
  check("rótulos", rotuloRecebimento("medida-divergente") === "Medida divergente" && rotuloRecebimento("completo") === "Completo");
  check("divergência sem obs e sem foto é barrada", erroRecebimento("danificada", "", false) != null);
  check("divergência com obs passa", erroRecebimento("danificada", "porta riscada", false) === null);
  check("divergência só com foto passa", erroRecebimento("faltante", "", true) === null);
  check("completo sem obs passa (sem burocracia)", erroRecebimento("completo", "", false) === null);
  check("descrição da pendência do recebimento",
    descricaoPendenciaRecebimento("danificada", "porta do aéreo riscada") === "Recebimento: peça danificada — porta do aéreo riscada");
  check("título timeline completo", tituloTimelineRecebimento("completo", "Cozinha") === "Recebimento conferido (Cozinha): completo");
  check("título timeline divergência", tituloTimelineRecebimento("faltante", "Cozinha", "2 prateleiras") === "Recebimento com divergência (Cozinha): peça faltante — 2 prateleiras");
}

// 2 · Pendências: origem, situação, vencimento, ordenação, aditivo.
{
  check("origens diferenciadas", rotuloOrigem("interna") === "Interna" && rotuloOrigem("fornecedor") === "Fornecedor" && rotuloOrigem("cliente") === "Adicional do cliente");
  check("status", rotuloStatus("em_andamento") === "Em andamento" && rotuloStatus("resolvida") === "Resolvida");
  check("aberta/em andamento exigem ação", pendenciaAberta({ status: "aberta" }) && pendenciaAberta({ status: "em_andamento" }));
  check("resolvida/cancelada não", !pendenciaAberta({ status: "resolvida" }) && !pendenciaAberta({ status: "cancelada" }));
  check("vencida: aberta com prazo passado", pendenciaVencida({ status: "aberta", prazo: "2026-12-17" }, HOJE));
  check("prazo hoje não é vencida", !pendenciaVencida({ status: "aberta", prazo: HOJE }, HOJE));
  check("sem prazo não é vencida", !pendenciaVencida({ status: "aberta", prazo: null }, HOJE));
  check("resolvida com prazo passado não é vencida", !pendenciaVencida({ status: "resolvida", prazo: "2026-12-01" }, HOJE));
  const ordenadas = ordenarPendencias([
    { descricao: "resolvida", status: "resolvida", prazo: "2026-12-01", created_at: "2026-12-01" },
    { descricao: "sem prazo", status: "aberta", prazo: null, created_at: "2026-12-02" },
    { descricao: "prazo longe", status: "aberta", prazo: "2026-12-25", created_at: "2026-12-03" },
    { descricao: "prazo perto", status: "em_andamento", prazo: "2026-12-19", created_at: "2026-12-04" },
  ]).map(p => p.descricao);
  check("ordem: abertas por prazo, sem prazo depois, resolvida por último",
    JSON.stringify(ordenadas) === JSON.stringify(["prazo perto", "prazo longe", "sem prazo", "resolvida"]), ordenadas);
  check("aditivo só p/ adicional do cliente com valor",
    deveGerarAditivo("cliente", 350) && !deveGerarAditivo("cliente", 0) && !deveGerarAditivo("cliente", null)
    && !deveGerarAditivo("interna", 350) && !deveGerarAditivo("fornecedor", 350));
  check("pendência manual exige descrição", erroPendencia("  ") != null && erroPendencia("Trocar dobradiça") === null);
}

// 3 · Ambientes: das peças primeiro; orçamento só sem peças; sem inventar.
{
  const pecas = [{ module: "Cozinha" }, { module: "cozinha " }, { module: "Quarto casal" }, { module: null }, { module: "" }];
  check("ambientes das peças deduplicados e ordenados",
    JSON.stringify(ambientesDoProjeto(pecas, ["Banheiro"])) === JSON.stringify(["Cozinha", "Quarto casal"]),
    ambientesDoProjeto(pecas, ["Banheiro"]));
  check("sem peças usa ambientes do orçamento",
    JSON.stringify(ambientesDoProjeto([], ["Banheiro", "Cozinha", "banheiro"])) === JSON.stringify(["Banheiro", "Cozinha"]));
  check("sem peças e sem orçamento: nenhum ambiente inventado",
    ambientesDoProjeto(null, null).length === 0 && ambientesDoProjeto([{ module: null }], []).length === 0);
}

// 4 · Checklist: itens, geração idempotente, progresso, conclusão c/ pendências.
{
  check("6 itens do checklist", ITENS_CHECKLIST.length === 6
    && ITENS_CHECKLIST.map(i => i.chave).join(",") === "pecas-etiquetas,ferragens-puxadores,pontos-eletricos-hidraulicos,medidas,fotos-antes,conclusao");
  const linhas = linhasChecklistFaltantes(["Cozinha", "Quarto"], []);
  check("gera 6 itens por ambiente", linhas.length === 12 && linhas[0].ambiente === "Cozinha" && linhas[0].ordem === 0);
  const existentes = linhas.slice(0, 6).map(l => ({ ...l, feito: l.item === "medidas" }));
  const faltantes = linhasChecklistFaltantes(["Cozinha", "Quarto"], existentes);
  check("gerar de novo só completa o que falta (não duplica Cozinha)",
    faltantes.length === 6 && faltantes.every(l => l.ambiente === "Quarto"), faltantes);
  check("ambiente vazio não gera linha", linhasChecklistFaltantes(["  "], []).length === 0);
  const itens = [
    ...ITENS_CHECKLIST.map((i, ordem) => ({ ambiente: "Cozinha", item: i.chave, ordem, feito: i.chave !== "conclusao" })),
    { ambiente: "Quarto", item: "conclusao", ordem: 5, feito: true },
  ];
  check("ambientes do checklist", JSON.stringify(ambientesDoChecklist(itens)) === JSON.stringify(["Cozinha", "Quarto"]));
  const prog = progressoAmbiente(itens, "cozinha");
  check("progresso do ambiente (sem conclusão ainda)", prog.feitos === 5 && prog.total === 6 && !prog.concluido, prog);
  check("concluído quando item conclusão marcado", progressoAmbiente(itens, "Quarto").concluido);
  const pend = [
    { ambiente: "Quarto", status: "aberta" }, { ambiente: "quarto", status: "em_andamento" },
    { ambiente: "Quarto", status: "resolvida" }, { ambiente: "Cozinha", status: "aberta" },
  ];
  check("conclusão com pendências conta só abertas do ambiente", pendenciasAbertasDoAmbiente(pend, "Quarto") === 2);
  const resumo = resumoExecucao(
    [{ status: "aberta", prazo: "2026-12-10" }, { status: "aberta", prazo: null }, { status: "resolvida", prazo: "2026-12-01" }],
    itens, HOJE);
  check("resumo", resumo.abertas === 2 && resumo.vencidas === 1 && resumo.checklistFeitos === 6
    && resumo.checklistTotal === 7 && resumo.ambientesConcluidos === 1 && resumo.ambientesTotal === 2, resumo);
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
