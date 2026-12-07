// Teste das regras de prazo (src/lib/prazos.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/prazos.ts src/lib/test-prazos.ts --outDir /tmp/prazos-teste --module commonjs --target es2020
// Rodar: node /tmp/prazos-teste/test-prazos.js
import { estadoPrazo, fmtDataBR, dataBRDeTimestamp, textoPrazo, classePrazo, relevanteNoHoje, LIMITE_ALERTA_DIAS, hojeLocal } from "./prazos";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// "Hoje" fixo nos testes: 06/12/2026.
const HOJE = "2026-12-06";

// 1 · No prazo: faltam mais de 7 dias.
{
  const e = estadoPrazo({ planejada: "2026-12-14", stage: "producao" }, HOJE);
  check("8 dias -> no-prazo", e.estado === "no-prazo" && e.dias === 8, e);
  check("no-prazo usa a planejada", e.estado === "no-prazo" && e.origem === "planejada", e);
  check("no-prazo é verde", classePrazo(e) === "g");
  check("no-prazo não entra no Hoje", !relevanteNoHoje(e));
  check("texto no-prazo", textoPrazo(e) === "No prazo — faltam 8 dias", textoPrazo(e));
}

// 2 · Em alerta: 7 dias, 1 dia, hoje.
{
  const e7 = estadoPrazo({ planejada: "2026-12-13", stage: "producao" }, HOJE);
  check("7 dias -> alerta (limite)", e7.estado === "alerta" && e7.dias === 7, e7);
  check("limite é 7 dias", LIMITE_ALERTA_DIAS === 7);
  const e1 = estadoPrazo({ planejada: "2026-12-07", stage: "aprovado" }, HOJE);
  check("1 dia -> alerta", e1.estado === "alerta" && e1.dias === 1, e1);
  check("texto alerta 1 dia (singular)", textoPrazo(e1) === "Em alerta — falta 1 dia", textoPrazo(e1));
  const e0 = estadoPrazo({ planejada: "2026-12-06", stage: "producao" }, HOJE);
  check("hoje -> alerta", e0.estado === "alerta" && e0.dias === 0, e0);
  check("texto alerta hoje", textoPrazo(e0) === "Em alerta — entrega hoje", textoPrazo(e0));
  check("alerta é amarelo", classePrazo(e7) === "y");
  check("alerta entra no Hoje", relevanteNoHoje(e7));
}

// 3 · Em atraso: 1 dia, 30 dias.
{
  const e1 = estadoPrazo({ planejada: "2026-12-05", stage: "producao" }, HOJE);
  check("1 dia de atraso", e1.estado === "atraso" && e1.dias === 1, e1);
  check("texto atraso 1 dia (singular)", textoPrazo(e1) === "Em atraso — 1 dia", textoPrazo(e1));
  const e30 = estadoPrazo({ planejada: "2026-11-06", stage: "orcamento" }, HOJE);
  check("30 dias de atraso", e30.estado === "atraso" && e30.dias === 30, e30);
  check("texto atraso 30 dias", textoPrazo(e30) === "Em atraso — 30 dias", textoPrazo(e30));
  check("atraso é vermelho", classePrazo(e30) === "r");
  check("atraso entra no Hoje", relevanteNoHoje(e30));
}

// 4 · Projeto entregue com data passada: nunca em atraso.
{
  const e = estadoPrazo({ planejada: "2026-11-06", stage: "posvenda" }, HOJE);
  check("posvenda com data passada -> entregue", e.estado === "entregue", e);
  check("entregue não entra no Hoje", !relevanteNoHoje(e));
  check("entregue não tem selo", classePrazo(e) === "");
  check("texto entregue", textoPrazo(e) === "Entregue", textoPrazo(e));
}

// 5 · Sem data: sem sinalizador, sem inventar data.
{
  const e = estadoPrazo({ planejada: null, desejada: null, stage: "lead" }, HOJE);
  check("sem data -> sem-data", e.estado === "sem-data", e);
  check("sem-data não tem selo", classePrazo(e) === "");
  check("sem-data não entra no Hoje", !relevanteNoHoje(e));
  check("sem-data não tem texto", textoPrazo(e) === "");
}

// 6 · Data desejada como fallback, com origem marcada.
{
  const e = estadoPrazo({ planejada: null, desejada: "2026-12-10", stage: "producao" }, HOJE);
  check("sem planejada usa a desejada", e.estado === "alerta" && e.origem === "desejada" && e.dias === 4, e);
  const e2 = estadoPrazo({ planejada: "2026-12-20", desejada: "2026-12-10", stage: "producao" }, HOJE);
  check("planejada vence a desejada", e2.estado === "no-prazo" && e2.origem === "planejada" && e2.dias === 14, e2);
}

// 7 · Etapa instalacao com data passada: entrega em andamento, ainda em atraso.
{
  const e = estadoPrazo({ planejada: "2026-12-05", stage: "instalacao" }, HOJE);
  check("instalacao com data passada -> atraso", e.estado === "atraso", e);
}

// 8 · Formatação de data em pt-BR sem cair no fuso UTC.
{
  check("fmtDataBR 20/12/2026", fmtDataBR("2026-12-20") === "20/12/2026", fmtDataBR("2026-12-20"));
  check("fmtDataBR 06/12/2026", fmtDataBR("2026-12-06") === "06/12/2026");
  // hojeLocal devolve a data de hoje no formato certo (o valor exato
  // depende do dia em que o teste roda).
  check("hojeLocal tem formato YYYY-MM-DD", /^\d{4}-\d{2}-\d{2}$/.test(hojeLocal()), hojeLocal());
}

// 9 · Data de timestamptz em pt-BR no fuso America/Sao_Paulo.
// Bug do teste de estoque de 6 dez 2026: movimentação feita em
// 06/12 às 21:38 -03 aparecia como 07/12, porque a tela fatiava o
// created_at (devolvido em UTC) com .slice(0, 10).
{
  check("caso real: 07/12 00:38 UTC -> 06/12/2026", dataBRDeTimestamp("2026-12-07T00:38:12+00:00") === "06/12/2026", dataBRDeTimestamp("2026-12-07T00:38:12+00:00"));
  check("mesmo instante com offset -03 -> 06/12/2026", dataBRDeTimestamp("2026-12-06T21:38:12-03:00") === "06/12/2026");
  check("07/12 02:00 UTC é 06/12 23:00 -03", dataBRDeTimestamp("2026-12-07T02:00:00Z") === "06/12/2026", dataBRDeTimestamp("2026-12-07T02:00:00Z"));
  check("07/12 15:00 UTC é 07/12 12:00 -03", dataBRDeTimestamp("2026-12-07T15:00:00Z") === "07/12/2026");
  check("meia-noite UTC do dia 7 é 21:00 do dia 6 -03", dataBRDeTimestamp("2026-12-07T00:00:00Z") === "06/12/2026");
  check("meia-noite UTC do dia 6 é 21:00 do dia 5 -03", dataBRDeTimestamp("2026-12-06T00:00:00Z") === "05/12/2026");
  check("data pura não passa por fuso", dataBRDeTimestamp("2026-12-06") === "06/12/2026");
  check("vazio -> -", dataBRDeTimestamp(null) === "-" && dataBRDeTimestamp("") === "-");
  check("inválido -> -", dataBRDeTimestamp("não é data") === "-");
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
