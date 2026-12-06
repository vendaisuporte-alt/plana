// Teste da aba ativa do projeto (src/lib/abas.ts) — roda em Node puro
// (o acesso ao localStorage fica nas funções lerAbaSalva/salvarAba, com o
// storage injetável para testes; o componente usa o localStorage real).
// Compilar: npx tsc src/lib/test-abas.ts src/lib/abas.ts --outDir /tmp/abas-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/abas-teste/test-abas.js
import { chaveAbaProjeto, abaInicialProjeto, abaDaUrl, ABAS_PROJETO, lerAbaSalva, salvarAba } from "./abas";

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

// 4 · Aba pedida na URL (?aba=contrato) — achado do teste de 6 dez
// 2026: o lembrete "Contrato sem assinar" do Hoje abria a Visão geral.
// A URL tem precedência sobre a aba guardada; valor desconhecido não
// vale (cai para a guardada ou a da etapa).
check("?aba=contrato vale", abaDaUrl("contrato") === "contrato");
check("?aba=importar vale", abaDaUrl("importar") === "importar");
check("?aba=inexistente não vale", abaDaUrl("inexistente") === null);
check("?aba vazio não vale", abaDaUrl(null) === null && abaDaUrl("") === null && abaDaUrl(undefined) === null);
check("toda aba válida passa na URL", ABAS_PROJETO.every(a => abaDaUrl(a) === a));
check("URL vence a guardada", (abaDaUrl("contrato") ?? abaInicialProjeto("aprovado", "visao")) === "contrato");
check("sem URL, vale a guardada", (abaDaUrl(null) ?? abaInicialProjeto("aprovado", "importar")) === "importar");
check("sem URL nem guardada, vale a da etapa", (abaDaUrl(null) ?? abaInicialProjeto("aprovado", null)) === "contrato");

// 4 · Aba guardada inválida cai para a aba da etapa (não quebra).
check("aba inválida cai para a etapa", abaInicialProjeto("aprovado", "nao-existe") === "contrato");
check("aba vazia cai para a etapa", abaInicialProjeto("lead", "") === "visao");

// 5 · Todas as abas da lista são válidas como guardadas.
check("todas as abas do projeto são aceitas", ABAS_PROJETO.every(a => abaInicialProjeto("lead", a) === a), ABAS_PROJETO);

// 6 · Persistência (localStorage): guardar e reler, por projeto — é o
// que o reload usa para voltar na aba ativa. O localStorage sobrevive
// ao reload em outra aba e ao reinício do navegador; o sessionStorage
// não sobreviveu no teste em produção de 6 dez 2026.
const fake = (() => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
})();
salvarAba("proj-1", "importar", fake);
check("guardar e reler a aba", lerAbaSalva("proj-1", fake) === "importar");
check("projeto sem aba guardada lê null", lerAbaSalva("proj-2", fake) === null);
salvarAba("proj-2", "arquivos", fake);
check("aba de um projeto não vaza para outro", lerAbaSalva("proj-1", fake) === "importar" && lerAbaSalva("proj-2", fake) === "arquivos");
check("aba guardada volta na abertura (importar)", abaInicialProjeto("aprovado", lerAbaSalva("proj-1", fake)) === "importar");
// Storage que estoura não quebra nada (retorna null / não faz nada).
const quebrado = { getItem: (_k: string): string | null => { throw new Error("sem storage"); }, setItem: (_k: string, _v: string): void => { throw new Error("sem storage"); } };
check("ler com storage quebrado retorna null", lerAbaSalva("proj-1", quebrado) === null);
salvarAba("proj-1", "importar", quebrado);
check("salvar com storage quebrado não estoura", true);

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
