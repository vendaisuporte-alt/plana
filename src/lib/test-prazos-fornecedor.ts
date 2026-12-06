// Teste das regras de memória de prazos de fornecedor
// (src/lib/prazos-fornecedor.ts) — roda em Node puro.
// Compilar: ./node_modules/.bin/tsc src/lib/prazos-fornecedor.ts src/lib/test-prazos-fornecedor.ts --outDir /tmp/pf-teste --module commonjs --target es2020
// Rodar: node /tmp/pf-teste/test-prazos-fornecedor.js
import {
  prazoMedioReal, atrasoEntrega, sugerirPrazo, resumoAtrasos,
  textoPrazoMedio, textoAtrasosRepetidos, textoAtrasoEntrega,
  duracaoEntrega, somarDias, HISTORICO_CURTO_MIN,
} from "./prazos-fornecedor";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// 1 · Média de N entregas.
{
  const r = prazoMedioReal([
    { pedido_em: "2026-11-01", recebido_em: "2026-11-06T12:00:00.000Z", status: "recebido" },
    { pedido_em: "2026-11-10", recebido_em: "2026-11-17T12:00:00.000Z", status: "recebido" },
    { pedido_em: "2026-11-20", recebido_em: "2026-11-26T12:00:00.000Z", status: "recebido" },
  ]);
  check("média de 5, 7 e 6 dias = 6", r.media === 6 && r.n === 3, r);
  check("3 entregas não é histórico curto", r.curto === false, r);
  check("limite do histórico curto é 3", HISTORICO_CURTO_MIN === 3);
  check("texto com 3 entregas", textoPrazoMedio(r) === "Prazo médio real: 6 dias (3 entregas)", textoPrazoMedio(r));
}

// 2 · Sem entregas: sem média, sem número inventado.
{
  const r = prazoMedioReal([]);
  check("sem entregas -> media null", r.media === null && r.n === 0, r);
  check("sem entregas -> não é curto", r.curto === false, r);
  check("texto sem histórico", textoPrazoMedio(r) === "Sem histórico de entregas", textoPrazoMedio(r));
}

// 3 · 1 entrega: a média é ela, com aviso de histórico curto.
{
  const r = prazoMedioReal([
    { pedido_em: "2026-11-01", recebido_em: "2026-11-06T12:00:00.000Z", status: "recebido" },
  ]);
  check("1 entrega -> media = ela", r.media === 5 && r.n === 1, r);
  check("1 entrega -> curto", r.curto === true, r);
  check("texto com histórico curto", textoPrazoMedio(r) === "Prazo médio real: 5 dias (1 entrega) — histórico curto", textoPrazoMedio(r));
  const r2 = prazoMedioReal([
    { pedido_em: "2026-11-01", recebido_em: "2026-11-06T12:00:00.000Z", status: "recebido" },
    { pedido_em: "2026-11-10", recebido_em: "2026-11-14T12:00:00.000Z", status: "recebido" },
  ]);
  check("2 entregas -> curto", r2.curto === true && r2.media === 5, r2);
}

// 4 · Pedido sem recebimento não entra; recebido sem pedido não entra.
{
  const r = prazoMedioReal([
    { pedido_em: "2026-11-01", recebido_em: "2026-11-06T12:00:00.000Z", status: "recebido" },
    { pedido_em: "2026-11-10", recebido_em: null, status: "pedido" },
    { pedido_em: null, recebido_em: "2026-11-20T12:00:00.000Z", status: "recebido" },
  ]);
  check("só a entrega completa entra", r.media === 5 && r.n === 1, r);
}

// 5 · Recebimento no mesmo dia conta (0 dias); antes do pedido é dado
// inconsistente e fica fora.
{
  check("mesmo dia = 0 dias", duracaoEntrega({ pedido_em: "2026-11-05", recebido_em: "2026-11-05T12:00:00.000Z" }) === 0);
  check("recebido antes do pedido = null", duracaoEntrega({ pedido_em: "2026-11-06", recebido_em: "2026-11-05T12:00:00.000Z" }) === null);
  const r = prazoMedioReal([
    { pedido_em: "2026-11-01", recebido_em: "2026-11-05T12:00:00.000Z", status: "recebido" },
    { pedido_em: "2026-11-06", recebido_em: "2026-11-05T12:00:00.000Z", status: "recebido" },
  ]);
  check("dado inconsistente fora da média", r.media === 4 && r.n === 1, r);
}

