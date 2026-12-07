"use client";
import { useState } from "react";
import { db } from "@/lib/browser";
import { estadoPrazo, fmtDataBR, hojeLocal, LIMITE_ALERTA_DIAS } from "@/lib/prazos";
import SeloPrazo from "./SeloPrazo";
import { useToast, DataInput } from "./ui";

// Prazos do projeto (aba "Visão geral"): data de entrega planejada
// editável + selo de prazo. A planejada é o compromisso da marcenaria;
// a desejada (due_date) é a data que o cliente pediu. Sem planejada,
// o selo usa a desejada e a tela diz isso — nunca se inventa uma data.
// Sem a migration 0016 a coluna delivery_date não existe: a gravação
// tenta com ela e, se o banco recusar, avisa sem travar a tela.
export default function PrazosProjeto({ org, p, onSaved }: { org: string; p: any; onSaved: () => void }) {
  const toast = useToast();
  const [plan, setPlan] = useState(p.delivery_date ?? "");
  const [busy, setBusy] = useState(false);
  const estado = estadoPrazo({ planejada: p.delivery_date ?? null, desejada: p.due_date ?? null, stage: p.stage }, hojeLocal());
  const mudou = plan !== (p.delivery_date ?? "");

  async function salvar() {
    if (busy) return; setBusy(true);
    const r = await db().from("projects").update({ delivery_date: plan || null }).eq("id", p.id).eq("org_id", org);
    setBusy(false);
    if (r.error) {
      if (r.error.message.includes("Could not find the 'delivery_date' column") || /column "delivery_date" of relation "projects" does not exist/.test(r.error.message)) {
        return toast("A entrega planejada não foi salva: aplique a migration 0016_entrega_planejada.sql no Supabase e o campo passa a funcionar.", "err");
      }
      return toast(r.error.message, "err");
    }
    toast("Entrega planejada salva"); onSaved();
  }

  return <div style={{ marginBottom: 16 }}>
    <div className="g" style={{ gridTemplateColumns: "1fr auto", alignItems: "end" }}>
      {/* Data digitada (DD/MM/AAAA) com parsing validado, não o input
        nativo type="date": ele interpretava os dígitos na ordem dos
        segmentos do navegador e a data virava 20/01/0002 (bug do teste
        de 6 dez 2026). Ver DataInput em ui.tsx e parseDataBR em prazos.ts. */}
      <label className="m">Entrega planejada<DataInput value={plan || null} onChange={iso => setPlan(iso ?? "")} onInvalid={() => toast("Data inválida — use o formato DD/MM/AAAA, com ano de 4 dígitos (ex.: 20/01/2027).", "err")} ariaLabel="Entrega planejada" /></label>
      <button className="s" disabled={!mudou || busy} onClick={salvar}>{busy ? "Salvando…" : "Salvar data"}</button>
    </div>
    <p style={{ margin: "8px 0 0" }}>
      <SeloPrazo estado={estado} />{" "}
      {estado.estado !== "sem-data" && estado.estado !== "entregue" && <span className="m">Entrega {estado.origem === "planejada" ? "planejada" : "desejada (cliente)"} em {fmtDataBR(estado.data)}</span>}
      {estado.estado === "entregue" && <span className="m">Entrega em {fmtDataBR(estado.data)} · projeto entregue</span>}
      {estado.estado === "sem-data" && <span className="m">Sem data de entrega — informe a planejada para acompanhar o prazo.</span>}
    </p>
    {p.due_date && !p.delivery_date && <p className="m" style={{ margin: "4px 0 0" }}>Sem data planejada — o selo usa a entrega desejada do cliente ({fmtDataBR(p.due_date)}). Defina a planejada quando souber o compromisso.</p>}
    {p.due_date && p.delivery_date && <p className="m" style={{ margin: "4px 0 0" }}>Entrega desejada pelo cliente: {fmtDataBR(p.due_date)}.</p>}
    <p className="m" style={{ margin: "4px 0 0" }}>Em alerta quando faltam {LIMITE_ALERTA_DIAS} dias ou menos; em atraso quando a data passa e o projeto ainda não foi entregue.</p>
  </div>;
}
