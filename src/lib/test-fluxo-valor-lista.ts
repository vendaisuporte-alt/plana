// Teste das regras do fluxo de valor + lista + cronograma
// (src/lib/valor-projeto.ts, src/lib/cronograma.ts, src/lib/prazos.ts)
// — roda em Node puro.
// Compilar: npx tsc src/lib/prazos.ts src/lib/gestao.ts src/lib/valor-projeto.ts src/lib/cronograma.ts src/lib/test-fluxo-valor-lista.ts --outDir /tmp/fluxo-valor-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/fluxo-valor-teste/test-fluxo-valor-lista.js
import { valorProjeto, quoteDeReferencia, linhaResumoProjeto } from "./valor-projeto";
import { montarCronograma, deveGerarCronograma, agruparPagamentos, totaisCronograma } from "./cronograma";
import { parseDataBR, dataISOValida } from "./prazos";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}
/** "R$ 23.645,45" do brl2 usa espaço inquebrável após o R$ — normaliza. */
const norm = (s: string) => s.replace(/\u00a0/g, " ");

// 1 · Valor do projeto: calculado do orçamento/proposta, nunca digitado.
{
  // Projeto sem orçamento não tem valor: "Sem orçamento", nunca R$ 0.
  const sem = valorProjeto({});
  check("sem orçamento: valor null", sem.valor === null, sem);
  check("sem orçamento: origem sem-orcamento", sem.origem === "sem-orcamento", sem);
  check("sem orçamento: rótulo", sem.rotulo === "Sem orçamento", sem);
  // Um valor digitado antigo (projects.value) NÃO entra na conta.
  const comDigitado = valorProjeto({ quote: null });
  check("valor digitado sem proposta continua sem valor", comDigitado.valor === null, comDigitado);
  // Orçamento enviado vira o valor do projeto.
  const orc = valorProjeto({ quote: { total: 23645.45, status: "enviada", version: 1 } });
  check("orçamento enviado vira valor do projeto", orc.valor === 23645.45 && orc.origem === "orcamento" && orc.rotulo === "Orçamento", orc);
  // Proposta aceita vira o valor do projeto (o caso do José: R$ 23.645,45).
  const ace = valorProjeto({ quote: { total: 23645.45, status: "aprovada", version: 1 } });
  check("proposta aceita vira valor do projeto", ace.valor === 23645.45 && ace.origem === "proposta-aceita" && ace.rotulo === "Proposta aceita", ace);
  // Total zero ou negativo não é valor.
  check("total 0 = sem orçamento", valorProjeto({ quote: { total: 0, status: "enviada" } }).valor === null);
  check("total negativo = sem orçamento", valorProjeto({ quote: { total: -100, status: "enviada" } }).valor === null);
  // Aditivos aprovados somam ao valor.
  const comAd = valorProjeto({ quote: { total: 23645.45, status: "aprovada" }, aditivosAprovados: 1500 });
  check("aditivo aprovado soma ao valor", comAd.valor === 25145.45, comAd);
  // A proposta de referência é a aceita; senão, a de maior versão.
  const ref = quoteDeReferencia([
    { total: 18000, status: "enviada", version: 1 },
    { total: 23645.45, status: "aprovada", version: 2 },
    { total: 25000, status: "enviada", version: 3 },
  ]);
  check("referência prefere a aceita", ref?.total === 23645.45, ref);
  const ref2 = quoteDeReferencia([
    { total: 18000, status: "enviada", version: 1 },
    { total: 23645.45, status: "enviada", version: 2 },
  ]);
  check("sem aceita, referência é a maior versão", ref2?.total === 23645.45, ref2);
  check("sem propostas, referência null", quoteDeReferencia([]) === null);
}

