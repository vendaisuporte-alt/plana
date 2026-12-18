import { NextRequest, NextResponse } from "next/server";
import { userClient } from "@/lib/supabase";
import { normName, suggestMatches } from "@/lib/import/match";
import { inferMaterial, formatCnpj, onlyDigits } from "@/lib/nf/parse";
import { chaveEntradaNf, normalizarUnidadeNf } from "@/lib/estoque";
import { hojeSaoPaulo, meioDiaISO } from "@/lib/prazos";

export const runtime = "nodejs";

// POST JSON — grava a NF SÓ depois da revisão do usuário (tela NfImport):
// {
//   org_id, numero, data_emissao, total,
//   fornecedor: { nome, cnpj, supplier_id? },
//   itens: [{ descricao, quantidade, unidade, valor_unitario, valor_total,
//             material_id?, criar_novo?, novo_tipo?, novo_unidade?, novo_espessura_mm? }],
//   forma?, vencimento?, pago?
// }
// Regra do usuário: item sem material correspondente NUNCA trava a
// importação — o material é criado automaticamente (origin='nf', migration
// 0012, para revisão posterior) depois de tentar o mapeamento guardado e a
// conciliação determinística por nome/espessura. O que é gravado:
// fornecedor (casa por CNPJ/nome ou cria), material (casa ou cria),
// material_prices com source='nf' (o preço médio passa a refletir o que foi
// pago de fato), material_mappings (para as próximas NFs/importações) e uma
// purchase_orders por item (status 'recebido', com a NF).

const norm = (s: string) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };

