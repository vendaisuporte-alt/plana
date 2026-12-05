// O pdfjs-dist não publica tipos para o módulo do worker (pdf.worker.mjs).
// Só precisamos do WorkerMessageHandler, registrado em globalThis.pdfjsWorker
// por src/lib/nf/pdf.ts — ver o comentário lá sobre o "fake worker".
declare module "pdfjs-dist/legacy/build/pdf.worker.mjs" {
  export const WorkerMessageHandler: unknown;
}
