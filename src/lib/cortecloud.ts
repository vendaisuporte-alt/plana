// Ponte CorteCloud v1 — exportação das peças do projeto no formato JSON
// oficial de importação do CorteCloud (documentação indicada pelo suporte:
// apis.cortecloud.com.br/docs/guias/importacao-json/, especificação em
// workspace/plana/ponte-cortecloud-spec.md).
//
// Formato: raiz { versao: "1.0.0", pecas: [...] }, tudo em milímetros.
// Peça: descricao, quantidade, material { id, nome }, comprimento, largura,
// veio (sem_veio | a_favor_do_comprimento | a_favor_da_largura) e
// fitas { c1, c2, l1, l2 } booleanos. Furos/usinagens ficam fora da v1:
// a Plana não guarda furação estruturada hoje.
//
// O ponto crítico é material.id: é o id do material no catálogo da central
// onde o serviço será produzido — dado que a Plana não tinha. Ele é
// cadastrado uma vez por material (materials.cortecloud_id, migration
// 0021) e a exportação NÃO gera arquivo com peça sem mapeamento: lista as
// peças pendentes para o usuário cadastrar o ID antes, em vez de gerar um
// arquivo que a importação vai rejeitar peça a peça.
//
// Veio: a Plana não guarda → padrão sem_veio, editável na prévia (veio
// errado em madeirado é erro caro; nunca chutar).
// Fitas: a Plana sabe QUANTOS lados têm fita (parts.edges, ex.:
// "2 lado(s) com fita"), não QUAIS → a prévia mostra os 4 lados para
// confirmar/ajustar. Quando o arquivo original nomeia os lados
// (ex.: "C1 L1"), eles já vêm marcados.

export type VeioCorteCloud = "sem_veio" | "a_favor_do_comprimento" | "a_favor_da_largura";
export type FitasCorteCloud = { c1: boolean; c2: boolean; l1: boolean; l2: boolean };

export const VEIOS: { valor: VeioCorteCloud; rotulo: string }[] = [
  { valor: "sem_veio", rotulo: "Sem veio" },
  { valor: "a_favor_do_comprimento", rotulo: "Veio a favor do comprimento" },
  { valor: "a_favor_da_largura", rotulo: "Veio a favor da largura" },
];

export const LADOS_FITA = ["c1", "c2", "l1", "l2"] as const;
export type LadoFita = (typeof LADOS_FITA)[number];

// Peça como a Plana guarda (tabela parts).
export type PecaPlana = {
  id?: string | null;
  name?: string | null;
  module?: string | null;
  material?: string | null;
  material_id?: string | null;
  length_mm?: number | null;
  width_mm?: number | null;
  qty?: number | null;
  edges?: string | null;
  // Confirmação salva na prévia (migration 0023): lados de fita e veio
  // escolhidos pelo usuário, para reabrir a prévia como ele deixou.
  cortecloud_fitas?: Partial<FitasCorteCloud> | null;
  cortecloud_veio?: string | null;
};

// Material cadastrado na Plana (tabela materials).
export type MaterialPlana = {
  id: string;
  name: string;
  cortecloud_id?: string | number | null;
};

// Linha da prévia de exportação: o que a tela mostra e o usuário confirma
// (veio e fitas editáveis) antes de gerar o arquivo.
export type ItemPreviaCorteCloud = {
  chave: string;
  descricao: string;
  quantidade: number;
  comprimento: number;
  largura: number;
  materialNome: string;
  // ID do material no catálogo da central; null = sem mapeamento.
  materialCorteCloudId: string | number | null;
  mapeado: boolean;
  // Por que a peça não pode ir no arquivo (sem mapeamento, medida inválida…).
  pendencia: string | null;
  veio: VeioCorteCloud;
  fitas: FitasCorteCloud;
  // Quantos lados com fita o arquivo original diz (null = não diz).
  ladosFitaArquivo: number | null;
};

export type PecaCorteCloud = {
  descricao: string;
  quantidade: number;
  material: { id: string | number; nome: string };
  comprimento: number;
  largura: number;
  veio: VeioCorteCloud;
  fitas: FitasCorteCloud;
};

export type ArquivoCorteCloud = { versao: "1.0.0"; pecas: PecaCorteCloud[] };

export const NOME_ARQUIVO_CORTECLOUD = "projeto-cortecloud.json";

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

// O ID cadastrado é texto livre (o usuário copia do catálogo da central).
// ID só de dígitos vai como número no JSON; qualquer outro formato vai
// como texto, exatamente como cadastrado — sem inventar conversão.
export function idCorteCloud(valor: string | number | null | undefined): string | number | null {
  if (valor == null) return null;
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  const t = valor.trim();
  if (!t) return null;
  if (/^\d+$/.test(t)) {
    const n = Number(t);
    if (Number.isSafeInteger(n)) return n;
  }
  return t;
}

