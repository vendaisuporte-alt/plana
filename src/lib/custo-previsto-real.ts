// Custo previsto × realizado por projeto, por categoria (regras puras,
// sem React). Estende o orçado × real (src/lib/orcadoReal.ts), que já
// compara o custo orçado da proposta com o custo real total e a margem:
// aqui o mesmo custo é aberto por categoria, só com dado já registrado.
//
// PREVISTO (nesta ordem de preferência):
//  1. custo direto da importação do Projetista (imports.data.cost, ou
//     quotes.data.cost quando a proposta nasceu da importação — esse é
//     o previsto da época da proposta): materiais/chapas, fita de borda
//     e ferragens, mais a mão de obra digitada na proposta
//     (quotes.data.labor). Material sem preço cadastrado não entra no
//     total da importação, então o previsto é marcado como PARCIAL em
//     vez de fingir que é o custo inteiro.
//  2. sem importação, o custo orçado da proposta (orcadoReal) como
//     total previsto, sem abertura por categoria — a proposta manual
//     por metro não guarda essa abertura, e ela não é inventada.
//
// REALIZADO:
//  - compras/NF (purchase_orders.custo) que já saíram da lista: status
//    "pedido" ou "recebido", ou pagas, ou com NF. Compra "a_comprar"
//    é lista de compras — o custo dela nasceu do previsto da
//    importação; contá-la como realizado faria o desvio nascer ~zero
//    sem nada ter sido comprado. Ela aparece à parte, como "a comprar".
//  - mão de obra: horas de produção × custo da hora, mais compras e
//    lançamentos classificados como montagem/mão de obra.
//  - lançamentos de saída do Financeiro vinculados ao projeto, EXCETO
//    pagamento de custo fixo (custo_fixo_id ou categoria "custo fixo"):
//    custo fixo/avulso da empresa não é custo do projeto (PR #48).
//  - terceirização/corte (ex.: central/CorteCloud) só entra quando o
//    valor foi registrado manualmente em compra ou lançamento — a
//    ponte CorteCloud v1 não guarda custo, e nenhum valor é estimado.
//  - custo adicional de pendência de obra NÃO entra aqui: ele só vira
//    custo quando vira compra/lançamento, e aditivo aprovado entra na
//    venda (projects.value). Contar a pendência também seria contar
//    duas vezes; o valor é só sinalizado para a tela avisar.
//
// Categoria sem dado mostra previsto null ("—" na tela), nunca zero
// enganoso; desvio de categoria só existe com previsto e realizado
// maiores que zero (realizado zero costuma ser "ainda não comprou").
import { round2 } from "./gestao";

export type CategoriaCusto = "materiais" | "fitas" | "ferragens" | "terceirizacao" | "maoObra" | "outros";
export const ROTULO_CATEGORIA: Record<CategoriaCusto, string> = {
  materiais: "Materiais e chapas",
  fitas: "Fita de borda",
  ferragens: "Ferragens",
  terceirizacao: "Terceirização / corte",
  maoObra: "Montagem / mão de obra",
  outros: "Outros",
};
const ORDEM: CategoriaCusto[] = ["materiais", "fitas", "ferragens", "terceirizacao", "maoObra", "outros"];

