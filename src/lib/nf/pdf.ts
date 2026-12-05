// Extração de texto de PDF (server-only). Usa pdf-parse 2.x: lib leve, sem
// dependência nativa, com tipos próprios, que funciona na rota de API do
// Next.js. (A 1.1.1 foi descartada: o pdf.js antigo que ela embute rejeita
// PDFs válidos com "bad XRef entry".) Mantido separado do parser (parse.ts)
// para o cliente nunca importar o pdf-parse no bundle do navegador.
//
// POR QUE O IMPORT É DINÂMICO (não static no topo do módulo):
// o pdfjs-dist que o pdf-parse embute faz `new DOMMatrix()` em escopo de
// módulo e tenta o polyfill a partir do pacote OPCIONAL `@napi-rs/canvas`.
// Em `next start` local ele está instalado e tudo funciona — mas o
// rastreador de arquivos do Next (nft) NÃO inclui dependências opcionais
// carregadas por try/catch, então no deploy da Vercel o `@napi-rs/canvas`
// não existe, o import do pdf-parse quebra com "DOMMatrix is not defined"
// e a rota inteira /api/nf/ler devolve 500 HTML em TODAS as chamadas
// (o import estático roda no carregamento do módulo, antes de qualquer
// handler). Reproduzido em 5 dez 2026 num ambiente só com os arquivos
// rastreados pelo nft. A correção: definir um DOMMatrix mínimo no
// globalThis ANTES de importar o pdf-parse (a extração de texto não usa
// os métodos dele — só a construção em escopo de módulo), e importar o
// pdf-parse de forma preguiçosa, dentro da função, para que uma falha
// vire erro JSON tratado pela rota, nunca 500 no carregamento do módulo.

class DOMMatrixMinimo {
  a = 1; b = 0; c = 0; d = 1; e = 0; f = 0;
  multiply() { return this; }
  translate() { return this; }
  scale() { return this; }
  rotate() { return this; }
  transformPoint(p: { x: number; y: number }) { return p; }
}

function garantirDOMMatrix() {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.DOMMatrix === "undefined") g.DOMMatrix = DOMMatrixMinimo;
}

export async function extractPdfText(buf: Buffer): Promise<string> {
  garantirDOMMatrix();
  let PDFParse: new (opts: { data: Uint8Array }) => {
    getText(): Promise<{ text?: unknown } | null | undefined>;
    destroy(): Promise<void>;
  };
  try {
    ({ PDFParse } = await import("pdf-parse"));
  } catch (e) {
    throw new Error(`não consegui carregar o leitor de PDF no servidor (${String(e)})`);
  }
  const parser = new PDFParse({ data: buf });
  try {
    const result = await parser.getText();
    return String(result?.text ?? "");
  } finally {
    await parser.destroy().catch(() => {});
  }
}
