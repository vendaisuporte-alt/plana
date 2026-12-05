import { NextRequest, NextResponse } from "next/server";
import { userClient } from "@/lib/supabase";
import { groq } from "@/lib/ai";

// POST { nomes: string[], materiais: [{id, name, type, thickness_mm}] }:
// sugere, com a IA de texto Groq, qual material cadastrado corresponde a
// cada nome importado. É SÓ uma sugestão: o caminho principal da conciliação
// é determinístico (src/lib/import/match.ts) e não depende da IA. Se a chave
// Groq não estiver configurada, a rota devolve erro claro e a tela usa só
// a sugestão determinística.
export async function POST(req: NextRequest) {
  const sb = userClient(req); if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const { nomes, materiais } = await req.json().catch(() => ({}));
  if (!Array.isArray(nomes) || !nomes.length || !Array.isArray(materiais))
    return NextResponse.json({ error: "envie nomes e materiais" }, { status: 400 });
  const lista = materiais.map((m: any) => `- ${m.id}: ${m.name} (${m.type}${m.thickness_mm ? `, ${m.thickness_mm}mm` : ""})`).join("\n");
  try {
    const out = await groq.chat([
      { role: "system", content: `Você concilia nomes de materiais de marcenaria/móveis planejados vindos de arquivos do Promob ou do SketchUp com os materiais cadastrados de uma empresa. Para cada nome importado, escolha o material cadastrado de mesmo produto (ignorando diferenças de escrita, acento, marca e ordem das palavras) ou null quando não houver correspondente. Responda SÓ com JSON: {"sugestoes": [{"nome": "nome importado", "material_id": "id ou null", "confianca": 0.0 a 1.0, "motivo": "frase curta"}]}. Materiais cadastrados:\n${lista}` },
      { role: "user", content: JSON.stringify(nomes) },
    ], { json: true });
    const j = JSON.parse(out) as { sugestoes?: { nome: string; material_id: string | null; confianca: number; motivo: string }[] };
    const ids = new Set(materiais.map((m: any) => m.id));
    const sugestoes = (j.sugestoes ?? []).filter(s => s.nome && (s.material_id === null || ids.has(s.material_id)));
    return NextResponse.json({ sugestoes });
  } catch (e) {
    return NextResponse.json({ error: `Groq indisponível: ${String(e)}. Use a sugestão automática da tela.` }, { status: 502 });
  }
}
