// Teste da ponte CorteCloud v1 (src/lib/cortecloud.ts) — roda em Node puro.
// Compilar: ./node_modules/.bin/tsc src/lib/cortecloud.ts src/lib/test-cortecloud.ts --outDir /tmp/cortecloud-teste --module commonjs --target es2022 --skipLibCheck
// Rodar: node /tmp/cortecloud-teste/test-cortecloud.js
import {
  prepararExportacaoCorteCloud, gerarArquivoCorteCloud, idCorteCloud,
  fitasDoArquivo, contarFitas, NOME_ARQUIVO_CORTECLOUD,
  type MaterialPlana, type PecaPlana,
} from "./cortecloud";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

const materiais: MaterialPlana[] = [
  { id: "mat-branco", name: "MDF BP Branco TX 15mm", cortecloud_id: "12345" },
  { id: "mat-amadeirado", name: "MDF Amadeirado 18mm", cortecloud_id: "CC-678" },
  { id: "mat-sem-id", name: "MDF Grafite 15mm", cortecloud_id: null },
];

// 1 · ID no CorteCloud: dígitos viram número, outro formato fica texto,
// vazio é sem mapeamento — nada é inventado.
check("id numérico vira número", idCorteCloud("12345") === 12345);
check("id com espaços é aparado", idCorteCloud(" 42 ") === 42);
check("id alfanumérico fica texto", idCorteCloud("CC-678") === "CC-678");
check("id vazio é null", idCorteCloud("") === null && idCorteCloud("   ") === null);
check("id null é null", idCorteCloud(null) === null && idCorteCloud(undefined) === null);
check("id número continua número", idCorteCloud(777) === 777);

// 2 · Fitas do arquivo: contagem não marca lado nenhum (a Plana não sabe
// quais); lados nomeados vêm marcados; ilegível é contagem desconhecida.
{
  const a = fitasDoArquivo("2 lado(s) com fita");
  check("contagem 2 não marca lados", contarFitas(a.fitas) === 0 && a.lados === 2, a);
  const b = fitasDoArquivo("C1 L1");
  check("lados nomeados marcados", b.fitas.c1 && b.fitas.l1 && !b.fitas.c2 && !b.fitas.l2 && b.lados === 2, b);
  const c = fitasDoArquivo(null);
  check("sem edges: contagem desconhecida", c.lados === null && contarFitas(c.fitas) === 0, c);
  const d = fitasDoArquivo("sim");
  check("edges ilegível: contagem desconhecida", d.lados === null, d);
  const e = fitasDoArquivo("0 lado(s) com fita");
  check("zero lados é contagem conhecida", e.lados === 0, e);
}

// 3 · Prévia: descricao "Módulo - Nome", veio padrão sem_veio, casamento
// por material_id e por nome, pendências nomeadas.
const pecas: PecaPlana[] = [
  { id: "p1", name: "Lateral", module: "Balcão pia", material: "MDF BP Branco TX 15mm", material_id: "mat-branco", length_mm: 720, width_mm: 560, qty: 2, edges: "1 lado(s) com fita" },
  { id: "p2", name: "Porta", module: "Balcão pia", material: "mdf amadeirado 18mm", material_id: null, length_mm: 716, width_mm: 446, qty: 2, edges: "4 lado(s) com fita" },
  { id: "p3", name: "Prateleira", module: null, material: "MDF Grafite 15mm", material_id: "mat-sem-id", length_mm: 860, width_mm: 500, qty: 1, edges: null },
  { id: "p4", name: "Fundo", module: "Aéreo", material: "Compensado 6mm", material_id: null, length_mm: 880, width_mm: 680, qty: 1, edges: null },
];
{
  const prev = prepararExportacaoCorteCloud(pecas, materiais);
  check("descricao módulo - nome", prev[0].descricao === "Balcão pia - Lateral", prev[0]);
  check("sem módulo, descricao é o nome", prev[2].descricao === "Prateleira", prev[2]);
  check("veio padrão sem_veio", prev.every(p => p.veio === "sem_veio"));
  check("mapeado por material_id", prev[0].mapeado && prev[0].materialCorteCloudId === 12345, prev[0]);
  check("mapeado por nome normalizado", prev[1].mapeado && prev[1].materialCorteCloudId === "CC-678", prev[1]);
  check("material cadastrado sem ID é pendência", prev[2].pendencia === "material sem ID no CorteCloud", prev[2]);
  check("material não cadastrado é pendência", prev[3].pendencia === "material não cadastrado na Plana", prev[3]);
  check("contagem de fitas da prévia", prev[0].ladosFitaArquivo === 1 && prev[1].ladosFitaArquivo === 4 && prev[2].ladosFitaArquivo === null);
}