// 6 · Atraso e antecipação contra a previsão.
{
  check("3 dias de atraso", atrasoEntrega({ prazo: "2026-11-10", recebido_em: "2026-11-13T12:00:00.000Z" }) === 3);
  check("2 dias antes do previsto", atrasoEntrega({ prazo: "2026-11-10", recebido_em: "2026-11-08T12:00:00.000Z" }) === -2);
  check("no dia previsto = 0", atrasoEntrega({ prazo: "2026-11-10", recebido_em: "2026-11-10T12:00:00.000Z" }) === 0);
  check("sem previsão = null", atrasoEntrega({ prazo: null, recebido_em: "2026-11-10T12:00:00.000Z" }) === null);
  check("sem recebimento = null", atrasoEntrega({ prazo: "2026-11-10", recebido_em: null }) === null);
  check("texto 3 dias de atraso", textoAtrasoEntrega({ prazo: "2026-11-10", recebido_em: "2026-11-13T12:00:00.000Z" }) === "3 dias de atraso");
  check("texto 1 dia de atraso (singular)", textoAtrasoEntrega({ prazo: "2026-11-10", recebido_em: "2026-11-11T12:00:00.000Z" }) === "1 dia de atraso");
  check("texto antes do previsto", textoAtrasoEntrega({ prazo: "2026-11-10", recebido_em: "2026-11-08T12:00:00.000Z" }) === "2 dias antes do previsto");
  check("texto no dia previsto", textoAtrasoEntrega({ prazo: "2026-11-10", recebido_em: "2026-11-10T12:00:00.000Z" }) === "no dia previsto");
  check("texto sem medida = vazio", textoAtrasoEntrega({ prazo: null, recebido_em: "2026-11-10T12:00:00.000Z" }) === "");
}

// 7 · Sugestão de data prevista com e sem histórico.
{
  check("pedido 01/12 + 6 dias = 07/12", sugerirPrazo("2026-12-01", 6) === "2026-12-07");
  check("cruza o mês: 30/12 + 6 = 05/01", sugerirPrazo("2026-12-30", 6) === "2027-01-05");
  check("cruza o ano bissexto: 28/02/2028 + 2 = 01/03", somarDias("2028-02-28", 2) === "2028-03-01");
  check("sem média -> sem sugestão", sugerirPrazo("2026-12-01", null) === null);
  check("sem data do pedido -> sem sugestão", sugerirPrazo(null, 6) === null);
}

// 8 · Resumo de atrasos: 2 das últimas 3 atrasaram.
{
  const r = resumoAtrasos([
    { pedido_em: "2026-11-01", recebido_em: "2026-11-05T12:00:00.000Z", prazo: "2026-11-05", status: "recebido" },
    { pedido_em: "2026-11-10", recebido_em: "2026-11-20T12:00:00.000Z", prazo: "2026-11-15", status: "recebido" },
    { pedido_em: "2026-11-21", recebido_em: "2026-11-30T12:00:00.000Z", prazo: "2026-11-28", status: "recebido" },
    { pedido_em: "2026-10-01", recebido_em: "2026-10-04T12:00:00.000Z", prazo: "2026-10-03", status: "recebido" },
  ]);
  check("4 com previsão, 3 atrasadas", r.total === 4 && r.atrasadas === 3, r);
  check("últimas 3: 2 atrasadas", r.ultimas3Total === 3 && r.ultimas3Atrasadas === 2, r);
  check("texto atrasos repetidos", textoAtrasosRepetidos(r) === "2 das últimas 3 entregas atrasaram", textoAtrasosRepetidos(r));
}
{
  const r = resumoAtrasos([
    { pedido_em: "2026-11-01", recebido_em: "2026-11-05T12:00:00.000Z", prazo: "2026-11-05", status: "recebido" },
  ]);
  check("nenhuma atrasada -> sem sinal", textoAtrasosRepetidos(r) === "", textoAtrasosRepetidos(r));
}
{
  const r = resumoAtrasos([
    { pedido_em: "2026-11-01", recebido_em: "2026-11-05T12:00:00.000Z", prazo: "2026-11-03", status: "recebido" },
  ]);
  check("1 entrega e atrasou -> 'A última entrega atrasou'", textoAtrasosRepetidos(r) === "A última entrega atrasou", textoAtrasosRepetidos(r));
}
{
  const r = resumoAtrasos([
    { pedido_em: "2026-11-01", recebido_em: null, prazo: "2026-11-03", status: "pedido" },
  ]);
  check("não recebida não entra no resumo", r.total === 0 && textoAtrasosRepetidos(r) === "", r);
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
