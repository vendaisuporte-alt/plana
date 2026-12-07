"use client";
import { useEffect, useMemo, useState } from "react";
import { db, bearer } from "@/lib/browser";
import { useToast } from "./ui";
import { DEFAULT_PARAMS } from "@/lib/pricing";
import { round2, brl2 } from "@/lib/gestao";
import { suggestMatches, normName, rotuloMaterial } from "@/lib/import/match";
import { computeCost, priceFromCost, avgPrice, type MaterialInfo } from "@/lib/import/cost";
import { conferirAlertas } from "@/lib/alertas";
import { AlertasLista } from "./Alertas";
import { filtrarListaCompras, resumoEscolha } from "@/lib/opcoes";
import { avisoSubstituicao } from "@/lib/import/substituicao";
import { chavePrevia, serializarPrevia, parsePrevia } from "@/lib/import/preview";
import { resumoPecas } from "@/lib/visualizacao";

// Etapa de importação do projeto, em 4 passos claros:
// 1. subir o arquivo → 2. ver o que o sistema entendeu → 3. conciliar os
// materiais com o cadastro → 4. confirmar e ver o resultado (peças,
// necessidade de material, custo com preços reais, plano de corte).
// O arquivo nativo (.promob/.skp) é fechado: entra só como anexo, com a
// orientação de exportar o XML (Promob) ou o CSV (OpenCutList/SketchUp).
type Prev = {
  kind: string; source: string; parts: any[]; materials: { name: string; thicknessMm?: number }[];
  warnings: string[]; sheets: number; utilization: number; oversize: string[];
  hardware?: { name: string; qty: number }[];
  /** Caminho do arquivo temporário no bucket (prévia dry) — confirmar sem reenviar o arquivo. */
  arquivoTemporario?: string | null;
  /** Aviso quando o arquivo temporário não pôde ser guardado (a confirmação vai pedir o arquivo de novo). */
  avisoTemporario?: string | null;
};