export async function POST(req: NextRequest) {
  const sb = userClient(req);
  if (!sb) return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const org_id = String(b.org_id ?? "");
  const itens = Array.isArray(b.itens) ? b.itens : [];
  if (!org_id || !itens.length) return NextResponse.json({ error: "envie org_id e ao menos um item" }, { status: 400 });
  const numero = typeof b.numero === "string" && b.numero.trim() ? b.numero.trim() : null;
  const dataEmissao = typeof b.data_emissao === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.data_emissao) ? b.data_emissao : null;

  // --- Fornecedor: casa por id, CNPJ ou nome; senão cria. ---
  let supplier_id: string | null = typeof b.fornecedor?.supplier_id === "string" ? b.fornecedor.supplier_id : null;
  const fornNome = typeof b.fornecedor?.nome === "string" ? b.fornecedor.nome.trim() : "";
  const fornCnpj = typeof b.fornecedor?.cnpj === "string" ? onlyDigits(b.fornecedor.cnpj) : "";
  if (!supplier_id && (fornNome || fornCnpj)) {
    const sups = (await sb.from("suppliers").select("id,name,doc").eq("org_id", org_id)).data ?? [];
    const achado = (fornCnpj ? sups.find((s: any) => s.doc && onlyDigits(s.doc) === fornCnpj) : null)
      ?? (fornNome ? sups.find((s: any) => norm(s.name) === norm(fornNome)) : null);
    if (achado) supplier_id = achado.id;
    else {
      const ins = await sb.from("suppliers").insert({ org_id, name: fornNome || "Fornecedor da NF", doc: fornCnpj.length === 14 ? formatCnpj(fornCnpj) : (fornCnpj || null) }).select("id").single();
      if (ins.error) return NextResponse.json({ error: `não consegui cadastrar o fornecedor: ${ins.error.message}` }, { status: 500 });
      supplier_id = ins.data.id;
    }
  }

  // --- Base para conciliação: materiais + mapeamentos guardados. ---
  const mats = (await sb.from("materials").select("id,name,type,unit,thickness_mm").eq("org_id", org_id).eq("active", true)).data ?? [];
  const savedRows = (await sb.from("material_mappings").select("imported_name,material_id").eq("org_id", org_id)).data ?? [];
  const saved: Record<string, string> = Object.fromEntries(savedRows.map((x: any) => [x.imported_name, x.material_id]));

  const resumo = { fornecedor_id: supplier_id, materiais_criados: [] as string[], materiais_casados: 0, precos_gravados: 0, compras_criadas: 0, estoque_entradas: 0, avisos: [] as string[] };
  // Estoque (migration 0019): a tabela pode ainda não existir — nesse
  // caso a NF continua normalmente e só avisa uma vez, no fim.
  let estoqueIndisponivel = false;

  for (const raw of itens) {
    const descricao = String(raw.descricao ?? "").trim();
    if (!descricao) continue;
    const quantidade = num(raw.quantidade) ?? 1;
    const valorUnitario = num(raw.valor_unitario);
    const valorTotal = num(raw.valor_total) ?? (valorUnitario !== null ? Math.round(valorUnitario * quantidade * 100) / 100 : null);
    const inf = inferMaterial(descricao);

    // --- Material: id confirmado na revisão > mapeamento guardado >
    // conciliação determinística (>=0.85) > criar a partir da NF. ---
    let material_id: string | null = typeof raw.material_id === "string" && raw.material_id ? raw.material_id : null;
    let material: any = material_id ? mats.find((m: any) => m.id === material_id) ?? null : null;
    if (!material && saved[normName(descricao)]) {
      material = mats.find((m: any) => m.id === saved[normName(descricao)]) ?? null;
      material_id = material?.id ?? null;
    }
    if (!material && raw.criar_novo !== true) {
      const sug = suggestMatches([{ name: descricao, thicknessMm: inf.thickness_mm ?? undefined }], mats, saved)[descricao];
      if (sug?.materialId && sug.auto) { material = mats.find((m: any) => m.id === sug.materialId) ?? null; material_id = material?.id ?? null; }
    }
    if (!material) {
      const jaExiste = mats.find((m: any) => norm(m.name) === norm(descricao));
      if (jaExiste) { material = jaExiste; material_id = jaExiste.id; }
      else {
        const tipo = ["chapa", "ferragem", "fita", "outros"].includes(raw.novo_tipo) ? raw.novo_tipo : inf.type;
        const unidade = ["chapa", "m", "m2", "un"].includes(raw.novo_unidade) ? raw.novo_unidade : inf.unit;
        const espessura = raw.novo_espessura_mm ? Number(raw.novo_espessura_mm) : inf.thickness_mm;
        const base = { org_id, name: descricao, type: tipo, unit: unidade, thickness_mm: espessura ?? null };
        // origin='nf' marca "criado a partir da NF, para revisão posterior"
        // (migration 0012). Se a migration ainda não foi aplicada, o insert
        // com a coluna falha — tenta de novo sem ela, sem travar a NF.
        let ins = await sb.from("materials").insert({ ...base, origin: "nf" }).select("id,name,type,unit").single();
        if (ins.error && /origin/i.test(ins.error.message)) ins = await sb.from("materials").insert(base).select("id,name,type,unit").single();
        if (ins.error) { resumo.avisos.push(`Não consegui criar o material "${descricao}": ${ins.error.message}`); continue; }
        material = ins.data; material_id = ins.data.id;
        mats.push({ id: material_id, name: descricao, type: tipo, unit: unidade, thickness_mm: espessura ?? null });
        resumo.materiais_criados.push(descricao);
      }
    } else resumo.materiais_casados++;

    // Guarda o mapeamento: a próxima NF (ou importação) com este nome casa sozinha.
    await sb.from("material_mappings").upsert(
      { org_id, imported_name: normName(descricao), material_id, origin: "auto" },
      { onConflict: "org_id,imported_name" });

    // --- Preço real pago: material_prices source='nf' (alimenta o preço
    // médio da tela de Materiais). Mesma NF + fornecedor + material: atualiza
    // em vez de duplicar. ---
    if (valorUnitario !== null && material) {
      const unit = material.unit ?? "un";
      let q = sb.from("material_prices").select("id").eq("org_id", org_id).eq("material_id", material_id)
        .eq("unit", unit).eq("source", "nf").eq("nf", numero ?? "").limit(1);
      q = supplier_id ? q.eq("supplier_id", supplier_id) : q.is("supplier_id", null);
      const existente = (await q).data?.[0];
      const r = existente
        ? await sb.from("material_prices").update({ price: valorUnitario }).eq("id", existente.id)
        : await sb.from("material_prices").insert({ org_id, material_id, supplier_id, price: valorUnitario, unit, source: "nf", nf: numero });
      if (!r.error) resumo.precos_gravados++;
      else resumo.avisos.push(`Preço de "${descricao}" não foi gravado: ${r.error.message}`);
    }

    // --- Compra: uma purchase_orders por item, com a NF. ---
    if (valorTotal !== null) {
      // Data do pedido (migration 0017): na NF, a melhor aproximação é
      // a data de emissão — é o dia da compra. Se a migration ainda não
      // foi aplicada, o insert com a coluna falha — tenta de novo sem
      // ela, sem travar a NF (mesmo padrão do `origin`, acima).
      const compra: any = {
        org_id, item: material?.name ?? descricao, supplier_id, qtd: quantidade, unidade: material?.unit ?? raw.unidade ?? "un",
        // Data de pagamento/recebimento em America/Sao_Paulo, nunca UTC:
        // o servidor roda em UTC e toISOString() às 22h19 -03 gravaria
        // 07/12 em vez de 06/12 (bug do pagamento da nota no teste do
        // PR #47). O vencimento vem da revisão (campo pré-preenchido
        // com o da NF quando ela traz um, senão vazio) e é gravado em
        // todas as linhas da nota — sem ele, a compra fica sem
        // vencimento em vez de herdar a data de criação.
        custo: valorTotal, status: "recebido", recebido_em: dataEmissao ? `${dataEmissao}T12:00:00.000Z` : meioDiaISO(hojeSaoPaulo()),
        forma: typeof b.forma === "string" && b.forma ? b.forma : null,
        venc_pagto: typeof b.vencimento === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.vencimento) ? b.vencimento : null,
        pago_em: b.pago === true ? meioDiaISO(hojeSaoPaulo()) : null,
        nf: numero, categoria: "Materiais",
        pedido_em: dataEmissao,
      };
      let r = await sb.from("purchase_orders").insert(compra);
      if (r.error && /pedido_em/i.test(r.error.message)) {
        const { pedido_em: _omit, ...semPedido } = compra;
        r = await sb.from("purchase_orders").insert(semPedido);
      }
      if (!r.error) resumo.compras_criadas++;
      else resumo.avisos.push(`Compra de "${descricao}" não foi criada: ${r.error.message}`);
    } else resumo.avisos.push(`"${descricao}" ficou sem valor — material conferido, mas sem preço nem compra.`);

    // --- Estoque: a NF alimenta o estoque (entrada por item, com o custo
    // unitário da NF e o fornecedor da NF). Idempotente: confirmar a
    // mesma NF 2× não duplica a entrada (chave = data + nº + material +
    // valor total). Se a migration 0019 ainda não foi aplicada, só avisa
    // — a NF nunca trava por causa do estoque. ---
    if (material && quantidade > 0 && !estoqueIndisponivel) {
      const chave = chaveEntradaNf({ dataEmissao, numero, material_id: material.id, valorTotal });
      const existentes = await sb.from("stock_movements").select("id").eq("org_id", org_id)
        .eq("material_id", material.id).eq("source", "nf").eq("source_id", chave).limit(1);
      if (existentes.error && /stock_movements/i.test(existentes.error.message)) {
        estoqueIndisponivel = true;
      } else if (!existentes.error && !(existentes.data ?? []).length) {
        // A consulta já filtra por material + source + source_id: se não
        // voltou nada, esta NF ainda não alimentou o estoque deste material.
        const unidadeNf = normalizarUnidadeNf(raw.unidade);
        const unidadeMaterial = material.unit ?? "un";
        const notes = `NF ${numero ?? "s/n"}` + (unidadeNf !== unidadeMaterial
          ? ` · unidade da NF (${raw.unidade ?? "?"}) difere da unidade do material (${unidadeMaterial}) — conferir a quantidade`
          : "");
        const r = await sb.from("stock_movements").insert({
          org_id, material_id: material.id, supplier_id, type: "entrada", quantity: quantidade,
          unit_cost: valorUnitario, source: "nf", source_id: chave, notes,
        });
        if (!r.error) resumo.estoque_entradas++;
        else if (/duplicate|unique/i.test(r.error.message)) { /* já registrado: não duplica */ }
        else if (/stock_movements/i.test(r.error.message)) estoqueIndisponivel = true;
        else resumo.avisos.push(`Entrada no estoque de "${descricao}" não foi registrada: ${r.error.message}`);
      }
    }
  }

  if (estoqueIndisponivel) {
    resumo.avisos.push("Estoque não atualizado — aplique a migration supabase/0019_estoque.sql no Supabase para as NFs alimentarem o estoque.");
  }

  return NextResponse.json({ ok: true, ...resumo });
}
