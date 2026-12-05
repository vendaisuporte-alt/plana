import { NextRequest, NextResponse } from "next/server";
import { userClient } from "@/lib/supabase";
import { fallbackImageProvider, imageProvider } from "@/lib/ai";

// POST multipart: photo (ideal ~512px e < 4 MB), prompt, org_id, project_id (opcional), mask (opcional), image_url (opcional, URL pública da foto — usada pelo fallback Pollinations)
export async function POST(req: NextRequest) {
  const sb = userClient(req); if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const f = await req.formData(); const photo = f.get("photo") as File | null; const mask = f.get("mask") as File | null;
  if (!photo) return NextResponse.json({ error: "envie o campo photo" }, { status: 400 });
  const org_id = String(f.get("org_id")); const prompt = String(f.get("prompt") ?? "");
  const imageUrl = String(f.get("image_url") ?? "") || undefined;
  const p = imageProvider(); const id = crypto.randomUUID();
  const job = await sb.from("ai_jobs").insert({ id, org_id, project_id: f.get("project_id") || null, kind: mask ? "inpaint" : "img2img", provider: p.name, prompt }).select("id").single();
  if (job.error) return NextResponse.json({ error: job.error.message }, { status: 403 });
  const dica = "A IA de imagem está indisponível no momento. Use o botão “Render realista” no Projetista — ele funciona sem IA, neste aparelho — e tente a simulação de novo depois.";
  try {
    const input = { image: new Uint8Array(await photo.arrayBuffer()), mask: mask ? new Uint8Array(await mask.arrayBuffer()) : undefined, strength: Number(f.get("strength")) || 0.6, imageUrl,
      prompt: `photo of a real room with custom built-in cabinetry, ${prompt}, realistic, natural light` };
    let out: Uint8Array; let used = p.name;
    try {
      out = await p.edit(input);
    } catch (e) {
      // Fallback: Pollinations (só quando POLLINATIONS_API_KEY está definida).
      // Se também falhar, o erro devolvido traz as duas tentativas — nunca
      // falha em silêncio e sempre diz qual alternativa usar.
      const fb = fallbackImageProvider();
      if (!fb) throw e;
      try { out = await fb.edit(input); used = fb.name; }
      catch (e2) { throw new Error(`${String(e)} | Fallback ${fb.name} também falhou: ${String(e2)}`); }
    }
    // Alguns modelos devolvem JPEG, outros PNG: detecta pelos primeiros bytes para gravar com a extensão certa.
    const jpeg = out[0] === 0xff && out[1] === 0xd8, ext = jpeg ? "jpg" : "png";
    const path = `${org_id}/renders/${id}.${ext}`;
    const up = await sb.storage.from("project-files").upload(path, out, { contentType: jpeg ? "image/jpeg" : "image/png" });
    if (up.error) throw new Error(up.error.message);
    await sb.from("ai_jobs").update({ status: "ok", output_path: path, provider: used }).eq("id", id);
    const url = (await sb.storage.from("project-files").createSignedUrl(path, 3600)).data?.signedUrl;
    return NextResponse.json({ job_id: id, url, provider: used, aviso: "Ilustração comercial. Não é projeto executivo." });
  } catch (e) {
    await sb.from("ai_jobs").update({ status: "erro", error: String(e) }).eq("id", id);
    return NextResponse.json({ error: String(e), dica }, { status: 502 });
  }
}
