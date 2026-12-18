// Teste do registro rápido comercial + próximo passo sugerido
// (src/lib/registro-comercial.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/prazos.ts src/lib/gestao.ts src/lib/followup.ts src/lib/registro-comercial.ts src/lib/test-registro-comercial.ts --outDir /tmp/registro-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: TZ=America/Sao_Paulo node /tmp/registro-teste/test-registro-comercial.js
import {
  ACONTECIMENTOS, kindRegistroComercial, tipoDoKind, derivarSituacao,
  sugerirProximoPasso, textoRegistroComercial, tituloTimelineRegistro,
  proximoPassoDoRegistro, registrosDoProjeto, ultimoRegistroPorProjeto,
  lembretesRegistroComercial, type RegistroComercial,
} from "./registro-comercial";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// "Hoje" fixo nos testes: 06/12/2026 (sábado).
const HOJE = "2026-12-06";

// 1 · Acontecimentos e kinds: 5 opções rápidas, sem funil.
{
  check("5 acontecimentos", ACONTECIMENTOS.length === 5, ACONTECIMENTOS);
  check("kind comercial-<tipo>", kindRegistroComercial("pediu-prazo") === "comercial-pediu-prazo");
  check("kind não colide com followup%", !kindRegistroComercial("conversou").startsWith("followup"));
  check("tipoDoKind lê o tipo", tipoDoKind("comercial-interesse") === "interesse");
  check("tipoDoKind rejeita followup/nota/desconhecido",
    tipoDoKind("followup") === null && tipoDoKind("nota") === null && tipoDoKind("comercial-x") === null && tipoDoKind(null) === null);
}

// 2 · Situação simples a partir de dados reais.
{
  check("sem proposta", derivarSituacao({ quoteStatus: null, hoje: HOJE }) === "sem-proposta");
  check("proposta aprovada/recusada não é 'enviada'", derivarSituacao({ quoteStatus: "aprovada", hoje: HOJE }) === "sem-proposta");
  check("enviada há 1 dia", derivarSituacao({ quoteStatus: "enviada", quoteCreatedAt: "2026-12-05T10:00:00.000Z", hoje: HOJE }) === "proposta-enviada");
  check("enviada há 3 dias = aguardando decisão", derivarSituacao({ quoteStatus: "enviada", quoteCreatedAt: "2026-12-03T10:00:00.000Z", hoje: HOJE }) === "aguardando-decisao");
  check("pediu alteração = revisão", derivarSituacao({ quoteStatus: "enviada", quoteCreatedAt: "2026-12-01T10:00:00.000Z", tipo: "pediu-alteracao", hoje: HOJE }) === "revisao");
  check("enviada sem data não afirma aguardando", derivarSituacao({ quoteStatus: "enviada", quoteCreatedAt: null, hoje: HOJE }) === "proposta-enviada");
}

// 3 · Sugestão determinística por acontecimento × situação.
{
  const s = (tipo: any, situacao: any, extra: any = {}) =>
    sugerirProximoPasso({ tipo, situacao, hoje: HOJE, cliente: "Maria Silva", projeto: "Cozinha — Cozinha", ...extra });

  const alt = s("pediu-alteracao", "revisao");
  check("pediu alteração: enviar revisão amanhã", alt.acao === "Enviar a proposta revisada" && alt.data === "2026-12-07" && alt.prazoDias === 1, alt);
  const int = s("interesse", "aguardando-decisao");
  check("interesse com proposta: propor fechamento amanhã", int.acao.includes("fechamento") && int.data === "2026-12-07", int);
  const intSem = s("interesse", "sem-proposta");
  check("interesse sem proposta: enviar a proposta", intSem.acao === "Enviar a proposta" && intSem.prazoDias === 1, intSem);
  const comp = s("comparando", "aguardando-decisao");
  check("comparando: diferenciais em 3 dias", comp.data === "2026-12-09" && comp.mensagem.includes("comparar"), comp);
  const prazo = s("pediu-prazo", "proposta-enviada");
  check("pediu prazo: retomar em 7 dias", prazo.data === "2026-12-13" && prazo.prazoDias === 7, prazo);
  const conv = s("conversou", "aguardando-decisao");
  check("conversou aguardando: dúvida em 3 dias", conv.data === "2026-12-09" && conv.acao.includes("dúvida"), conv);
  const convSem = s("conversou", "sem-proposta");
  check("conversou sem proposta: proposta/visita em 2 dias", convSem.data === "2026-12-08", convSem);
  const convRev = s("conversou", "revisao");
  check("conversou em revisão: apresentar revisão em 2 dias", convRev.acao.includes("revisão") && convRev.data === "2026-12-08", convRev);

  check("mensagem usa primeiro nome e projeto", alt.mensagem.startsWith("Olá, Maria!") && alt.mensagem.includes("Cozinha — Cozinha"), alt.mensagem);
  const semNome = sugerirProximoPasso({ tipo: "conversou", situacao: "proposta-enviada", hoje: HOJE });
  check("sem nome: 'Olá!' sem buraco", semNome.mensagem.startsWith("Olá! ") && !semNome.mensagem.includes(", !"), semNome.mensagem);
}

