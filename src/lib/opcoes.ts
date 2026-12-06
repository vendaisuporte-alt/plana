// Opção A/B e variação com/sem montagem no orçamento (regras puras, sem
// React). Referências: ANA (opção A/B no orçamento, a escolha do cliente
// registrada) e Nexo Planejados (Premium com montagem / Express sem
// montagem, 20% OFF).
//
// Modelo: o orçamento continua sendo a lista de ambientes do
// src/lib/pricing.ts. Uma "opção" é uma variante completa desse orçamento
// (mesmos ambientes, acabamentos/extras diferentes), com nome próprio e um
// interruptor "inclui montagem". Cada opção tem dois preços: com montagem
// (o preço normal do calc) e sem montagem (desconto comercial sobre o
// preço final — padrão 20%, configurável na empresa). O desconto é
// comercial: o custo registrado não muda, porque na tabela da empresa
// fábrica e montagem compartilham o mesmo valor por metro e não dá para
// separar honestamente quanto é só montagem.
//
// A escolha do cliente (opção + com/sem montagem) é gravada em
// quotes.data.escolha pela função choose_proposal_option (migration
// supabase/0015_opcao_ab_montagem.sql). Sem a migration aplicada, a
// página pública cai para o aceite antigo (Opção A, com montagem) e avisa
// — a proposta continua funcionando.
//
// A escolha alimenta a lista de compras: ao gerar compras da importação,
// só entram as chapas da família de acabamento da opção escolhida
// (MDF BP, MDF AD/amadeirado ou laca/PU). Ferragem, fita e outros itens
// não dependem do acabamento e entram sempre. Material cuja família não
// dá para identificar também entra — nunca se exclui algo por dúvida.
import { Room, Table, Params, calc } from "./pricing";
import { round2 } from "./gestao";

export const DESCONTO_SEM_MONTAGEM_PADRAO = 20;
export const DESCONTO_SEM_MONTAGEM_MAX = 90;

export type OpcaoId = "A" | "B";
export type OpcaoOrcamento = {
  id: OpcaoId;
  nome: string;
  rooms: Room[];
  params: Params;
  /** false = a opção é vendida sem montagem (o preço já sai com desconto). */
  comMontagem: boolean;
  /** Desconto % aplicado quando a opção é vendida sem montagem. */
  descontoSemMontagem: number;
};
export type OpcaoCalculada = OpcaoOrcamento & {
  rows: { n: string; ml: number; price: number }[];
  /** Preço com montagem (o preço normal do orçamento). */
  precoComMontagem: number;
  /** Preço sem montagem (desconto aplicado sobre o preço com montagem). */
  precoSemMontagem: number;
  /** Preço da opção conforme o interruptor comMontagem. */
  preco: number;
  custo: number;
  /** Lucro e margem do preço vigente (descontando RT/impostos/vendedor). */
  lucro: number;
  margem: number; // 0..1
};
export type EscolhaProposta = {
  opcao: OpcaoId;
  comMontagem: boolean;
  por?: string;
  em?: string;
};
export type VarianteProposta = { opcao: OpcaoId; nome: string; comMontagem: boolean; preco: number };

/** Desconto válido: 0–90%. Fora disso, volta para o padrão — nunca um
 *  desconto inventado ou um preço negativo. */
export function descontoValido(d: unknown): number {
  const n = typeof d === "number" && isFinite(d) ? d : DESCONTO_SEM_MONTAGEM_PADRAO;
  if (n <= 0) return 0;
  if (n > DESCONTO_SEM_MONTAGEM_MAX) return DESCONTO_SEM_MONTAGEM_MAX;
  return round2(n);
}

/** Preço de uma opção, com ou sem montagem, a partir do calc(). */
export function calcularOpcao(o: OpcaoOrcamento, t: Table): OpcaoCalculada | null {
  const c = calc(o.rooms, t, o.params);
  if (!c) return null;
  const d = descontoValido(o.descontoSemMontagem);
  const precoComMontagem = round2(c.price);
  const precoSemMontagem = round2(precoComMontagem * (1 - d / 100));
  const preco = o.comMontagem ? precoComMontagem : precoSemMontagem;
  const taxas = (o.params.rt + o.params.im + o.params.vd) / 100;
  const lucro = round2(preco - c.cost - preco * taxas);
  return {
    ...o, descontoSemMontagem: d, rows: c.rows,
    precoComMontagem, precoSemMontagem, preco,
    custo: round2(c.cost), lucro,
    margem: preco > 0 ? lucro / preco : 0,
  };
}

/** As variantes que o cliente vê na proposta pública: cada opção com e
 *  sem montagem, a partir dos preços já calculados e gravados na proposta
 *  (a página pública é anônima e não tem acesso à tabela da empresa para
 *  recalcular). Sem opções registradas, volta a variante única legada. */
