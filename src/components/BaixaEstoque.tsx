"use client";
import { useEffect, useState } from "react";
import { db, bearer } from "@/lib/browser";
import { useToast } from "./ui";
import {
  itensBaixaDoPlano, saldoPorMaterial, planejarBaixa, jaBaixado,
  type Movimentacao, type ItemBaixa, type ItemInsuficiente,
} from "@/lib/estoque";

// Baixa no estoque para o projeto: os materiais do plano de corte /
// lista de compras (imports.data.cost.groups — a importação já concilia
// cada grupo com um material cadastrado) saem do estoque numa ação
// explícita do dono. Nada é baixado automaticamente ao importar, gerar
// lista ou mudar de etapa — só aqui, com este botão.
//
// O servidor (POST /api/estoque/baixa) confere o estoque de novo antes
// de baixar: o que não tem estoque suficiente NÃO é baixado e volta
// listado com o quanto falta, para o dono comprar. Material que o
// projeto já baixou não baixa de novo ("já baixado").
export default function BaixaEstoque({ org, projectId }: { org: string; projectId: string }) {
  const toast = useToast();
  const [grupos, setGrupos] = useState<any[] | null>(null);
  const [movs, setMovs] = useState<Movimentacao[] | null>(null);
  const [semEstoque, setSemEstoque] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resultado, setResultado] = useState<{ baixados: ItemBaixa[]; insuficientes: ItemInsuficiente[]; jaBaixados: ItemBaixa[] } | null>(null);

  const load = async () => {
    const imp = (await db().from("imports").select("data").eq("project_id", projectId).gt("rows", 0).order("created_at", { ascending: false }).limit(1)).data?.[0];
    setGrupos((imp?.data?.cost?.groups ?? null) as any[] | null);
    const m = await db().from("stock_movements").select("*").eq("org_id", org).order("created_at", { ascending: false });
    if (m.error && /stock_movements/i.test(m.error.message)) { setSemEstoque(true); setMovs([]); }
    else setMovs((m.data ?? []) as Movimentacao[]);
  };
  useEffect(() => { load(); }, [projectId]);

  const itens = itensBaixaDoPlano((grupos ?? []) as any);
  const saldos = saldoPorMaterial(movs ?? []);
  const ja = itens.filter(x => jaBaixado(movs ?? [], projectId, x.material_id));
  const pendentes = itens.filter(x => !jaBaixado(movs ?? [], projectId, x.material_id));
  const plano = planejarBaixa(pendentes, saldos);
  const emEstoque = (id: string) => saldos.get(id)?.quantidade ?? 0;

  async function baixar() {
    if (!plano.baixaveis.length || busy) return;
    setBusy(true);
    try {
      const r = await fetch("/api/estoque/baixa", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await bearer()}` },
        body: JSON.stringify({ org_id: org, project_id: projectId, itens: plano.baixaveis }),
      });
      const j = await r.json();
      if (!r.ok) return toast(j.error ?? "Falha ao dar baixa no estoque.", "err");
      setResultado({ baixados: j.baixados ?? [], insuficientes: j.insuficientes ?? [], jaBaixados: j.jaBaixados ?? [] });
      load();
      const b = (j.baixados ?? []).length, f = (j.insuficientes ?? []).length;
      toast(`Baixa no estoque: ${b} ${b === 1 ? "item baixado" : "itens baixados"}${f ? ` · ${f} sem estoque suficiente` : ""}`);
    } catch (e) {
      toast("Falha ao dar baixa no estoque: " + String(e), "err");
    } finally { setBusy(false); }
  }

  if (grupos === null) return <p className="m">Baixa no estoque: importe o projeto primeiro — os materiais do plano de corte aparecem aqui para dar baixa.</p>;
  if (semEstoque) return <p className="m">Baixa no estoque indisponível — aplique a migration supabase/0018_estoque.sql no Supabase para ativar o controle de estoque.</p>;
  if (!itens.length) return <p className="m">Baixa no estoque: nenhum material do plano com quantidade para baixar (materiais sem conciliação não entram).</p>;
  return <div>
    <p><b>Baixa no estoque</b> <span className="m">— os materiais abaixo saem do estoque para este projeto. Só baixa o que tem estoque suficiente; o resto fica listado para comprar.</span></p>
    {itens.map(it => {
      const jaFoi = ja.some(x => x.material_id === it.material_id);
      const est = emEstoque(it.material_id);
      const falta = jaFoi ? null : est >= it.quantidade ? null : it.quantidade - est;
      return <p key={it.material_id} className="m" style={{ margin: "4px 0" }}>
        {it.materialName} — precisa {it.quantidade} {it.unit} · em estoque {est} {it.unit}
        {jaFoi ? <span> · <b>já baixado</b></span>
          : falta === null ? <span> · <b style={{ color: "var(--ok, #1d7a3d)" }}>pode baixar</b></span>
          : <span> · <b style={{ color: "var(--bad, #b3392b)" }}>sem estoque suficiente (faltam {falta} {it.unit})</b></span>}
      </p>;
    })}
    <p><button className="s" onClick={baixar} disabled={busy || !plano.baixaveis.length}>{busy ? "Baixando…" : "Dar baixa no estoque"}</button>
      {!plano.baixaveis.length && <span className="m"> · nada para baixar: tudo sem estoque suficiente ou já baixado.</span>}</p>
    {resultado && <div className="m" style={{ marginTop: 8 }}>
      {!!resultado.baixados.length && <p style={{ margin: "2px 0" }}>Baixados: {resultado.baixados.map(b => `${b.materialName} (${b.quantidade} ${b.unit})`).join(", ")}.</p>}
      {!!resultado.insuficientes.length && <p style={{ margin: "2px 0" }}>Sem estoque suficiente: {resultado.insuficientes.map(f => `${f.item.materialName} (faltam ${f.falta} ${f.item.unit})`).join(", ")}.</p>}
      {!!resultado.jaBaixados.length && <p style={{ margin: "2px 0" }}>Já baixados antes: {resultado.jaBaixados.map(b => b.materialName).join(", ")}.</p>}
    </div>}
    <p className="m">Valor em estoque e histórico ficam em Gestão › Materiais.</p>
  </div>;
}
