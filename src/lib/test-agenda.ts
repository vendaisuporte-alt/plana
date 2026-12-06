// Teste da Agenda de hoje (src/lib/agenda.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/gestao.ts src/lib/pricing.ts src/lib/prazos.ts src/lib/lembretes.ts src/lib/agenda.ts src/lib/test-agenda.ts --outDir /tmp/agenda-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/agenda-teste/test-agenda.js
import { montarAgenda, MAX_AGENDA_FINANCEIRO, type ProjetoAgenda } from "./agenda";
import { brl } from "./pricing";
import type { Fluxo } from "./gestao";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// "Hoje" fixo nos testes: 06/12/2026 — o dia do teste de produção.
const HOJE = "2026-12-06";

const projetos: ProjetoAgenda[] = [
  { id: "de84ea44", name: null, title: "Cozinha", due_date: "2026-12-20", contacts: { name: "Cliente Teste Muse" } },
  { id: "b79ff152", name: "Cozinha Planejada — Teste", title: "Cozinha", due_date: "2026-12-06", contacts: { name: "Cliente Teste Muse" } },
];

const f = (over: Partial<Fluxo> & { id: string }): Fluxo => ({
  origem: "recebimento", kind: "entrada", descricao: "Entrada (50%)", categoria: "Projetos",
  valor: 13427.275, vencimento: HOJE, pago_em: null, data: HOJE, forma: null,
  project_id: "de84ea44", contact_id: null, supplier_id: null, ...over,
});

// 1 · O caso real do teste de 6 dez 2026: 3 cópias idênticas do mesmo
// cronograma em payments viram 3 linhas iguais na Agenda. Aqui, 1 item.
{
  const fluxo = [f({ id: "p1" }), f({ id: "p2" }), f({ id: "p3" })];
  const l = montarAgenda({ projetos, fluxo, hoje: HOJE });
  // O projeto b79ff152 vence hoje (due_date = hoje) e entra como prazo.
  check("3 cópias idênticas -> 1 item de recebimento", l.filter(x => x.titulo.startsWith("Receber")).length === 1, l);
  const rec = l.find(x => x.titulo.startsWith("Receber"));
  check("título é o recebimento real", rec?.titulo === `Receber: Entrada (50%) (${brl(13427.275)})`, rec);
  check("detalhe diz o projeto", rec?.detalhe?.includes("Cozinha") ?? false, rec);
  check("detalhe avisa das 3 cópias no cronograma", rec?.detalhe?.includes("3 lançamentos idênticos no cronograma") ?? false, rec);
  check("link vai para o cronograma do projeto", rec?.href === "/app/projetos/de84ea44?aba=contrato", rec);
}

// 2 · Mesmo valor e descrição, projetos diferentes: são 2 recebimentos
// reais — 2 itens, cada um identificado pelo projeto.
{
  const fluxo = [f({ id: "p1" }), f({ id: "p2", project_id: "b79ff152" })];
  const l = montarAgenda({ projetos, fluxo, hoje: HOJE }).filter(x => x.titulo.startsWith("Receber"));
  check("projetos diferentes -> 2 itens", l.length === 2, l);
  check("itens distinguidos pelo projeto", l.some(x => x.detalhe?.includes("Cozinha Planejada — Teste")) && l.some(x => (x.detalhe ?? "").includes("Cozinha") && !x.detalhe?.includes("Planejada")), l);
  check("sem aviso de cópias quando não há cópia", l.every(x => !(x.detalhe ?? "").includes("idênticos")));
}

// 3 · Fora da Agenda: pago, outro dia, outro vencimento.
{
  const fluxo = [
    f({ id: "pago", pago_em: "2026-12-06T10:00:00" }),
    f({ id: "amanha", vencimento: "2026-12-07", data: "2026-12-07" }),
    f({ id: "ontem", vencimento: "2026-12-05", data: "2026-12-05" }),
  ];
  const l = montarAgenda({ projetos, fluxo, hoje: HOJE }).filter(x => x.titulo.startsWith("Receber"));
  check("pago e de outro dia não entram", l.length === 0, l);
}

// 4 · Prazo de projeto que vence hoje entra, identificado.
{
  const l = montarAgenda({ projetos, fluxo: [], hoje: HOJE });
  check("projeto com due_date hoje entra", l.length === 1 && l[0].titulo === 'Prazo do projeto "Cozinha Planejada — Teste — Cozinha"', l);
  check("prazo leva ao projeto", l[0].href === "/app/projetos/b79ff152");
  check("projeto com due_date futuro não entra", !l.some(x => x.titulo.includes("de84ea44")));
}

// 5 · Ordem estável: embaralhar a entrada não muda a saída.
{
  const fluxo = [
    f({ id: "z", descricao: "Parcela 2/4", valor: 3356.82, vencimento: HOJE, data: HOJE }),
    f({ id: "a", descricao: "Entrada (50%)", valor: 13427.275, vencimento: HOJE, data: HOJE }),
    f({ id: "m", kind: "saida", descricao: "Compra MDF", valor: 500, vencimento: HOJE, data: HOJE, origem: "compra", project_id: null }),
  ];
  const l1 = montarAgenda({ projetos, fluxo, hoje: HOJE }).map(x => x.id);
  const l2 = montarAgenda({ projetos, fluxo: [...fluxo].reverse(), hoje: HOJE }).map(x => x.id);
  check("ordem estável entre carregamentos", JSON.stringify(l1) === JSON.stringify(l2), [l1, l2]);
}

// 6 · Limite: acima de 4 itens do financeiro, corta (depois de dedupar).
{
  const fluxo = Array.from({ length: 6 }, (_, i) => f({ id: `x${i}`, descricao: `Parcela ${i}/6`, valor: 100 + i }));
  const l = montarAgenda({ projetos, fluxo, hoje: HOJE }).filter(x => x.titulo.startsWith("Receber"));
  check("corta em 4 itens do financeiro", l.length === MAX_AGENDA_FINANCEIRO && MAX_AGENDA_FINANCEIRO === 4, l.map(x => x.id));
}

// 7 · Links: sem projeto vai para o Financeiro; lançamento de projeto
// vai para o projeto (sem ?aba=contrato — o cronograma é só do
// recebimento).
{
  const fluxo = [
    f({ id: "s1", project_id: null, descricao: "Venda avulsa" }),
    f({ id: "s2", origem: "lancamento", descricao: "Sinal", project_id: "b79ff152" }),
  ];
  const l = montarAgenda({ projetos, fluxo, hoje: HOJE }).filter(x => x.titulo.startsWith("Receber"));
  check("sem projeto -> Financeiro", l.find(x => x.id === "fluxo-s1")?.href === "/app/gestao/financeiro", l);
  check("lançamento com projeto -> projeto", l.find(x => x.id === "fluxo-s2")?.href === "/app/projetos/b79ff152", l);
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
