// Teste dos lembretes inteligentes do Hoje (src/lib/lembretes.ts) —
// roda em Node puro.
// Compilar: npx tsc src/lib/prazos.ts src/lib/pricing.ts src/lib/gestao.ts src/lib/followup.ts src/lib/registro-comercial.ts src/lib/lembretes.ts src/lib/test-lembretes.ts --outDir /tmp/lembretes-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/lembretes-teste/test-lembretes.js
import { diasDeAtraso } from "./prazos";
import {
  resumoPrazos, lembretesContrato, lembretesFornecedor, resumoFinanceiro,
  montarAtencao, rotuloProjeto, resumoHoje, MAX_ITENS_GRUPO, ETAPAS_CONTRATO,
  type ProjetoLembrete, type ContratoLembrete, type CompraLembrete, type FluxoLembrete,
} from "./lembretes";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// "Hoje" fixo nos testes: 06/12/2026.
const HOJE = "2026-12-06";

const p = (over: Partial<ProjetoLembrete> & { id: string }): ProjetoLembrete => ({ ...over });

// 1 · diasDeAtraso: 0 quando não venceu, N quando venceu.
{
  check("não vencida -> 0", diasDeAtraso("2026-12-06", HOJE) === 0);
  check("futura -> 0", diasDeAtraso("2026-12-20", HOJE) === 0);
  check("ontem -> 1", diasDeAtraso("2026-12-05", HOJE) === 1);
  check("5 dias -> 5", diasDeAtraso("2026-12-01", HOJE) === 5);
}

// 2 · resumoPrazos reusa o sinalizador do PR #36.
{
  const r = resumoPrazos([
    p({ id: "a", stage: "aprovado", delivery_date: "2026-12-04" }),
    p({ id: "b", stage: "producao", delivery_date: "2026-12-09" }),
    p({ id: "c", stage: "orcamento", due_date: "2026-12-20" }),
    p({ id: "d", stage: "posvenda", delivery_date: "2026-12-01" }),
    p({ id: "e", stage: "lead" }),
  ], HOJE);
  check("1 em atraso", r.atraso === 1, r);
  check("1 em alerta", r.alerta === 1, r);
  check("menor alerta 3 dias", r.menorAlerta === 3, r);
  check("no prazo e pós-venda não contam", resumoPrazos([p({ id: "c", stage: "orcamento", due_date: "2026-12-20" })], HOJE).atraso === 0);
  const vazio = resumoPrazos([], HOJE);
  check("sem projetos -> zero e menorAlerta null", vazio.atraso === 0 && vazio.alerta === 0 && vazio.menorAlerta === null, vazio);
}

// 3 · Contratos sem assinar.
{
  const projetos = [
    p({ id: "ap1", name: "Cozinha A", title: "Cozinha", stage: "aprovado" }),
    p({ id: "ap2", name: "Quarto B", title: "Quarto", stage: "aprovado" }),
    p({ id: "pr1", name: "Sala C", title: "Sala", stage: "producao" }),
    p({ id: "ld1", name: "Banheiro D", title: "Banheiro", stage: "lead" }),
    p({ id: "or1", name: "Escritório E", title: "Escritório", stage: "orcamento" }),
  ];
  const contratos: ContratoLembrete[] = [
    { project_id: "ap2", status: "gerado" },
    { project_id: "pr1", status: "assinado" },
  ];
  const l = lembretesContrato(projetos, contratos);
  check("2 lembretes (ap1 sem contrato, ap2 não assinado)", l.length === 2, l.map(x => x.id));
  const ap1 = l.find(x => x.id === "contrato-ap1");
  check("sem contrato -> 'ainda não gerado'", ap1?.detalhe === "Contrato ainda não gerado", ap1);
  const ap2 = l.find(x => x.id === "contrato-ap2");
  check("com contrato -> 'aguardando assinatura'", ap2?.detalhe === "Contrato gerado, aguardando assinatura", ap2);
  check("produção com assinado não lembra", !l.some(x => x.id === "contrato-pr1"));
  check("lead e orçamento não contam", !l.some(x => x.id === "contrato-ld1" || x.id === "contrato-or1"));
  check("link vai para a aba Contrato do projeto", ap1?.href === "/app/projetos/ap1?aba=contrato");
  check("cor é atenção (amarelo)", l.every(x => x.cor === "y"));
  check("consulta falhou (null) -> silêncio, sem falso positivo", lembretesContrato(projetos, null).length === 0);
  check("etapas do contrato começam no aprovado", (ETAPAS_CONTRATO as readonly string[]).includes("aprovado") && !(ETAPAS_CONTRATO as readonly string[]).includes("orcamento"));
}

