// Aba Arquivos do projeto — montagem PURA da lista de arquivos, sem
// acesso a banco.
//
// O dono procurou o arquivo de exemplo subido no projeto de teste e não
// encontrou: antes desta mudança, cada tipo de arquivo vivia num canto
// (importação, foto do ambiente, foto da NF, simulação) e a importação
// nem guardava o arquivo enviado. A aba Arquivos reúne tudo o que
// pertence ao projeto, de todas as fontes:
//
// - imports: arquivo importado (XML/CSV lido), anexo nativo (.promob/.skp)
//   e arquivo enviado (contrato, foto, outro). O caminho no bucket fica
//   em `data.path` quando existe — importações confirmadas antes desta
//   mudança não guardaram o arquivo e aparecem como registro, com a
//   explicação honesta de que o original não foi guardado.
// - designs.data.ambiente.photo: foto do ambiente.
// - measurements.photos: fotos da visita técnica.
// - purchase_orders.nf_foto: foto da NF da compra.
// - ai_jobs.output_path: render/simulação gerada.
// - contracts: contrato gerado (texto no banco, sem arquivo) — aparece
//   como registro, com o caminho para abrir na aba Contrato.
//
// Nada aqui inventa arquivo: sem caminho no bucket, não há botão de abrir.

export type EntradaArquivo = {
  id: string;
  titulo: string;
  tipo: string;
  data: string | null;
  /** Caminho no bucket project-files, quando o arquivo foi guardado. */
  path: string | null;
  /** Sem caminho: só o registro existe, o arquivo original não foi guardado. */
  semArquivo: boolean;
  detalhe: string | null;
};

export type FonteArquivos = {
  imports?: { id: string; source: string | null; filename: string | null; kind: string | null; rows: number | null; created_at: string | null; data?: { path?: string; substituida_em?: string } | null }[];
  fotoAmbiente?: { photo: string; ambiente: string } | null;
  fotosVisita?: string[];
  fotosNf?: { id: string; nf: string | null; item: string | null; nf_foto: string; created_at: string | null }[];
  renders?: { id: string; kind: string | null; output_path: string; created_at: string | null }[];
  contratos?: { id: string; created_at: string | null }[];
};

const rotuloImport = (kind: string | null, source: string | null) => {
  if (kind === "anexo") return "Anexo do projeto";
  if (kind === "arquivo") return "Arquivo enviado";
  if (kind === "xml" || source === "promob") return "Projeto importado (Promob XML)";
  if (kind === "csv" || source === "sketchup") return "Projeto importado (CSV)";
  return "Projeto importado";
};

const nomeArquivo = (filename: string | null, fallback: string) => filename?.trim() ? filename.trim() : fallback;

/** Junta todas as fontes numa lista só, mais recentes primeiro. */
export function montarEntradas(f: FonteArquivos): EntradaArquivo[] {
  const out: EntradaArquivo[] = [];
  for (const imp of f.imports ?? []) {
    const path = imp.data?.path ?? null;
    // Importação substituída por uma reimportação (rows = 0 +
    // data.substituida_em): a entrada continua na lista, mas marcada —
    // antes, duas entradas iguais do mesmo arquivo apareciam lado a lado
    // sem nenhuma explicação (teste de 6 dez 2026).
    const substituidaEm = imp.data?.substituida_em ?? null;
    const substituidaTxt = substituidaEm ? `Substituída em ${new Date(substituidaEm).toLocaleDateString("pt-BR")}` : null;
    out.push({
      id: `import-${imp.id}`,
      titulo: nomeArquivo(imp.filename, "Arquivo importado"),
      tipo: rotuloImport(imp.kind, imp.source),
      data: imp.created_at,
      path,
      semArquivo: !path,
      detalhe: substituidaTxt ?? (path
        ? (imp.rows != null && imp.rows > 0 ? `${imp.rows} ${imp.rows === 1 ? "peça lida" : "peças lidas"}` : null)
        : "Arquivo original não guardado — só o registro da importação."),
    });
  }
  if (f.fotoAmbiente?.photo) {
    out.push({
      id: "foto-ambiente",
      titulo: `Foto do ambiente (${f.fotoAmbiente.ambiente})`,
      tipo: "Foto do ambiente",
      data: null, path: f.fotoAmbiente.photo, semArquivo: false, detalhe: null,
    });
  }
  (f.fotosVisita ?? []).forEach((path, i) => out.push({
    id: `foto-visita-${i}`,
    titulo: `Foto da visita técnica (${i + 1})`,
    tipo: "Foto da visita",
    data: null, path, semArquivo: false, detalhe: null,
  }));
  for (const nf of f.fotosNf ?? []) {
    out.push({
      id: `nf-${nf.id}`,
      titulo: nf.nf ? `Foto da NF ${nf.nf}` : `Foto da NF — ${nf.item ?? "compra"}`,
      tipo: "Foto da NF",
      data: nf.created_at, path: nf.nf_foto, semArquivo: false, detalhe: nf.item,
    });
  }
  for (const r of f.renders ?? []) {
    out.push({
      id: `render-${r.id}`,
      titulo: r.kind === "render-realista" ? "Render realista (navegador)" : "Simulação por IA",
      tipo: "Render / simulação",
      data: r.created_at, path: r.output_path, semArquivo: false, detalhe: null,
    });
  }
  for (const c of f.contratos ?? []) {
    out.push({
      id: `contrato-${c.id}`,
      titulo: "Contrato gerado",
      tipo: "Contrato",
      data: c.created_at, path: null, semArquivo: true,
      detalhe: "O texto do contrato fica na aba Contrato e pagamentos.",
    });
  }
  out.sort((a, b) => {
    const da = a.data ? new Date(a.data).getTime() : 0;
    const db = b.data ? new Date(b.data).getTime() : 0;
    return db - da;
  });
  return out;
}
