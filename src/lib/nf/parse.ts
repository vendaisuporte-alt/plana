// Leitura determinística de nota fiscal (PDF com camada de texto).
// NÃO depende de IA nem de chave: extração de texto + regex para CNPJ,
// emitente, número/data da NF, itens e totais. O que não for lido com
// confiança vira campo vazio + aviso, para o usuário confirmar na revisão
// — nunca se inventa valor.
//
// Formatos que o parser entende (texto extraído do PDF):
// - DANFE/NF-e: emitente + CNPJ, "Nº 000.123.456", "DATA DE EMISSÃO
//   05/12/2026", tabela de itens (descrição, quantidade, unidade, valor
//   unitário, valor total), "VALOR TOTAL DA NOTA" e o vencimento da
//   seção FATURA/DUPLICATA ("Vencimento 15/01/2027").
// - Nota/fatura simples de fornecedor: linhas "2 x R$ 189,90 = R$ 379,80"
//   ou "2 CH MDF ... 189,90 379,80".
import { brl2 } from "@/lib/gestao";
// Imagem ou PDF escaneado (sem texto) NÃO passa por aqui: vai para a visão
// do Groq (src/app/api/nf/ler/route.ts).

export type NfItem = {
  descricao: string;
  quantidade: number;
  unidade: string;
  valorUnitario: number | null;
  valorTotal: number | null;
  confianca: "alta" | "media" | "baixa";
};
export type NfParsed = {
  fornecedorNome: string | null;
  fornecedorCnpj: string | null; // só dígitos, 14
  numero: string | null;
  dataEmissao: string | null; // YYYY-MM-DD
  /** Vencimento da NF (seção FATURA/DUPLICATA do DANFE), YYYY-MM-DD ou
   *  null quando a NF não traz um — nunca inventado: sem ele, a revisão
   *  mostra o campo vazio e a confirmação grava a compra sem vencimento. */
  vencimento: string | null;
  total: number | null;
  itens: NfItem[];
  avisos: string[];
};

export const parseMoneyBR = (s: string): number | null => {
  if (!s) return null;
  let t = s.replace(/R\$\s*/gi, "").replace(/\s/g, "").trim();
  if (!/^-?[\d.,]+$/.test(t)) return null;
  // BR: "1.234,56" (ponto = milhar, vírgula = decimal); sem vírgula, é inteiro/decimal com ponto.
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const v = parseFloat(t);
  return Number.isFinite(v) ? v : null;
};

export const onlyDigits = (s: string) => s.replace(/\D/g, "");

