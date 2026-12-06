// Teste da reimportação (src/lib/import/substituicao.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/test-substituicao.ts src/lib/import/substituicao.ts --outDir /tmp/subst-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/subst-teste/test-substituicao.js
import { resumoSubstituicao, avisoSubstituicao } from "./import/substituicao";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// 1 · O caso de produção de 6 dez 2026: reimportar o mesmo XML somou
// 8 peças às 8 que já existiam (16 no total). O resumo descreve a
// substituição dessas 8 peças.
const casoProducao = resumoSubstituicao([{ filename: "xml-teste-alertas.xml", pecas: 8 }]);
check("há o que substituir", casoProducao !== null);
check("8 peças a substituir", casoProducao?.pecas === 8, casoProducao);
check("arquivo nomeado no resumo", casoProducao?.arquivos.join(",") === "xml-teste-alertas.xml", casoProducao);
check("texto diz que substitui e quantas peças saem", (casoProducao?.texto ?? "").includes("8 peças removidas") && (casoProducao?.texto ?? "").includes("Substituiu"), casoProducao?.texto);
check("texto não promete soma", !(casoProducao?.texto ?? "").includes("somar"));

// 2 · O aviso ANTES de confirmar (o que o usuário vê no passo 1).
const aviso = avisoSubstituicao([{ filename: "xml-teste-alertas.xml", pecas: 8 }]);
check("aviso mostra 8 peças", (aviso ?? "").includes("8 peças importadas"), aviso);
check("aviso diz que será substituída", (aviso ?? "").includes("será substituída"), aviso);
check("aviso cita o arquivo", (aviso ?? "").includes("xml-teste-alertas.xml"), aviso);
check("aviso cita plano de corte", (aviso ?? "").includes("plano de corte"), aviso);

// 3 · Sem importação anterior, não há aviso nem resumo.
check("sem anteriores, resumo é null", resumoSubstituicao([]) === null);
check("sem anteriores, aviso é null", avisoSubstituicao([]) === null);

// 4 · Várias importações anteriores somam as peças.
const varias = resumoSubstituicao([
  { filename: "cozinha.xml", pecas: 5 },
  { filename: "quarto.csv", pecas: 3 },
]);
check("várias anteriores somam 8 peças", varias?.pecas === 8, varias);
check("várias anteriores listam os 2 arquivos", varias?.arquivos.length === 2, varias?.arquivos);

// 5 · Arquivo sem nome e peça única: texto no singular, sem parêntese vazio.
const singular = resumoSubstituicao([{ filename: null, pecas: 1 }]);
check("1 peça no singular", (singular?.texto ?? "").includes("1 peça removida"), singular?.texto);
check("sem arquivo, sem parêntese vazio", !(singular?.texto ?? "").includes("()"), singular?.texto);

// 6 · Remoção (desfazer): o texto fala em remover, não em substituir.
const removido = resumoSubstituicao([{ filename: "xml-teste-alertas.xml", pecas: 8 }], "remover");
check("remoção fala em remover", (removido?.texto ?? "").includes("Importação removida"), removido?.texto);
check("remoção não fala em substituir", !(removido?.texto ?? "").includes("Substituiu"), removido?.texto);
check("remoção diz que o arquivo fica na aba Arquivos", (removido?.texto ?? "").includes("aba Arquivos"), removido?.texto);

// 7 · Contagem unificada (tipos · unidades): a importação conta linhas
// distintas e o Projetista conta quantidades — o resumo mostra os dois,
// igual à prévia e ao Projetista ("5 tipos · 8 peças").
const comUnidades = resumoSubstituicao([{ filename: "xml-teste-alertas.xml", pecas: 5, unidades: 8 }]);
check("tipos e unidades somados", comUnidades?.pecas === 5 && comUnidades?.unidades === 8, comUnidades);
check("texto mostra 5 tipos · 8 peças", (comUnidades?.texto ?? "").includes("5 tipos · 8 peças"), comUnidades?.texto);
const avisoUnidades = avisoSubstituicao([{ filename: "xml-teste-alertas.xml", pecas: 5, unidades: 8 }]);
check("aviso mostra 5 tipos · 8 peças", (avisoUnidades ?? "").includes("5 tipos · 8 peças"), avisoUnidades);
const complexa = resumoSubstituicao([{ filename: "xml-teste-cozinha-completa.xml", pecas: 31, unidades: 33 }]);
check("cozinha completa: 31 tipos · 33 peças", (complexa?.texto ?? "").includes("31 tipos · 33 peças"), complexa?.texto);
// Sem unidades informadas (importação antiga), o número único continua.
const semUnidades = resumoSubstituicao([{ filename: "a.xml", pecas: 8 }]);
check("sem unidades, mostra só o número", (semUnidades?.texto ?? "").includes("8 peças removidas"), semUnidades?.texto);

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
