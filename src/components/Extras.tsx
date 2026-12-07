"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { brl } from "@/lib/pricing";
import { n2, round2 } from "@/lib/gestao";
import { quoteDeReferencia } from "@/lib/valor-projeto";
import { MEDICAO_CHECK, faltasMedicao, mensagemMedicao } from "@/lib/visita";
import { useToast } from "./ui";

const CHECK = MEDICAO_CHECK;
type Ev = (kind: string, title: string) => any;

export function Visita({ org, p, ev }: { org: string; p: any; ev: Ev }) {
  const toast = useToast();
  const [items, setItems] = useState<boolean[]>(CHECK.map(() => false)); const [medidas, setMedidas] = useState(""); const [photos, setPhotos] = useState<string[]>([]);
  const [urls, setUrls] = useState<string[]>([]); const [ok, setOk] = useState(false);
  useEffect(() => { (async () => {
    const m = (await db().from("measurements").select("*").eq("project_id", p.id).maybeSingle()).data;
    if (m) { setItems(m.data.items ?? items); setMedidas(m.data.medidas ?? ""); setPhotos(m.photos ?? []); setOk(m.validated); }
  })(); }, [p.id]);
  useEffect(() => { if (photos.length) db().storage.from("project-files").createSignedUrls(photos, 3600).then(r => setUrls((r.data ?? []).map(x => x.signedUrl ?? ""))); }, [photos]);
  const save = (validated: boolean, ph = photos) => db().from("measurements").upsert({ org_id: org, project_id: p.id, data: { items, medidas }, photos: ph, validated,
    ...(validated ? { validated_at: new Date().toISOString() } : {}) }, { onConflict: "project_id" });
  async function addPhoto(f: File) {
    const path = `${org}/${p.id}/medicao/${Date.now()}-${f.name.replace(/[^\w.]/g, "_")}`;
    const r = await db().storage.from("project-files").upload(path, f); if (r.error) return toast(r.error.message, "err");
    const ph = [...photos, path]; setPhotos(ph); setOk(false); await save(false, ph);
  }
  async function validate() {
    // Mesma regra que trava a mudança de etapa para além da visita
    // (src/lib/visita.ts, usada por moveStage): checklist + medidas + foto.
    const faltas = faltasMedicao(items, medidas, photos);
    if (faltas.length) return toast(mensagemMedicao(faltas), "err");
    const r = await save(true); if (r.error) return toast(r.error.message, "err"); setOk(true); await ev("medicao", "Medição validada"); toast("Medição validada");
  }
  return <div><h3>Visita técnica {ok && <span className="m">(validada)</span>}</h3>
    {CHECK.map((c, i) => <label key={i} style={{ display: "block" }}><input type="checkbox" style={{ width: "auto" }} checked={items[i]} onChange={e => { setItems(items.map((x, j) => j === i ? e.target.checked : x)); setOk(false); }} /> {c}</label>)}
    <textarea rows={3} placeholder="Medidas (ex.: vão da cozinha 3,12 m; altura 2,58 m; viga a 2,40 m)" value={medidas} onChange={e => { setMedidas(e.target.value); setOk(false); }} />
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "6px 0" }}>{urls.map((u, i) => <a key={i} href={u} target="_blank"><img src={u} alt={`Foto ${i + 1}`} width={72} height={72} style={{ objectFit: "cover" }} /></a>)}</div>
    <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && addPhoto(e.target.files[0])} />
    <p><button className="s" onClick={async () => { const r = await save(false); toast(r.error ? r.error.message : "Rascunho salvo", r.error ? "err" : "ok"); }}>Salvar rascunho</button> <button onClick={validate}>Validar medição</button></p></div>;
}

export function Aditivos({ org, p, ev, onSaved }: { org: string; p: any; ev: Ev; onSaved: () => void }) {
  const toast = useToast();
  const [l, setL] = useState<any[]>([]); const [f, setF] = useState({ d: "", v: "", dias: "" });
  // Total da proposta de referência (a aceita, ou a mais recente): o
  // valor guardado em projects.value é recalculado a partir dele na
  // aprovação do aditivo, para o valor guardado não herdar um valor
  // estimado digitado à mão (a tela exibe o valor calculado da
  // proposta + aditivos — ver valorProjeto).
  const [quoteTotal, setQuoteTotal] = useState<number | null>(null);
  const load = async () => {
    setL((await db().from("change_orders").select("*").eq("project_id", p.id).order("created_at")).data ?? []);
    const qs = (await db().from("quotes").select("total,status,version").eq("project_id", p.id)).data ?? [];
    const ref = quoteDeReferencia(qs);
    setQuoteTotal(ref?.total != null ? Number(ref.total) : null);
  };
  useEffect(() => { load(); }, [p.id]);
  async function add() {
    const amount = n2(f.v), days = parseInt(f.dias) || 0; if (!f.d) return;
    const r = await db().from("change_orders").insert({ org_id: org, project_id: p.id, description: f.d, amount, days_impact: days }); if (r.error) return toast(r.error.message, "err");
    await ev("aditivo", `Aditivo registrado: ${f.d} (${brl(amount)}, +${days} dias)`); setF({ d: "", v: "", dias: "" }); load(); toast("Aditivo registrado");
  }
  async function approve(a: any) {
    await db().from("change_orders").update({ status: "aprovado" }).eq("id", a.id);
    // Valor guardado = proposta + aditivos aprovados (incluindo este).
    // Sem proposta, mantém o comportamento antigo (soma ao valor
    // guardado) — a tela mostra "Sem orçamento" até haver proposta.
    const aprovados = l.filter(x => x.status === "aprovado" && x.id !== a.id).reduce((s, x) => s + Number(x.amount ?? 0), 0) + Number(a.amount);
    const novoValor = quoteTotal != null ? round2(Number(quoteTotal) + aprovados) : round2((p.value ?? 0) + Number(a.amount));
    await db().from("projects").update({ value: novoValor }).eq("id", p.id);
    await ev("aditivo", `Aditivo aprovado pelo cliente: ${a.description} (${brl(a.amount)}, +${a.days_impact} dias)`); load(); onSaved(); toast("Aditivo aprovado");
  }
  return <div style={{ marginTop: 16 }}><h3>Aditivos (mudanças depois da aprovação)</h3>
    <div className="g"><input placeholder="O que mudou" value={f.d} onChange={e => setF({ ...f, d: e.target.value })} /><input placeholder="Valor (R$)" value={f.v} onChange={e => setF({ ...f, v: e.target.value })} />
      <input placeholder="Dias a mais" value={f.dias} onChange={e => setF({ ...f, dias: e.target.value })} /><button onClick={add}>Registrar</button></div>
    {l.map(a => <p key={a.id} className="m">{a.description}: {brl(Number(a.amount))}, +{a.days_impact} dias, <b>{a.status}</b> {a.status === "pendente" && <button className="s" onClick={() => approve(a)}>Cliente aprovou</button>}</p>)}
    <p className="m">Aprovação aqui é um registro interno (combinado por escrito ou WhatsApp). Aprovação digital pelo cliente entra na próxima etapa.</p></div>;
}
