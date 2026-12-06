import { NextRequest, NextResponse } from "next/server";
import { userClient } from "@/lib/supabase";
import { importParts, type Unit } from "@/lib/import";
import { parsePromobXml, detectImportFile } from "@/lib/import/xml";
import { normName } from "@/lib/import/match";
import { computeCost, type MaterialInfo } from "@/lib/import/cost";
import { plan } from "@/lib/cutting";
import { resumoSubstituicao } from "@/lib/import/substituicao";
import { caminhoTemporarioImportacao, arquivoTemporarioValido } from "@/lib/import/tmp";
import { resumoPecas } from "@/lib/visualizacao";

// Reimportação substitui, nunca soma em silêncio (teste em produção de
// 6 dez 2026: reimportar o mesmo XML duplicou as peças, 8 → 16).
// Remove as peças e o plano de corte das importações anteriores com peças
// e marca os registros (rows = 0 + data.substituida_em/removida_em) — o
// registro e o arquivo original ficam na aba Arquivos, para o arquivo não
// se perder. Anexos e registros sem peças (rows = 0) não são tocados.
// Devolve o resumo do que saiu, para a tela mostrar com números.
async function removerImportacoesAnteriores(
  sb: NonNullable<ReturnType<typeof userClient>>,
  project_id: string,
  motivo: "substituida" | "removida",
  substituidaPor?: string,
  excetoId?: string,
): Promise<{ filename: string | null; pecas: number; unidades: number }[]> {
  let q = sb.from("imports").select("id,filename,rows,data").eq("project_id", project_id).gt("rows", 0);
  // Na confirmação, a importação nova já foi gravada — ela não pode entrar
  // na lista do que será removido.
  if (excetoId) q = q.neq("id", excetoId);
  const anteriores = (await q).data ?? [];
  const out: { filename: string | null; pecas: number; unidades: number }[] = [];
  for (const ant of anteriores) {
    const rows = (await sb.from("parts").select("qty").eq("import_id", ant.id)).data ?? [];
    out.push({ filename: ant.filename ?? null, pecas: rows.length, unidades: rows.reduce((s, r: any) => s + (Number(r.qty) || 0), 0) });
    await sb.from("parts").delete().eq("import_id", ant.id);
    await sb.from("cutting_plans").delete().eq("import_id", ant.id);
    const marca = motivo === "substituida" ? "substituida_em" : "removida_em";
    await sb.from("imports").update({
      rows: 0,
      data: { ...(ant.data ?? {}), [marca]: new Date().toISOString(), ...(substituidaPor ? { substituida_por: substituidaPor } : {}) },
    }).eq("id", ant.id);
  }
  return out;
}

