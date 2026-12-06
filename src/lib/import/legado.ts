// Importações antigas no Projetista leitor — diagnóstico e reparo.
//
// O QUE A LEITURA JÁ RECALCULA: larguras, puxadores e alertas são
// calculados NA LEITURA, a partir das peças guardadas — a regra única de
// largura (src/lib/largura.ts) roda sobre as peças em agruparVisualizacao
// e em montarMoveis, e os puxadores saem de imports.data.hardware. Por
// isso uma importação feita ANTES do PR #34, com as peças certas
// guardadas, já mostra as larguras certas sem reimportar.
//
// O QUE FALTA NA LEITURA: duas informações que o código antigo NÃO
// guardava e que a leitura não consegue inventar:
// 1. A ferragem do arquivo (puxadores, dobradiças, corrediças): o parser
//    separa a ferragem das peças e ela só ia para imports.data.hardware
//    a partir do PR #32 — importação anterior não tem a chave `hardware`
//    e o 3D não tem como saber que o arquivo trazia 9 puxadores.
// 2. As medidas de corte brutas (ALTURA_CORTE/LARGURA_CORTE do XML):
//    peças guardadas pelo editor 3D antigo (ou por importações muito
//    antigas) têm raw só com o ambiente — sem elas, a largura do módulo
//    cai para a maior dimensão da peça, que erra (ex.: tampo do
//    Gaveteiro 364×560 vira 560 mm de largura em vez de 400 mm).
//
// O REPARO: quando o arquivo original está guardado (imports.data.path),
// a rota POST /api/import/reparar relê o arquivo com o parser atual e
// preenche SÓ o que falta — imports.data.hardware e o raw das peças cujo
// raw não tem as medidas de corte. Não reescreve peças, não substitui a
// importação, não muda contagens: depois do reparo, a leitura normal já
// mostra puxadores e larguras certas, sem reimportar. Sem arquivo
// guardado, o aviso aponta para a aba Importar projeto (reimportar).
//
// Só vale para importações DE ARQUIVO (kind xml/csv): importações do
// editor 3D antigo (kind nulo) não têm arquivo para reler, e sem
// ferragem no arquivo o 3D desenha puxadores representados — não é
// importação legada.

export type PecaArmazenada = {
  id?: string;
  name: string;
  module?: string | null;
  length_mm?: number | null;
  width_mm?: number | null;
  thickness_mm?: number | null;
  qty?: number | null;
  raw?: Record<string, string> | null;
};

export type ImportacaoArmazenada = {
  id?: string;
  kind?: string | null;
  filename?: string | null;
  rows?: number | null;
  data?: { path?: string | null; hardware?: unknown; reparado_em?: string | null } | null;
};

export type DiagnosticoLegado = {
  /** true quando a importação é de antes da correção e falta algo. */
  legada: boolean;
  /** Motivos em linguagem simples, para a tela mostrar. */
  motivos: string[];
  /** true quando o arquivo original está guardado e o reparo é possível. */
  podeReparar: boolean;
  /** A importação não guardou a ferragem do arquivo (pré-PR #32). */
  semHardware: boolean;
  /** Peças XML cujo raw não tem as medidas de corte. */
  pecasSemRaw: number;
  totalPecas: number;
  arquivo: string | null;
};

const norm = (s: string) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** true quando o raw traz as medidas de corte do XML do Promob
 * (ALTURA_CORTE e LARGURA_CORTE) — é delas que sai a largura certa do
 * módulo. O CSV do OpenCutList não tem esses campos: a largura dele vem
 * da maior dimensão, que é a regra documentada — por isso o diagnóstico
 * de raw só vale para kind "xml". */
export function temMedidaCorteRaw(raw?: Record<string, string> | null): boolean {
  if (!raw) return false;
  const chaves = Object.keys(raw).map(norm);
  const tem = (nome: string) => chaves.some(k => k === norm(nome));
  if (!(tem("ALTURA_CORTE") && tem("LARGURA_CORTE"))) return false;
  const num = (nome: string) => {
    for (const [k, v] of Object.entries(raw)) {
      if (norm(k) === norm(nome)) {
        const n = Number(String(v).replace(",", "."));
        if (Number.isFinite(n) && n > 0) return n;
      }
    }
    return 0;
  };
  return num("ALTURA_CORTE") > 0 && num("LARGURA_CORTE") > 0;
}

