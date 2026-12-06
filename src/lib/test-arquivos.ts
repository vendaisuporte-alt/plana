// Teste da montagem da aba Arquivos (src/lib/arquivos.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/arquivos.ts --outDir /tmp/arq-teste --module commonjs --target es2020
// Rodar: node /tmp/arq-teste/test-arquivos.js
import { montarEntradas } from "./arquivos";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// Cenário do projeto de teste: importação nova (com arquivo guardado),
// importação antiga (só o registro), anexo .promob, foto do ambiente,
// foto da visita, foto da NF, render e contrato gerado.
const entradas = montarEntradas({
  imports: [
    { id: "i1", source: "promob", filename: "cozinha.xml", kind: "xml", rows: 5, created_at: "2026-12-05T17:38:00.000Z", data: { path: "org/imports/pid/123-cozinha.xml" } },
    { id: "i2", source: "promob", filename: "antigo.xml", kind: "xml", rows: 8, created_at: "2026-12-04T10:00:00.000Z", data: null },
    { id: "i3", source: "promob", filename: "projeto.promob", kind: "anexo", rows: 0, created_at: "2026-12-05T18:00:00.000Z", data: { path: "org/imports/pid/124-projeto.promob" } },
    { id: "i4", source: "upload", filename: "contrato-assinado.pdf", kind: "arquivo", rows: 0, created_at: "2026-12-06T09:00:00.000Z", data: { path: "org/pid/arquivos/125-contrato-assinado.pdf" } },
  ],
  fotoAmbiente: { photo: "org/pid/ambiente/126-foto.jpg", ambiente: "Cozinha" },
  fotosVisita: ["org/pid/visita/127-medicao.jpg"],
  fotosNf: [{ id: "po1", nf: "123456", item: "MDF BP Branco TX", nf_foto: "org/nf/128-nf.jpg", created_at: "2026-12-05T15:00:00.000Z" }],
  renders: [{ id: "aj1", kind: "img2img", output_path: "org/renders/129.jpg", created_at: "2026-12-05T16:00:00.000Z" }],
  contratos: [{ id: "c1", created_at: "2026-12-05T20:00:00.000Z" }],
});

check("9 entradas no total", entradas.length === 9, entradas.length);
const nova = entradas.find(e => e.id === "import-i1");
check("importação nova: tem caminho, abre", nova?.path === "org/imports/pid/123-cozinha.xml" && !nova.semArquivo, nova);
check("importação nova: tipo Promob XML", nova?.tipo === "Projeto importado (Promob XML)", nova?.tipo);
check("importação nova: detalhe com peças lidas", nova?.detalhe === "5 peças lidas", nova?.detalhe);
const antiga = entradas.find(e => e.id === "import-i2");
check("importação antiga: sem caminho, só registro", antiga?.semArquivo === true && antiga.path === null, antiga);
check("importação antiga: explica que o arquivo não foi guardado", antiga?.detalhe === "Arquivo original não guardado — só o registro da importação.", antiga?.detalhe);
const anexo = entradas.find(e => e.id === "import-i3");
check("anexo .promob: tipo Anexo, com caminho", anexo?.tipo === "Anexo do projeto" && anexo.path !== null, anexo);
const upload = entradas.find(e => e.id === "import-i4");
check("arquivo enviado: tipo Arquivo enviado", upload?.tipo === "Arquivo enviado", upload?.tipo);
check("foto do ambiente listada", entradas.some(e => e.id === "foto-ambiente" && e.titulo === "Foto do ambiente (Cozinha)"), entradas.map(e => e.id));
check("foto da visita listada", entradas.some(e => e.id === "foto-visita-0"), entradas.map(e => e.id));
const nf = entradas.find(e => e.id === "nf-po1");
check("foto da NF com número", nf?.titulo === "Foto da NF 123456", nf?.titulo);
check("render listado", entradas.some(e => e.id === "render-aj1" && e.tipo === "Render / simulação"), entradas.map(e => e.id));
const contrato = entradas.find(e => e.id === "contrato-c1");
check("contrato: registro sem arquivo, aponta para a aba Contrato", contrato?.semArquivo === true && contrato?.detalhe === "O texto do contrato fica na aba Contrato e pagamentos.", contrato);
check("ordenado: mais recente primeiro", entradas[0]?.id === "import-i4" && entradas[entradas.length - 1]?.id === "foto-visita-0", entradas.map(e => e.id));

// Sem nada: lista vazia, sem inventar arquivo.
check("sem fontes: lista vazia", montarEntradas({}).length === 0);

// Importação substituída por reimportação (rows = 0 + data.substituida_em):
// a entrada continua na lista, mas MARCADA — antes, duas entradas iguais
// do mesmo arquivo apareciam lado a lado sem nenhuma explicação (teste
// de 6 dez 2026: "xml-teste-cozinha-completa.xml · 06/12/2026" duas vezes).
const comSubstituida = montarEntradas({
  imports: [
    { id: "n1", source: "promob", filename: "xml-teste-cozinha-completa.xml", kind: "xml", rows: 31, created_at: "2026-12-06T13:50:00.000Z", data: { path: "org/imports/pid/130-cozinha.xml" } },
    { id: "a1", source: "promob", filename: "xml-teste-cozinha-completa.xml", kind: "xml", rows: 0, created_at: "2026-12-06T12:00:00.000Z", data: { path: "org/imports/pid/129-cozinha.xml", substituida_em: "2026-12-06T13:50:00.000Z" } },
  ],
});
const subst = comSubstituida.find(e => e.id === "import-a1");
check("substituída: detalhe marca a data da substituição", subst?.detalhe === "Substituída em 06/12/2026", subst?.detalhe);
check("substituída: não se confunde com a atual", comSubstituida.filter(e => e.titulo === "xml-teste-cozinha-completa.xml").length === 2 && comSubstituida.find(e => e.id === "import-n1")?.detalhe === "31 peças lidas", comSubstituida.map(e => e.detalhe));

console.log(`\n${ok} ok, ${fail} falhou`);
process.exit(fail ? 1 : 0);
