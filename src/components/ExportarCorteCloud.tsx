"use client";
import { useState } from "react";
import Link from "next/link";
import { db } from "@/lib/browser";
import { useToast } from "./ui";
import {
  prepararExportacaoCorteCloud, gerarArquivoCorteCloud, contarFitas,
  VEIOS, LADOS_FITA, NOME_ARQUIVO_CORTECLOUD,
  type ItemPreviaCorteCloud, type VeioCorteCloud, type LadoFita,
} from "@/lib/cortecloud";

// Ponte CorteCloud v1: Projeto → "Exportar para CorteCloud" → prévia →
// gera projeto-cortecloud.json para importar no serviço no CorteCloud.
// A prévia é a confirmação humana do que o arquivo original não diz:
// veio (padrão sem_veio) e quais lados têm fita (a Plana sabe quantos,
// não quais). Peça sem mapeamento (material sem "ID no CorteCloud"
// cadastrado) bloqueia a geração e aparece destacada — nada de gerar
// arquivo que a importação vai rejeitar.
export default function ExportarCorteCloud({ org, projectId }: { org: string; projectId: string }) {
  const toast = useToast();
  const [aberto, setAberto] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [itens, setItens] = useState<ItemPreviaCorteCloud[] | null>(null);
  const [semColuna, setSemColuna] = useState(false);

  async function abrir() {
    setAberto(true); setCarregando(true);
    const [pr, mt] = await Promise.all([
      db().from("parts").select("id,name,module,material,material_id,length_mm,width_mm,qty,edges,cortecloud_fitas,cortecloud_veio")
        .eq("project_id", projectId).order("module").order("name"),
      db().from("materials").select("id,name,cortecloud_id").eq("org_id", org).eq("active", true),
    ]);
    setCarregando(false);
    let pecas = pr.data ?? [];
    if (pr.error) {
      // Sem a migration 0023 as colunas de confirmação não existem:
      // abre sem persistência em vez de quebrar a prévia.
      const r = await db().from("parts").select("id,name,module,material,material_id,length_mm,width_mm,qty,edges")
        .eq("project_id", projectId).order("module").order("name");
      if (r.error) { toast(r.error.message, "err"); setItens([]); return; }
      pecas = r.data ?? [];
    }
    // Sem a migration 0021 a coluna cortecloud_id não existe: a prévia
    // ainda abre (tudo como sem mapeamento) e avisa o que falta aplicar.
    let materiais = mt.data ?? [];
    if (mt.error) {
      setSemColuna(true);
      const r = await db().from("materials").select("id,name").eq("org_id", org).eq("active", true);
      materiais = (r.data ?? []).map((m: any) => ({ ...m, cortecloud_id: null }));
    } else setSemColuna(false);
    setItens(prepararExportacaoCorteCloud(pecas, materiais));
  }

  const upd = (chave: string, patch: Partial<ItemPreviaCorteCloud>) =>
    setItens(xs => (xs ?? []).map(x => (x.chave === chave ? { ...x, ...patch } : x)));
  // Persiste a confirmação na peça (migration 0023) para reabrir a
  // prévia como o usuário deixou. Falha silenciosa sem a migration.
  const salvar = (it: ItemPreviaCorteCloud, patch: Partial<ItemPreviaCorteCloud>) => {
    const novo = { ...it, ...patch };
    upd(it.chave, patch);
    db().from("parts").update({ cortecloud_fitas: novo.fitas, cortecloud_veio: novo.veio })
      .eq("id", it.chave).then(() => { }, () => { });
  };
  const updFita = (it: ItemPreviaCorteCloud, lado: LadoFita, valor: boolean) =>
    salvar(it, { fitas: { ...it.fitas, [lado]: valor } });

  const pendentes = (itens ?? []).filter(x => x.pendencia);
  const totalPecas = (itens ?? []).reduce((s, x) => s + x.quantidade, 0);

  function gerar() {
    const r = gerarArquivoCorteCloud(itens ?? []);
    if (!r.arquivo) {
      toast(r.pendentes.length
        ? `${r.pendentes.length} ${r.pendentes.length === 1 ? "peça pendente" : "peças pendentes"} — resolva as pendências destacadas antes de gerar.`
        : "Não há peças para exportar.", "err");
      return;
    }
    const blob = new Blob([JSON.stringify(r.arquivo, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = NOME_ARQUIVO_CORTECLOUD; a.click();
    URL.revokeObjectURL(url);
    toast(`Arquivo ${NOME_ARQUIVO_CORTECLOUD} gerado — importe no serviço no CorteCloud e confira o relatório por peça.`);
  }

  if (!aberto) {
    return <div className="card">
      <b>Exportar para CorteCloud</b>
      <p className="m" style={{ margin: "4px 0 10px" }}>Gera o JSON de importação do CorteCloud com as peças deste projeto. Você confere veio e fitas na prévia antes de gerar.</p>
      <button onClick={abrir}>Exportar para CorteCloud</button>
    </div>;
  }

  return <div className="card">
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
      <div>
        <b>Exportar para CorteCloud — prévia</b>
        <p className="m" style={{ margin: "4px 0 0" }}>
          Confira o veio e os lados com fita de cada peça. O Plan.ia sabe quantos lados têm fita, não quais — por isso os 4 lados ficam para você confirmar.
        </p>
      </div>
      <button className="s" onClick={() => setAberto(false)}>Fechar</button>
    </div>

    {carregando || itens === null ? <p className="m">Carregando peças…</p>
      : !itens.length ? <p className="m">Este projeto ainda não tem peças. Importe o projeto (aba Importar projeto) para o Plan.ia ler as peças antes de exportar.</p>
      : <>
        {semColuna && <p className="err">O cadastro de ID no CorteCloud ainda não está ativo — aplique a migration supabase/0021_cortecloud.sql no Supabase.</p>}
        {pendentes.length > 0 && <p className="err">
          {pendentes.length} de {itens.length} {itens.length === 1 ? "tipo de peça" : "tipos de peça"} com pendência — o arquivo só é gerado sem pendências.
          Material sem ID se resolve em <Link href="/app/gestao/materiais">Materiais</Link>, no campo “ID no CorteCloud” de cada material.
        </p>}
        <p className="m">{itens.length} {itens.length === 1 ? "tipo de peça" : "tipos de peça"} · {totalPecas} peças no total · medidas em mm</p>
        <div className="cards">
          {itens.map(it => {
            const marcadas = contarFitas(it.fitas);
            const diverge = it.ladosFitaArquivo !== null && marcadas !== it.ladosFitaArquivo;
            return <div key={it.chave} className="card" style={it.pendencia ? { borderLeft: "3px solid var(--bad)" } : undefined}>
              <b>{it.descricao}{it.quantidade > 1 ? ` ×${it.quantidade}` : ""}</b>
              <span className="m">{it.comprimento} × {it.largura} mm · {it.materialNome}{it.mapeado ? ` · ID no CorteCloud: ${it.materialCorteCloudId}` : ""}</span>
              {it.pendencia && <span><span className="tag r">{it.pendencia}</span></span>}
              <div className="g" style={{ marginTop: 6 }}>
                <label className="m">Veio
                  <select value={it.veio} onChange={e => salvar(it, { veio: e.target.value as VeioCorteCloud })}>
                    {VEIOS.map(v => <option key={v.valor} value={v.valor}>{v.rotulo}</option>)}
                  </select>
                </label>
                <span className="m">Fita de borda
                  <span style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 6 }}>
                    {LADOS_FITA.map(lado => <label key={lado} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                      <input type="checkbox" checked={it.fitas[lado]} onChange={e => updFita(it, lado, e.target.checked)} />
                      {lado.toUpperCase()}
                    </label>)}
                  </span>
                </span>
              </div>
              <span className="m">
                {it.ladosFitaArquivo === null
                  ? "O arquivo original não diz quantos lados têm fita — marque os lados certos."
                  : diverge
                    ? `Atenção: o arquivo diz ${it.ladosFitaArquivo} ${it.ladosFitaArquivo === 1 ? "lado" : "lados"} com fita e você marcou ${marcadas}.`
                    : `Arquivo: ${it.ladosFitaArquivo} ${it.ladosFitaArquivo === 1 ? "lado" : "lados"} com fita.`}
              </span>
            </div>;
          })}
        </div>
        <p style={{ marginTop: 14 }}>
          <button onClick={gerar} disabled={pendentes.length > 0}>Gerar {NOME_ARQUIVO_CORTECLOUD}</button>
          {pendentes.length > 0 && <span className="m"> Resolva as pendências acima para gerar.</span>}
        </p>
        <p className="m">Depois de gerar, importe o arquivo no serviço no CorteCloud e confira o relatório por peça. Furos e usinagens não vão nesta versão.</p>
      </>}
  </div>;
}