const temMedida = (p: PecaArmazenada) => (p.length_mm ?? 0) > 0 && (p.width_mm ?? 0) > 0 && (p.qty ?? 0) > 0;

export function diagnosticarImportacaoLegada(
  importacao: ImportacaoArmazenada | null,
  parts: PecaArmazenada[],
): DiagnosticoLegado {
  const vazio: DiagnosticoLegado = { legada: false, motivos: [], podeReparar: false, semHardware: false, pecasSemRaw: 0, totalPecas: parts.length, arquivo: importacao?.filename ?? null };
  if (!importacao || !(importacao.rows != null && importacao.rows > 0)) return vazio;
  // Só importação de arquivo (XML/CSV) pode ser legada: a do editor 3D
  // antigo não tem arquivo para reler e já desenha puxadores
  // representados sem ferragem — não há o que reparar nela.
  if (importacao.kind !== "xml" && importacao.kind !== "csv") return vazio;
  const motivos: string[] = [];
  const semHardware = importacao.data?.hardware === undefined;
  if (semHardware) motivos.push("A ferragem do arquivo (puxadores, dobradiças, corrediças) não ficou guardada — o 3D não mostra os puxadores.");
  let pecasSemRaw = 0;
  if (importacao.kind === "xml") {
    pecasSemRaw = parts.filter(p => temMedida(p) && !temMedidaCorteRaw(p.raw)).length;
    if (pecasSemRaw > 0) motivos.push(`${pecasSemRaw} peça(s) sem as medidas de corte guardadas — a largura do módulo pode estar errada.`);
  }
  return {
    legada: motivos.length > 0,
    motivos,
    podeReparar: !!importacao.data?.path,
    semHardware,
    pecasSemRaw,
    totalPecas: parts.length,
    arquivo: importacao.filename ?? null,
  };
}

// ---- Casamento para o reparo (puro, testável) ----

export type PecaRelida = {
  name: string;
  module?: string | null;
  length_mm: number;
  width_mm: number;
  thickness_mm?: number | null;
  raw: Record<string, string>;
};

/** Casa cada peça guardada com a mesma peça relida do arquivo original,
 * por nome + módulo + dimensões (a chave exata do arquivo). O casamento
 * é um-para-um, na ordem: peças repetidas no arquivo casam na ordem em
 * que aparecem. Só entra na lista o que PRECISA de reparo — peça guardada
 * sem as medidas de corte no raw, cuja relida as tem. Peça sem par no
 * arquivo relido (nome ou medida mudou) não é tocada: o reparo nunca
 * adivinha o raw de outra peça. */
export function casarPecasParaReparo(
  armazenadas: PecaArmazenada[],
  relidas: PecaRelida[],
): { atualizacoes: { id?: string; indice: number; rawNovo: Record<string, string> }[]; semPar: number; jaCertas: number } {
  const chave = (nome: string, modulo: string | null | undefined, comp: number | null | undefined, larg: number | null | undefined, esp: number | null | undefined) =>
    [norm(nome), norm(modulo ?? ""), comp ?? 0, larg ?? 0, esp ?? 0].join("|");
  const porChave = new Map<string, PecaRelida[]>();
  for (const r of relidas) {
    const k = chave(r.name, r.module, Math.max(r.length_mm, r.width_mm), Math.min(r.length_mm, r.width_mm), r.thickness_mm ?? null);
    const l = porChave.get(k) ?? [];
    l.push(r); porChave.set(k, l);
  }
  const atualizacoes: { id?: string; indice: number; rawNovo: Record<string, string> }[] = [];
  let semPar = 0, jaCertas = 0;
  armazenadas.forEach((p, indice) => {
    if (!temMedida(p)) return;
    if (temMedidaCorteRaw(p.raw)) { jaCertas++; return; }
    const k = chave(p.name, p.module, Math.max(p.length_mm ?? 0, p.width_mm ?? 0), Math.min(p.length_mm ?? 0, p.width_mm ?? 0), p.thickness_mm ?? null);
    const fila = porChave.get(k);
    const par = fila?.shift();
    if (!par || !temMedidaCorteRaw(par.raw)) { semPar++; return; }
    atualizacoes.push({ id: p.id, indice, rawNovo: par.raw });
  });
  return { atualizacoes, semPar, jaCertas };
}
