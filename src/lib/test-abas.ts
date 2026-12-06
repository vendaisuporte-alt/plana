// Teste da aba ativa do projeto (src/lib/abas.ts) — roda em Node puro
// (o acesso ao sessionStorage fica no componente).
// Compilar: npx tsc src/lib/test-abas.ts src/lib/abas.ts --outDir /tmp/abas-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/abas-teste/test-abas.js
import { chaveAbaProjeto, abaInicialProjeto, ABAS_PROJETO } from "./abas";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// 1 · Chave por projeto (a aba de um projeto não vaza para outro).
check("chave inclui o id do projeto", chaveAbaProjeto("proj-123") === "plana:aba-projeto:proj-123");
check("projetos diferentes têm chaves diferentes", chaveAbaProjeto("a") !== chaveAbaProjeto("b"));

// 2 · Sem aba guardada, vale a aba da etapa (o comportamento antigo).
check("lead abre em visao", abaInicialProjeto("lead", null) === "visao");
check("orcamento abre em orcamento", abaInicialProjeto("orcamento", null) === "orcamento");
check("aprovado abre em contrato", abaInicialProjeto("aprovado", null) === "contrato");
check("producao abre em producao", abaInicialProjeto("producao", null) === "producao");
check("posvenda abre em financeiro", abaInicialProjeto("posvenda", null) === "financeiro");
check("etapa desconhecida abre em visao", abaInicialProjeto("x", null) === "visao");

// 3 · Com aba guardada, a página volta nela ao recarregar — o motivo
// deste módulo (teste em produção de 6 dez 2026: a aba "Importar
// projeto" não era preservada e a página voltava para "Contrato e
// pagamentos").
check("aba guardada importar volta em importar", abaInicialProjeto("aprovado", "importar") === "importar");
check("aba guardada arquivos volta em arquivos", abaInicialProjeto("lead", "arquivos") === "arquivos");
check("aba guardada vale em qualquer etapa", abaInicialProjeto("orcamento", "financeiro") === "financeiro");

// 4 · Aba guardada inválida cai para a aba da etapa (não quebra).
check("aba inválida cai para a etapa", abaInicialProjeto("aprovado", "nao-existe") === "contrato");
check("aba vazia cai para a etapa", abaInicialProjeto("lead", "") === "visao");

// 5 · Todas as abas da lista são válidas como guardadas.
check("todas as abas do projeto são aceitas", ABAS_PROJETO.every(a => abaInicialProjeto("lead", a) === a), ABAS_PROJETO);

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