// 2 · Linha de resumo do cartão (lista vertical): no máximo valor +
// próximo recebimento, numa só linha; sem parcelas, sem detalhamento.
{
  const linha = norm(linhaResumoProjeto({
    quote: { total: 23645.45, status: "aprovada" },
    proximoRecebimento: { valor: 11822.73, vencimento: "2027-01-06" },
  }));
  check("linha do cartão: valor + próx. recebimento", linha === "R$ 23.645,45 · próx. recebimento R$ 11.822,73 em 06/01/2027", linha);
  const soValor = norm(linhaResumoProjeto({ quote: { total: 23645.45, status: "enviada" } }));
  check("linha do cartão sem recebimento: só o valor", soValor === "R$ 23.645,45", soValor);
  check("linha do cartão sem orçamento", linhaResumoProjeto({}) === "Sem orçamento");
  check("linha do cartão não detalha parcelas", !norm(linhaResumoProjeto({
    quote: { total: 23645.45, status: "aprovada" },
    proximoRecebimento: { valor: 2955.68, vencimento: "2027-01-06" },
  })).includes("Parcela"));
}

// 3 · Cronograma: só gera quando não existe; entrada + parcelas
// somam EXATAMENTE o total; vencimentos mensais no mesmo dia.
{
  check("deve gerar sem cronograma", deveGerarCronograma([]) === true);
  check("não gera com cronograma existente", deveGerarCronograma([{ id: "x" }]) === false);
  check("não gera com null", deveGerarCronograma(null) === true);
  // Caso do José (total R$ 23.645,45, aceite em 06/12/2026).
  const jose = montarCronograma(23645.45, "2026-12-06");
  check("cronograma tem 5 linhas", jose.length === 5, jose);
  check("entrada é 50% arredondada (R$ 11.822,73)", jose[0].valor === 11822.73 && jose[0].descricao === "Entrada (50%)" && jose[0].vencimento === "2026-12-06", jose[0]);
  check("parcelas são R$ 2.955,68", jose.slice(1).every(l => l.valor === 2955.68), jose.slice(1));
  const somaJose = jose.reduce((s, l) => s + l.valor, 0);
  check("entrada + parcelas somam exatamente o total", Math.abs(somaJose - 23645.45) < 1e-9, somaJose);
  check("vencimentos mensais no mesmo dia (06/01..06/04)",
    jose.map(l => l.vencimento).join(",") === "2026-12-06,2027-01-06,2027-02-06,2027-03-06,2027-04-06", jose.map(l => l.vencimento));
  // Caso do projeto de84ea44 (R$ 26.854,55): a última parcela absorve
  // o centavo — 13.427,28 + 3 × 3.356,82 + 3.356,81 = 26.854,55.
  const outro = montarCronograma(26854.55, "2026-12-06");
  check("última parcela ajusta o centavo (R$ 3.356,81)", outro[4].valor === 3356.81, outro[4]);
  const somaOutro = outro.reduce((s, l) => s + l.valor, 0);
  check("soma exata também com ajuste", Math.abs(somaOutro - 26854.55) < 1e-9, somaOutro);
  // Mês curto: 31/01 trava em 28/02 (2027 não é bissexto).
  const curto = montarCronograma(1000, "2027-01-31");
  check("31/01 -> parcela em 28/02", curto[1].vencimento === "2027-02-28", curto[1]);
  check("31/01 -> 2ª parcela volta a 31/03", curto[2].vencimento === "2027-03-31", curto[2]);
  // Total inválido não gera nada.
  check("total 0 não gera cronograma", montarCronograma(0, "2026-12-06").length === 0);
  check("total null não gera cronograma", montarCronograma(null, "2026-12-06").length === 0);
}