export default function ImportWizard({ org, projectId }: { org: string; projectId: string }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState("promob"); const [unit, setUnit] = useState("mm");
  const [prev, setPrev] = useState<Prev | null>(null); const [busy, setBusy] = useState(false);
  const [mats, setMats] = useState<any[]>([]); const [prices, setPrices] = useState<any[]>([]);
  const [sups, setSups] = useState<any[]>([]); const [saved, setSaved] = useState<Record<string, string>>({});
  const [map, setMap] = useState<Record<string, string>>({});
  const [novo, setNovo] = useState<Record<string, { type: string; thickness_mm: string }>>({});
  const [labor, setLabor] = useState("");
  const [result, setResult] = useState<any>(null);
  const [quoteDone, setQuoteDone] = useState(false); const [shopDone, setShopDone] = useState(false);
  // Alertas inteligentes na prévia: largura da parede por ambiente (informada
  // na tela do Projetista, em designs.data.paredes) e última proposta (teto do custo).
  const [paredes, setParedes] = useState<Record<string, number>>({});
  const [lastQuote, setLastQuote] = useState<number | null>(null);
  // Escolha do cliente na proposta aceita (opção A/B + com/sem montagem):
  // a lista de compras traz só os materiais da opção escolhida.
  const [escolha, setEscolha] = useState<any>(null);
  const [excluidos, setExcluidos] = useState<string[]>([]);
  // Importação atual do projeto: confirmar uma nova importação SUBSTITUI
  // esta (não soma) — o aviso abaixo mostra o que será trocado. Sem peças
  // importadas, não há nada a substituir e o aviso não aparece.
  const [atual, setAtual] = useState<{ tipos: number; unidades: number; arquivo: string | null; data: string | null } | null>(null);
  const [removerArmado, setRemoverArmado] = useState(false);
  // Prévia guardada na sessão: se a página recarregar ou a aba trocar, a
  // prévia volta — junto com o mapeamento e o arquivo temporário, para
  // confirmar sem reenviar o arquivo.
  const [prevRestaurada, setPrevRestaurada] = useState<string | null>(null);
  const [prevFileName, setPrevFileName] = useState<string | null>(null);

  const loadAtual = async () => {
    const pr = await db().from("parts").select("qty").eq("project_id", projectId);
    const tipos = pr.data?.length ?? 0;
    const unidades = (pr.data ?? []).reduce((s: number, r: any) => s + (Number(r.qty) || 0), 0);
    const imp = (await db().from("imports").select("filename,created_at").eq("project_id", projectId).gt("rows", 0).order("created_at", { ascending: false }).limit(1)).data?.[0] ?? null;
    setAtual(tipos > 0 || imp ? { tipos, unidades, arquivo: imp?.filename ?? null, data: imp?.created_at ?? null } : null);
  };
  useEffect(() => {
    loadAtual();
    // Restaura a prévia da sessão (se a página recarregou no meio da
    // importação) — com o mapeamento que o usuário já tinha feito, para o
    // custo voltar certo sem reenviar o arquivo.
    try {
      const guardada = parsePrevia(sessionStorage.getItem(chavePrevia(projectId)));
      if (guardada) {
        setPrev(guardada.prev as Prev); setPrevRestaurada(guardada.fileName); setPrevFileName(guardada.fileName);
        if (guardada.map) setMap(guardada.map);
      }
    } catch { /* sem storage */ }
  }, [org, projectId]);

  useEffect(() => {
    db().from("materials").select("id,name,type,unit,thickness_mm").eq("org_id", org).eq("active", true).order("name").then(r => setMats(r.data ?? []));
    db().from("material_prices").select("material_id,price,unit,suppliers(name)").eq("org_id", org).then(r => setPrices(r.data ?? []));
    db().from("suppliers").select("id,name").eq("org_id", org).order("name").then(r => setSups(r.data ?? []));
    db().from("material_mappings").select("imported_name,material_id").eq("org_id", org).then(r => setSaved(Object.fromEntries((r.data ?? []).map((x: any) => [x.imported_name, x.material_id]))));
    db().from("designs").select("data").eq("project_id", projectId).maybeSingle().then(r => setParedes(((r.data?.data as { paredes?: Record<string, number> } | null)?.paredes ?? {}) as Record<string, number>));
    db().from("quotes").select("total").eq("project_id", projectId).order("version", { ascending: false }).limit(1).then(r => setLastQuote(r.data?.[0]?.total != null ? Number(r.data[0].total) : null));
    db().from("quotes").select("data").eq("project_id", projectId).eq("status", "aprovada").order("version", { ascending: false }).limit(1).then(r => { const d = r.data?.[0]?.data; setEscolha(d?.escolha ? { ...d.escolha, opcoes: d.opcoes ?? [] } : null); });
  }, [org]);

  const infos: MaterialInfo[] = useMemo(() => mats.map((m: any) => ({
    id: m.id, name: m.name, type: m.type, unit: m.unit, thickness_mm: m.thickness_mm,
    prices: prices.filter((p: any) => p.material_id === m.id).map((p: any) => ({ price: Number(p.price), unit: p.unit, supplierName: p.suppliers?.name ?? null })),
  })), [mats, prices]);

  const suggestions = useMemo(() => prev ? suggestMatches(Array.isArray(prev.materials) ? prev.materials : [], mats, saved) : {}, [prev, mats, saved]);
  // Nova prévia: limpa o resultado e o "novo material" — o mapeamento é
  // preenchido pelo efeito abaixo, que preenche só o que falta.
  useEffect(() => {
    if (!prev) return;
    setNovo({}); setResult(null); setQuoteDone(false); setShopDone(false);
  }, [prev]);
  // Preenche o mapeamento a partir das sugestões (guardadas ou por
  // similaridade), sem apagar o que o usuário já escolheu: só preenche
  // entradas ainda indefinidas. Roda também quando os materiais
  // cadastrados chegam DEPOIS de uma prévia restaurada — antes, o efeito
  // só rodava quando a prévia mudava, e a restauração ficava com o custo
  // zerado (R$ 0) até reenviar o arquivo (teste em produção de 6 dez 2026).
  useEffect(() => {
    if (!prev) return;
    setMap(cur => {
      let mudou = false; const m = { ...cur };
      for (const im of prev.materials ?? []) {
        if (m[im.name] === undefined) { const s = suggestions[im.name]; if (s?.materialId) { m[im.name] = s.materialId; mudou = true; } }
      }
      return mudou ? m : cur;
    });
  }, [prev, suggestions]);
  // Guarda a prévia na sessão junto com o mapeamento: ao recarregar, a
  // restauração volta com os preços certos. O arquivo temporário vem
  // dentro da própria prévia (resposta da rota).
  useEffect(() => {
    if (!prev || !prevFileName) return;
    try { const raw = serializarPrevia(prevFileName, prev, map); if (raw) sessionStorage.setItem(chavePrevia(projectId), raw); } catch { /* sem storage */ }
  }, [prev, map, prevFileName, projectId]);

  const costPreview = useMemo(() => {
    if (!prev || !Array.isArray(prev.parts)) return null;
    const parts = prev.parts.map(p => ({ ...p, material_id: map[p.material ?? ""] || null }));
    const fita = infos.find(m => m.type === "fita");
    const edgePrice = fita ? avgPrice(fita.prices, "m") : null;
    return computeCost(parts as any, infos, { edgePricePerM: edgePrice });
  }, [prev, map, infos]);

  // Alertas inteligentes sobre as peças deste arquivo (ainda na prévia, antes
  // de confirmar). O ambiente vem do arquivo quando ele informa; sem ele, o
  // alerta usa o ambiente padrão e a parede é conferida quando informada na
  // tela do Projetista. O teto do custo é a última proposta do projeto.
  const alertasPrev = useMemo(() => {
    if (!prev || !Array.isArray(prev.parts)) return [];
    const parts = prev.parts.map((p: any) => ({ name: p.name, module: p.module ?? null, material: p.material ?? null, thickness_mm: p.thickness_mm ?? null, length_mm: p.length_mm, width_mm: p.width_mm, qty: p.qty, ambiente: p.ambiente ?? p.raw?.ambiente ?? undefined, raw: p.raw ?? null }));
    const preco = costPreview ? priceFromCost(costPreview.totalCost + (Number(labor) || 0), DEFAULT_PARAMS)?.price ?? null : null;
    return conferirAlertas({ parts, paredesMm: paredes, precoFinal: preco, orcamento: lastQuote, materiais: mats.map((m: any) => ({ name: m.name, thickness_mm: m.thickness_mm ?? null })) });
  }, [prev, costPreview, labor, paredes, lastQuote, mats]);

  async function callImport(dry: boolean, extra?: Record<string, string>) {
    const fd = new FormData(); if (file) fd.set("file", file); fd.set("org_id", org); fd.set("project_id", projectId);
    fd.set("source", src); fd.set("unit", unit); if (dry) fd.set("dry", "1");
    for (const [k, v] of Object.entries(extra ?? {})) fd.set(k, v);
    const r = await fetch("/api/import", { method: "POST", headers: { Authorization: `Bearer ${await bearer()}` }, body: fd });
    // A resposta tem que ser JSON: se o servidor devolver HTML (erro 500),
    // o r.json() direto estouraria a promessa sem mensagem legível.
    const text = await r.text();
    try { return JSON.parse(text); } catch { throw new Error(`O servidor não respondeu como esperado (HTTP ${r.status}). Tente novamente em instantes.`); }
  }
  async function preview() {
    if (!file) return; setBusy(true); setPrev(null); setResult(null);
    try {
      const r = await callImport(true);
      if (r.error) return toast(r.error, "err");
      if (r.anexo) { toast(r.hint ?? "Arquivo anexado ao projeto."); return; }
      // A prévia só entra na tela com o formato esperado (peças e materiais
      // como listas). Sem isso, mostra o erro em toast — nunca derruba a página.
      if (!Array.isArray(r.parts) || !Array.isArray(r.materials)) return toast("Não consegui ler a prévia deste arquivo — o formato veio incompleto. Confira se é o XML do Promob ou o CSV do OpenCutList.", "err");
      setPrev(r); setPrevRestaurada(null); setPrevFileName(file.name);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Falha ao ler o arquivo: " + String(e), "err");
    } finally { setBusy(false); }
  }
  async function confirm() {
    if (!prev) return;
    // A prévia pode ter voltado da sessão: o arquivo em si não fica no
    // navegador, mas a prévia traz o caminho do arquivo temporário no
    // bucket — confirmar usa esse caminho, sem reenviar o arquivo. Só
    // pede o arquivo de novo quando nem o temporário existe.
    if (!file && !prev.arquivoTemporario) return toast("Reenvie o arquivo para confirmar — a prévia voltou da sessão, mas o arquivo não fica guardado no navegador.", "err");
    const missing = (prev.materials ?? []).filter(m => !map[m.name]);
    if (missing.length) return toast(`Falta conciliar: ${missing.map(m => m.name).join(", ")}`, "err");
    setBusy(true);
    const newMaterials = (prev.materials ?? []).filter(m => map[m.name] === "novo").map(m => ({ name: m.name, type: novo[m.name]?.type ?? "chapa", thickness_mm: novo[m.name]?.thickness_mm ? Number(novo[m.name].thickness_mm) : m.thicknessMm ?? null }));
    try {
      const r = await callImport(false, { mappings: JSON.stringify(map), newMaterials: JSON.stringify(newMaterials), ...(!file && prev.arquivoTemporario ? { arquivoTemporario: prev.arquivoTemporario } : {}) });
      if (r.error) return toast(r.error, "err");
      setResult(r); loadAtual();
      try { sessionStorage.removeItem(chavePrevia(projectId)); } catch { /* sem storage */ }
      toast(r.substituido ? `Importação confirmada — ${r.substituido.texto}` : "Importação confirmada");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Falha ao confirmar a importação: " + String(e), "err");
    } finally { setBusy(false); }
  }
  // Desfazer a importação: remove as peças e o plano de corte atuais, sem
  // apagar o projeto. O registro e o arquivo original ficam na aba Arquivos.
  async function removerImportacao() {
    if (!removerArmado) { setRemoverArmado(true); return; }
    setRemoverArmado(false); setBusy(true);
    try {
      const r = await fetch(`/api/import?org_id=${org}&project_id=${projectId}`, { method: "DELETE", headers: { Authorization: `Bearer ${await bearer()}` } });
      const j = await r.json();
      if (!r.ok) return toast(j.error ?? "Falha ao remover a importação.", "err");
      setPrev(null); setResult(null); setAtual(null);
      try { sessionStorage.removeItem(chavePrevia(projectId)); } catch { /* sem storage */ }
      toast(j.removido ? j.removido.texto : "Nenhuma importação para remover.");
    } catch (e) {
      toast("Falha ao remover a importação: " + String(e), "err");
    } finally { setBusy(false); }
  }
  async function suggestWithAI() {
    if (!prev) return; setBusy(true);
    try {
      const r = await fetch("/api/ai/mapear-materiais", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await bearer()}` }, body: JSON.stringify({ nomes: prev.materials.map(m => m.name), materiais: mats.map((m: any) => ({ id: m.id, name: m.name, type: m.type, thickness_mm: m.thickness_mm })) }) });
      const j = await r.json(); setBusy(false);
      if (j.error) return toast(j.error, "err");
      const m = { ...map }; let n = 0;
      for (const s of j.sugestoes ?? []) if (s.material_id && !m[s.nome]) { m[s.nome] = s.material_id; n++; }
      setMap(m); toast(n ? `${n} sugestão(ões) da IA aplicadas` : "A IA não encontrou correspondentes");
    } catch (e) { setBusy(false); toast("Falha ao chamar a IA: " + String(e), "err"); }
  }
  async function generateQuote() {
    if (!result?.cost) return;
    const pr = DEFAULT_PARAMS;
    const cost = result.cost.totalCost + (Number(labor) || 0);
    const q = priceFromCost(cost, pr);
    if (!q) return toast("Os percentuais somam mais de 95%.", "err");
    const v = (await db().from("quotes").select("version").eq("project_id", projectId).order("version", { ascending: false }).limit(1)).data?.[0]?.version ?? 0;
    const r = await db().from("quotes").insert({ org_id: org, project_id: projectId, version: v + 1, status: "enviada", total: round2(q.price), margin_pct: pr.mg, data: { import_id: result.import_id, rooms: [], params: pr, rows: [], cost: result.cost, labor: Number(labor) || 0 } }).select("share_token").single();
    if (r.error) return toast(r.error.message, "err");
    await db().from("projects").update({ value: round2(q.price) }).eq("id", projectId);
    setQuoteDone(true); toast(`Proposta v${v + 1} gerada: ${brl2(q.price)}`);
  }
  async function generateShopping() {
    if (!result?.cost) return;
    // A escolha do cliente alimenta a lista de compras: quando a proposta
    // aceita tem uma opção escolhida, as chapas de outra família de
    // acabamento ficam fora da lista (e a tela diz quais ficaram fora).
    // Sem escolha registrada, a lista é a de antes, sem filtro. A regra
    // vive em filtrarListaCompras (src/lib/opcoes.ts) e é testada como
    // função pura — aqui só se aplica.
    const { dentro, fora } = filtrarListaCompras(result.cost.groups, escolha);
    const foraNomes = fora.map(f => `${f.item.materialName} (${f.motivo})`);
    const rows = dentro.filter((g: any) => g.materialId && g.cost > 0).map((g: any) => ({
      org_id: org, project_id: projectId, import_id: result.import_id, item: g.materialName,
      supplier_id: sups.find(s => s.name === g.supplierName)?.id ?? null,
      qtd: g.type === "chapa" ? g.sheets : g.qty, unidade: g.type === "chapa" ? "chapa" : "un",
      custo: g.cost, status: "a_comprar",
    }));
    if (!rows.length) return toast("Nada para comprar: nenhum material com preço.", "err");
    const r = await db().from("purchase_orders").insert(rows);
    if (r.error) return toast(r.error.message, "err");
    setExcluidos(foraNomes); setShopDone(true);
    toast(`${rows.length} item(ns) criados na lista de compras${foraNomes.length ? ` · ${foraNomes.length} fora da opção escolhida` : ""}`);
  }

  return <div>
    {/* Passo 1 — subir o arquivo */}
    <h3>1 · Suba o arquivo do projeto</h3>
    <p className="m">XML do orçamento do Promob (Orçamento → Enviar Para → Arquivo XML) ou CSV da lista de peças do SketchUp (OpenCutList → Export). O arquivo .promob ou .skp é fechado — entra só como anexo, e a tela orienta como exportar o arquivo legível.</p>
    <div className="g"><input type="file" accept=".xml,.csv,.txt,.promob,.skp,.skb" onChange={e => { setFile(e.target.files?.[0] ?? null); setPrev(null); setResult(null); setPrevRestaurada(null); setPrevFileName(null); try { sessionStorage.removeItem(chavePrevia(projectId)); } catch { /* sem storage */ } }} />
      <select value={src} onChange={e => setSrc(e.target.value)}>{["promob", "mobuss", "sketchup", "generic"].map(s => <option key={s}>{s}</option>)}</select>
      <select value={unit} onChange={e => setUnit(e.target.value)}>{["mm", "cm", "m", "in"].map(s => <option key={s}>{s}</option>)}</select>
      <button disabled={!file || busy} onClick={preview}>{busy ? "Lendo…" : "Ler arquivo"}</button></div>
    {atual && <div style={{ marginTop: 12, border: "1px solid var(--warn, #d97706)", borderRadius: 8, padding: "10px 12px" }}>
      <p className="m" style={{ margin: 0 }}>⚠ {avisoSubstituicao([{ filename: atual.arquivo, pecas: atual.tipos, unidades: atual.unidades }])}{atual.data ? ` (importada em ${new Date(atual.data).toLocaleDateString("pt-BR")})` : ""}</p>
      <p style={{ margin: "8px 0 0" }}><button className="s" disabled={busy} onClick={removerImportacao}>{removerArmado ? "Clique de novo para confirmar a remoção" : "Remover importação atual"}</button> <span className="m">Remove só as peças e o plano de corte importados — o projeto, o arquivo original e o resto não mudam.</span></p>
    </div>}

    {/* Passo 2 — prévia do que foi entendido */}
    {prev && <div>
      <h3 style={{ marginTop: 16 }}>2 · O que o sistema entendeu</h3>
      {prevRestaurada && <p className="m">Prévia restaurada de “{prevRestaurada}” — o mapeamento e os preços foram preservados. {prev.arquivoTemporario ? "Você pode confirmar sem reenviar o arquivo." : "O arquivo não fica guardado no navegador: reenvie o mesmo arquivo para confirmar."}</p>}
      {prev.avisoTemporario && <p className="m">⚠ {prev.avisoTemporario}</p>}
      <p><b>{resumoPecas(prev.parts).texto}</b> · {prev.sheets} chapas · aproveitamento {(prev.utilization * 100).toFixed(0)}%
        {(prev.oversize ?? []).length ? <span className="m"> · {(prev.oversize ?? []).length} peça(s) maior(es) que a chapa</span> : null}</p>
      {(prev.hardware ?? []).length > 0 && <p className="m">Ferragens do arquivo: {(prev.hardware ?? []).map(h => `${h.qty}× ${h.name}`).join(", ")} — os puxadores aparecem no 3D e o resto fica na legenda.</p>}
      {(prev.warnings ?? []).map((w, i) => <p key={i} className="m">⚠ {w}</p>)}
      <div style={{ marginTop: 12 }}>
        <div className="lbl">Alertas inteligentes</div>
        <p className="m">Conferência das peças deste arquivo — o alerta diz quanto falta. A largura da parede é informada na tela do Projetista (Custos do projeto).</p>
        <AlertasLista alertas={alertasPrev} />
      </div>
      <div className="sc"><table className="pecas-previa"><tbody>
        <tr><th>Peça</th><th>Material</th><th>Medidas</th></tr>
        {prev.parts.slice(0, 12).map((p: any, i: number) => <tr key={i}><td>{p.name}{p.qty > 1 ? ` ×${p.qty}` : ""}</td><td>{p.material ?? "—"}</td><td>{p.length_mm} × {p.width_mm}{p.thickness_mm ? ` × ${p.thickness_mm}` : ""} mm</td></tr>)}
        {prev.parts.length > 12 && <tr><td colSpan={3} className="m">…e mais {prev.parts.length - 12} tipos de peça</td></tr>}
      </tbody></table></div>

      {/* Passo 3 — conciliação */}
      <h3 style={{ marginTop: 16 }}>3 · Concilie os materiais com o cadastro</h3>
      <p className="m">Cada material do arquivo precisa casar com um material cadastrado (é dele que vem o preço real). Sugestão automática já vem preenchida; corrija onde estiver errado. O mapeamento fica guardado para as próximas importações.</p>
      <p><button className="s" disabled={busy} onClick={suggestWithAI}>Sugerir com IA (Groq)</button></p>
      {/* Passo 3 — conciliação: UM CARTÃO POR MATERIAL, empilhado, com o
        nome completo e o mapeamento guardado legíveis. Antes era uma
        tabela de 3 colunas que em 886 px espremia o select para
        "MDF BP BRA…" e quebrava o mapeamento no meio das palavras
        ("mapeame / nto"). O mesmo vale para qualquer outra tabela da
        prévia: a de peças continua em tabela porque suas colunas são
        curtas (nome, material, medidas) e cabem. */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {(prev.materials ?? []).map(m => {
          const s = suggestions[m.name];
          return <div key={m.name} className="card-conciliacao">
            <div><b>{m.name}</b>{m.thicknessMm ? <span className="m"> · {m.thicknessMm}mm</span> : null}</div>
            <label className="m">Material do cadastro
              <select value={map[m.name] ?? ""} onChange={e => setMap({ ...map, [m.name]: e.target.value })} style={{ width: "100%" }}>
                <option value="">Escolher…</option>
                {mats.map((x: any) => <option key={x.id} value={x.id}>{rotuloMaterial(x)}</option>)}
                <option value="novo">+ Criar material novo</option>
              </select>
            </label>
            {/* O select corta nomes longos em janela estreita (o sufixo
              "· 15mm" ficava escondido atrás da seta) — o nome completo
              do material escolhido aparece por extenso aqui embaixo,
              com quebra de linha, para nada se perder. */}
            {(() => { const escolhido = mats.find((x: any) => x.id === map[m.name]); return escolhido ? <div className="m" style={{ overflowWrap: "anywhere" }}>Selecionado: <b>{rotuloMaterial(escolhido)}</b></div> : null; })()}
            {map[m.name] === "novo" && <label className="m">Tipo do material novo
              <select value={novo[m.name]?.type ?? "chapa"} onChange={e => setNovo({ ...novo, [m.name]: { type: e.target.value, thickness_mm: novo[m.name]?.thickness_mm ?? String(m.thicknessMm ?? "") } })}>
                {["chapa", "ferragem", "fita", "outros"].map(t => <option key={t}>{t}</option>)}
              </select>
            </label>}
            <div className="m">{s ? (s.auto ? `✓ ${s.reason}` : `~ ${s.reason}`) : "Sem mapeamento guardado — escolha o material do cadastro."}</div>
          </div>;
        })}
      </div>
      {costPreview && <p><b>Custo estimado: {brl2(costPreview.totalCost)}</b> <span className="m">(material {brl2(costPreview.materialCost)}{costPreview.edgeCost ? ` + fita ${brl2(costPreview.edgeCost)}` : ""}{costPreview.unpriced.length ? ` · sem preço: ${costPreview.unpriced.join(", ")}` : ""})</span></p>}
      {/* Rótulo e valor empilhados: o rótulo "Mão de obra do projeto (R$)"
        quebrava em 3 linhas ao lado do botão em janela estreita. */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
        <label className="m" style={{ maxWidth: 260 }}>Mão de obra do projeto (R$)<input value={labor} onChange={e => setLabor(e.target.value)} placeholder="0" /></label>
        <div><button disabled={busy} onClick={confirm}>{busy ? "Confirmando…" : "4 · Confirmar importação"}</button></div>
      </div>
    </div>}

    {/* Passo 4 — resultado */}
    {result && result.cost && <div>
      <h3 style={{ marginTop: 16 }}>Resultado da importação</h3>
      {result.substituido && <p className="m">✓ {result.substituido.texto}</p>}
      <div className="sc"><table><tbody>
        <tr><th>Material</th><th>Chapas</th><th>Área</th><th>Preço médio</th><th>Custo</th></tr>
        {result.cost.groups.map((g: any, i: number) => <tr key={i}>
          <td><b>{g.materialName}</b>{g.missingPrice ? <span className="m"> · sem preço</span> : null}{g.supplierName ? <span className="m"> · {g.supplierName}</span> : null}</td>
          <td>{g.sheets || "—"}</td><td>{g.areaM2} m²</td>
          <td>{g.unitPrice !== null ? `${brl2(g.unitPrice)}/${g.unit}` : "—"}</td>
          <td>{g.missingPrice ? "—" : brl2(g.cost)}</td></tr>)}
      </tbody></table></div>
      <p><b>Custo direto: {brl2(result.cost.totalCost)}</b> <span className="m">(material {brl2(result.cost.materialCost)}{result.cost.edgeCost ? ` + fita ${brl2(result.cost.edgeCost)} (estimada, ${result.cost.edgeM} m)` : ""}{result.cost.hardwareCost ? ` + ferragens ${brl2(result.cost.hardwareCost)}` : ""} · {result.cost.sheets} chapas, aproveitamento {(result.cost.utilization * 100).toFixed(0)}%)</span></p>
      {result.cost.unpriced.length ? <p className="m">⚠ Sem preço cadastrado: {result.cost.unpriced.join(", ")} — cadastre o preço em Gestão → Materiais e o custo passa a contar.</p> : null}
      <p>
        <button disabled={quoteDone} onClick={generateQuote}>{quoteDone ? "Proposta gerada ✓" : "Gerar proposta a partir da importação"}</button>{" "}
        <button className="s" disabled={shopDone} onClick={generateShopping}>{shopDone ? "Lista de compras criada ✓" : "Criar lista de compras"}</button>
      </p>
      {escolha && <p className="m">Proposta aceita: <b>{resumoEscolha(escolha, escolha.opcoes)}</b> — a lista de compras traz só os materiais dessa opção.</p>}
      {excluidos.length > 0 && <p className="m">Fora da lista (outra opção): {excluidos.join(", ")}.</p>}
    </div>}
  </div>;
}
