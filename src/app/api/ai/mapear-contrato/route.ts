import { NextRequest, NextResponse } from "next/server";
import { userClient } from "@/lib/supabase";
import { groq } from "@/lib/ai";
import { CONTRACT_FIELDS } from "@/lib/contract";

// POST { org_id, texto }: mapeia um modelo de contrato em linguagem livre
// para o formato com {{marcadores}} da plataforma, usando a IA de texto
// Groq. O caminho principal do app NÃO depende da IA — os marcadores podem
// ser escritos à mão. Se a chave Groq não estiver configurada, a rota
// devolve erro claro e o usuário edita o modelo manualmente.
const CAMPOS = CONTRACT_FIELDS.map(f => f.key).join(", ");
export async function POST(req: NextRequest) {
  const sb = userClient(req); if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const { texto } = await req.json().catch(() => ({}));
  if (!texto || typeof texto !== "string" || texto.trim().length < 10)
    return NextResponse.json({ error: "envie o texto do modelo de contrato" }, { status: 400 });
  try {
    const out = await groq.chat([
      { role: "system", content: `Você mapeia modelos de contrato de marcenaria/móveis planejados para um sistema. Reescreva o texto recebido trocando cada dado variável por um marcador {{campo}} desta lista, sem inventar cláusulas nem mudar o resto do texto: ${CAMPOS}. Exemplos: o nome da empresa vira {{empresa_nome}}, a razão social {{empresa_razao_social}}, o CNPJ {{empresa_cnpj}}, o nome do cliente {{cliente_nome}}, o documento do cliente {{cliente_doc}}, o endereço do cliente {{cliente_endereco}}, o título do projeto {{projeto_titulo}}, o valor total {{valor}}, a entrada {{entrada}}, o valor da parcela {{parcelas}}, o prazo em dias {{prazo_dias}}, a lista de itens {{itens}} e a data {{data_hoje}}. Responda SÓ com JSON: {"modelo": "texto com marcadores", "campos": ["campo1", "campo2"]}.` },
      { role: "user", content: texto },
    ], { json: true });
    const j = JSON.parse(out) as { modelo?: string; campos?: string[] };
    if (!j.modelo) return NextResponse.json({ error: "a IA não devolveu um modelo" }, { status: 502 });
    return NextResponse.json({ modelo: j.modelo, campos: (j.campos ?? []).filter(c => CONTRACT_FIELDS.some(f => f.key === c)) });
  } catch (e) {
    return NextResponse.json({ error: `Groq indisponível: ${String(e)}. Escreva os marcadores à mão — a lista está na tela de Configurações.` }, { status: 502 });
  }
}
