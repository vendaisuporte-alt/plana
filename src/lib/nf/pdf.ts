// Extração de texto de PDF (server-only). Usa pdf-parse 2.x: lib leve, sem
// dependência nativa, com tipos próprios, que funciona na rota de API do
// Next.js. (A 1.1.1 foi descartada: o pdf.js antigo que ela embute rejeita
// PDFs válidos com "bad XRef entry".) Mantido separado do parser (parse.ts)
// para o cliente nunca importar o pdf-parse no bundle do navegador.
import { PDFParse } from "pdf-parse";

export async function extractPdfText(buf: Buffer): Promise<string> {
  const parser = new PDFParse({ data: buf });
  try {
    const result = await parser.getText();
    return String(result?.text ?? "");
  } finally {
    await parser.destroy().catch(() => {});
  }
}
