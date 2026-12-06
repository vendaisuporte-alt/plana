// Leitura do XML de orçamento do Promob (Orçamento → Enviar Para → Arquivo XML).
// O arquivo nativo .promob é fechado e nenhum sistema o lê — o intercâmbio
// real é este XML. O layout exato não tem XSD público, então o parser é
// tolerante: monta uma árvore genérica e extrai as peças por heurística
// (nomes de campos conhecidos + dimensões de corte), devolvendo avisos
// para tudo que não conseguiu entender, em vez de inventar valores.
import type { Part, HardwareItem } from "./index";
import { ehFerragem } from "./index";

type XmlNode = { tag: string; attrs: Record<string, string>; text: string; kids: XmlNode[] };

function parseXml(xml: string): XmlNode {
  const root: XmlNode = { tag: "", attrs: {}, text: "", kids: [] };
  const stack: XmlNode[] = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\s*(\/?)\s*([A-Za-z0-9_:\-.]+)((?:\s+[A-Za-z0-9_:\-.]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let m: RegExpExecArray | null; let last = 0;
  const top = () => stack[stack.length - 1];
  while ((m = re.exec(xml))) {
    const txt = xml.slice(last, m.index).trim();
    if (txt) top().text += txt;
    last = re.lastIndex;
    if (m[1] !== undefined) { if (top() !== root) top().text += m[1]; continue; }
    if (m[3] === undefined) continue; // comentário <!-- --> ou instrução <?...?>: ignora
    const closing = m[2] === "/", tag = m[3], selfClose = m[5] === "/";
    if (closing) { if (stack.length > 1 && top().tag === tag) stack.pop(); continue; }
    const attrs: Record<string, string> = {};
    const attrRe = /([A-Za-z0-9_:\-.]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(m[4] ?? ""))) attrs[am[1]] = am[2] ?? am[3] ?? "";
    const node: XmlNode = { tag, attrs, text: "", kids: [] };
    top().kids.push(node);
    if (!selfClose) stack.push(node);
  }
  return root;
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const num = (s?: string) => {
  if (!s) return NaN; let t = s.replace(/[^\d.,-]/g, "");
  t = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t; return parseFloat(t);
};
// Procura um campo por apelidos, respeitando a ORDEM da lista: o primeiro
// nome da lista tem prioridade sobre os demais (antes, a busca devolvia o
// primeiro campo encontrado na ordem do documento, e comprimento e largura
// vinham iguais).
function findOne(node: XmlNode, want: string): string | undefined {
  for (const [k, v] of Object.entries(node.attrs)) if (norm(k) === want) return v;
  for (const k of node.kids) {
    if (norm(k.tag) === want) return k.text || k.attrs.valor || k.attrs.value || k.attrs.VALOR;
    const v = findOne(k, want); if (v !== undefined) return v;
  }
  return undefined;
}
function find(node: XmlNode, names: string[]): string | undefined {
  for (const n of names) { const v = findOne(node, norm(n)); if (v !== undefined) return v; }
  return undefined;
}
function walk(node: XmlNode, out: XmlNode[]) { for (const k of node.kids) { out.push(k); walk(k, out); } }

const NAME_KEYS = ["referencia", "descricao", "item_base", "item", "nome", "description", "designacao"];
const MAT_KEYS = ["material", "chapa", "acabamento", "cor", "mdf", "finish"];
const THICK_KEYS = ["espessura", "thickness", "thk"];
const QTY_KEYS = ["quantidade", "qtd", "qty", "quantity"];
const LEN_KEYS = ["altura_corte", "largura_corte", "comprimento", "length"];
const WID_KEYS = ["largura_corte", "altura_corte", "largura", "width"];
const MOD_KEYS = ["id_modulo", "modulo", "ambiente", "room"];

// Dimensões do ambiente ($W$/$H$/$D$ em Banco_Dados) não são medidas da peça:
// só valem as medidas de corte (OTIMIZACAO_CORTE) ou comprimento/largura.
export function parsePromobXml(text: string): { parts: Part[]; warnings: string[]; hardware: HardwareItem[] } {
  const root = parseXml(text); const all: XmlNode[] = []; walk(root, all);
  const warnings: string[] = [];
  const ownHas = (n: XmlNode, names: string[]) => {
    const want = names.map(norm);
    if (Object.keys(n.attrs).some(k => want.includes(norm(k)))) return true;
    return n.kids.some(k => want.includes(norm(k.tag)));
  };
  // Um nó é peça quando é um ITEM (ou equivalente) ou quando traz o código do
  // item — ou quando tem medidas de corte E nome. Só medidas não basta: o
  // nó OTIMIZACAO_CORTE tem as medidas mas é só um agrupador de campos, e os
  // nós-pai (ORCAMENTO, ITENS) as enxergam por descendência.
  const isItem = (n: XmlNode) => {
    const tag = n.tag.trim();
    if (/^(item|peca|parte|componente?|linha|produto|product)$/i.test(tag)) return true;
    if (/otimizacao_corte|banco_dados|caracteristica/i.test(tag)) return false;
    return ownHas(n, ["item_base"]) || (ownHas(n, ["altura_corte", "largura_corte"]) && ownHas(n, NAME_KEYS));
  };
  const parts: Part[] = [];
  const hardware: HardwareItem[] = [];
  all.filter(isItem).forEach((n, i) => {
    const q = Math.round(num(find(n, QTY_KEYS))) || 1;
    const nome = find(n, NAME_KEYS) || `Peça ${i + 1}`;
    // Ferragem (puxador, dobradiça, corrediça…): não é painel — vai para
    // a lista de ferragens do arquivo, sem aviso de medida faltando (a
    // ferragem não tem medida de corte).
    if (ehFerragem(`${nome} ${find(n, ["descricao"]) ?? ""}`)) { hardware.push({ name: find(n, ["descricao"]) ?? nome, qty: q }); return; }
    const L = num(find(n, LEN_KEYS)), W = num(find(n, WID_KEYS));
    const len = Math.max(L, W), wid = Math.min(L, W);
    if (!(len > 0 && wid > 0)) { warnings.push(`Item ${i + 1} ignorado (sem medidas de corte reconhecíveis)`); return; }
    const bordas = ["borda_frontal", "borda_esq", "borda_traseira", "borda_dir", "borda"]
      .map(k => find(n, [k])).filter(v => v !== undefined && num(v) > 0).length;
    const t = num(find(n, THICK_KEYS));
    const raw: Record<string, string> = {};
    for (const [k, v] of Object.entries(n.attrs)) raw[k] = v;
    for (const k of n.kids) if (k.text) raw[k.tag] = k.text;
    parts.push({
      name: nome,
      module: find(n, MOD_KEYS),
      material: find(n, MAT_KEYS),
      thickness_mm: isNaN(t) ? undefined : t,
      length_mm: Math.round(len), width_mm: Math.round(wid), qty: q,
      edges: bordas ? `${bordas} lado(s) com fita` : undefined, raw,
    });
  });
  if (!parts.length) warnings.push("Nenhuma peça reconhecida neste XML. Confira se é o Arquivo XML do orçamento do Promob (Orçamento → Enviar Para → Arquivo XML).");
  return { parts, warnings, hardware };
}

// Detecta o que o arquivo é antes de tentar ler: XML do Promob, CSV de
// lista de peças (OpenCutList etc.) ou arquivo nativo (.promob/.skp), que
// entra só como anexo — com orientação de como exportar o arquivo legível.
export type DetectedKind = "xml" | "csv" | "anexo";
export function detectImportFile(name: string, textStart: string): { kind: DetectedKind; source: "promob" | "sketchup" | "generic"; hint?: string } {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "xml" || textStart.trimStart().startsWith("<"))
    return { kind: "xml", source: "promob" };
  if (ext === "csv" || ext === "txt")
    return { kind: "csv", source: /open.?cut|cutlist/i.test(name) ? "sketchup" : "generic" };
  if (ext === "promob")
    return { kind: "anexo", source: "promob", hint: "O arquivo .promob é fechado e nenhum sistema o lê direto. No Promob, exporte Orçamento → Enviar Para → Arquivo XML e suba o XML aqui." };
  if (ext === "skp" || ext === "skb")
    return { kind: "anexo", source: "sketchup", hint: "O arquivo .skp é fechado e nenhum sistema o lê direto. No SketchUp, use a extensão gratuita OpenCutList (Extensions → OpenCutList → Export) e suba o CSV aqui." };
  return { kind: "anexo", source: "generic", hint: "Este formato não é uma lista de peças legível. Suba o XML do Promob ou o CSV do OpenCutList (SketchUp) para o sistema calcular." };
}