// 4 · Com pendência, NÃO gera arquivo: devolve a lista para cadastrar o ID.
{
  const prev = prepararExportacaoCorteCloud(pecas, materiais);
  const r = gerarArquivoCorteCloud(prev);
  check("com pendência, arquivo é null", r.arquivo === null);
  check("pendentes listadas (2)", r.pendentes.length === 2 && r.pendentes[0].descricao === "Prateleira", r.pendentes);
}

// 5 · Sem pendência, gera o JSON oficial: versao 1.0.0, pecas em mm,
// veio/fitas como confirmados na prévia.
{
  const prev = prepararExportacaoCorteCloud(pecas.slice(0, 2), materiais);
  prev[0].fitas.c1 = true;
  prev[1].veio = "a_favor_do_comprimento";
  prev[1].fitas = { c1: true, c2: true, l1: true, l2: true };
  const r = gerarArquivoCorteCloud(prev);
  check("arquivo gerado", r.arquivo !== null && r.pendentes.length === 0);
  const a = r.arquivo!;
  check("versao 1.0.0", a.versao === "1.0.0");
  check("duas peças", a.pecas.length === 2);
  check("peça 1 completa", JSON.stringify(a.pecas[0]) === JSON.stringify({
    descricao: "Balcão pia - Lateral", quantidade: 2,
    material: { id: 12345, nome: "MDF BP Branco TX 15mm" },
    comprimento: 720, largura: 560, veio: "sem_veio",
    fitas: { c1: true, c2: false, l1: false, l2: false },
  }), a.pecas[0]);
  check("veio editado vai no arquivo", a.pecas[1].veio === "a_favor_do_comprimento");
  check("fitas editadas vão no arquivo", contarFitas(a.pecas[1].fitas) === 4);
  check("sem furos/usinagens na v1", !("furos" in a.pecas[0]) && !("usinagens" in a.pecas[0]));
  check("nome do arquivo", NOME_ARQUIVO_CORTECLOUD === "projeto-cortecloud.json");
}

// 6 · Medida/quantidade inválida também bloqueia (não gera arquivo falho).
{
  const prev = prepararExportacaoCorteCloud(
    [{ id: "px", name: "Lateral", material_id: "mat-branco", length_mm: 0, width_mm: 560, qty: 1 }],
    materiais,
  );
  check("medida inválida é pendência", prev[0].pendencia === "sem medidas de corte válidas", prev[0]);
  check("medida inválida não gera arquivo", gerarArquivoCorteCloud(prev).arquivo === null);
  const prev2 = prepararExportacaoCorteCloud(
    [{ id: "py", name: "Lateral", material_id: "mat-branco", length_mm: 720, width_mm: 560, qty: 0 }],
    materiais,
  );
  check("quantidade inválida é pendência", prev2[0].pendencia === "quantidade inválida", prev2[0]);
}

// 7 · Sem peças, sem arquivo.
check("lista vazia não gera arquivo", gerarArquivoCorteCloud([]).arquivo === null);
check("prévia vazia", prepararExportacaoCorteCloud([], materiais).length === 0);

// 8 · Confirmação salva na prévia (fitas/veio) vence o arquivo original.
{
  const prev = prepararExportacaoCorteCloud(
    [{ id: "pz", name: "Porta", module: "Aéreo", material_id: "mat-branco", length_mm: 696, width_mm: 396, qty: 2, edges: "1 lado(s) com fita", cortecloud_fitas: { c1: true, c2: true, l1: true, l2: true }, cortecloud_veio: "a_favor_da_largura" }],
    materiais,
  );
  check("fitas salvas restauradas", contarFitas(prev[0].fitas) === 4, prev[0]);
  check("veio salvo restaurado", prev[0].veio === "a_favor_da_largura", prev[0]);
  check("contagem do arquivo preservada p/ conferência", prev[0].ladosFitaArquivo === 1, prev[0]);
}

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
if (fail) process.exit(1);
