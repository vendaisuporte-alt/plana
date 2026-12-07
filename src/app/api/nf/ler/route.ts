import { NextRequest, NextResponse } from "next/server";
import { userClient } from "@/lib/supabase";
import { groqVision } from "@/lib/ai";
import { extractPdfText } from "@/lib/nf/pdf";
import { parseNfText, validCnpj, onlyDigits, inferMaterial, type NfParsed } from "@/lib/nf/parse";
import { suggestMatches } from "@/lib/import/match";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST multipart: file (PDF com texto, ou JPG/PNG/WebP da NF), org_id.
// - PDF com camada de texto → leitura DETERMINÍSTICA (pdf-parse + regex):
//   sem IA, sem chave. É o caminho principal.
// - Imagem → visão do Groq (qwen/qwen3.8-27b). Sem GROQ_API_KEY, devolve erro
//   claro e o PDF com texto continua funcionando.
// - PDF escaneado (sem texto): o servidor não rasteriza PDF para imagem,
//   então a rota pede a foto da NF (JPG/PNG) — limitação documentada no PR.
// A rota SÓ LÊ: nada é gravado aqui. A gravação acontece em /api/nf/confirmar,
// depois da revisão do usuário.

const norm = (s: string) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function toIsoDate(s: unknown): string | null {
  if (typeof s !== "string") return null;
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return null;
}
function toNum(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const t = v.replace(/R\$\s*/g, "").trim();
    const n = t.includes(",") ? parseFloat(t.replace(/\./g, "").replace(",", ".")) : parseFloat(t);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const VISAO_PROMPT = `Você lê uma foto de nota fiscal brasileira (NF-e/DANFE ou nota de fornecedor de marcenaria) e extrai os dados EXATAMENTE como estão escritos. Não invente nenhum valor: o que não estiver legível, devolva null. Responda SÓ com JSON neste formato:
{"fornecedor_nome": "nome ou null", "fornecedor_cnpj": "só dígitos, 14, ou null", "numero": "número da NF ou null", "data_emissao": "DD/MM/AAAA ou null", "vencimento": "DD/MM/AAAA da duplicata/fatura ou null", "total": 1234.56 ou null, "itens": [{"descricao": "texto", "quantidade": 2, "unidade": "CH|UN|M|M2|PC|KG|CX", "valor_unitario": 189.90 ou null, "valor_total": 379.80 ou null}]}
Regras: quantidade e valores são números (use ponto decimal); valor_total = quantidade × valor_unitário quando os dois estiverem legíveis; se um item não tiver valor legível, deixe null em vez de calcular.`;

function parseVisaoJson(raw: string): NfParsed {
  const avisos = ["Lido por IA de visão — confira todos os valores antes de confirmar."];
  let j: any = null;
  try { j = JSON.parse(raw); } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) { try { j = JSON.parse(m[0]); } catch { /* cai no erro abaixo */ } }
  }
  if (!j || typeof j !== "object") throw new Error("A IA de visão não devolveu um JSON válido — tente uma foto mais nítida ou o PDF com texto.");
  const cnpj = typeof j.fornecedor_cnpj === "string" ? j.fornecedor_cnpj.replace(/\D/g, "") : "";
  const fornecedorCnpj = cnpj.length === 14 && validCnpj(cnpj) ? cnpj : null;
  if (cnpj && !fornecedorCnpj) avisos.push("O CNPJ lido pela IA não passou na validação — confira na revisão.");
  const itens = (Array.isArray(j.itens) ? j.itens : []).map((x: any) => ({
    descricao: String(x?.descricao ?? "").trim(),
    quantidade: toNum(x?.quantidade) ?? 0,
    unidade: String(x?.unidade ?? "un").trim() || "un",
    valorUnitario: toNum(x?.valor_unitario),
    valorTotal: toNum(x?.valor_total),
    confianca: "media" as const,
  })).filter((x: any) => x.descricao);
  if (!itens.length) avisos.push("A IA não identificou itens na foto.");
  return {
    fornecedorNome: typeof j.fornecedor_nome === "string" && j.fornecedor_nome.trim() ? j.fornecedor_nome.trim() : null,
    fornecedorCnpj, numero: typeof j.numero === "string" && j.numero.trim() ? j.numero.trim().replace(/^0+/, "") || null : (typeof j.numero === "number" ? String(j.numero) : null),
    dataEmissao: toIsoDate(j.data_emissao), vencimento: toIsoDate(j.vencimento), total: toNum(j.total), itens, avisos,
  };
}

