import { NextRequest, NextResponse } from "next/server";
import { userClient } from "@/lib/supabase";
import { imageProvider } from "@/lib/ai";

// POST multipart: photo (ideal ~512px e < 4 MB), prompt, org_id, project_id (opcional), mask (opcional, ativa inpainting)
export async function POST(req: NextRequest) {
  const sb = userClient(req); if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const f = await req.formData(); const photo = f.get("photo") as File | null; const mask = f.get("mask") as File | null;
  if (!photo) return NextResponse.json({ error: "envie o campo photo" }, { status: 400 });
  const org_id = String(f.get("org_id")); const prompt = String(f.get("prompt") ?? "");
  const p = imageProvider(); const id = crypto.randomUUID();
  const job = await sb.from("ai_jobs").insert({ id, org_id, project_id: f.get("project_id") || null, kind: mask ? "inpaint" : "img2img", provider: p.name, prompt }).select("id").single();
  if (job.error) return NextResponse.json({ error: job.error.message }, { status: 403 });
  try {
    const out = await p.edit({ image: new Uint8Array(await photo.arrayBuffer()), mask: mask ? new Uint8Array(await mask.arrayBuffer()) : undefined, strength: Number(f.get("strength")) || 0.6,
      prompt: `photo of a real room with custom built-in cabinetry, ${prompt}, realistic, natural light` });
    // Alguns modelos devolvem JPEG, outros PNG: detecta pelos primeiros bytes para gravar com a extensão certa.
    const jpeg = out[0] === 0xff && out[1] === 0xd8, ext = jpeg ? "jpg" : "png";
    const path = `${org_id}/renders/${id}.${ext}`;
    const up = await sb.storage.from("project-files").upload(path, out, { contentType: jpeg ? "image/jpeg" : "image/png" });
    if (up.error) throw new Error(up.error.message);
    await sb.from("ai_jobs").update({ status: "ok", output_path: path }).eq("id", id);
    const url = (await sb.storage.from("project-files").createSignedUrl(path, 3600)).data?.signedUrl;
    return NextResponse.json({ job_id: id, url, aviso: "Ilustração comercial. Não é projeto executivo." });
  } catch (e) {
    await sb.from("ai_jobs").update({ status: "erro", error: String(e) }).eq("id", id);
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