// Lados com fita a partir do que a Plana guardou em parts.edges:
// - lados nomeados ("C1 L1", "c1,c2") → esses lados marcados;
// - contagem ("2 lado(s) com fita", "2") → nenhum lado marcado (a Plana
//   não sabe quais), mas a contagem volta para a prévia conferir;
// - vazio/ilegível → contagem null (o arquivo não diz).
export function fitasDoArquivo(edges: string | null | undefined): {
  fitas: FitasCorteCloud;
  lados: number | null;
} {
  const fitas: FitasCorteCloud = { c1: false, c2: false, l1: false, l2: false };
  const t = String(edges ?? "").trim();
  if (!t) return { fitas, lados: null };
  const nomeados = LADOS_FITA.filter(lado => new RegExp(`\\b${lado}\\b`, "i").test(t));
  if (nomeados.length) {
    for (const lado of nomeados) fitas[lado] = true;
    return { fitas, lados: nomeados.length };
  }
  const m = t.match(/\d+/);
  if (m) {
    const n = Number(m[0]);
    if (n >= 0 && n <= 4) return { fitas, lados: n };
  }
  return { fitas, lados: null };
}

export function contarFitas(fitas: FitasCorteCloud): number {
  return LADOS_FITA.filter(l => fitas[l]).length;
}

// Monta a prévia: casa cada peça com o material cadastrado (pelo
// material_id da importação; sem ele, pelo nome exato normalizado — peça
// vinda do Projetista pode não ter material_id) e marca as pendências.
export function prepararExportacaoCorteCloud(
  pecas: PecaPlana[],
  materiais: MaterialPlana[],
): ItemPreviaCorteCloud[] {
  const porId = new Map(materiais.map(m => [m.id, m]));
  const porNome = new Map(materiais.map(m => [norm(m.name), m]));
  return (pecas ?? []).map((p, i) => {
    const nome = (p.name ?? "").trim() || `Peça ${i + 1}`;
    const modulo = (p.module ?? "").trim();
    const descricao = modulo ? `${modulo} - ${nome}` : nome;
    const mat =
      (p.material_id ? porId.get(p.material_id) : undefined) ??
      (p.material ? porNome.get(norm(p.material)) : undefined) ??
      null;
    const materialNome = mat?.name ?? (p.material ?? "").trim() ?? "";
    const ccId = mat ? idCorteCloud(mat.cortecloud_id) : null;
    const comprimento = Number(p.length_mm) || 0;
    const largura = Number(p.width_mm) || 0;
    const quantidade = Math.round(Number(p.qty) || 0);
    const doArquivo = fitasDoArquivo(p.edges);
    const lados = doArquivo.lados;
    // Marcação salva na prévia vence a inferência do arquivo original.
    const salvas = p.cortecloud_fitas;
    const fitas: FitasCorteCloud = salvas && typeof salvas === "object"
      ? { c1: !!salvas.c1, c2: !!salvas.c2, l1: !!salvas.l1, l2: !!salvas.l2 }
      : doArquivo.fitas;
    const veioSalvo = VEIOS.some(v => v.valor === p.cortecloud_veio)
      ? (p.cortecloud_veio as VeioCorteCloud) : "sem_veio";
    let pendencia: string | null = null;
    if (!(comprimento > 0 && largura > 0)) pendencia = "sem medidas de corte válidas";
    else if (!(quantidade > 0)) pendencia = "quantidade inválida";
    else if (!mat) pendencia = "material não cadastrado na Plana";
    else if (ccId == null) pendencia = "material sem ID no CorteCloud";
    return {
      chave: p.id ?? `peca-${i}`,
      descricao,
      quantidade,
      comprimento,
      largura,
      materialNome: materialNome || "Sem material",
      materialCorteCloudId: ccId,
      mapeado: ccId != null,
      pendencia,
      veio: veioSalvo,
      fitas,
      ladosFitaArquivo: lados,
    };
  });
}

export type ResultadoExportacaoCorteCloud = {
  // null quando há pendência: não se gera arquivo que vai falhar lá.
  arquivo: ArquivoCorteCloud | null;
  pendentes: ItemPreviaCorteCloud[];
};

// Gera o arquivo a partir da prévia confirmada (veio/fitas já ajustados
// pelo usuário). Com qualquer peça pendente, devolve arquivo null e a
// lista de pendentes — o usuário cadastra o ID que falta e tenta de novo.
export function gerarArquivoCorteCloud(
  itens: ItemPreviaCorteCloud[],
): ResultadoExportacaoCorteCloud {
  const pendentes = (itens ?? []).filter(it => it.pendencia || it.materialCorteCloudId == null);
  if (!itens?.length || pendentes.length) return { arquivo: null, pendentes };
  return {
    arquivo: {
      versao: "1.0.0",
      pecas: itens.map(it => ({
        descricao: it.descricao,
        quantidade: it.quantidade,
        material: { id: it.materialCorteCloudId as string | number, nome: it.materialNome },
        comprimento: it.comprimento,
        largura: it.largura,
        veio: it.veio,
        fitas: { c1: !!it.fitas.c1, c2: !!it.fitas.c2, l1: !!it.fitas.l1, l2: !!it.fitas.l2 },
      })),
    },
    pendentes: [],
  };
}