// 4 · Data combinada manda no prazo; passada/inválida é ignorada.
{
  const combinado = sugerirProximoPasso({ tipo: "pediu-prazo", situacao: "proposta-enviada", hoje: HOJE, proximoContato: "2026-12-20" });
  check("data combinada vence a sugestão", combinado.data === "2026-12-20" && combinado.prazoDias === 14, combinado);
  const hojeCombinado = sugerirProximoPasso({ tipo: "conversou", situacao: "proposta-enviada", hoje: HOJE, proximoContato: HOJE });
  check("combinado para hoje: prazo 0", hojeCombinado.data === HOJE && hojeCombinado.prazoDias === 0, hojeCombinado);
  const passado = sugerirProximoPasso({ tipo: "pediu-prazo", situacao: "proposta-enviada", hoje: HOJE, proximoContato: "2026-12-01" });
  check("data passada ignorada (vale sugestão)", passado.data === "2026-12-13", passado);
  const invalido = sugerirProximoPasso({ tipo: "pediu-prazo", situacao: "proposta-enviada", hoje: HOJE, proximoContato: "20/12/2026" });
  check("data inválida ignorada", invalido.data === "2026-12-13", invalido);
}

// 5 · Body legível + marcador parseável (ida e volta).
{
  const sugestao = sugerirProximoPasso({ tipo: "pediu-prazo", situacao: "proposta-enviada", hoje: HOJE, cliente: "Maria" });
  const body = textoRegistroComercial({ tipo: "pediu-prazo", observacao: "volta dia 20", sugestao, mensagem: sugestao.mensagem });
  check("body legível com obs e próximo passo", body.includes("Registro comercial — Pediu prazo. Obs: volta dia 20")
    && body.includes("Próximo passo: Retomar o contato na data combinada em 13/12/2026."), body);
  const passo = proximoPassoDoRegistro(body);
  check("marcador parseia data e ação", passo?.data === "2026-12-13" && passo?.acao === "Retomar o contato na data combinada", passo);
  const semObs = textoRegistroComercial({ tipo: "conversou", sugestao });
  check("sem obs/mensagem: body enxuto", !semObs.includes("Obs:") && !semObs.includes("Mensagem sugerida:"), semObs);
  check("sem marcador: null (não inventa vencimento)", proximoPassoDoRegistro("anotação qualquer") === null && proximoPassoDoRegistro(null) === null);
  check("título da timeline curto", tituloTimelineRegistro({ tipo: "pediu-prazo", sugestao })
    === "Registro comercial — Pediu prazo · próximo passo em 13/12/2026: Retomar o contato na data combinada");
}

// 6 · Lembretes do Hoje: só último registro, só vencido/hoje.
{
  const reg = (over: Partial<RegistroComercial>): RegistroComercial => ({
    project_id: "p1", kind: "comercial-conversou", created_at: "2026-12-03T10:00:00.000Z",
    body: "[proximo-passo: 2026-12-06 | Perguntar se ficou alguma dúvida da proposta]", ...over,
  });
  const projetos = [{ id: "p1", name: "Cozinha Planejada", title: "Cozinha" }, { id: "p2", name: "Quarto", title: "Quarto" }];

  const venceHoje = lembretesRegistroComercial({ registros: [reg({})], projetos, hoje: HOJE });
  check("vence hoje entra, amarelo", venceHoje.length === 1 && venceHoje[0].cor === "y"
    && venceHoje[0].detalhe.includes("vence hoje") && venceHoje[0].href === "/app/projetos/p1?aba=orcamento", venceHoje);
  const futuro = lembretesRegistroComercial({ registros: [reg({ body: "[proximo-passo: 2026-12-10 | Retomar]" })], projetos, hoje: HOJE });
  check("futuro não lota o Hoje", futuro.length === 0, futuro);
  const atrasado = lembretesRegistroComercial({ registros: [reg({ body: "[proximo-passo: 2026-12-02 | Enviar a proposta revisada]" })], projetos, hoje: HOJE });
  check("atraso 4 dias: vermelho, detalhe com data", atrasado.length === 1 && atrasado[0].cor === "r"
    && atrasado[0].detalhe.includes("venceu em 02/12/2026 (há 4 dias)"), atrasado);
  const semMarcador = lembretesRegistroComercial({ registros: [reg({ body: "conversamos" })], projetos, hoje: HOJE });
  check("registro sem marcador não gera lembrete", semMarcador.length === 0);
  // Registro novo substitui o antigo: o vencido antigo some.
  const dois = lembretesRegistroComercial({
    registros: [
      reg({ body: "[proximo-passo: 2026-12-04 | Antigo]", created_at: "2026-12-01T10:00:00.000Z" }),
      reg({ body: "[proximo-passo: 2026-12-13 | Novo]", created_at: "2026-12-05T10:00:00.000Z" }),
    ], projetos, hoje: HOJE,
  });
  check("só o registro mais recente vale", dois.length === 0, dois);
  check("registrosDoProjeto ordena e filtra kind", registrosDoProjeto([
    reg({ created_at: "2026-12-05T10:00:00.000Z" }), reg({ kind: "followup" }),
    reg({ created_at: "2026-12-01T10:00:00.000Z" }), reg({ project_id: "p2" }),
  ], "p1").length === 2);
  check("ultimoRegistroPorProjeto por projeto", ultimoRegistroPorProjeto([
    reg({}), reg({ project_id: "p2" }), reg({ kind: "nota" }),
  ]).size === 2);
  // Projeto sem nome nos dados: rótulo genérico, sem inventar cliente.
  const semProjeto = lembretesRegistroComercial({ registros: [reg({ project_id: "p9" })], projetos, hoje: HOJE });
  check("projeto desconhecido: 'Projeto'", semProjeto[0]?.titulo === "Próximo passo comercial — Projeto", semProjeto);
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
