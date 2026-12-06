// Teste da prévia guardada na sessão (src/lib/import/preview.ts) —
// roda em Node puro (o acesso ao sessionStorage fica no componente).
// Compilar: npx tsc src/lib/test-previa.ts src/lib/import/preview.ts --outDir /tmp/previa-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/previa-teste/test-previa.js
import { chavePrevia, serializarPrevia, parsePrevia, previaValida } from "./import/preview";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

const prevExemplo = { kind: "xml", source: "promob", parts: [{ name: "Lateral", qty: 2 }], materials: [{ name: "MDF BP Branco TX" }], warnings: [], sheets: 2, utilization: 0.78, oversize: [], arquivoTemporario: "tmp/org/proj/123-a.xml" };

// 1 · Chave por projeto (a prévia de um projeto não vaza para outro).
check("chave inclui o id do projeto", chavePrevia("proj-123") === "plana:import-prev:proj-123");
check("projetos diferentes têm chaves diferentes", chavePrevia("a") !== chavePrevia("b"));

// 2 · Validação da forma mínima da prévia.
check("prévia com peças e materiais é válida", previaValida(prevExemplo));
check("prévia sem peças é inválida", !previaValida({ materials: [] }));
check("prévia sem materiais é inválida", !previaValida({ parts: [] }));
check("prévia nula é inválida", !previaValida(null));
check("prévia com peças em número é inválida", !previaValida({ parts: 5, materials: [] }));

// 3 · Ida e volta: serializa e lê de volta igual — com o mapeamento.
const mapa = { "MDF BP Branco TX": "mat-1", "MDF BP Carvalho": "novo" };
const raw = serializarPrevia("xml-teste-alertas.xml", prevExemplo, mapa);
check("serializa", raw !== null && raw.length > 0);
const lida = parsePrevia(raw);
check("lê o nome do arquivo", lida?.fileName === "xml-teste-alertas.xml", lida);
check("lê as peças de volta", Array.isArray((lida?.prev as any)?.parts) && (lida?.prev as any).parts.length === 1, lida?.prev);
check("lê a data de gravação", typeof lida?.savedAt === "number" && (lida?.savedAt ?? 0) > 0, lida?.savedAt);
check("lê o mapeamento de volta (o custo volta certo)", lida?.map?.["MDF BP Branco TX"] === "mat-1" && lida?.map?.["MDF BP Carvalho"] === "novo", lida?.map);
check("lê o arquivo temporário de volta (confirmar sem reenviar)", (lida?.prev as any)?.arquivoTemporario === "tmp/org/proj/123-a.xml", lida?.prev);
check("sem mapa, a restauração vem sem mapa", parsePrevia(serializarPrevia("a.xml", prevExemplo))?.map === undefined);

// 4 · Rejeita o que não presta.
check("texto vazio não lê", parsePrevia("") === null);
check("JSON quebrado não lê", parsePrevia("{não json") === null);
check("prévia inválida não lê", parsePrevia(JSON.stringify({ fileName: "a.xml", prev: { parts: 5 }, savedAt: Date.now() })) === null);
check("sem nome de arquivo não lê", parsePrevia(JSON.stringify({ fileName: " ", prev: prevExemplo, savedAt: Date.now() })) === null);
check("sem data não lê", parsePrevia(JSON.stringify({ fileName: "a.xml", prev: prevExemplo })) === null);
check("mapa que não é objeto não lê", parsePrevia(JSON.stringify({ fileName: "a.xml", prev: prevExemplo, map: "x", savedAt: Date.now() })) === null);

// 5 · Não guarda o que não deve.
check("nome vazio não serializa", serializarPrevia(" ", prevExemplo) === null);
check("prévia inválida não serializa", serializarPrevia("a.xml", { parts: 5 }) === null);
const gigante = { ...prevExemplo, parts: Array.from({ length: 50000 }, (_, i) => ({ name: `Peça ${i} com nome bem longo para pesar`, qty: 1, material: "MDF BP Branco TX 15mm" })) };
check("prévia gigante (>1 MB) não é guardada", serializarPrevia("a.xml", gigante) === null, JSON.stringify(gigante).length);

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
