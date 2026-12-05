"use client";
import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { brl } from "@/lib/pricing";
import { num, memoriaItem, type Compra } from "@/lib/gestao";
import NfImport from "@/components/NfImport";

// Cadastro de materiais — a base do cálculo real. Cada material tem preço
// por fornecedor; o preço médio é a média dos preços cadastrados (à mão ou
// vindos de NF/compra). Sem preço cadastrado, o material aparece como
// "sem preço" e a importação não inventa valor para ele.
const TIPOS = { chapa: "Chapa", ferragem: "Ferragem", fita: "Fita de borda", outros: "Outros" } as const;
const UNIDADES: Record<string, string> = { chapa: "chapa", ferragem: "un", fita: "m", outros: "un" };
const empty = { name: "", type: "chapa" as keyof typeof TIPOS, thickness_mm: "" };

export default function Materiais() {
  const toast = useToast(); const { org } = useGestaoOrg();
  const [l, setL] = useState<any[] | null>(null); const [prices, setPrices] = useState<any[]>([]);
  const [sup, setSup] = useState<any[]>([]); const [compras, setCompras] = useState<Compra[]>([]);
  const [f, setF] = useState(empty); const [open, setOpen] = useState(false);
  const [pf, setPf] = useState({ material_id: "", supplier_id: "", price: "", unit: "chapa" });
  const [busca, setBusca] = useState("");
  const [nf, setNf] = useState(false);

  const load = async () => {
    const m = await db().from("materials").select("*").eq("org_id", org!).order("name");
    setL(m.data ?? []);
    const p = await db().from("material_prices").select("*, suppliers(name)").eq("org_id", org!).order("created_at", { ascending: false });
    setPrices(p.data ?? []);
  };
  useEffect(() => {
    if (!org) return; load();
    db().from("suppliers").select("id,name").eq("org_id", org).order("name").then(r => setSup(r.data ?? []));
    db().from("purchase_orders").select("id,project_id,supplier_id,item,fornecedor,qtd,unidade,custo,prazo,status,recebido_em,created_at,pago_em,venc_pagto,categoria,nf").eq("org_id", org).then(r => setCompras((r.data ?? []) as Compra[]));
  }, [org]);

  const nomes = useMemo(() => Object.fromEntries(sup.map(s => [s.id, s.name])), [sup]);
  const lista = useMemo(() => (l ?? []).filter(x => x.active !== false && (!busca || x.name.toLowerCase().includes(busca.toLowerCase()))), [l, busca]);
  const precoDe = (id: string) => prices.filter(p => p.material_id === id);
  const media = (id: string) => { const ps = precoDe(id).map(p => Number(p.price)).filter(v => v > 0); return ps.length ? ps.reduce((s, v) => s + v, 0) / ps.length : null; };
  const menor = (id: string) => { const ps = precoDe(id).filter(p => Number(p.price) > 0); return ps.length ? ps.reduce((a, b) => (Number(b.price) < Number(a.price) ? b : a), ps[0]) : null; };

  async function save() {
    if (!f.name.trim()) return toast("Informe o nome do material.", "err");
    const r = await db().from("materials").insert({ org_id: org, name: f.name.trim(), type: f.type, unit: UNIDADES[f.type], thickness_mm: f.thickness_mm ? num(f.thickness_mm) : null });
    if (r.error) return toast(r.error.message, "err");
    setF(empty); setOpen(false); load(); toast("Material cadastrado");
  }
  async function savePrice() {
    if (!pf.material_id || !pf.price) return toast("Escolha o material e o preço.", "err");
    const r = await db().from("material_prices").insert({ org_id: org, material_id: pf.material_id, supplier_id: pf.supplier_id || null, price: num(pf.price), unit: pf.unit, source: "manual" });
    if (r.error) return toast(r.error.message, "err");
    setPf({ material_id: "", supplier_id: "", price: "", unit: "chapa" }); load(); toast("Preço cadastrado");
  }

  if (!l) return <Skeleton />;
  return <div>
    <div className="g" style={{ gridTemplateColumns: "1fr auto auto" }}>
      <input placeholder="Buscar material…" value={busca} onChange={e => setBusca(e.target.value)} />
      <button className="s" onClick={() => setNf(v => !v)}>{nf ? "Fechar leitura de NF" : "Ler nota fiscal"}</button>
      <button onClick={() => setOpen(true)}>+ Novo material</button>
    </div>
    {nf && org && <NfImport org={org} onDone={load} />}
    <p className="m">O preço médio vem dos preços cadastrados por fornecedor. Sem preço, a importação sinaliza o material como “sem preço” — nada é inventado.</p>
    {/* Lista vertical (um material por linha, largura total): a tabela
       antiga rolava na horizontal no celular (.sc com min-width 640px). */}
    <div className="cards">
      {lista.map(m => {
        const md = media(m.id), mn = menor(m.id);
        const mem = memoriaItem(compras, nomes, m.name);
        return <div key={m.id} className="card">
          <b>{m.name}{m.thickness_mm ? <span className="m"> · {m.thickness_mm}mm</span> : null}</b>
          <span className="m">{TIPOS[m.type as keyof typeof TIPOS] ?? m.type}{m.origin === "nf" ? " · criado a partir de NF — revisar" : ""}</span>
          <span>Preço médio: {md !== null ? brl(md) : <span className="m">sem preço</span>}</span>
          <span className="m">Menor preço: {mn ? `${brl(Number(mn.price))} · ${mn.suppliers?.name ?? "sem fornecedor"}` : "—"}{mem ? ` · Última compra: ${brl(mem.ultimo.preco)} · ${mem.ultimo.fornecedor}` : ""}</span>
        </div>;
      })}
      {!lista.length && <p className="m">Nenhum material ainda. Cadastre os materiais que você mais usa — chapas, ferragens e fita — ou importe um projeto e crie a partir dos nomes que vierem dele.</p>}
    </div>

    <h3 style={{ marginTop: 18 }}>Adicionar preço por fornecedor</h3>
    <div className="g">
      <select value={pf.material_id} onChange={e => setPf({ ...pf, material_id: e.target.value, unit: (l.find(x => x.id === e.target.value)?.unit ?? "chapa") })}>
        <option value="">Material…</option>{lista.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <select value={pf.supplier_id} onChange={e => setPf({ ...pf, supplier_id: e.target.value })}>
        <option value="">Fornecedor…</option>{sup.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <input placeholder="Preço (R$)" value={pf.price} onChange={e => setPf({ ...pf, price: e.target.value })} />
      <button onClick={savePrice}>Salvar preço</button>
    </div>

    <Drawer open={open} onClose={() => setOpen(false)} title="Novo material" footer={<><button onClick={() => setOpen(false)}>Cancelar</button><button onClick={save}>Salvar</button></>}>
      <label className="m">Nome<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="MDF BP Branco TX 15mm" /></label>
      <label className="m">Tipo<select value={f.type} onChange={e => setF({ ...f, type: e.target.value as keyof typeof TIPOS })}>
        {(Object.keys(TIPOS) as (keyof typeof TIPOS)[]).map(k => <option key={k} value={k}>{TIPOS[k]}</option>)}
      </select></label>
      <label className="m">Espessura (mm)<input value={f.thickness_mm} onChange={e => setF({ ...f, thickness_mm: e.target.value })} placeholder="15" /></label>
      <p className="m">Depois de salvar, adicione o preço por fornecedor no formulário acima. A unidade segue o tipo: chapa, unidade ou metro.</p>
    </Drawer>
  </div>;
}
