"use client";
import { useEffect, useState } from "react";
import { db, bearer } from "@/lib/browser";
import { useToast, DecimalInput } from "./ui";
import { FORMAS, brl2, fmtNumBR } from "@/lib/gestao";

// Ler nota fiscal e alimentar os materiais — em 3 passos:
// 1. subir o arquivo (PDF com texto ou foto) → 2. revisar o que o sistema
//    entendeu (fornecedor, NF, itens com material casado ou a criar) →
// 3. confirmar: só aí grava fornecedor, materiais, preços (source='nf'),
//    mapeamentos e compras. Nada é inventado: o que não foi lido com
//    confiança vem como campo vazio para o usuário confirmar.
// Usado em Compras e em Materiais. O componente não grava nada sozinho.
type ItemRev = {
  descricao: string; quantidade: number; unidade: string;
  valorUnitario: number | null; valorTotal: number | null;
  confianca: string; material_id: string | null; material_nome: string | null;
  match: string; motivo: string; novo_tipo: string; novo_unidade: string; novo_espessura_mm: number | null;
};
type Leitura = {
  modo: "texto" | "visao"; arquivo: { nome: string; tipo: string };
  fornecedor: { nome: string | null; cnpj: string | null; supplier_id: string | null; supplier_nome: string | null; novo: boolean };
  numero: string | null; data_emissao: string | null; vencimento: string | null; total: number | null;
  itens: ItemRev[]; avisos: string[];
};

