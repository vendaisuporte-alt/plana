import { NextRequest, NextResponse } from "next/server";
import { userClient } from "@/lib/supabase";
import { saldoPorMaterial, planejarBaixa, jaBaixado, type Movimentacao, type ItemBaixa } from "@/lib/estoque";

export const runtime = "nodejs";

// POST /api/estoque/baixa — baixa explícita de materiais no estoque para
// um projeto (o dono clica em "Dar baixa no estoque" na aba Compras do
// projeto). Corpo:
// { org_id, project_id, itens: [{ material_id, quantidade, unit? }] }
//
// Regras (src/lib/estoque.ts): a baixa só acontece para os itens com
// estoque suficiente — o insuficiente NÃO é baixado (o estoque nunca fica
// negativo em silêncio) e volta listado com o quanto falta, para o dono
// comprar. Material que o projeto já baixou (saída com source='projeto'
// e source_id = project_id) não é baixado de novo — volta em
// "jaBaixados". Nada é baixado automaticamente: só esta ação explícita.
//
// Sem a migration 0019 aplicada, a tabela não existe e a rota devolve
// 501 com uma mensagem clara (em vez de quebrar a tela).
export async function POST(req: NextRequest) {
  const sb = userClient(req);
  if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const org_id = String(b.org_id ?? "");
  const project_id = String(b.project_id ?? "");
  const itens = Array.isArray(b.itens) ? b.itens : [];
  if (!org_id || !project_id || !itens.length) {
    return NextResponse.json({ error: "envie org_id, project_id e ao menos um item" }, { status: 400 });
  }
  const pedidos: ItemBaixa[] = itens
    .map((it: any): ItemBaixa => ({
      material_id: String(it.material_id ?? ""),
      materialName: String(it.materialName ?? it.material_id ?? ""),
      quantidade: Number(it.quantidade) || 0,
      unit: String(it.unit ?? "un"),
    }))
    .filter((x: ItemBaixa) => x.material_id !== "" && x.quantidade > 0);
  if (!pedidos.length) return NextResponse.json({ error: "nenhum item válido para baixar" }, { status: 400 });

  const movsRes = await sb.from("stock_movements").select("*").eq("org_id", org_id);
  if (movsRes.error) {
    if (/stock_movements/i.test(movsRes.error.message)) {
      return NextResponse.json({ error: "controle de estoque ainda não ativo — aplique a migration supabase/0019_estoque.sql no Supabase." }, { status: 501 });
    }
    return NextResponse.json({ error: movsRes.error.message }, { status: 500 });
  }
  const movs = (movsRes.data ?? []) as Movimentacao[];
  const saldos = saldoPorMaterial(movs);

  // Já baixados por este projeto: não baixam de novo.
  const jaBaixados = pedidos.filter(x => jaBaixado(movs, project_id, x.material_id));
  const restantes = pedidos.filter(x => !jaBaixado(movs, project_id, x.material_id));
  const { baixaveis, insuficientes } = planejarBaixa(restantes, saldos);

  let baixados: ItemBaixa[] = [];
  if (baixaveis.length) {
    const rows = baixaveis.map(x => ({
      org_id, material_id: x.material_id, project_id,
      type: "saida", quantity: x.quantidade, unit_cost: null,
      source: "projeto", source_id: project_id,
      notes: "Baixa para o projeto",
    }));
    const r = await sb.from("stock_movements").insert(rows);
    if (r.error) {
      // Concorrência (duplo clique): o índice único de 0019 barrou a
      // segunda inserção — trata como já baixado, não como erro.
      if (/duplicate|unique/i.test(r.error.message)) {
        return NextResponse.json({ ok: true, baixados: [], insuficientes, jaBaixados: [...jaBaixados, ...baixaveis] });
      }
      if (/stock_movements/i.test(r.error.message)) {
        return NextResponse.json({ error: "controle de estoque ainda não ativo — aplique a migration supabase/0019_estoque.sql no Supabase." }, { status: 501 });
      }
      return NextResponse.json({ error: r.error.message }, { status: 500 });
    }
    baixados = baixaveis;
  }
  return NextResponse.json({ ok: true, baixados, insuficientes, jaBaixados });
}