export async function POST(req: NextRequest) {
  // Qualquer erro inesperado vira JSON — nunca página HTML: o frontend faz
  // res.json() e um 500 em HTML virava "Unexpected token '<'" na tela.
  try {
    return await lerNf(req);
  } catch (e) {
    console.error("[/api/nf/ler]", e);
    return NextResponse.json({ error: `Falha ao ler a NF: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
  }
}

async function lerNf(req: NextRequest) {
  const sb = userClient(req);
  if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const f = await req.formData().catch(() => null);
  const file = f?.get("file") as File | null;
  const org_id = String(f?.get("org_id") ?? "");
  if (!file || !org_id) return NextResponse.json({ error: "envie o arquivo da NF e o org_id" }, { status: 400 });
  if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: "Arquivo maior que 10 MB." }, { status: 400 });

  const buf = Buffer.from(await file.arrayBuffer());
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const isImage = /^image\/(jpeg|png|webp)$/.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
  if (!isPdf && !isImage) return NextResponse.json({ error: "Envie a NF em PDF ou imagem (JPG, PNG ou WebP)." }, { status: 400 });

  let parsed: NfParsed;
  let modo: "texto" | "visao";
  if (isPdf) {
    let text = "";
    try { text = await extractPdfText(buf); } catch (e) { return NextResponse.json({ error: `Não consegui ler o texto deste PDF: ${String(e)}` }, { status: 422 }); }
    if (text.trim().length < 80) {
      return NextResponse.json({ error: "Este PDF não tem camada de texto (parece escaneado). Envie a foto da NF em JPG ou PNG — a leitura por imagem usa a IA de visão do Groq." }, { status: 422 });
    }
    parsed = parseNfText(text);
    modo = "texto";
  } else {
    if (file.size > 3 * 1024 * 1024) return NextResponse.json({ error: "Foto maior que 3 MB para a visão do Groq — envie uma foto menor ou o PDF com texto." }, { status: 400 });
    if (!process.env.GROQ_API_KEY) {
      return NextResponse.json({ error: "Leitura de imagem precisa da chave gratuita do Groq: crie em console.groq.com/keys e defina GROQ_API_KEY no servidor. O PDF com camada de texto continua funcionando sem ela." }, { status: 501 });
    }
    try {
      const raw = await groqVision.readImage(VISAO_PROMPT, { base64: buf.toString("base64"), mime: file.type || "image/jpeg" });
      parsed = parseVisaoJson(raw);
      modo = "visao";
    } catch (e) {
      return NextResponse.json({ error: `Falha na leitura por visão: ${String(e)}` }, { status: 502 });
    }
  }

  // Casa o fornecedor com o cadastro (CNPJ, depois nome normalizado).
  const sups = (await sb.from("suppliers").select("id,name,doc").eq("org_id", org_id)).data ?? [];
  let fornecedor: { nome: string | null; cnpj: string | null; supplier_id: string | null; supplier_nome: string | null; novo: boolean } =
    { nome: parsed.fornecedorNome, cnpj: parsed.fornecedorCnpj, supplier_id: null, supplier_nome: null, novo: false };
  const porCnpj = parsed.fornecedorCnpj ? sups.find((s: any) => s.doc && onlyDigits(s.doc) === parsed.fornecedorCnpj) : null;
  const porNome = !porCnpj && parsed.fornecedorNome ? sups.find((s: any) => norm(s.name) === norm(parsed.fornecedorNome!)) : null;
  const achado = porCnpj ?? porNome;
  if (achado) { fornecedor.supplier_id = achado.id; fornecedor.supplier_nome = achado.name; }
  else if (parsed.fornecedorNome || parsed.fornecedorCnpj) fornecedor.novo = true;

  // Casa cada item com o cadastro, reutilizando o mapeamento guardado e a
  // conciliação determinística da importação de projetos (match.ts).
  const mats = (await sb.from("materials").select("id,name,type,thickness_mm").eq("org_id", org_id).eq("active", true)).data ?? [];
  const savedRows = (await sb.from("material_mappings").select("imported_name,material_id").eq("org_id", org_id)).data ?? [];
  const saved: Record<string, string> = Object.fromEntries(savedRows.map((x: any) => [x.imported_name, x.material_id]));
  const sugestoes = suggestMatches(parsed.itens.map(i => ({ name: i.descricao, thicknessMm: inferMaterial(i.descricao).thickness_mm ?? undefined })), mats, saved);
  const itens = parsed.itens.map(it => {
    const s = sugestoes[it.descricao];
    const mat = s?.materialId ? mats.find((m: any) => m.id === s.materialId) : null;
    const inf = inferMaterial(it.descricao);
    return {
      ...it,
      material_id: mat?.id ?? null,
      material_nome: mat?.name ?? null,
      // "guardado" = mapeamento de importação anterior; "auto" = nome e
      // espessura conferem; "sugerido" = parecido, precisa confirmar;
      // "novo" = sem correspondente — será criado a partir da NF.
      match: !s?.materialId ? "novo" : s.score >= 1 ? "guardado" : s.auto ? "auto" : "sugerido",
      motivo: s?.reason ?? "sem material parecido cadastrado",
      novo_tipo: inf.type, novo_unidade: inf.unit, novo_espessura_mm: inf.thickness_mm,
    };
  });

  return NextResponse.json({
    modo, arquivo: { nome: file.name, tipo: isPdf ? "pdf" : "imagem" },
    fornecedor, numero: parsed.numero, data_emissao: parsed.dataEmissao, vencimento: parsed.vencimento, total: parsed.total,
    itens, avisos: parsed.avisos,
  });
}
