// Teste do aviso da escolha em Compras e do filtro da lista de compras
// (src/lib/opcoes.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/opcoes.ts src/lib/pricing.ts src/lib/gestao.ts src/lib/test-compras-escolha.ts --outDir /tmp/compras-teste --module commonjs --target es2020
// Rodar: node /tmp/compras-teste/test-compras-escolha.js
import { filtrarListaCompras, avisosEscolha, resumoEscolha, type EscolhaRegistrada, type OpcaoOrcamento } from "./opcoes";
import { DEFAULT_PARAMS, Room } from "./pricing";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// Dados do teste em produção de 5 dez 2026: projeto "Cozinha Planejada
// — Teste", proposta v1 aceita como Opção B sem montagem, R$ 20.422.
const cozinhaA: Room = { n: "Cozinha", ml: 6, ac: "MDF BP branco ou cinza", fp: false, led: false, gav: 4 };
const cozinhaB: Room = { n: "Cozinha", ml: 6, ac: "MDF AD amadeirado", fp: false, led: false, gav: 4 };
const opcoes: OpcaoOrcamento[] = [
  { id: "A", nome: "Opção A", rooms: [cozinhaA], params: DEFAULT_PARAMS, comMontagem: true, descontoSemMontagem: 20 },
  { id: "B", nome: "Opção B — acabamento amadeirado", rooms: [cozinhaB], params: DEFAULT_PARAMS, comMontagem: false, descontoSemMontagem: 20 },
];
const escolhaB = { opcao: "B" as const, comMontagem: false, por: "Cliente Teste Muse", em: "2026-12-05T23:52:00.000Z", opcoes };
const escolhaA = { opcao: "A" as const, comMontagem: true, por: "Cliente Teste Muse", em: "2026-12-05T23:52:00.000Z", opcoes };

// Grupos como os da importação: chapas das duas famílias, ferragem e fita.
const grupos = [
  { materialName: "MDF BP Carvalho", type: "chapa", sheets: 2 },
  { materialName: "MDF AD amadeirado", type: "chapa", sheets: 3 },
  { materialName: "Dobradiça caneco 35mm", type: "ferragem", sheets: 0 },
  { materialName: "Fita de borda branca 22mm", type: "fita", sheets: 0 },
  { materialName: "MDF cru", type: "chapa", sheets: 1 },
];

// 1 · Com a escolha B (amadeirado): só a chapa BP fica fora.
{
  const { dentro, fora } = filtrarListaCompras(grupos, escolhaB);
  check("escolha B: BP fora", fora.length === 1 && fora[0].item.materialName === "MDF BP Carvalho", fora);
  check("escolha B: motivo diz a família", fora[0]?.motivo.includes("BP") ?? false, fora[0]?.motivo);
  check("escolha B: AD dentro", dentro.some(g => g.materialName === "MDF AD amadeirado"));
  check("escolha B: ferragem e fita entram sempre", dentro.some(g => g.type === "ferragem") && dentro.some(g => g.type === "fita"));
  check("escolha B: sem família identificável entra (nunca excluir por dúvida)", dentro.some(g => g.materialName === "MDF cru"));
}

// 2 · Com a escolha A (BP): o inverso — AD fora, BP dentro.
{
  const { dentro, fora } = filtrarListaCompras(grupos, escolhaA);
  check("escolha A: AD fora", fora.length === 1 && fora[0].item.materialName === "MDF AD amadeirado", fora);
  check("escolha A: BP dentro", dentro.some(g => g.materialName === "MDF BP Carvalho"));
}

// 3 · Sem escolha registrada: entra tudo, como antes.
{
  const { dentro, fora } = filtrarListaCompras(grupos, null);
  check("sem escolha: tudo dentro", dentro.length === grupos.length && fora.length === 0, { dentro: dentro.length, fora: fora.length });
}

// 4 · Escolha sem ambientes na opção: não dá para filtrar, entra tudo.
{
  const { dentro, fora } = filtrarListaCompras(grupos, { opcao: "B", opcoes: [] });
  check("escolha sem ambientes: tudo dentro", dentro.length === grupos.length && fora.length === 0);
}

// 5 · O texto do aviso é o mesmo da aba Orçamento.
{
  check("resumo da escolha B", resumoEscolha(escolhaB, opcoes) === "Opção B — acabamento amadeirado · sem montagem", resumoEscolha(escolhaB, opcoes));
}

// Avisos em Gestão › Compras.
const registrada: EscolhaRegistrada = { projectId: "b79ff152-b052-47ca-8b8d-aec0c26f9931", projectName: "Cozinha Planejada — Teste", escolha: escolhaB, opcoes };
const outra: EscolhaRegistrada = { projectId: "de84ea44-650d-419c-8daa-ba3840a612b3", projectName: "Cliente Teste Muse — Cozinha", escolha: escolhaA, opcoes };
const escolhas = [registrada, outra];

// 6 · Com o projeto filtrado: o aviso aparece mesmo sem nenhuma compra.
{
  const a = avisosEscolha(escolhas, { projetoId: registrada.projectId, busca: "", projetosNaLista: [] });
  check("projeto filtrado: aviso aparece sem compras", a.length === 1 && a[0].projectId === registrada.projectId, a);
}

// 7 · Sem filtro: aparecem os avisos dos projetos que estão na lista.
{
  const a = avisosEscolha(escolhas, { projetoId: null, busca: "", projetosNaLista: [outra.projectId] });
  check("sem filtro: só o projeto da lista", a.length === 1 && a[0].projectId === outra.projectId, a);
}

// 8 · Sem filtro e sem compras: a busca pelo nome do projeto mostra o aviso
// (o fluxo do teste em produção, que buscou "Cozinha Planejada" e não achou nada).
{
  const a = avisosEscolha(escolhas, { projetoId: null, busca: "Cozinha Planejada", projetosNaLista: [] });
  check("busca pelo nome: aviso aparece sem compras", a.length === 1 && a[0].projectId === registrada.projectId, a);
}

// 9 · Busca que não casa com nenhum projeto: nenhum aviso (nada inventado).
{
  const a = avisosEscolha(escolhas, { projetoId: null, busca: "armário", projetosNaLista: [] });
  check("busca sem casa: nenhum aviso", a.length === 0, a);
}

// 10 · Projeto sem escolha registrada: nunca aparece.
{
  const a = avisosEscolha([], { projetoId: registrada.projectId, busca: "", projetosNaLista: [] });
  check("sem escolha gravada: nenhum aviso", a.length === 0, a);
}

console.log(`\n${ok} ok, ${fail} falhou`);
if (fail) process.exit(1);