// Formato de imports.data.cost / quotes.data.cost (src/lib/import/cost.ts).
export type CustoImportacao = {
  materialCost?: number | null;
  edgeCost?: number | null;
  edgeM?: number | null;
  hardwareCost?: number | null;
  totalCost?: number | null;
  unpriced?: string[] | null;
  groups?: { type?: string | null; cost?: number | null; missingPrice?: boolean | null; materialName?: string | null }[] | null;
};
export type CompraCusto = {
  item?: string | null; categoria?: string | null; unidade?: string | null;
  custo?: number | string | null; status?: string | null;
  nf?: string | null; pago_em?: string | null;
};
export type LancamentoCusto = {
  descricao?: string | null; categoria?: string | null;
  valor?: number | string | null; custo_fixo_id?: string | null;
};
export type CustoPrevistoRealInput = {
  importacao: CustoImportacao | null; // custo direto da importação/proposta
  laborPrevisto: number | null; // quotes.data.labor (null/0 = não informado)
  custoOrcadoProposta: number | null; // de calcularOrcadoReal
  compras: CompraCusto[];
  lancamentos: LancamentoCusto[]; // fin_entries de saída do projeto
  horas: number;
  horaCusto: number; // 0 = não definido
  pendenciasAdicional?: number; // custo_adicional das pendências (só aviso)
};
export type LinhaCategoria = {
  id: CategoriaCusto; rotulo: string;
  previsto: number | null; realizado: number;
  desvio: number | null; desvioPct: number | null; // realizado − previsto
};
export type CustoPrevistoReal = {
  categorias: LinhaCategoria[];
  temPrevisto: boolean;
  previstoFonte: "importacao" | "proposta" | null;
  previstoTotal: number | null;
  previstoParcial: boolean; // há material/fita sem preço fora do previsto
  semPreco: string[]; // materiais da importação sem preço cadastrado
  fitaSemPreco: boolean; // há metros de fita mas nenhum custo de fita
  laborPrevistoInformado: boolean;
  temRealizado: boolean;
  realizadoTotal: number;
  desvioTotal: number | null;
  desvioPctTotal: number | null;
  comprasRealizadas: number; // soma das compras que entraram no realizado
  nComprasRealizadas: number;
  aComprar: { total: number; n: number }; // lista de compras, fora do realizado
  comprasSemCusto: number; // compras sem custo lançado
  lancamentosTotal: number; // soma dos lançamentos que entraram
  nLancamentos: number;
  fixosExcluidos: { total: number; n: number }; // custo fixo fora do projeto
  maoObraHoras: number; // horas × custo da hora
  horasSemCusto: boolean;
  pendenciasAdicional: number; // não contado (ver cabeçalho)
};

const n = (v: number | string | null | undefined) => {
  const x = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};
