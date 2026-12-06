import { NextRequest, NextResponse } from "next/server";
import { userClient } from "@/lib/supabase";
import { parsePromobXml } from "@/lib/import/xml";
import { importParts, type Unit } from "@/lib/import";
import { casarPecasParaReparo } from "@/lib/import/legado";

// POST /api/import/reparar — repara uma importação ANTIGA sem reimportar
// (ver src/lib/import/legado.ts): relê o arquivo original guardado em
// imports.data.path com o parser atual e preenche SÓ o que o código
// antigo não guardava — a ferragem do arquivo (imports.data.hardware) e
// o raw das peças sem as medidas de corte (ALTURA_CORTE/LARGURA_CORTE).
// Não reescreve peças, não substitui a importação, não muda contagens:
// depois do reparo, a leitura normal do Projetista já mostra os
// puxadores e as larguras certas. Sem arquivo guardado, devolve
// precisaReimportar para a tela apontar a aba Importar projeto.
// Sem migration: usa só imports.data e parts.raw, que já existem.
export async function POST(req: NextRequest) {
  const sb = userClient(req);
  if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const org_id = String(body.org_id ?? ""), project_id = String(body.project_id ?? "");
  if (!org_id || !project_id) return NextResponse.json({ error: "informe org_id e project_id" }, { status: 400 });
  const proj = await sb.from("projects").select("id").eq("id", project_id).eq("org_id", org_id).maybeSingle();
  if (proj.error || !proj.data) return NextResponse.json({ error: "projeto não encontrado" }, { status: 404 });

  const imp = (await sb.from("imports").select("id,filename,kind,unit,rows,data").eq("project_id", project_id).gt("rows", 0).order("created_at", { ascending: false }).limit(1)).data?.[0];
  if (!imp) return NextResponse.json({ error: "Nenhuma importação com peças neste projeto." }, { status: 400 });
  const path = (imp.data as { path?: string } | null)?.path ?? null;
  if (!path) {
    return NextResponse.json({ error: "O arquivo original desta importação não ficou guardado — reimporte o arquivo na aba Importar projeto.", precisaReimportar: true }, { status: 400 });
  }
  const down = await sb.storage.from("project-files").download(path);
  if (down.error || !down.data) return NextResponse.json({ error: "Não encontrei o arquivo original guardado — reimporte o arquivo na aba Importar projeto.", precisaReimportar: true }, { status: 400 });
  const text = await down.data.text();
  const parsed = imp.kind === "csv"
    ? importParts(text, { unit: (imp.unit as Unit) || "mm" })
    : parsePromobXml(text);
  const hardware = (parsed as { hardware?: { name: string; qty: number }[] }).hardware ?? [];

  // Peças guardadas: casa cada uma com a relida do arquivo e atualiza
  // SÓ o raw das que não têm as medidas de corte — fundindo com o raw
  // que já existe, para não perder nada (ex.: o ambiente).
  const guardadas = (await sb.from("parts").select("id,name,module,length_mm,width_mm,thickness_mm,qty,raw").eq("project_id", project_id).eq("import_id", imp.id)).data ?? [];
  const { atualizacoes, semPar, jaCertas } = casarPecasParaReparo(
    (guardadas as any[]).map(p => ({ id: p.id, name: p.name, module: p.module, length_mm: p.length_mm, width_mm: p.width_mm, thickness_mm: p.thickness_mm, qty: p.qty, raw: p.raw ?? null })),
    parsed.parts.map(p => ({ name: p.name, module: p.module ?? null, length_mm: p.length_mm, width_mm: p.width_mm, thickness_mm: p.thickness_mm ?? null, raw: (p as any).raw ?? {} })),
  );
  for (const a of atualizacoes) {
    const atual = (guardadas as any[])[a.indice];
    if (!atual?.id) continue;
    const e = (await sb.from("parts").update({ raw: { ...(atual.raw ?? {}), ...a.rawNovo } }).eq("id", atual.id)).error;
    if (e) return NextResponse.json({ error: e.message }, { status: 500 });
  }
  // Marca a ferragem (mesmo vazia) e a data do reparo: o diagnóstico
  // passa a considerar esta importação atual — o aviso some.
  const e2 = (await sb.from("imports").update({ data: { ...((imp.data as Record<string, unknown>) ?? {}), hardware, reparado_em: new Date().toISOString() } }).eq("id", imp.id)).error;
  if (e2) return NextResponse.json({ error: e2.message }, { status: 500 });
  return NextResponse.json({
    reparado: true,
    import_id: imp.id,
    filename: imp.filename,
    hardware,
    rawAtualizados: atualizacoes.length,
    semPar,
    jaCertas,
  });
}
