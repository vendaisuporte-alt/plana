"use client";
import { useEffect, useState } from "react";
import { db } from "@/lib/browser";
import { useToast } from "./ui";
import { montarEntradas, type EntradaArquivo } from "@/lib/arquivos";

// Aba Arquivos do projeto: tudo o que pertence ao projeto, num só lugar —
// arquivo importado (XML/CSV), anexo nativo (.promob/.skp), foto do
// ambiente, fotos da visita, foto da NF, render/simulação e contrato
// gerado — com nome, data, tipo e ação de abrir. Também dá para enviar
// um arquivo ao projeto (contrato assinado, foto, outro documento): ele
// fica guardado no bucket e registrado como arquivo do projeto.
//
// Importações confirmadas antes desta mudança não guardaram o arquivo
// enviado: elas aparecem como registro, com a explicação de que o
// original não foi guardado — nada é inventado.

type Props = { org: string; projectId: string; onIrParaTab: (tab: string) => void };

export default function ArquivosProjeto({ org, projectId, onIrParaTab }: Props) {
  const toast = useToast();
  const [entradas, setEntradas] = useState<EntradaArquivo[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);

  async function load() {
    const [imps, dg, ms, pos, ajs, cts] = await Promise.all([
      db().from("imports").select("id,source,filename,kind,rows,created_at,data").eq("project_id", projectId).order("created_at", { ascending: false }),
      db().from("designs").select("data").eq("project_id", projectId).maybeSingle(),
      db().from("measurements").select("photos").eq("project_id", projectId).maybeSingle(),
      db().from("purchase_orders").select("id,nf,item,nf_foto,created_at").eq("project_id", projectId).not("nf_foto", "is", null).order("created_at", { ascending: false }),
      db().from("ai_jobs").select("id,kind,output_path,created_at").eq("project_id", projectId).not("output_path", "is", null).order("created_at", { ascending: false }),
      db().from("contracts").select("id,created_at").eq("project_id", projectId).order("created_at", { ascending: false }),
    ]);
    const designData = (dg.data?.data ?? {}) as { ambiente?: { photo: string; ambiente: string } };
    const lista = montarEntradas({
      imports: (imps.data ?? []) as any[],
      fotoAmbiente: designData.ambiente ?? null,
      fotosVisita: ((ms.data?.photos ?? []) as string[]),
      fotosNf: (pos.data ?? []) as any[],
      renders: (ajs.data ?? []) as any[],
      contratos: (cts.data ?? []) as any[],
    });
    setEntradas(lista);
    const paths = lista.filter(e => e.path).map(e => e.path as string);
    if (paths.length) {
      const signed = (await db().storage.from("project-files").createSignedUrls(paths, 3600)).data ?? [];
      const map: Record<string, string> = {};
      for (const s of signed) if (s.signedUrl && s.path) map[s.path] = s.signedUrl;
      setUrls(map);
    }
    setCarregando(false);
  }
  useEffect(() => { load(); }, [projectId]);

  async function upload(f: File) {
    if (enviando) return;
    if (f.size > 25 * 1024 * 1024) { toast("O arquivo precisa ter menos de 25 MB.", "err"); return; }
    setEnviando(true);
    const path = `${org}/${projectId}/arquivos/${Date.now()}-${f.name.replace(/[^\w.]/g, "_")}`;
    const up = await db().storage.from("project-files").upload(path, f);
    if (up.error) { setEnviando(false); toast(up.error.message, "err"); return; }
    const r = await db().from("imports").insert({ org_id: org, project_id: projectId, source: "upload", filename: f.name, kind: "arquivo", rows: 0, warnings: [], data: { path, size: f.size, mime: f.type || null } }).select("id").single();
    setEnviando(false);
    if (r.error) { toast(`Arquivo enviado ao bucket, mas não foi registrado na lista: ${r.error.message}`, "err"); return; }
    await db().from("timeline_events").insert({ org_id: org, project_id: projectId, kind: "arquivo", title: `Arquivo enviado: ${f.name}` });
    toast("Arquivo enviado e guardado no projeto.");
    load();
  }

  if (carregando) return <p className="m">Carregando arquivos…</p>;
  return <div>
    <p className="m">Tudo o que pertence a este projeto: arquivo importado, anexos, fotos, NF e contrato. O arquivo original da importação só aparece para abrir quando ele foi guardado — importações antigas mostram só o registro.</p>
    <label className="btn s" style={{ cursor: "pointer" }}>{enviando ? "Enviando…" : "Enviar arquivo ao projeto"}<input type="file" style={{ display: "none" }} disabled={enviando} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>
    {entradas.length === 0 ? (
      <p className="m" style={{ marginTop: 12 }}>Nenhum arquivo neste projeto ainda. Importe o projeto (aba Importar projeto) ou envie um arquivo acima — contrato, foto, NF.</p>
    ) : (
      <div className="sc" style={{ marginTop: 12 }}><table>
        <thead><tr><th>Arquivo</th><th>Tipo</th><th>Data</th><th></th></tr></thead>
        <tbody>{entradas.map(e => <tr key={e.id}>
          <td><b>{e.titulo}</b>{e.detalhe && <div className="m" style={{ margin: "2px 0 0" }}>{e.detalhe}</div>}</td>
          <td>{e.tipo}</td>
          <td>{e.data ? new Date(e.data).toLocaleDateString("pt-BR") : "—"}</td>
          <td>{e.path && urls[e.path] ? <a className="lnk" href={urls[e.path]} target="_blank" rel="noreferrer">Abrir</a>
            : e.id.startsWith("contrato-") ? <button className="s" onClick={() => onIrParaTab("contrato")}>Abrir no Contrato</button>
            : <span className="m">sem arquivo</span>}</td>
        </tr>)}</tbody>
      </table></div>
    )}
  </div>;
}
