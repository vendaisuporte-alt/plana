"use client";
import { useEffect, useState } from "react";
import { db, bearer } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";
import { Skeleton, useToast } from "@/components/ui";
import { CONTRACT_FIELDS } from "@/lib/contract";
import { applyTheme, getThemeChoice, type ThemeChoice } from "@/lib/theme";
import { descontoValido, DESCONTO_SEM_MONTAGEM_PADRAO } from "@/lib/opcoes";
import { DecimalInput } from "@/components/ui";

// Configurações da empresa: dados que saem nas propostas e contratos, e o
// modelo de contrato enviado pela empresa. Só o dono altera (a política do
// banco só deixa o dono atualizar orgs) — os demais veem, mas não salvam.
const emptyEmp = { name: "", razao_social: "", cnpj: "", endereco: "", telefone: "", email: "", desconto_sem_montagem: DESCONTO_SEM_MONTAGEM_PADRAO };

export default function Configuracoes() {
  const toast = useToast();
  const { org, role, ready, reload } = useOrg();
  const [emp, setEmp] = useState(emptyEmp); const [loaded, setLoaded] = useState(false);
  const [tpls, setTpls] = useState<any[]>([]);
  const [tplName, setTplName] = useState(""); const [tplBody, setTplBody] = useState("");
  const [savingEmp, setSavingEmp] = useState(false); const [savingTpl, setSavingTpl] = useState(false); const [mapping, setMapping] = useState(false);
  const [tema, setTema] = useState<ThemeChoice>("sistema");
  useEffect(() => { setTema(getThemeChoice()); }, []);
  function pickTema(t: ThemeChoice) { setTema(t); applyTheme(t); }
  const isOwner = role === "dono";

  useEffect(() => { if (!org) return;
    db().from("orgs").select("*").eq("id", org).single().then(r => { if (r.data) setEmp({ name: r.data.name ?? "", razao_social: r.data.razao_social ?? "", cnpj: r.data.cnpj ?? "", endereco: r.data.endereco ?? "", telefone: r.data.telefone ?? "", email: r.data.email ?? "", desconto_sem_montagem: descontoValido(r.data.desconto_sem_montagem) }); setLoaded(true); });
    db().from("contract_templates").select("*").eq("org_id", org).order("created_at", { ascending: false }).then(r => setTpls(r.data ?? []));
  }, [org]);

  async function saveEmp() {
    if (!org || !emp.name.trim()) return;
    setSavingEmp(true);
    const base = { name: emp.name.trim(), razao_social: emp.razao_social.trim() || null, cnpj: emp.cnpj.trim() || null, endereco: emp.endereco.trim() || null, telefone: emp.telefone.trim() || null, email: emp.email.trim() || null };
    // O desconto sem montagem só existe com a migration 0015 aplicada: se
    // a coluna ainda não existe, salva sem ele e avisa, em vez de falhar.
    let r = await db().from("orgs").update({ ...base, desconto_sem_montagem: descontoValido(emp.desconto_sem_montagem) }).eq("id", org);
    if (r.error && /desconto_sem_montagem|column/i.test(r.error.message)) r = await db().from("orgs").update(base).eq("id", org);
    setSavingEmp(false);
    if (r.error) return toast(/permission|policy|not allowed|denied/i.test(r.error.message) ? "Só o dono da empresa pode alterar estes dados." : r.error.message, "err");
    reload(); toast("Dados da empresa salvos");
  }

  async function saveTpl() {
    if (!org || !tplName.trim() || !tplBody.trim()) return;
    setSavingTpl(true);
    const r = await db().from("contract_templates").insert({ org_id: org, name: tplName.trim(), body: tplBody, active: tpls.length === 0 }).select("id").single();
    setSavingTpl(false);
    if (r.error) return toast(r.error.message, "err");
    setTplName(""); setTplBody("");
    const l = await db().from("contract_templates").select("*").eq("org_id", org).order("created_at", { ascending: false });
    setTpls(l.data ?? []); toast(tpls.length === 0 ? "Modelo salvo e ativado — já vale para os próximos contratos" : "Modelo salvo");
  }
  async function useTpl(id: string) {
    await db().from("contract_templates").update({ active: false }).eq("org_id", org!);
    const r = await db().from("contract_templates").update({ active: true }).eq("id", id);
    if (r.error) return toast(r.error.message, "err");
    const l = await db().from("contract_templates").select("*").eq("org_id", org!).order("created_at", { ascending: false });
    setTpls(l.data ?? []); toast("Modelo ativado — os próximos contratos usam este modelo");
  }
  async function delTpl(id: string) {
    const r = await db().from("contract_templates").delete().eq("id", id);
    if (r.error) return toast(r.error.message, "err");
    setTpls(tpls.filter(t => t.id !== id)); toast("Modelo excluído");
  }
  async function uploadTpl(file: File) {
    const text = await file.text();
    setTplName(file.name.replace(/\.(txt|md)$/i, "")); setTplBody(text);
    // Guarda o arquivo original no bucket, para baixar depois.
    const path = `${org}/contratos/modelo-${crypto.randomUUID()}-${file.name}`;
    const r = await db().storage.from("project-files").upload(path, file);
    if (r.error) toast("Arquivo lido, mas não foi possível guardá-lo no bucket: " + r.error.message, "err");
    else toast("Modelo carregado — revise os marcadores e salve");
  }
  async function mapWithAI() {
    if (!tplBody.trim()) return;
    setMapping(true);
    try {
      const r = await fetch("/api/ai/mapear-contrato", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await bearer()}` }, body: JSON.stringify({ org_id: org, texto: tplBody }) });
      const j = await r.json().catch(() => ({}));
      if (!j.modelo) { toast(j.error ?? "A IA não conseguiu mapear o modelo.", "err"); return; }
      setTplBody(j.modelo);
      toast(`Campos detectados com IA: ${(j.campos ?? []).join(", ") || "nenhum"} — revise antes de salvar`);
    } catch (e) { toast("Falha ao chamar a IA: " + String(e), "err"); }
    finally { setMapping(false); }
  }

  if (!ready || !loaded) return <div className="w"><Skeleton lines={5} /></div>;
  return <div className="w">
    <div className="ph"><div><h1>Configurações</h1><p>Dados da empresa e modelo de contrato.</p></div></div>
    {!isOwner && <p className="m">Você não é o dono desta empresa — pode ver os dados, mas só o dono salva alterações.</p>}

    <div className="card">
      <div className="lbl">Aparência</div>
      <p className="m">Escolha como a plataforma aparece para você. “Sistema” segue o modo claro ou escuro do seu aparelho. Vale para toda a plataforma e o logo acompanha o tema.</p>
      <div className="seg" role="group" aria-label="Tema da plataforma">
        {(["claro", "escuro", "sistema"] as ThemeChoice[]).map(t =>
          <button key={t} type="button" className={tema === t ? "on" : ""} onClick={() => pickTema(t)} aria-pressed={tema === t}>
            {t === "claro" ? "Claro" : t === "escuro" ? "Escuro" : "Sistema"}
          </button>)}
      </div>
    </div>

    <div className="card">
      <div className="lbl">Dados da empresa</div>
      <div className="f">
        <label>Nome da empresa (fantasia)<input value={emp.name} onChange={e => setEmp({ ...emp, name: e.target.value })} disabled={!isOwner} /></label>
        <label>Razão social<input value={emp.razao_social} onChange={e => setEmp({ ...emp, razao_social: e.target.value })} disabled={!isOwner} /></label>
        <label>CNPJ<input value={emp.cnpj} onChange={e => setEmp({ ...emp, cnpj: e.target.value })} disabled={!isOwner} /></label>
        <label>Telefone<input value={emp.telefone} onChange={e => setEmp({ ...emp, telefone: e.target.value })} disabled={!isOwner} /></label>
        <label>E-mail<input type="email" value={emp.email} onChange={e => setEmp({ ...emp, email: e.target.value })} disabled={!isOwner} /></label>
        <label>Endereço<input value={emp.endereco} onChange={e => setEmp({ ...emp, endereco: e.target.value })} disabled={!isOwner} /></label>
        <label>Desconto sem montagem (%)<DecimalInput value={emp.desconto_sem_montagem} onChange={v => setEmp({ ...emp, desconto_sem_montagem: descontoValido(v ?? DESCONTO_SEM_MONTAGEM_PADRAO) })} ariaLabel="Desconto sem montagem em porcentagem" /></label>
      </div>
      <p className="m">O desconto sem montagem vale para as propostas com a opção sem montagem (o modelo Express, sem montagem). Padrão 20%.</p>
      <div style={{ marginTop: 12 }}><button onClick={saveEmp} disabled={!isOwner || savingEmp || !emp.name.trim()}>{savingEmp ? "Salvando…" : "Salvar dados da empresa"}</button></div>
    </div>

    <div className="card">
      <div className="lbl">Modelo de contrato</div>
      <p className="m">Envie o modelo da sua empresa (arquivo .txt ou .md) ou cole o texto. Os marcadores abaixo são substituídos pelos dados do cliente e do projeto na hora de gerar o contrato. O modelo ativo é o usado nos próximos contratos.</p>
      <div className="f">
        <label>Nome do modelo<input value={tplName} onChange={e => setTplName(e.target.value)} placeholder="Ex.: Contrato padrão 2026" /></label>
        <label>Enviar arquivo (.txt ou .md)<input type="file" accept=".txt,.md" onChange={e => { const f = e.target.files?.[0]; if (f) uploadTpl(f); e.target.value = ""; }} /></label>
      </div>
      <label style={{ display: "block", marginTop: 12 }}>Texto do modelo<textarea rows={10} value={tplBody} onChange={e => setTplBody(e.target.value)} placeholder={"CONTRATO DE FABRICAÇÃO E INSTALAÇÃO\n\nCONTRATADA: {{empresa_razao_social}} — CNPJ {{empresa_cnpj}}\nCONTRATANTE: {{cliente_nome}}, CPF/CNPJ {{cliente_doc}}, {{cliente_endereco}}\n\n1. OBJETO\nFabricação e instalação dos móveis do projeto \"{{projeto_titulo}}\":\n{{itens}}\n\n2. VALOR\nTotal de {{valor}}: entrada de {{entrada}} e saldo em parcelas de {{parcelas}}.\n\n3. PRAZO\n{{prazo_dias}} dias úteis."} /></label>
      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        <button onClick={saveTpl} disabled={savingTpl || !tplName.trim() || !tplBody.trim()}>{savingTpl ? "Salvando…" : "Salvar modelo"}</button>
        <button className="s" onClick={mapWithAI} disabled={mapping || !tplBody.trim()}>{mapping ? "Mapeando…" : "Detectar campos com IA (Groq)"}</button>
      </div>
      <p className="m" style={{ marginTop: 12 }}>Marcadores disponíveis: {CONTRACT_FIELDS.map(f => `{{${f.key}}}`).join(" · ")}</p>
      {tpls.length > 0 && <div style={{ marginTop: 12 }}>
        {tpls.map(t => <p key={t.id} style={{ margin: "8px 0" }}><b>{t.name}</b> {t.active && <span className="tag g">ativo</span>}{" "}
          {!t.active && <button className="s" onClick={() => useTpl(t.id)}>Usar este modelo</button>}{" "}
          <button className="s" onClick={() => { setTplName(t.name); setTplBody(t.body); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Editar</button>{" "}
          <button className="s" onClick={() => delTpl(t.id)}>Excluir</button></p>)}
      </div>}
    </div>
  </div>;
}
