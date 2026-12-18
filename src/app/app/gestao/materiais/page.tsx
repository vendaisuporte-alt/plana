"use client";
import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { Drawer, Skeleton, useToast } from "@/components/ui";
import { num, brl2, memoriaItem, type Compra } from "@/lib/gestao";
import { dataBRDeTimestamp } from "@/lib/prazos";
import {
  saldoPorMaterial, custoMedioPonderado, valorEmEstoque, valorTotalEstoque,
  rotuloMovimentacao, type Movimentacao,
} from "@/lib/estoque";
import NfImport from "@/components/NfImport";

// Cadastro de materiais — a base do cálculo real. Cada material tem preço
// por fornecedor; o preço médio é a média dos preços cadastrados (à mão ou
// vindos de NF/compra). Sem preço cadastrado, o material aparece como
// "sem preço" e a importação não inventa valor para ele.
const TIPOS = { chapa: "Chapa", ferragem: "Ferragem", fita: "Fita de borda", outros: "Outros" } as const;
const UNIDADES: Record<string, string> = { chapa: "chapa", ferragem: "un", fita: "m", outros: "un" };
const empty = { name: "", type: "chapa" as keyof typeof TIPOS, thickness_mm: "", cortecloud_id: "" };

export default function Materiais() {
  const toast = useToast(); const { org } = useGestaoOrg();
  const [l, setL] = useState<any[] | null>(null); const [prices, setPrices] = useState<any[]>([]);
  const [sup, setSup] = useState<any[]>([]); const [compras, setCompras] = useState<Compra[]>([]);
  const [f, setF] = useState(empty); const [open, setOpen] = useState(false);
  const [pf, setPf] = useState({ material_id: "", supplier_id: "", price: "", unit: "chapa" });
  const [busca, setBusca] = useState("");
  const [nf, setNf] = useState(false);
  // Estoque (migration 0019): movimentações da empresa. Sem a migration
  // aplicada, movs fica [] e a tela avisa — nada é inventado.
  const [movs, setMovs] = useState<Movimentacao[]>([]);
  const [semEstoque, setSemEstoque] = useState(false);
  const [projNomes, setProjNomes] = useState<Record<string, string>>({});
  const [aj, setAj] = useState({ material_id: "", tipo: "entrada" as "entrada" | "saida" | "ajuste", quantidade: "", custo: "", motivo: "inicial", nota: "" });
  // Ponte CorteCloud v1: edição do "ID no CorteCloud" por material
  // (materials.cortecloud_id, migration 0021) — texto digitado por card.
  const [ccEdit, setCcEdit] = useState<Record<string, string>>({});

  const load = async () => {
    const m = await db().from("materials").select("*").eq("org_id", org!).order("name");
    setL(m.data ?? []);
    const p = await db().from("material_prices").select("*, suppliers(name)").eq("org_id", org!).order("created_at", { ascending: false });
    setPrices(p.data ?? []);
    const mv = await db().from("stock_movements").select("*").eq("org_id", org!).order("created_at", { ascending: false }).limit(1000);
    if (mv.error && /stock_movements/i.test(mv.error.message)) { setSemEstoque(true); setMovs([]); }
    else { setSemEstoque(false); setMovs((mv.data ?? []) as Movimentacao[]); }
    db().from("projects").select("id,name,title").eq("org_id", org!).then(r => setProjNomes(Object.fromEntries((r.data ?? []).map((x: any) => [x.id, x.name ?? x.title ?? "Projeto"]))));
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
    // cortecloud_id só entra quando preenchido: sem a migration 0021 a
    // coluna não existe e o cadastro comum continua funcionando.
    const r = await db().from("materials").insert({ org_id: org, name: f.name.trim(), type: f.type, unit: UNIDADES[f.type], thickness_mm: f.thickness_mm ? num(f.thickness_mm) : null, ...(f.cortecloud_id.trim() ? { cortecloud_id: f.cortecloud_id.trim() } : {}) });
    if (r.error) return toast(r.error.message, "err");
    setF(empty); setOpen(false); load(); toast("Material cadastrado");
  }
  // Salva (ou limpa) o ID do material no catálogo da central do CorteCloud.
  // É esse ID que a exportação do projeto manda em material.id; sem ele, a
  // peça fica pendente na prévia e o arquivo não é gerado.
  async function saveCorteCloudId(m: any) {
    const valor = (ccEdit[m.id] ?? m.cortecloud_id ?? "").trim();
    const r = await db().from("materials").update({ cortecloud_id: valor || null }).eq("id", m.id).eq("org_id", org!);
    if (r.error) return toast(/cortecloud_id/i.test(r.error.message) ? "Cadastro de ID no CorteCloud ainda não ativo — aplique a migration supabase/0021_cortecloud.sql no Supabase." : r.error.message, "err");
    setCcEdit(s => { const n = { ...s }; delete n[m.id]; return n; });
    load(); toast(valor ? "ID no CorteCloud salvo" : "ID no CorteCloud removido");
  }
  async function savePrice() {
    if (!pf.material_id || !pf.price) return toast("Escolha o material e o preço.", "err");
    const r = await db().from("material_prices").insert({ org_id: org, material_id: pf.material_id, supplier_id: pf.supplier_id || null, price: num(pf.price), unit: pf.unit, source: "manual" });
    if (r.error) return toast(r.error.message, "err");
    setPf({ material_id: "", supplier_id: "", price: "", unit: "chapa" }); load(); toast("Preço cadastrado");
  }
  // Ajuste manual de estoque: entrada, saída ou correção (quantidade com
  // sinal). A origem "inicial" é o estoque inicial do material — o
  // estoque começa em zero e nada é inventado.
  async function saveAjuste() {
    if (semEstoque) return toast("Controle de estoque ainda não ativo — aplique a migration supabase/0019_estoque.sql no Supabase.", "err");
    if (!aj.material_id) return toast("Escolha o material.", "err");
    const qtd = num(aj.quantidade);
    if (qtd === 0) return toast("Informe a quantidade (diferente de zero).", "err");
    if (aj.tipo !== "ajuste" && qtd < 0) return toast("Entrada e saída usam quantidade positiva; para corrigir para baixo, use Ajuste com quantidade negativa.", "err");
    const source = aj.tipo === "entrada" && aj.motivo === "inicial" ? "inicial" : aj.tipo === "entrada" && aj.motivo === "compra" ? "compra" : "ajuste";
    const r = await db().from("stock_movements").insert({
      org_id: org!, material_id: aj.material_id, type: aj.tipo, quantity: qtd,
      unit_cost: aj.tipo === "entrada" && num(aj.custo) > 0 ? num(aj.custo) : null,
      source, notes: aj.nota.trim() || null,
    });
    if (r.error) return toast(r.error.message, "err");
    setAj({ material_id: "", tipo: "entrada", quantidade: "", custo: "", motivo: "inicial", nota: "" });
    load(); toast("Movimentação registrada");
  }

  // Saldos e valor em estoque por material (a partir das movimentações).
  const saldos = useMemo(() => saldoPorMaterial(movs), [movs]);
  const valorTotal = useMemo(() => valorTotalEstoque((l ?? []).map(m => {
    const s = saldos.get(m.id);
    return { quantidade: s?.quantidade ?? 0, custoMedio: custoMedioPonderado(movs, m.id) };
  })), [l, movs, saldos]);

  if (!l) return <Skeleton />;
  return <div>
    <div className="g" style={{ gridTemplateColumns: "1fr auto auto" }}>
      <input placeholder="Buscar material…" value={busca} onChange={e => setBusca(e.target.value)} />
      <button className="s" onClick={() => setNf(v => !v)}>{nf ? "Fechar leitura de NF" : "Ler nota fiscal"}</button>
      <button onClick={() => setOpen(true)}>+ Novo material</button>
    </div>
    {nf && org && <NfImport org={org} onDone={load} />}
    <p className="m">O preço médio vem dos preços cadastrados por fornecedor. Sem preço, a importação sinaliza o material como “sem preço” — nada é inventado.</p>
    {semEstoque
      ? <p className="m">Controle de estoque ainda não ativo — aplique a migration supabase/0019_estoque.sql no Supabase. As NFs confirmadas depois disso passam a alimentar o estoque automaticamente.</p>
      : <p><b>Valor em estoque: {brl2(valorTotal.total)}</b>{valorTotal.semCusto ? <span className="m"> · {valorTotal.semCusto} {valorTotal.semCusto === 1 ? "material" : "materiais"} com estoque e sem custo conhecido — o valor deles não entra no total</span> : null}</p>}
    {/* Lista vertical (um material por linha, largura total): a tabela
       antiga rolava na horizontal no celular (.sc com min-width 640px). */}
    <div className="cards">
      {lista.map(m => {
        const md = media(m.id), mn = menor(m.id);
        const mem = memoriaItem(compras, nomes, m.name);
        const saldo = saldos.get(m.id);
        const qtdEst = saldo?.quantidade ?? 0;
        const custoMedio = custoMedioPonderado(movs, m.id);
        const valorEst = valorEmEstoque(qtdEst, custoMedio);
        // De quais fornecedores veio este material (entradas acumuladas):
        // a saída de um projeto não tem fornecedor, então por fornecedor
        // se mostra o que entrou — o saldo total é o que vale.
        const porForn = movs.filter(x => x.material_id === m.id && x.type === "entrada" && x.supplier_id)
          .reduce((acc: Record<string, number>, x) => { acc[x.supplier_id!] = (acc[x.supplier_id!] ?? 0) + Math.abs(Number(x.quantity) || 0); return acc; }, {});
        const veioDe = Object.entries(porForn).map(([id, q]) => `${nomes[id] ?? "fornecedor"} (${q} ${m.unit})`).join(" · ");
        return <div key={m.id} className="card">
          <b>{m.name}{m.thickness_mm ? <span className="m"> · {m.thickness_mm}mm</span> : null}</b>
          <span className="m">{TIPOS[m.type as keyof typeof TIPOS] ?? m.type}{m.origin === "nf" ? " · criado a partir de NF — revisar" : ""}</span>
          <span>Preço médio: {md !== null ? brl2(md) : <span className="m">sem preço</span>}</span>
          <span className="m">Menor preço: {mn ? `${brl2(Number(mn.price))} · ${mn.suppliers?.name ?? "sem fornecedor"}` : "—"}{mem ? ` · Última compra: ${brl2(mem.ultimo.preco)} · ${mem.ultimo.fornecedor}` : ""}</span>
          {!semEstoque && <>
            <span>Estoque: <b>{qtdEst} {m.unit}</b>{valorEst !== null ? ` · Valor em estoque: ${brl2(valorEst)}` : qtdEst > 0 ? " · Valor em estoque: — (sem custo conhecido)" : ""}</span>
            {veioDe ? <span className="m">Veio de: {veioDe}</span> : null}
            {saldo?.ultima ? <span className="m">Última movimentação: {dataBRDeTimestamp(saldo.ultima.created_at)} · {rotuloMovimentacao(saldo.ultima)} · {Math.abs(Number(saldo.ultima.quantity) || 0)} {m.unit}{saldo.ultima.project_id ? ` · ${projNomes[saldo.ultima.project_id] ?? "projeto"}` : ""}</span> : <span className="m">Sem movimentação — estoque zero. Registre a entrada inicial abaixo.</span>}
          </>}
          {/* Ponte CorteCloud: ID deste material no catálogo da central.
             Sem ID, as peças deste material não entram na exportação. */}
          <span className="m" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
            ID no CorteCloud: {m.cortecloud_id ? <b>{m.cortecloud_id}</b> : "não cadastrado"}
            <input style={{ maxWidth: 180 }} placeholder="ID na central" value={ccEdit[m.id] ?? m.cortecloud_id ?? ""}
              onChange={e => setCcEdit(s => ({ ...s, [m.id]: e.target.value }))} aria-label={`ID no CorteCloud de ${m.name}`} />
            <button className="s" onClick={() => saveCorteCloudId(m)}>Salvar ID</button>
          </span>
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

    <h3 style={{ marginTop: 18 }}>Registrar movimentação de estoque</h3>
    <p className="m">Entrada inicial, compra avulsa, uso avulso ou correção de contagem. O estoque de um material começa em zero — a entrada inicial é registrada aqui. Ajuste aceita quantidade negativa (correção para baixo).</p>
    <div className="g">
      <select value={aj.material_id} onChange={e => setAj({ ...aj, material_id: e.target.value })}>
        <option value="">Material…</option>{lista.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <select value={aj.tipo} onChange={e => setAj({ ...aj, tipo: e.target.value as "entrada" | "saida" | "ajuste" })}>
        <option value="entrada">Entrada</option><option value="saida">Saída</option><option value="ajuste">Ajuste</option>
      </select>
      <input placeholder="Quantidade" value={aj.quantidade} onChange={e => setAj({ ...aj, quantidade: e.target.value })} />
      {aj.tipo === "entrada" && <input placeholder="Custo unitário (R$, opcional)" value={aj.custo} onChange={e => setAj({ ...aj, custo: e.target.value })} />}
      <select value={aj.motivo} onChange={e => setAj({ ...aj, motivo: e.target.value })}>
        <option value="inicial">Entrada inicial</option><option value="compra">Compra avulsa</option><option value="uso">Uso avulso</option><option value="correcao">Correção de contagem</option>
      </select>
      <input placeholder="Nota (opcional)" value={aj.nota} onChange={e => setAj({ ...aj, nota: e.target.value })} />
      <button onClick={saveAjuste} disabled={semEstoque}>Registrar</button>
    </div>

    <h3 style={{ marginTop: 18 }}>Histórico de movimentações</h3>
    {semEstoque
      ? <p className="m">Sem histórico — o controle de estoque ainda não está ativo.</p>
      : !movs.length
        ? <p className="m">Nenhuma movimentação ainda. As NFs confirmadas entram aqui automaticamente; a baixa para um projeto aparece com o nome do projeto.</p>
        : <div className="cards">{movs.slice(0, 30).map(mv => {
          const mat = (l ?? []).find(x => x.id === mv.material_id);
          return <div key={mv.id} className="card">
            <b>{mat?.name ?? "Material"}</b>
            <span className="m">{dataBRDeTimestamp(mv.created_at)} · {rotuloMovimentacao(mv)} · {Math.abs(Number(mv.quantity) || 0)} {mat?.unit ?? "un"}{mv.unit_cost ? ` · ${brl2(Number(mv.unit_cost))} cada` : ""}</span>
            <span className="m">{mv.supplier_id ? `Fornecedor: ${nomes[mv.supplier_id] ?? "—"} · ` : ""}{mv.project_id ? `Projeto: ${projNomes[mv.project_id] ?? "—"} · ` : ""}{mv.notes ?? ""}</span>
          </div>;
        })}</div>}

    <Drawer open={open} onClose={() => setOpen(false)} title="Novo material" footer={<><button onClick={() => setOpen(false)}>Cancelar</button><button onClick={save}>Salvar</button></>}>
      <label className="m">Nome<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="MDF BP Branco TX 15mm" /></label>
      <label className="m">Tipo<select value={f.type} onChange={e => setF({ ...f, type: e.target.value as keyof typeof TIPOS })}>
        {(Object.keys(TIPOS) as (keyof typeof TIPOS)[]).map(k => <option key={k} value={k}>{TIPOS[k]}</option>)}
      </select></label>
      <label className="m">Espessura (mm)<input value={f.thickness_mm} onChange={e => setF({ ...f, thickness_mm: e.target.value })} placeholder="15" /></label>
      <label className="m">ID no CorteCloud (opcional)<input value={f.cortecloud_id} onChange={e => setF({ ...f, cortecloud_id: e.target.value })} placeholder="ID do material no catálogo da central" /></label>
      <p className="m">O ID no CorteCloud é o código deste material no catálogo da central onde o serviço será produzido. Sem ele, as peças deste material não entram na exportação para o CorteCloud. Dá para preencher depois, no cartão do material.</p>
      <p className="m">Depois de salvar, adicione o preço por fornecedor no formulário acima. A unidade segue o tipo: chapa, unidade ou metro.</p>
    </Drawer>
  </div>;
}