export default function NfImport({ org, onDone }: { org: string; onDone?: () => void }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [r, setR] = useState<Leitura | null>(null);
  const [sups, setSups] = useState<any[]>([]);
  const [mats, setMats] = useState<any[]>([]);
  const [fornNome, setFornNome] = useState("");
  const [fornCnpj, setFornCnpj] = useState("");
  const [fornId, setFornId] = useState("");
  const [numero, setNumero] = useState("");
  const [dataEm, setDataEm] = useState("");
  const [total, setTotal] = useState("");
  const [itens, setItens] = useState<ItemRev[]>([]);
  const [forma, setForma] = useState("");
  const [vencimento, setVencimento] = useState("");
  const [pago, setPago] = useState(false);
  const [resumo, setResumo] = useState<any>(null);

  useEffect(() => {
    if (!org) return;
    db().from("suppliers").select("id,name,doc").eq("org_id", org).order("name").then(x => setSups(x.data ?? []));
    db().from("materials").select("id,name,type,unit,thickness_mm").eq("org_id", org).eq("active", true).order("name").then(x => setMats(x.data ?? []));
  }, [org]);

  // Lê a resposta como JSON quando há JSON; se o servidor devolver HTML
  // (ex.: 500), mostra o status em vez do erro de parse do JSON.
  async function lerJson(res: Response): Promise<{ ok: boolean; body: any }> {
    const txt = await res.text();
    try { return { ok: res.ok, body: JSON.parse(txt) }; }
    catch { return { ok: false, body: { error: `O servidor respondeu com erro (HTTP ${res.status}). Tente de novo.` } }; }
  }

  async function ler() {
    if (!file) return;
    setBusy(true); setErro(""); setR(null); setResumo(null);
    // Os campos de pagamento são da leitura anterior: sem zerar, o
    // vencimento/forma de uma NF ficaria valendo para a próxima.
    setForma(""); setVencimento(""); setPago(false);
    const fd = new FormData(); fd.set("file", file); fd.set("org_id", org);
    try {
      const res = await fetch("/api/nf/ler", { method: "POST", headers: { Authorization: `Bearer ${await bearer()}` }, body: fd });
      const { body: j, ok } = await lerJson(res);
      setBusy(false);
      if (!ok) return setErro(j.error ?? "Falha ao ler a NF.");
      setR(j);
      setFornNome(j.fornecedor.nome ?? "");
      setFornCnpj(j.fornecedor.cnpj ?? "");
      setFornId(j.fornecedor.supplier_id ?? "");
      setNumero(j.numero ?? "");
      setDataEm(j.data_emissao ?? "");
      // Vencimento pré-preenchido com o da NF (seção FATURA/DUPLICATA),
      // quando a NF trouxer um; senão, vazio — a confirmação grava a
      // compra sem vencimento em vez de inventar uma data.
      setVencimento(j.vencimento ?? "");
      setTotal(j.total !== null && j.total !== undefined ? fmtNumBR(Number(j.total)) : "");
      setItens(j.itens ?? []);
    } catch (e) { setBusy(false); setErro("Falha ao enviar a NF: " + String(e)); }
  }

  const setItem = (i: number, patch: Partial<ItemRev>) => setItens(xs => xs.map((x, k) => k === i ? { ...x, ...patch } : x));
  const somaItens = itens.reduce((s, x) => s + (Number(x.valorTotal) || 0), 0);

  async function confirmar() {
    if (!r) return;
    if (!fornNome.trim() && !fornId) return toast("Informe o fornecedor (nome ou escolha um cadastrado).", "err");
    if (!itens.length) return toast("A NF não tem itens para gravar.", "err");
    setBusy(true);
    try {
      const res = await fetch("/api/nf/confirmar", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await bearer()}` },
        body: JSON.stringify({
          org_id: org, numero: numero.trim() || null, data_emissao: dataEm || null,
          total: total ? Number(String(total).replace(/\./g, "").replace(",", ".")) : null,
          fornecedor: { nome: fornNome.trim() || null, cnpj: fornCnpj.trim() || null, supplier_id: fornId || null },
          itens: itens.map(x => ({
            descricao: x.descricao, quantidade: Number(x.quantidade) || 1, unidade: x.unidade,
            valor_unitario: x.valorUnitario, valor_total: x.valorTotal,
            material_id: x.material_id, criar_novo: !x.material_id,
            novo_tipo: x.novo_tipo, novo_unidade: x.novo_unidade, novo_espessura_mm: x.novo_espessura_mm,
          })),
          forma: forma || null, vencimento: vencimento || null, pago,
        }),
      });
      const { body: j, ok } = await lerJson(res);
      setBusy(false);
      if (!ok) return toast(j.error ?? "Falha ao gravar a NF.", "err");
      setResumo(j); setR(null);
      toast("NF gravada — materiais e preços atualizados com o valor pago de fato");
      onDone?.();
    } catch (e) { setBusy(false); toast("Falha ao gravar a NF: " + String(e), "err"); }
  }

  const badge = (m: string) => m === "guardado" ? "g" : m === "auto" ? "g" : m === "sugerido" ? "y" : "r";
  const badgeTxt = (m: string) => m === "guardado" ? "casado (mapeamento guardado)" : m === "auto" ? "casado" : m === "sugerido" ? "parecido — confirme" : "novo — será criado da NF";

  return <div className="card">
    <h3>Ler nota fiscal</h3>
    {!r && !resumo && <>
      <p className="m">Suba a NF em PDF ou foto. PDF com texto é lido sem IA e sem chave; foto (ou PDF escaneado) usa a visão do Groq — nesse caso precisa da chave gratuita GROQ_API_KEY no servidor. Depois de ler, você revisa tudo antes de gravar.</p>
      <div className="g" style={{ gridTemplateColumns: "1fr auto" }}>
        <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e => { setFile(e.target.files?.[0] ?? null); setErro(""); }} aria-label="Arquivo da nota fiscal" />
        <button disabled={!file || busy} onClick={ler}>{busy ? "Lendo…" : "Ler NF"}</button>
      </div>
      {file && <p className="m">Arquivo: {file.name}</p>}
      {erro && <p className="err">{erro}</p>}
    </>}
    {resumo && <div>
      <p><b>NF gravada.</b></p>
      <p className="m">
        {resumo.materiais_casados ? `${resumo.materiais_casados} item(ns) casado(s) com material cadastrado. ` : ""}
        {resumo.materiais_criados?.length ? `Criado(s) a partir da NF (revisar depois): ${resumo.materiais_criados.join(", ")}. ` : ""}
        {resumo.precos_gravados ? `${resumo.precos_gravados} preço(s) por fornecedor atualizado(s). ` : ""}
        {resumo.compras_criadas ? `${resumo.compras_criadas} compra(s) criada(s).` : ""}
      </p>
      {resumo.avisos?.map((a: string, i: number) => <p key={i} className="m">⚠ {a}</p>)}
      <button className="s" onClick={() => { setResumo(null); setFile(null); }}>Ler outra NF</button>
    </div>}
    {r && <div>
      <p>
        <span className={`tag ${r.modo === "texto" ? "g" : "y"}`}>{r.modo === "texto" ? "lido do texto do PDF (sem IA)" : "lido por IA de visão (Groq)"}</span>
        <span className="m"> · {r.arquivo.nome}</span>
      </p>
      {r.avisos.map((a, i) => <p key={i} className="m">⚠ {a}</p>)}
      <h3 style={{ marginTop: 14 }}>Fornecedor</h3>
      {r.fornecedor.supplier_id && <p className="m">Casado com o cadastro: <b>{r.fornecedor.supplier_nome}</b> — confira ou troque abaixo.</p>}
      {r.fornecedor.novo && <p className="m">Fornecedor novo — será cadastrado com estes dados ao confirmar.</p>}
      <div className="g">
        <label className="m">Nome<input value={fornNome} onChange={e => setFornNome(e.target.value)} placeholder="Nome do fornecedor" /></label>
        <label className="m">CNPJ<input value={fornCnpj} onChange={e => setFornCnpj(e.target.value)} placeholder="00.000.000/0000-00" /></label>
      </div>
      <label className="m" style={{ display: "block", marginTop: 8 }}>Fornecedor cadastrado
        <select value={fornId} onChange={e => { setFornId(e.target.value); const s = sups.find(x => x.id === e.target.value); if (s) { setFornNome(s.name); setFornCnpj(s.doc ?? ""); } }}>
          <option value="">— cadastrar novo com os dados acima —</option>
          {sups.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <h3 style={{ marginTop: 14 }}>Nota fiscal</h3>
      <div className="g">
        <label className="m">Número<input value={numero} onChange={e => setNumero(e.target.value)} placeholder="Ex.: 123456" /></label>
        <label className="m">Data de emissão<input type="date" value={dataEm} onChange={e => setDataEm(e.target.value)} /></label>
        <label className="m">Valor total (R$)<input value={total} onChange={e => setTotal(e.target.value)} inputMode="decimal" placeholder="Ex.: 1.234,56" /></label>
      </div>
      {somaItens > 0 && total && Math.abs(somaItens - Number(String(total).replace(/\./g, "").replace(",", "."))) > 1 &&
        <p className="m">Atenção: a soma dos itens ({brl2(somaItens)}) não bate com o total informado — confira os valores abaixo.</p>}
      <h3 style={{ marginTop: 14 }}>Itens ({itens.length})</h3>
      <div className="cards">
        {itens.map((x, i) => <div key={i} className="card">
          <label className="m">Material / descrição<input value={x.descricao} onChange={e => setItem(i, { descricao: e.target.value })} /></label>
          <div className="g" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
            <label className="m">Qtd<DecimalInput value={x.quantidade} onChange={v => setItem(i, { quantidade: v ?? 0 })} ariaLabel="Quantidade" /></label>
            <label className="m">Valor unit. (R$)<DecimalInput value={x.valorUnitario} onChange={v => setItem(i, { valorUnitario: v })} nullable decimais={2} ariaLabel="Valor unitário em reais" placeholder="não lido" /></label>
            <label className="m">Valor total (R$)<DecimalInput value={x.valorTotal} onChange={v => setItem(i, { valorTotal: v })} nullable decimais={2} ariaLabel="Valor total em reais" placeholder="não lido" /></label>
          </div>
          <label className="m">Material cadastrado
            <select value={x.material_id ?? ""} onChange={e => setItem(i, { material_id: e.target.value || null, material_nome: mats.find(m => m.id === e.target.value)?.name ?? null })}>
              <option value="">— criar novo material a partir da NF —</option>
              {mats.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          <span><span className={`tag ${badge(x.match)}`}>{badgeTxt(x.match)}</span> <span className="m">{x.motivo}{!x.material_id ? ` · será criado como ${x.novo_tipo}${x.novo_espessura_mm ? `, ${x.novo_espessura_mm}mm` : ""} — revise depois em Materiais.` : ""}</span></span>
        </div>)}
        {!itens.length && <p className="m">Nenhum item identificado — confira o arquivo e, se preciso, cadastre os itens à mão em Compras.</p>}
      </div>
      <h3 style={{ marginTop: 14 }}>Pagamento</h3>
      <div className="g">
        <label className="m">Forma de pagamento<select value={forma} onChange={e => setForma(e.target.value)}><option value="">—</option>{FORMAS.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
        <label className="m">Vencimento<input type="date" value={vencimento} onChange={e => setVencimento(e.target.value)} /></label>
      </div>
      <label className="m" style={{ display: "flex", flexDirection: "row", gap: 8, alignItems: "center", marginTop: 8 }}>
        <input type="checkbox" checked={pago} onChange={e => setPago(e.target.checked)} /> Já pago
      </label>
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <button disabled={busy} onClick={confirmar}>{busy ? "Gravando…" : "Confirmar e gravar"}</button>
        <button className="s" onClick={() => { setR(null); setFile(null); setErro(""); }}>Cancelar</button>
      </div>
      {erro && <p className="err">{erro}</p>}
    </div>}
  </div>;
}