// POST multipart: file, org_id, project_id, source (promob|mobuss|sketchup|generic), unit, mapping (JSON, opcional), dry=1 (só prévia)
// Confirmar: mappings (JSON: nome importado -> material_id ou "novo"), newMaterials (JSON: [{name, type, thickness_mm}]), labor (mão de obra em R$), params (JSON {mg,rt,im,vd})
// O que cada formato vira:
// - XML do Promob (Orçamento → Enviar Para → Arquivo XML): peças lidas com material, cor, bordas e medidas de corte.
// - CSV (OpenCutList/SketchUp, Promob, Mobuss): lista de peças, como já existia.
// - .promob/.skp: arquivo fechado, nenhum sistema lê direto — entra só como anexo, com a orientação de exportar o XML/CSV.
export async function POST(req: NextRequest) {
  const sb = userClient(req); if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const f = await req.formData();
  const org_id = String(f.get("org_id")), project_id = String(f.get("project_id"));
  const file = f.get("file") as File | null;
  // Confirmar sem reenviar o arquivo: a prévia (dry) guarda o arquivo num
  // caminho temporário do bucket e devolve o caminho; a confirmação usa
  // esse caminho em vez do arquivo. O caminho é validado (só vale o tmp
  // deste org/projeto, dentro do prefixo do org — ver src/lib/import/tmp)
  // e o arquivo é movido para o caminho final ao confirmar — nada fica
  // solto no tmp depois.
  const tempPath = f.get("arquivoTemporario") ? String(f.get("arquivoTemporario")) : null;
  const tempValido = arquivoTemporarioValido(tempPath, org_id, project_id);
  let fileName: string;
  let text: string;
  if (file) {
    fileName = file.name;
    text = await file.text();
  } else if (tempValido && tempPath) {
    const down = await sb.storage.from("project-files").download(tempPath);
    if (down.error || !down.data) return NextResponse.json({ error: "não encontrei o arquivo temporário — reenvie o arquivo." }, { status: 400 });
    fileName = (tempPath.split("/").pop() ?? "arquivo.xml").replace(/^\d+-/, "");
    text = await down.data.text();
  } else {
    return NextResponse.json({ error: "envie o campo file" }, { status: 400 });
  }
  const det = detectImportFile(fileName, text.slice(0, 500));

  // Arquivo nativo (.promob/.skp): só anexo, com a orientação de exportação.
  if (det.kind === "anexo") {
    if (!file) return NextResponse.json({ error: "reenvie o arquivo para anexar — o arquivo nativo não fica guardado na prévia." }, { status: 400 });
    const path = `${org_id}/imports/${project_id}/${Date.now()}-${file.name.replace(/[^\w.]/g, "_")}`;
    const up = await sb.storage.from("project-files").upload(path, file);
    if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });
    const imp = await sb.from("imports").insert({ org_id, project_id, source: det.source, filename: file.name, unit: null, rows: 0, warnings: [det.hint ?? ""], kind: "anexo", data: { path } }).select("id").single();
    if (imp.error) return NextResponse.json({ error: imp.error.message }, { status: 403 });
    await sb.from("timeline_events").insert({ org_id, project_id, kind: "importacao", title: `Projeto anexado: ${file.name}` });
    return NextResponse.json({ anexo: true, import_id: imp.data.id, hint: det.hint });
  }

  const mapping = f.get("mapping") ? JSON.parse(String(f.get("mapping"))) : undefined;
  const parsed = det.kind === "xml"
    ? parsePromobXml(text)
    : importParts(text, { unit: (f.get("unit") as Unit) || "mm", mapping });
  const parts = parsed.parts; const warnings = parsed.warnings;
  const hardware = (parsed as { hardware?: { name: string; qty: number }[] }).hardware ?? [];
  const cp = plan(parts);
  const importedMaterials = [...new Map(parts.filter(p => p.material).map(p => [p.material!, { name: p.material!, thicknessMm: p.thickness_mm }])).values()];
  // A prévia precisa da lista de peças (array), não só da contagem: o
  // ImportWizard renderiza as peças, calcula o custo e confere os alertas
  // sobre elas. Antes, `parts` era só o número (parts.length) e o primeiro
  // acesso a prev.parts.map no render derrubava a página com
  // "TypeError: prev.parts.map is not a function" (crash em produção,
  // 5 dez 2026). A contagem continua disponível em `count`.
  const summary = { parts, count: parts.length, mapping: (parsed as any).mapping ?? {}, warnings, sheets: cp.total, utilization: cp.utilization, oversize: cp.oversize, materials: importedMaterials, hardware };
  if (f.get("dry")) {
    // Guarda o arquivo num caminho temporário do projeto, para a
    // confirmação não precisar do arquivo de novo. Só na prévia com o
    // arquivo enviado — a prévia restaurada da sessão já traz o caminho.
    // Se o upload do temporário falhar, a prévia funciona do mesmo jeito
    // e a confirmação pede o arquivo de novo — mas a falha agora vem
    // declarada em `avisoTemporario`, para a tela mostrar: antes, ela era
    // silenciosa e ninguém percebia que o temporário nunca existia (o
    // caminho antigo `tmp/...` era negado pela política de storage).
    let arquivoTemporario: string | null = null;
    let avisoTemporario: string | null = null;
    if (file) {
      const tmp = caminhoTemporarioImportacao(org_id, project_id, file.name);
      const upTmp = await sb.storage.from("project-files").upload(tmp, file);
      if (!upTmp.error) arquivoTemporario = tmp;
      else avisoTemporario = `Não consegui guardar o arquivo temporário (${upTmp.error.message}) — para confirmar, será preciso reenviar o arquivo.`;
    }
    return NextResponse.json({ dry: true, kind: det.kind, source: det.source, arquivoTemporario, avisoTemporario, ...summary });
  }

  // Confirmar: cria materiais novos, guarda os mapeamentos e grava as peças
  // já conciliadas (com material_id e custo unitário da época).
  const mappings = f.get("mappings") ? JSON.parse(String(f.get("mappings"))) as Record<string, string> : {};
  const newMaterials = f.get("newMaterials") ? JSON.parse(String(f.get("newMaterials"))) as { name: string; type?: string; thickness_mm?: number }[] : [];
  const created: Record<string, string> = {};
  for (const nm of newMaterials) {
    const ins = await sb.from("materials").insert({ org_id, name: nm.name.trim(), type: nm.type ?? "chapa", unit: nm.type === "ferragem" ? "un" : nm.type === "fita" ? "m" : "chapa", thickness_mm: nm.thickness_mm ?? null }).select("id").single();
    if (!ins.error && ins.data) created[nm.name] = ins.data.id;
  }
  const resolved: Record<string, string> = {};
  for (const [name, id] of Object.entries(mappings)) resolved[name] = id === "novo" ? (created[name] ?? "") : id;
  for (const [name, id] of Object.entries(resolved)) {
    if (!id) continue;
    await sb.from("material_mappings").upsert({ org_id, imported_name: normName(name), material_id: id, origin: "manual" }, { onConflict: "org_id,imported_name" });
  }
  // O arquivo original fica guardado no bucket e o caminho vai para
  // imports.data.path, para a aba Arquivos do projeto conseguir abrir o
  // original depois. Só na confirmação — a prévia (dry) guarda só o
  // temporário (que é movido para cá ao confirmar).
  const importPath = `${org_id}/imports/${project_id}/${Date.now()}-${fileName.replace(/[^\w.]/g, "_")}`;
  if (tempValido && tempPath && !file) {
    const mv = await sb.storage.from("project-files").move(tempPath, importPath);
    if (mv.error) {
      // Se o move falhar, sobe os bytes de novo — o temporário fica no tmp
      // sem uso e a importação continua.
      const upFile = await sb.storage.from("project-files").upload(importPath, new Blob([text], { type: "text/plain" }));
      if (upFile.error) return NextResponse.json({ error: upFile.error.message }, { status: 500 });
    }
  } else if (file) {
    const upFile = await sb.storage.from("project-files").upload(importPath, file);
    if (upFile.error) return NextResponse.json({ error: upFile.error.message }, { status: 500 });
  }
  const imp = await sb.from("imports").insert({ org_id, project_id, source: f.get("source") || det.source, filename: fileName, unit: f.get("unit") || "mm", rows: parts.length, warnings, kind: det.kind, data: { path: importPath } }).select("id").single();
  if (imp.error) return NextResponse.json({ error: imp.error.message }, { status: 403 });
  const rows = parts.map(p => ({ org_id, project_id, import_id: imp.data.id, ...p, material_id: resolved[p.material ?? ""] || null }));
  for (let i = 0; i < rows.length; i += 500) { const e = (await sb.from("parts").insert(rows.slice(i, i + 500))).error; if (e) return NextResponse.json({ error: e.message }, { status: 500 }); }
  await sb.from("cutting_plans").insert({ org_id, project_id, import_id: imp.data.id, sheet_w: cp.W, sheet_h: cp.H, sheets: cp.total, utilization: cp.utilization, data: cp.groups });

  // A importação nova já está gravada: agora a anterior sai (peças e plano
  // de corte), para a reimportação substituir em vez de somar. Se a
  // gravação acima tivesse falhado, a anterior ficaria intacta.
  const substituido = resumoSubstituicao(await removerImportacoesAnteriores(sb, project_id, "substituida", imp.data.id, imp.data.id));

  // Custo com os preços reais cadastrados (preço por fornecedor / preço médio).
  const mats = (await sb.from("materials").select("id,name,type,unit,thickness_mm").eq("org_id", org_id).eq("active", true)).data ?? [];
  const prices = (await sb.from("material_prices").select("material_id,price,unit,suppliers(name)").eq("org_id", org_id)).data ?? [];
  const infos: MaterialInfo[] = mats.map((m: any) => ({
    id: m.id, name: m.name, type: m.type, unit: m.unit, thickness_mm: m.thickness_mm,
    prices: (prices as any[]).filter(p => p.material_id === m.id).map(p => ({ price: Number(p.price), unit: p.unit, supplierName: p.suppliers?.name ?? null })),
  }));
  const fita = infos.find(m => m.type === "fita");
  const edgePrice = fita ? (infos.find(m => m.id === fita.id)?.prices.find(p => p.unit === "m")?.price ?? null) : null;
  const costParts = parts.map(p => ({ ...p, material_id: resolved[p.material ?? ""] || null }));
  const cost = computeCost(costParts as any, infos, { edgePricePerM: edgePrice });
  await sb.from("imports").update({ data: { path: importPath, cost, mappings: resolved, hardware } }).eq("id", imp.data.id);
  await sb.from("timeline_events").insert({ org_id, project_id, kind: "pecas_importadas", title: `Projeto importado: ${resumoPecas(parts).texto}, ${cp.total} chapas, custo ${cost.totalCost.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })}`, data: { import_id: imp.data.id } });
  return NextResponse.json({ import_id: imp.data.id, kind: det.kind, ...summary, cost, substituido });
}

// DELETE ?org_id=&project_id= — remove a importação atual do projeto
// (peças e plano de corte), sem apagar o projeto: o registro e o arquivo
// original ficam na aba Arquivos. É o "desfazer" da importação.
export async function DELETE(req: NextRequest) {
  const sb = userClient(req); if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const org_id = searchParams.get("org_id"), project_id = searchParams.get("project_id");
  if (!org_id || !project_id) return NextResponse.json({ error: "informe org_id e project_id" }, { status: 400 });
  const proj = await sb.from("projects").select("id").eq("id", project_id).eq("org_id", org_id).maybeSingle();
  if (proj.error || !proj.data) return NextResponse.json({ error: "projeto não encontrado" }, { status: 404 });
  const removido = resumoSubstituicao(await removerImportacoesAnteriores(sb, project_id, "removida"), "remover");
  return NextResponse.json({ removido });
}