// 4 · Fornecedor com prazo vencido e sem recebido.
{
  const compras: CompraLembrete[] = [
    { id: "c1", item: "MDF BP Branco", prazo: "2026-12-01", status: "pedido", suppliers: { name: "Madeireira São José" }, projects: { name: "Cozinha A", title: "Cozinha" } },
    { id: "c2", item: "Dobradiças", prazo: "2026-12-03", status: "a_comprar", suppliers: { name: "Ferragens Silva" }, projects: null },
    { id: "c3", item: "Fita de borda", prazo: "2026-12-01", status: "recebido", suppliers: { name: "Madeireira São José" }, projects: null },
    { id: "c4", item: "Puxadores", prazo: "2026-12-20", status: "pedido", suppliers: { name: "Ferragens Silva" }, projects: null },
    { id: "c5", item: "Parafusos", prazo: null, status: "pedido", suppliers: { name: "Ferragens Silva" }, projects: null },
  ];
  const l = lembretesFornecedor(compras, HOJE);
  check("2 lembretes (c1 e c2)", l.length === 2, l.map(x => x.id));
  check("o mais atrasado primeiro (c1, 5 dias)", l[0].id === "fornecedor-c1", l[0]);
  check("detalhe tem fornecedor, projeto e dias", l[0].detalhe === "Madeireira São José · Cozinha A — Cozinha · 5 dias de atraso", l[0].detalhe);
  check("recebido não conta, mesmo com prazo vencido", !l.some(x => x.id === "fornecedor-c3"));
  check("prazo futuro não conta", !l.some(x => x.id === "fornecedor-c4"));
  check("sem prazo não conta", !l.some(x => x.id === "fornecedor-c5"));
  check("cor é urgente (vermelho)", l.every(x => x.cor === "r"));
  check("link vai para Compras", l.every(x => x.href === "/app/gestao/compras"));
}

// 5 · Contas a pagar vencidas e não pagas (e pagas não contam).
{
  const fluxo: FluxoLembrete[] = [
    { kind: "saida", vencimento: "2026-12-01", pago_em: null, valor: 500 },
    { kind: "saida", vencimento: "2026-12-05", pago_em: null, valor: "734.10" },
    { kind: "saida", vencimento: "2026-12-01", pago_em: "2026-12-02T10:00:00Z", valor: 999 },
    { kind: "saida", vencimento: "2026-12-20", pago_em: null, valor: 100 },
    { kind: "entrada", vencimento: "2026-12-02", pago_em: null, valor: 2000 },
    { kind: "entrada", vencimento: "2026-12-01", pago_em: "2026-12-01T10:00:00Z", valor: 300 },
  ];
  const r = resumoFinanceiro(fluxo, HOJE);
  check("2 contas vencidas", r.contas.qtd === 2, r.contas);
  check("total das contas R$ 1234,10", Math.abs(r.contas.total - 1234.10) < 0.001, r.contas);
  check("maior atraso das contas 5 dias", r.contas.maiorAtraso === 5, r.contas);
  check("1 recebimento vencido", r.recebimentos.qtd === 1, r.recebimentos);
  check("total do recebimento R$ 2000", r.recebimentos.total === 2000, r.recebimentos);
  check("paga não conta (nem vencida)", resumoFinanceiro([{ kind: "saida", vencimento: "2026-12-01", pago_em: "2026-12-02", valor: 1 }], HOJE).contas.qtd === 0);
  check("nada vencido -> zero", resumoFinanceiro([], HOJE).contas.qtd === 0 && resumoFinanceiro([], HOJE).recebimentos.qtd === 0);
  // Sem vencimento (compra vinda de NF sem vencimento — migration 0020):
  // nunca é vencida, então nunca entra no lembrete do Hoje.
  check("sem vencimento não é vencida", resumoFinanceiro([{ kind: "saida", vencimento: null, pago_em: null, valor: 1438.1 }], HOJE).contas.qtd === 0);
  check("sem vencimento não entra no recebimento vencido", resumoFinanceiro([{ kind: "entrada", vencimento: null, pago_em: null, valor: 500 }], HOJE).recebimentos.qtd === 0);
}