export function variantesDaProposta(opcoes: { id: OpcaoId; nome: string; precoComMontagem: number; precoSemMontagem: number }[] | null | undefined): VarianteProposta[] {
  if (!opcoes?.length) return [];
  const out: VarianteProposta[] = [];
  for (const o of opcoes) {
    if (!(o.precoComMontagem > 0)) continue;
    out.push({ opcao: o.id, nome: o.nome, comMontagem: true, preco: o.precoComMontagem });
    out.push({ opcao: o.id, nome: o.nome, comMontagem: false, preco: o.precoSemMontagem });
  }
  return out;
}

/** Texto curto da escolha, para a tela interna e a lista de compras. */
export function resumoEscolha(e: EscolhaProposta | null | undefined, opcoes?: OpcaoOrcamento[] | null): string {
  if (!e) return "";
  const nome = opcoes?.find(o => o.id === e.opcao)?.nome ?? `Opção ${e.opcao}`;
  return `${nome} · ${e.comMontagem ? "com montagem" : "sem montagem"}`;
}

/** Família de acabamento de um nome (acabamento do orçamento ou material
 *  cadastrado/importado): "bp", "ad" ou "laca", ou null quando não dá
 *  para identificar. "MDF BP branco" → bp; "MDF AD amadeirado" → ad;
 *  "Laca ou PU premium" → laca. */
export type FamiliaAcabamento = "bp" | "ad" | "laca";
export function familiaAcabamento(nome: string | null | undefined): FamiliaAcabamento | null {
  if (!nome) return null;
  const toks = nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
  if (toks.includes("laca") || toks.includes("pu")) return "laca";
  if (toks.includes("ad") || toks.includes("amadeirado")) return "ad";
  if (toks.includes("bp")) return "bp";
  return null;
}

/** A lista de compras deve trazer só os materiais da opção escolhida?
 *  Chapas entram só quando a família do material é a mesma de algum
 *  acabamento da opção escolhida; ferragem, fita e outros entram sempre;
 *  material sem família identificável entra (nunca excluir por dúvida). */
export function materialEntraNaLista(materialName: string, materialType: string | null | undefined, roomsEscolhidos: Room[]): { entra: boolean; motivo: string } {
  if (materialType !== "chapa") return { entra: true, motivo: "" };
  const fam = familiaAcabamento(materialName);
  if (!fam) return { entra: true, motivo: "" };
  const fams = new Set(roomsEscolhidos.map(r => familiaAcabamento(r.ac)).filter((f): f is FamiliaAcabamento => f !== null));
  if (fams.size === 0) return { entra: true, motivo: "" };
  if (fams.has(fam)) return { entra: true, motivo: "" };
  return { entra: false, motivo: `fora da opção escolhida (${fam.toUpperCase()})` };
}

/** Item mínimo que a lista de compras filtra: nome do material e tipo.
 *  O filtro é a mesma regra de materialEntraNaLista, aplicada à lista
 *  inteira — um só lugar para a regra, usado pela importação e pelo
 *  plano de corte, e testado como função pura. */
export type ItemListaCompras = { materialName: string; type?: string | null };
export function filtrarListaCompras<T extends ItemListaCompras>(
  itens: T[],
  escolha: { opcao: OpcaoId; opcoes?: OpcaoOrcamento[] | null } | null | undefined,
): { dentro: T[]; fora: { item: T; motivo: string }[] } {
  const dentro: T[] = []; const fora: { item: T; motivo: string }[] = [];
  // Sem escolha registrada, ou sem ambientes na opção escolhida, a lista
  // é a de antes, sem filtro — nunca excluir sem saber qual é a opção.
  const rooms = escolha?.opcoes?.find(o => o.id === escolha.opcao)?.rooms ?? [];
  for (const it of itens) {
    if (!escolha || !rooms.length) { dentro.push(it); continue; }
    const r = materialEntraNaLista(it.materialName, it.type ?? null, rooms);
    if (r.entra) dentro.push(it); else fora.push({ item: it, motivo: r.motivo });
  }
  return { dentro, fora };
}

/** Escolha registrada de um projeto, como vem da proposta aceita
 *  (quotes.data.escolha + quotes.data.opcoes). */
export type EscolhaRegistrada = {
  projectId: string;
  projectName: string;
  escolha: EscolhaProposta;
  opcoes: OpcaoOrcamento[] | null;
};

/** Quais avisos de escolha mostrar em Gestão › Compras.
 *  - Com um projeto filtrado: o aviso desse projeto, mesmo sem nenhuma
 *    compra vinculada — é quando o dono vai comprar que ele precisa saber
 *    qual opção o cliente escolheu.
 *  - Sem filtro: os avisos dos projetos que aparecem na lista atual, ou
 *    cujo nome casa com a busca digitada.
 *  Nunca inventa escolha: só entra o que está gravado em
 *  quotes.data.escolha. */
export function avisosEscolha(
  escolhas: EscolhaRegistrada[],
  o: { projetoId?: string | null; busca?: string; projetosNaLista?: string[] },
): EscolhaRegistrada[] {
  const busca = (o.busca ?? "").trim().toLowerCase();
  return escolhas.filter(e => {
    if (o.projetoId) return e.projectId === o.projetoId;
    if (o.projetosNaLista?.includes(e.projectId)) return true;
    if (busca && e.projectName.toLowerCase().includes(busca)) return true;
    return false;
  });
}
