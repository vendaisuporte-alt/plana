// Teste das regras da proposta (src/lib/proposta.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/proposta.ts --outDir /tmp/proposta-teste --module commonjs --target es2020
// Rodar: node /tmp/proposta-teste/test-proposta.js
import { fmtDataHora, aceiteProposta, statusProposta } from "./proposta";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// 1 · Data/hora em pt-BR.
check("fmtDataHora formata em pt-BR", fmtDataHora("2026-12-05T17:40:00Z").includes("05/12/2026"), fmtDataHora("2026-12-05T17:40:00Z"));
check("fmtDataHora vazio sem data", fmtDataHora(null) === "" && fmtDataHora("lixo") === "");

// 2 · Aceite: só quando aprovada, com nome e data.
check("aceite null quando enviada", aceiteProposta({ status: "enviada", data: {} }) === null);
check("aceite traz nome e data", (() => { const a = aceiteProposta({ status: "aprovada", data: { aprovado_por: "Maria", aprovado_em: "2026-12-05T18:00:00Z" } }); return a?.por === "Maria" && a?.em.includes("05/12/2026"); })());
check("status aceita com nome e data", statusProposta({ status: "aprovada", data: { aprovado_por: "Maria", aprovado_em: "2026-12-05T18:00:00Z" } }).texto === "Aceita por Maria em 05/12/2026, 18:00");
check("status aceita sem nome", statusProposta({ status: "aprovada", data: { aprovado_em: "2026-12-05T18:00:00Z" } }).texto === "Aceita em 05/12/2026, 18:00");

// 3 · Abertura: primeira vez, repetidas, nunca.
check("visualizada 1x sem contador", statusProposta({ status: "enviada", viewed_at: "2026-12-05T17:40:00Z", view_count: 1 }).texto === "Visualizada em 05/12/2026, 17:40");
check("visualizada 3x mostra contador", statusProposta({ status: "enviada", viewed_at: "2026-12-05T17:40:00Z", view_count: 3 }).texto === "Visualizada em 05/12/2026, 17:40 · 3 visualizações");
check("nunca visualizada", statusProposta({ status: "enviada", viewed_at: null, view_count: 0 }).texto === "Não visualizada ainda");

// 4 · Sem a migration 0014: não inventa abertura, avisa que o registro não existe.
check("sem-registro quando viewsTracked false", statusProposta({ status: "enviada", viewsTracked: false }).tipo === "sem-registro");
check("aceite vence sem-registro", statusProposta({ status: "aprovada", viewsTracked: false, data: { aprovado_por: "Maria", aprovado_em: "2026-12-05T18:00:00Z" } }).tipo === "aceita");

console.log(`\n${ok} ok, ${fail} falhou`);
if (fail) process.exit(1);