// Validação dos dígitos verificadores do CNPJ (módulo 11).
export function validCnpj(digits: string): boolean {
  const d = onlyDigits(digits);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (base: string, weights: number[]) => {
    let s = 0; for (let i = 0; i < base.length; i++) s += Number(base[i]) * weights[i];
    const r = s % 11; return r < 2 ? 0 : 11 - r;
  };
  const d1 = calc(d.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(d.slice(0, 12) + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === Number(d[12]) && d2 === Number(d[13]);
}

export const formatCnpj = (digits: string) => {
  const d = onlyDigits(digits);
  return d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : digits;
};

const IGNORAR_LINHA = /total|subtotal|desconto|frete|icms|ipi|pis|cofins|danfe|emitente|destinat[áa]rio|nota fiscal|chave de acesso|protocolo|base de c|valor aprox|tributos|transportador|dados adicionais|fatura|vencimento|observa/i;
const UNIDADES = ["CH", "UN", "M", "M2", "PC", "PÇ", "KG", "CX", "RL", "FL", "PCT", "BD", "JG", "MT", "L", "TON"];

function cleanLines(text: string): string[] {
  return text.split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}

function findCnpj(lines: string[]): string | null {
  for (const l of lines) {
    const m = l.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/) ?? l.match(/(?<!\d)\d{14}(?!\d)/);
    if (m && validCnpj(m[0])) return onlyDigits(m[0]);
  }
  return null;
}

// Nome do emitente: linha de nome de empresa mais próxima do CNPJ (acima
// dele, ou logo depois de "EMITENTE"). Confiança média: o usuário confirma.
function findEmitente(lines: string[], cnpjLine: number): string | null {
  const isName = (s: string) =>
    s.length >= 4 && s.length <= 80 && !/\d{2}\.\d{3}\.\d{3}\//.test(s) &&
    !/cnpj|danfe|nota|emiss|destinat|endere|bairro|cep|fone|inscri|municipio|chave|protocolo|natureza|opera/i.test(s) &&
    /[A-Za-zÀ-ú]/.test(s);
  // Nome na mesma linha do CNPJ: "FORNECEDORA X LTDA - CNPJ 98...".
  const same = lines[cnpjLine].split(/CNPJ/i)[0].replace(/[-–:]\s*$/, "").trim();
  if (isName(same)) return same;
  for (let i = cnpjLine - 1; i >= Math.max(0, cnpjLine - 4); i--) if (isName(lines[i])) return lines[i];
  const em = lines.findIndex(l => /^emitente/i.test(l));
  if (em >= 0) for (let i = em + 1; i < Math.min(lines.length, em + 4); i++) if (isName(lines[i])) return lines[i];
  return null;
}

function findNumero(lines: string[]): string | null {
  for (const l of lines) {
    if (!/n[ºo°]?\s*\.?\s*[\d.]|n[úu]mero|nota fiscal/i.test(l)) continue;
    // "Nº 000.123.456" / "N. 000.123.456" / "No 7788": grupos com ponto são
    // um só número. O ponto opcional depois do N é importante: em "N. 000…"
    // o regex sem ele não casa (o grupo precisaria começar logo após o N).
    const m = l.match(/n[ºo°]?\s*\.?\s*([\d.]{3,15})/i);
    if (m) { const d = m[1].replace(/\./g, "").replace(/^0+/, ""); if (d.length >= 1 && d.length <= 9) return d; }
    const m2 = l.match(/n[úu]mero[^0-9]{0,20}([\d.]{1,15})/i);
    if (m2) { const d = m2[1].replace(/\./g, "").replace(/^0+/, ""); if (d.length >= 1 && d.length <= 9) return d; }
  }
  return null;
}

function dataBRParaISO(d: string, m: string, y: string): string | null {
  const dd = Number(d), mm = Number(m), yy = Number(y);
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12 || yy < 1900 || yy > 2100) return null;
  return `${yy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

function findData(lines: string[]): string | null {
  const dateRe = /(\d{2})\/(\d{2})\/(\d{4})/;
  for (let i = 0; i < lines.length; i++) {
    if (/emiss/i.test(lines[i])) {
      for (let j = i; j < Math.min(lines.length, i + 3); j++) {
        const m = lines[j].match(dateRe); if (m) { const iso = dataBRParaISO(m[1], m[2], m[3]); if (iso) return iso; }
      }
    }
  }
  for (const l of lines) { const m = l.match(dateRe); if (m) { const iso = dataBRParaISO(m[1], m[2], m[3]); if (iso) return iso; } }
  return null;
}

// Vencimento da NF (seção FATURA / DUPLICATA do DANFE): a data que vem
// depois da palavra "Vencimento" (na mesma linha ou nas 2 seguintes),
// ou, sem ela, a primeira data válida da tabela de duplicatas. A data
// de emissão nunca é usada como vencimento — sem vencimento no texto,
// volta null e a revisão mostra o campo vazio.
function findVencimento(lines: string[]): string | null {
  const dateRe = /(\d{2})\/(\d{2})\/(\d{4})/;
  for (let i = 0; i < lines.length; i++) {
    if (/vencimento/i.test(lines[i])) {
      for (let j = i; j < Math.min(lines.length, i + 3); j++) {
        const m = lines[j].match(dateRe);
        if (m) { const iso = dataBRParaISO(m[1], m[2], m[3]); if (iso) return iso; }
      }
    }
  }
  const dup = lines.findIndex(l => /fatura|duplicata/i.test(l));
  if (dup >= 0) {
    for (let j = dup + 1; j < Math.min(lines.length, dup + 6); j++) {
      const m = lines[j].match(dateRe);
      if (m) { const iso = dataBRParaISO(m[1], m[2], m[3]); if (iso) return iso; }
    }
  }
  return null;
}

function findTotal(lines: string[]): number | null {
  const money = /([\d]{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/;
  for (const l of lines) {
    if (/valor total da nota|total da nota|valor total\b/i.test(l)) {
      const m = l.match(money); if (m) { const v = parseMoneyBR(m[1]); if (v !== null && v > 0) return v; }
    }
  }
  return null;
}

function moneyAtEnd(l: string): { v: number; rest: string } | null {
  const m = l.match(/^(.*?)\s+([\d]{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*$/);
  if (!m) return null;
  const v = parseMoneyBR(m[2]);
  return v === null ? null : { v, rest: m[1].trim() };
}

const stripCode = (s: string) => s.replace(/^\d{1,6}\s+/, "").trim();

function parseItemLine(l: string): NfItem | null {
  // Muitas notas trazem "R$" antes dos valores ("CH 4 R$ 189,90 R$ 759,60").
  // Os padrões abaixo trabalham sem o símbolo, então ele é removido aqui.
  l = l.replace(/R\$\s*/g, "");
  if (l.length < 8 || l.length > 200 || IGNORAR_LINHA.test(l)) return null;
  const moneyRe = /([\d]{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/;
  // Linha DANFE: "MDF BP BRANCO TX 15MM 44101100 CH 2,0000 189,90 379,80"
  // (descrição, NCM de 8 dígitos, unidade, quantidade, valor unitário, valor total).
  const danfe = l.match(/^(.*?)\s+(\d{8})\s+([A-Za-zÀ-ú]{1,2}\d?)\s+(\d+(?:[.,]\d{1,4})?)\s+([\d]{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s+([\d]{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*$/);
  if (danfe && UNIDADES.includes(danfe[3].toUpperCase().replace("Ç", "C"))) {
    const q = parseFloat(danfe[4].replace(",", ".")), u = parseMoneyBR(danfe[5]), t = parseMoneyBR(danfe[6]);
    const desc = stripCode(danfe[1]);
    if (q > 0 && u !== null && t !== null && Math.abs(q * u - t) <= Math.max(0.05, t * 0.02) && desc.length >= 3)
      return { descricao: desc, quantidade: q, unidade: danfe[3].toUpperCase() === "M2" ? "m2" : danfe[3].toUpperCase(), valorUnitario: u, valorTotal: t, confianca: "alta" };
  }
  // "2 x R$ 189,90 = R$ 379,80" / "2CH MDF ... R$ 189,90 R$ 379,80"
  let m = l.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s*x\s*R?\$?\s*([\d.,]+)\s*=\s*R?\$?\s*([\d.,]+)\s*$/i);
  if (m) {
    const q = parseFloat(m[2].replace(",", ".")), u = parseMoneyBR(m[3]), t = parseMoneyBR(m[4]);
    if (q > 0 && u !== null && t !== null && Math.abs(q * u - t) <= Math.max(0.05, t * 0.02))
      return { descricao: stripCode(m[1]), quantidade: q, unidade: "un", valorUnitario: u, valorTotal: t, confianca: "alta" };
  }
  // Linha terminada em dois valores: "... UN QTD VALOR_UNIT VALOR_TOTAL"
  // (unidade ANTES da quantidade, como na tabela do DANFE sem NCM).
  const end = moneyAtEnd(l);
  if (!end) return null;
  const total = end.v;
  const mDanfe = end.rest.match(/^(.*?)\s+([A-Za-zÀ-ú]{1,2}\d?)\s+(\d+(?:[.,]\d{1,4})?)\s+([\d]{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*$/);
  if (mDanfe && UNIDADES.includes(mDanfe[2].toUpperCase().replace("Ç", "C"))) {
    const q = parseFloat(mDanfe[3].replace(",", ".")), u = parseMoneyBR(mDanfe[4]);
    if (q > 0 && u !== null && Math.abs(q * u - total) <= Math.max(0.05, total * 0.02) && mDanfe[1].trim().length >= 3)
      return { descricao: stripCode(mDanfe[1]), quantidade: q, unidade: mDanfe[2].toUpperCase() === "M2" ? "m2" : mDanfe[2].toUpperCase(), valorUnitario: u, valorTotal: total, confianca: "alta" };
  }
  // Linha terminada em dois valores: "... QTD UN VALOR_UNIT VALOR_TOTAL"
  const m2 = end.rest.match(/^(.*?)\s+(\d+(?:[.,]\d{1,4})?)\s+([A-Za-zÀ-ú]{1,2}\d?)\s+([\d]{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*$/);
  if (m2 && UNIDADES.includes(m2[3].toUpperCase().replace("Ç", "C"))) {
    const q = parseFloat(m2[2].replace(",", ".")), u = parseMoneyBR(m2[4]);
    if (q > 0 && u !== null && Math.abs(q * u - total) <= Math.max(0.05, total * 0.02) && m2[1].trim().length >= 3)
      return { descricao: stripCode(m2[1]), quantidade: q, unidade: m2[3].toUpperCase() === "M2" ? "m2" : m2[3].toUpperCase(), valorUnitario: u, valorTotal: total, confianca: "alta" };
  }
  // Sem unidade explícita: "... QTD VALOR_UNIT VALOR_TOTAL" — só aceita se a conta fechar.
  const m3 = end.rest.match(/^(.*?)\s+(\d+(?:[.,]\d{1,4})?)\s+([\d]{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\s*$/);
  if (m3) {
    const q = parseFloat(m3[2].replace(",", ".")), u = parseMoneyBR(m3[3]);
    if (q > 0 && u !== null && Math.abs(q * u - total) <= Math.max(0.05, total * 0.02) && m3[1].trim().length >= 3)
      return { descricao: stripCode(m3[1]), quantidade: q, unidade: "un", valorUnitario: u, valorTotal: total, confianca: "media" };
  }
  return null;
}

export function parseNfText(text: string): NfParsed {
  const lines = cleanLines(text ?? "");
  const avisos: string[] = [];
  if (!lines.length) return { fornecedorNome: null, fornecedorCnpj: null, numero: null, dataEmissao: null, vencimento: null, total: null, itens: [], avisos: ["Não foi possível extrair texto do arquivo."] };
  const cnpjLine = lines.findIndex(l => /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|(?<!\d)\d{14}(?!\d)/.test(l) && validCnpj((l.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/) ?? l.match(/(?<!\d)\d{14}(?!\d)/) ?? [""])[0]));
  const fornecedorCnpj = cnpjLine >= 0 ? onlyDigits((lines[cnpjLine].match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/) ?? lines[cnpjLine].match(/(?<!\d)\d{14}(?!\d)/) ?? [""])[0]) : null;
  const fornecedorNome = cnpjLine >= 0 ? findEmitente(lines, cnpjLine) : null;
  const numero = findNumero(lines);
  const dataEmissao = findData(lines);
  const vencimento = findVencimento(lines);
  let total = findTotal(lines);
  const itens: NfItem[] = [];
  for (const l of lines) { const it = parseItemLine(l); if (it) itens.push(it); }
  // Deduplica itens idênticos (o texto do PDF às vezes repete a linha).
  const unicos = itens.filter((it, i) => itens.findIndex(x => x.descricao === it.descricao && x.quantidade === it.quantidade && x.valorTotal === it.valorTotal) === i);
  if (total === null && unicos.length) {
    const soma = unicos.reduce((s, x) => s + (x.valorTotal ?? 0), 0);
    if (soma > 0) { total = Math.round(soma * 100) / 100; avisos.push("Valor total da nota não localizado no texto — somado a partir dos itens."); }
  }
  if (!fornecedorCnpj) avisos.push("CNPJ do fornecedor não encontrado no texto.");
  if (!fornecedorNome) avisos.push("Nome do fornecedor não identificado — confira na revisão.");
  if (!numero) avisos.push("Número da NF não encontrado.");
  if (!dataEmissao) avisos.push("Data de emissão não encontrada.");
  if (!unicos.length) avisos.push("Nenhum item da nota foi identificado no texto.");
  if (total !== null && unicos.length) {
    const soma = unicos.reduce((s, x) => s + (x.valorTotal ?? 0), 0);
    if (soma > 0 && Math.abs(soma - total) > Math.max(1, total * 0.02))
      avisos.push(`A soma dos itens (${brl2(soma)}) não bate com o total da nota (${brl2(total)}) — confira os itens na revisão.`);
  }
  return { fornecedorNome, fornecedorCnpj, numero, dataEmissao, vencimento, total, itens: unicos, avisos };
}

// Inferência de cadastro para um item sem material correspondente: tipo e
// espessura a partir do nome (ex.: "MDF BP Branco TX 15mm" → chapa, 15mm).
export function inferMaterial(descricao: string): { type: "chapa" | "ferragem" | "fita" | "outros"; unit: "chapa" | "m" | "un"; thickness_mm: number | null } {
  const n = (descricao ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const th = n.match(/(\d{1,2}(?:[.,]\d)?)\s*mm/);
  const thickness_mm = th ? Number(th[1].replace(",", ".")) : null;
  if (/\bfita\b|borda/.test(n)) return { type: "fita", unit: "m", thickness_mm };
  if (/mdf|mdp|compensado|chapa|melamina|\bbp\b/.test(n)) return { type: "chapa", unit: "chapa", thickness_mm };
  if (/dobradica|corredica|parafuso|puxador|fechadura|trilho|cabide|suporte|ferragem|amortecedor|pistao/.test(n)) return { type: "ferragem", unit: "un", thickness_mm };
  return { type: "outros", unit: "un", thickness_mm };
}