const norm = (s: string | null | undefined) =>
  (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// Classifica compra/lançamento pela categoria gravada e, sem ela, pelo
// texto do item/descrição. Sem sinal nenhum: compra é material (mesmo
// padrão da v_fluxo) e lançamento é "outros".
const REGRAS: [RegExp, CategoriaCusto][] = [
  [/cortecloud|corte cloud|central de corte|terceir|usinagem|servico de corte|corte e fita|corte\/fita|^corte\b/, "terceirizacao"],
  [/\bfita/, "fitas"],
  [/ferrage|corredica|dobradica|puxador|parafuso|amortecedor|pistao|trilho|fechadura|kit porta|suporte de prateleira/, "ferragens"],
  [/montagem|montador|mao de obra|mao-de-obra|diaria|instalacao/, "maoObra"],
  [/frete|transporte|entrega|carreto/, "outros"],
  [/chapa|mdf|mdp|compensado|madeira|material|laminado|vidro|espelho|perfil|tampo/, "materiais"],
];
export function classificarCusto(texto: string | null | undefined, categoria: string | null | undefined, origem: "compra" | "lancamento"): CategoriaCusto {
  const c = norm(categoria), t = norm(texto);
  // Categoria específica gravada (ferragens, fita, corte...) vence o
  // texto; categoria genérica ("Materiais", "Outros") não esconde um
  // item específico — "corrediças" continua ferragem.
  for (const [re, cat] of REGRAS.slice(0, 5)) if (re.test(c)) return cat;
  for (const [re, cat] of REGRAS) if (re.test(t)) return cat;
  for (const [re, cat] of REGRAS) if (re.test(c)) return cat;
  return origem === "compra" ? "materiais" : "outros";
}

// Compra realizada = já saiu da lista de compras. "a_comprar" sem
// pagamento e sem NF ainda é previsto, não realizado.
export const compraRealizada = (x: CompraCusto) =>
  x.status === "pedido" || x.status === "recebido" || !!x.pago_em || !!(x.nf && String(x.nf).trim());

export function calcularCustoPrevistoReal(i: CustoPrevistoRealInput): CustoPrevistoReal {
  // ---- previsto por categoria ----
  const imp = i.importacao;
  const previsto: Record<CategoriaCusto, number | null> = {
    materiais: null, fitas: null, ferragens: null, terceirizacao: null, maoObra: null, outros: null,
  };
  let previstoFonte: CustoPrevistoReal["previstoFonte"] = null;
  let previstoTotal: number | null = null;
  const semPreco = [...new Set([...(imp?.unpriced ?? []), ...((imp?.groups ?? []).filter(g => g.missingPrice).map(g => g.materialName ?? "")).filter(Boolean)])];
  const fitaSemPreco = !!imp && n(imp.edgeM) > 0 && n(imp.edgeCost) <= 0;
  const labor = n(i.laborPrevisto);
  if (imp && n(imp.totalCost) > 0) {
    previstoFonte = "importacao";
    if (n(imp.materialCost) > 0) previsto.materiais = round2(n(imp.materialCost));
    if (n(imp.edgeCost) > 0) previsto.fitas = round2(n(imp.edgeCost));
    if (n(imp.hardwareCost) > 0) previsto.ferragens = round2(n(imp.hardwareCost));
    if (labor > 0) previsto.maoObra = round2(labor);
    previstoTotal = round2(n(imp.totalCost) + (labor > 0 ? labor : 0));
  } else if (i.custoOrcadoProposta != null && i.custoOrcadoProposta > 0) {
    previstoFonte = "proposta";
    previstoTotal = round2(i.custoOrcadoProposta);
    if (labor > 0) previsto.maoObra = round2(labor);
  }

  // ---- realizado por categoria ----
  const realizado: Record<CategoriaCusto, number> = { materiais: 0, fitas: 0, ferragens: 0, terceirizacao: 0, maoObra: 0, outros: 0 };
  let comprasRealizadas = 0, nComprasRealizadas = 0, comprasSemCusto = 0;
  const aComprar = { total: 0, n: 0 };
  for (const x of i.compras ?? []) {
    const custo = n(x.custo);
    if (custo <= 0) { comprasSemCusto++; continue; }
    if (!compraRealizada(x)) { aComprar.total = round2(aComprar.total + custo); aComprar.n++; continue; }
    comprasRealizadas = round2(comprasRealizadas + custo); nComprasRealizadas++;
    const cat = classificarCusto(x.item, x.categoria ?? (norm(x.unidade) === "chapa" ? "chapa" : null), "compra");
    realizado[cat] = round2(realizado[cat] + custo);
  }
  let lancamentosTotal = 0, nLancamentos = 0;
  const fixosExcluidos = { total: 0, n: 0 };
  for (const x of i.lancamentos ?? []) {
    const valor = n(x.valor);
    if (valor <= 0) continue;
    if (x.custo_fixo_id || norm(x.categoria) === "custo fixo") {
      fixosExcluidos.total = round2(fixosExcluidos.total + valor); fixosExcluidos.n++; continue;
    }
    lancamentosTotal = round2(lancamentosTotal + valor); nLancamentos++;
    const cat = classificarCusto(x.descricao, x.categoria, "lancamento");
    realizado[cat] = round2(realizado[cat] + valor);
  }
  const maoObraHoras = round2(Math.max(0, i.horas) * Math.max(0, i.horaCusto));
  realizado.maoObra = round2(realizado.maoObra + maoObraHoras);

  const realizadoTotal = round2(ORDEM.reduce((s, c) => s + realizado[c], 0));
  const temRealizado = realizadoTotal > 0;
  const categorias = ORDEM.map(id => {
    const p = previsto[id], r = realizado[id];
    const desvio = p != null && p > 0 && r > 0 ? round2(r - p) : null;
    return { id, rotulo: ROTULO_CATEGORIA[id], previsto: p, realizado: r, desvio, desvioPct: desvio != null && p ? desvio / p : null };
  });
  const desvioTotal = previstoTotal != null && previstoTotal > 0 && temRealizado ? round2(realizadoTotal - previstoTotal) : null;
  return {
    categorias,
    temPrevisto: previstoTotal != null,
    previstoFonte,
    previstoTotal,
    previstoParcial: previstoFonte === "importacao" && (semPreco.length > 0 || fitaSemPreco),
    semPreco,
    fitaSemPreco,
    laborPrevistoInformado: labor > 0,
    temRealizado,
    realizadoTotal,
    desvioTotal,
    desvioPctTotal: desvioTotal != null && previstoTotal ? desvioTotal / previstoTotal : null,
    comprasRealizadas, nComprasRealizadas,
    aComprar, comprasSemCusto,
    lancamentosTotal, nLancamentos,
    fixosExcluidos,
    maoObraHoras,
    horasSemCusto: i.horas > 0 && i.horaCusto <= 0,
    pendenciasAdicional: round2(Math.max(0, n(i.pendenciasAdicional))),
  };
}