// 6 · montarAtencao: ordem, resumo e silêncio.
{
  const args = {
    projetos: [
      p({ id: "a", name: "Cozinha A", title: "Cozinha", stage: "aprovado", delivery_date: "2026-12-04" }),
      p({ id: "b", name: "Quarto B", title: "Quarto", stage: "aprovado", delivery_date: "2026-12-09" }),
      p({ id: "c", name: "Sala C", title: "Sala", stage: "aprovado" }),
    ],
    contratos: [{ project_id: "c", status: "gerado" }] as ContratoLembrete[],
    compras: [{ id: "c1", item: "MDF", prazo: "2026-12-01", status: "pedido", suppliers: { name: "Madeireira" }, projects: null }] as CompraLembrete[],
    fluxo: [{ kind: "saida", vencimento: "2026-12-01", pago_em: null, valor: 100 }] as FluxoLembrete[],
    hoje: HOJE,
  };
  const l = montarAtencao(args);
  const tipos = l.map(x => x.tipo);
  check("ordem: prazo-atraso, conta, fornecedor, prazo-alerta, contrato", JSON.stringify(tipos) === JSON.stringify(["prazo-atraso", "conta", "fornecedor", "prazo-alerta", "contrato", "contrato", "contrato"]), tipos);
  check("prazo-atraso é resumo (1 item, link #prazos)", l[0].titulo === "1 projeto com entrega em atraso" && l[0].href === "#prazos", l[0]);
  check("conta traz valor e maior atraso", l[1].titulo.includes("R$") && l[1].detalhe === "maior atraso: 5 dias", l[1]);
  check("contratos: a e b sem assinar; c com gerado também lembra", l.filter(x => x.tipo === "contrato").length === 3, l.filter(x => x.tipo === "contrato").map(x => x.id));
  check("tudo em dia -> lista vazia", montarAtencao({ projetos: [], contratos: [], compras: [], fluxo: [], hoje: HOJE }).length === 0);
  check("bug do PR #36: só com prazo em atraso o resumo NÃO fica vazio", montarAtencao({ projetos: [p({ id: "a", stage: "orcamento", delivery_date: "2026-12-04" })], contratos: [], compras: [], fluxo: [], hoje: HOJE }).length === 1);
}

// 7 · Limite por grupo: acima de 5, linha "e mais N…".
{
  const compras: CompraLembrete[] = Array.from({ length: 7 }, (_, i) => ({
    id: `c${i}`, item: `Item ${i}`, prazo: "2026-12-01", status: "pedido",
    suppliers: { name: "Fornecedor" }, projects: null,
  }));
  const l = montarAtencao({ projetos: [], contratos: [], compras, fluxo: [], hoje: HOJE });
  check("7 atrasadas -> 5 linhas + 'e mais 2 entregas atrasadas'", l.length === 6 && l[5].titulo === "e mais 2 entregas atrasadas", l.map(x => x.titulo));
  check("limite é 5", MAX_ITENS_GRUPO === 5);
}

// 8 · Rótulo do projeto (achado do teste de 6 dez 2026): sempre o nome
// do projeto, nunca o nome do cliente no lugar do nome.
{
  check("com nome -> 'nome — ambiente'", rotuloProjeto({ name: "Cozinha Planejada — Teste", title: "Cozinha" }) === "Cozinha Planejada — Teste — Cozinha");
  check("sem nome -> só o ambiente, sem inventar cliente", rotuloProjeto({ name: null, title: "Cozinha" }) === "Cozinha");
  check("sem nome nem ambiente -> 'Projeto'", rotuloProjeto({ name: null, title: null }) === "Projeto");
  check("nome com ambiente vazio não deixa '—' solto", rotuloProjeto({ name: "Cozinha A", title: null }) === "Cozinha A");
}

