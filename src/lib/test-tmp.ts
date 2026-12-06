// Teste do caminho temporário da importação (src/lib/import/tmp.ts) —
// roda em Node puro (o upload/move em si fica na rota /api/import).
// Compilar: npx tsc src/lib/test-tmp.ts src/lib/import/tmp.ts --outDir /tmp/tmp-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/tmp-teste/test-tmp.js
import { caminhoTemporarioImportacao, arquivoTemporarioValido, caminhoSobPrefixoOrg } from "./import/tmp";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

const ORG = "11111111-2222-3333-4444-555555555555";
const PROJ = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const tmp = caminhoTemporarioImportacao(ORG, PROJ, "cozinha.xml");

// 1 · O caminho temporário fica dentro do prefixo do org — é o que a
// política de storage `files_rw` exige: o primeiro segmento tem de ser
// o UUID de um org do usuário. O caminho antigo (`tmp/${org}/...`) tinha
// `tmp` como primeiro segmento e o upload era negado em silêncio — a
// prévia restaurada pedia para reenviar o arquivo (teste em produção de
// 6 dez 2026).
check("primeiro segmento é o org", caminhoSobPrefixoOrg(tmp, ORG), tmp);
check("caminho antigo tmp/... NÃO passa na política", caminhoSobPrefixoOrg(`tmp/${ORG}/imports/${PROJ}/123-cozinha.xml`, ORG) === false);
check("caminho de outro org não passa", caminhoSobPrefixoOrg(tmp, "99999999-8888-7777-6666-555555555555") === false);

// 2 · O caminho temporário vale para este org/projeto.
check("temporário gerado é válido", arquivoTemporarioValido(tmp, ORG, PROJ), tmp);
check("temporário tem o nome do arquivo", tmp.endsWith("-cozinha.xml"), tmp);
check("nome com espaços e parênteses é limpo", caminhoTemporarioImportacao(ORG, PROJ, "cozinha final (2).xml").endsWith("-cozinha_final__2_.xml"), caminhoTemporarioImportacao(ORG, PROJ, "cozinha final (2).xml"));

// 3 · Validação rejeita o que não é o tmp deste org/projeto.
check("outro projeto não vale", arquivoTemporarioValido(tmp, ORG, "outro-projeto") === false);
check("outro org não vale", arquivoTemporarioValido(tmp, "outro-org", PROJ) === false);
check("caminho final (sem /tmp/) não vale como temporário", arquivoTemporarioValido(`${ORG}/imports/${PROJ}/123-cozinha.xml`, ORG, PROJ) === false);
check("caminho antigo tmp/... não vale", arquivoTemporarioValido(`tmp/${ORG}/imports/${PROJ}/123-cozinha.xml`, ORG, PROJ) === false);
check(".. não vale (subir de diretório)", arquivoTemporarioValido(`${ORG}/imports/${PROJ}/tmp/../cozinha.xml`, ORG, PROJ) === false);
check("null não vale", arquivoTemporarioValido(null, ORG, PROJ) === false);
check("vazio não vale", arquivoTemporarioValido("", ORG, PROJ) === false);

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
