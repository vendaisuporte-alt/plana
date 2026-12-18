// Teste da leitura determinística de NF (src/lib/nf/parse.ts) —
// roda em Node puro.
// Compilar: npx tsc src/lib/gestao.ts src/lib/nf/parse.ts src/lib/test-nf.ts --outDir /tmp/nf-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/nf-teste/test-nf.js
import { parseNfText } from "./nf/parse";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// DANFE de teste (texto extraído): emitente com CNPJ válido, NF
// 123456, emissão 05/12/2026, 1 item, total R$ 1.438,10 e a seção
// FATURA/DUPLICATA com vencimento 15/01/2027.
const DANFE_COM_VENCIMENTO = `
MADEIREIRA SAO JOSE LTDA
CNPJ 12.345.678/0001-95
DANFE - DOCUMENTO AUXILIAR DA NOTA FISCAL ELETRÔNICA
Nº 000.123.456
DATA DE EMISSÃO 05/12/2026
MDF BP BRANCO TX 15MM 44101100 CH 4,0000 189,90 759,60
VALOR TOTAL DA NOTA 1.438,10
FATURA / DUPLICATA
Nº da duplicata Vencimento Valor
001 15/01/2027 1.438,10
`;

const DANFE_SEM_VENCIMENTO = `
MADEIREIRA SAO JOSE LTDA
CNPJ 12.345.678/0001-95
DANFE - DOCUMENTO AUXILIAR DA NOTA FISCAL ELETRÔNICA
Nº 000.123.456
DATA DE EMISSÃO 05/12/2026
MDF BP BRANCO TX 15MM 44101100 CH 4,0000 189,90 759,60
VALOR TOTAL DA NOTA 1.438,10
`;

// 1 · Vencimento lido da seção FATURA/DUPLICATA.
{
  const r = parseNfText(DANFE_COM_VENCIMENTO);
  check("vencimento 15/01/2027 lido", r.vencimento === "2027-01-15", r.vencimento);
  check("emissão continua 05/12/2026", r.dataEmissao === "2026-12-05", r.dataEmissao);
  check("número continua 123456", r.numero === "123456", r.numero);
  check("1 item lido", r.itens.length === 1, r.itens);
  check("total continua 1438,10", r.total === 1438.1, r.total);
}

// 2 · Vencimento na mesma linha da palavra.
{
  const r = parseNfText(`
MADEIREIRA SAO JOSE LTDA
CNPJ 12.345.678/0001-95
Nº 000.123.456
DATA DE EMISSÃO 05/12/2026
Vencimento: 20/01/2027
MDF BP BRANCO TX 15MM 44101100 CH 4,0000 189,90 759,60
VALOR TOTAL DA NOTA 1.438,10
`);
  check("vencimento na mesma linha", r.vencimento === "2027-01-20", r.vencimento);
}

// 3 · Sem vencimento no texto: null, nunca a data de emissão.
{
  const r = parseNfText(DANFE_SEM_VENCIMENTO);
  check("sem vencimento -> null", r.vencimento === null, r.vencimento);
  check("emissão continua lida", r.dataEmissao === "2026-12-05", r.dataEmissao);
}

// 4 · Data inválida perto de "vencimento" não vira vencimento.
{
  const r = parseNfText(`
MADEIREIRA SAO JOSE LTDA
CNPJ 12.345.678/0001-95
Nº 000.123.456
DATA DE EMISSÃO 05/12/2026
Vencimento: 32/13/2027
MDF BP BRANCO TX 15MM 44101100 CH 4,0000 189,90 759,60
VALOR TOTAL DA NOTA 1.438,10
`);
  check("data impossível -> null", r.vencimento === null, r.vencimento);
}

// 5 · A linha de vencimento não vira item da NF.
{
  const r = parseNfText(DANFE_COM_VENCIMENTO);
  check("nenhum item chamado vencimento", !r.itens.some(i => /vencimento/i.test(i.descricao)), r.itens.map(i => i.descricao));
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