// 10 · Follow-up de propostas paradas no Hoje (src/lib/followup.ts):
// só as devidas entram; as que aguardam não aparecem aqui (o dono vê
// o próximo contato na aba Orçamento). Sem propostas, nada muda.
{
  const propostas = [
    { id: "q1", project_id: "p1", status: "enviada", version: 1, total: 20000, created_at: "2026-12-01T10:00:00.000Z", project: { name: "Cozinha Planejada", title: "Cozinha" } },
    { id: "q2", project_id: "p2", status: "enviada", version: 1, total: 4417, created_at: "2026-12-05T10:00:00.000Z", project: { name: "Quarto", title: "Quarto" } },
  ];
  const l = montarAtencao({ projetos: [], contratos: [], compras: [], fluxo: [], propostas, contatosFollowup: [], hoje: HOJE });
  check("só a parada há 5 dias entra no Hoje", l.length === 1 && l[0].tipo === "followup" && l[0].id === "followup-p1", l);
  check("link do follow-up abre a aba Orçamento", l[0]?.href === "/app/projetos/p1?aba=orcamento", l[0]);
  const l2 = montarAtencao({ projetos: [], contratos: [], compras: [], fluxo: [], hoje: HOJE });
  check("sem propostas: nada de follow-up, sem quebrar", l2.length === 0);
  const l3 = montarAtencao({
    projetos: [], contratos: [], compras: [], fluxo: [], propostas,
    contatosFollowup: [{ project_id: "p1", kind: "followup-resposta", created_at: "2026-12-04T10:00:00.000Z" }],
    hoje: HOJE,
  });
  check("cliente respondeu: follow-up some do Hoje", l3.length === 0, l3);
}

// 9 · Texto do cabeçalho do Hoje (achado do teste de 6 dez 2026): "Tudo
// em dia" só depois da carga terminar sem erro e confirmar que não há
// pendência; com erro, não se afirma que está tudo em dia.
{
  check("0 itens sem erro -> 'Nada urgente por aqui.'", resumoHoje({ n: 0, erro: false }) === "Nada urgente por aqui.");
  check("1 item -> singular", resumoHoje({ n: 1, erro: false }) === "1 item pede a sua atenção");
  check("3 itens -> plural", resumoHoje({ n: 3, erro: false }) === "3 itens pedem a sua atenção");
  check("0 itens COM erro -> não diz que está tudo em dia", resumoHoje({ n: 0, erro: true }) === "Não foi possível carregar as pendências.");
  check("itens COM erro -> não diz que está tudo em dia", resumoHoje({ n: 2, erro: true }) === "Não foi possível carregar as pendências.");
}

// 11 · Registro rápido comercial no Hoje (src/lib/registro-comercial.ts):
// próximo passo vencido entra; registro depois do envio substitui o
// follow-up genérico (sem duplicar); registro anterior ao envio, não.
{
  const projetos = [p({ id: "p1", name: "Cozinha Planejada", title: "Cozinha", stage: "orcamento" })];
  const propostas = [
    { id: "q1", project_id: "p1", status: "enviada", version: 1, total: 20000, created_at: "2026-12-01T10:00:00.000Z", project: { name: "Cozinha Planejada", title: "Cozinha" } },
  ];
  const regVencido = [{
    project_id: "p1", kind: "comercial-pediu-prazo", created_at: "2026-12-03T10:00:00.000Z",
    body: "Registro comercial — Pediu prazo.\n[proximo-passo: 2026-12-05 | Retomar o contato na data combinada]",
  }];
  const l = montarAtencao({ projetos, contratos: [], compras: [], fluxo: [], propostas, contatosFollowup: [], registrosComerciais: regVencido, hoje: HOJE });
  check("próximo passo vencido entra e follow-up genérico sai (sem duplicar)",
    l.length === 1 && l[0].tipo === "comercial" && l[0].id === "comercial-p1", l);
  check("link comercial abre a aba Orçamento", l[0]?.href === "/app/projetos/p1?aba=orcamento", l[0]);

  const regFuturo = [{ ...regVencido[0], body: "[proximo-passo: 2026-12-13 | Retomar o contato na data combinada]" }];
  const l2 = montarAtencao({ projetos, contratos: [], compras: [], fluxo: [], propostas, contatosFollowup: [], registrosComerciais: regFuturo, hoje: HOJE });
  check("próximo passo futuro: nada no Hoje (nem follow-up genérico)", l2.length === 0, l2);

  const regAnterior = [{ ...regVencido[0], created_at: "2026-11-28T10:00:00.000Z" }];
  const l3 = montarAtencao({ projetos, contratos: [], compras: [], fluxo: [], propostas, contatosFollowup: [], registrosComerciais: regAnterior, hoje: HOJE });
  check("registro anterior ao envio não suprime follow-up da versão nova",
    l3.some(x => x.tipo === "followup"), l3.map(x => x.tipo));

  const l4 = montarAtencao({ projetos, contratos: [], compras: [], fluxo: [], propostas, contatosFollowup: [], hoje: HOJE });
  check("sem registros comerciais: follow-up como antes", l4.length === 1 && l4[0].tipo === "followup", l4);
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