// 4 · Agrupamento do cronograma triplicado (projeto de84ea44: 15
// linhas, 3 cópias de cada parcela) + totais sem inflar.
{
  // Valores crus do banco (sem arredondar): 13.427,275 + 4 × 3.356,81875.
  const triplicado = [];
  const base = [
    { descricao: "Entrada (50%)", valor: 13427.275, vencimento: "2026-12-06", status: "pendente" },
    { descricao: "Parcela 1/4", valor: 3356.81875, vencimento: "2027-01-05", status: "pendente" },
    { descricao: "Parcela 2/4", valor: 3356.81875, vencimento: "2027-02-04", status: "pendente" },
    { descricao: "Parcela 3/4", valor: 3356.81875, vencimento: "2027-03-06", status: "pendente" },
    { descricao: "Parcela 4/4", valor: 3356.81875, vencimento: "2027-04-05", status: "pendente" },
  ];
  for (let c = 0; c < 3; c++) for (const b of base) triplicado.push({ id: `p${c}-${b.descricao}`, ...b });
  const grupos = agruparPagamentos(triplicado as any);
  check("15 linhas triplicadas viram 5 grupos", grupos.length === 5, grupos.length);
  check("cada grupo tem 3 cópias", grupos.every(g => g.copias === 3), grupos);
  check("valor do grupo é 1 parcela (não 3×)", grupos[0].valor === 13427.28 && grupos[1].valor === 3356.82, grupos.slice(0, 2));
  // O valor do projeto NÃO é a soma das linhas: é a proposta aceita.
  const somaCrua = triplicado.reduce((s, p) => s + Number(p.valor), 0);
  check("soma crua das 15 linhas é 3× o valor (o bug)", Math.abs(somaCrua - 3 * 26854.55) < 0.01, somaCrua);
  const tot = totaisCronograma(grupos, { valorProjeto: 26854.55, hoje: "2026-12-06" });
  check("falta receber é o valor menos o recebido (não 3×)", tot.falta === 26854.55, tot);
  check("cópias a mais contadas", tot.copiasAMais === 10, tot);
  // Com a entrada paga (caso do José, 1 cópia), recebido e falta batem.
  const josePay = montarCronograma(23645.45, "2026-12-06").map((l, i) => ({
    id: `j${i}`, descricao: l.descricao, valor: l.valor, vencimento: l.vencimento,
    status: i === 0 ? "pago" : "pendente", pago_em: i === 0 ? "2026-12-06T23:00:00.000Z" : null, forma: "Pix",
  }));
  const gJose = agruparPagamentos(josePay as any);
  const tJose = totaisCronograma(gJose, { valorProjeto: 23645.45, hoje: "2026-12-06" });
  check("José: já entrou R$ 11.822,73", tJose.recebido === 11822.73, tJose);
  check("José: falta receber R$ 11.822,72 (não 11.823)", tJose.falta === 11822.72, tJose);
  check("José: sem duplicata", tJose.copiasAMais === 0, tJose);
}

// 5 · Data digitada: 20/01/2027 nunca vira ano 0002.
{
  check("20/01/2027 -> 2027-01-20", parseDataBR("20/01/2027") === "2027-01-20", parseDataBR("20/01/2027"));
  check("20/01/0002 rejeitado (ano 0002)", parseDataBR("20/01/0002") === null, parseDataBR("20/01/0002"));
  check("ano com 2 dígitos rejeitado", parseDataBR("20/01/27") === null);
  check("dia 32 rejeitado", parseDataBR("32/01/2027") === null);
  check("mês 13 rejeitado", parseDataBR("20/13/2027") === null);
  check("29/02/2027 rejeitado (não bissexto)", parseDataBR("29/02/2027") === null);
  check("29/02/2028 aceito (bissexto)", parseDataBR("29/02/2028") === "2028-02-29");
  check("ISO colada também vale", parseDataBR("2027-01-20") === "2027-01-20");
  check("vazio rejeitado", parseDataBR("") === null);
  check("lixo rejeitado", parseDataBR("qualquer") === null);
  check("dataISOValida aceita 2027-01-20", dataISOValida("2027-01-20") === true);
  check("dataISOValida rejeita ano 0002", dataISOValida("0002-01-20") === false);
  check("dataISOValida rejeita ano 1999", dataISOValida("1999-01-20") === false);
  check("dataISOValida rejeita 2027-02-30", dataISOValida("2027-02-30") === false);
}

console.log(`\n${ok} ok, ${fail} falhou`);
if (fail) process.exit(1);
