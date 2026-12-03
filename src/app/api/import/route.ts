import { NextRequest, NextResponse } from "next/server";
import { userClient } from "@/lib/supabase";
import { importParts, type Unit } from "@/lib/import";
import { plan } from "@/lib/cutting";

// POST multipart: file (CSV), org_id, project_id, source (promob|mobuss|sketchup|generic), unit (mm|cm|m|in), mapping (JSON, opcional), dry=1 (só prévia)
export async function POST(req: NextRequest) {
  const sb = userClient(req); if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const f = await req.formData(); const file = f.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "envie o campo file" }, { status: 400 });
  const org_id = String(f.get("org_id")), project_id = String(f.get("project_id"));
  const mapping = f.get("mapping") ? JSON.parse(String(f.get("mapping"))) : undefined;
  const r = importParts(await file.text(), { unit: (f.get("unit") as Unit) || "mm", mapping });
  const cp = plan(r.parts);
  const summary = { parts: r.parts.length, mapping: r.mapping, warnings: r.warnings, sheets: cp.total, utilization: cp.utilization, oversize: cp.oversize };
  if (f.get("dry")) return NextResponse.json({ dry: true, ...summary });
  const imp = await sb.from("imports").insert({ org_id, project_id, source: f.get("source") || "generic", filename: file.name, unit: f.get("unit") || "mm", rows: r.parts.length, warnings: r.warnings }).select("id").single();
  if (imp.error) return NextResponse.json({ error: imp.error.message }, { status: 403 });
  const rows = r.parts.map(p => ({ org_id, project_id, import_id: imp.data.id, ...p }));
  for (let i = 0; i < rows.length; i += 500) { const e = (await sb.from("parts").insert(rows.slice(i, i + 500))).error; if (e) return NextResponse.json({ error: e.message }, { status: 500 }); }
  await sb.from("cutting_plans").insert({ org_id, project_id, import_id: imp.data.id, sheet_w: cp.W, sheet_h: cp.H, sheets: cp.total, utilization: cp.utilization, data: cp.groups });
  await sb.from("timeline_events").insert({ org_id, project_id, kind: "pecas_importadas", title: `Lista de peças importada: ${r.parts.length} itens, ${cp.total} chapas`, data: { import_id: imp.data.id } });
  return NextResponse.json({ import_id: imp.data.id, ...summary });
}
