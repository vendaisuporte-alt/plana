// Lista de alertas inteligentes — usada na tela do Projetista (peças já
// importadas do projeto) e na prévia da importação (peças do arquivo).
// Não muda nada: só mostra os alertas. Erros primeiro (o motor já ordena).
"use client";
import type { Alerta } from "@/lib/alertas";

export function AlertasLista({ alertas }: { alertas: Alerta[] }) {
  if (!alertas.length) return <p className="m"><span className="tag g">✓ Sem alertas</span> Peças, medidas e custo conferidos — nenhum problema encontrado.</p>;
  const erros = alertas.filter(a => a.sev === "erro").length;
  return <div>
    <p className="m">{alertas.length} alerta{alertas.length === 1 ? "" : "s"} · {erros} erro{erros === 1 ? "" : "s"} — confira antes de cortar ou fechar o orçamento.</p>
    {alertas.map((a, i) => (
      <div key={i} style={{ borderLeft: `3px solid ${a.sev === "erro" ? "var(--bad)" : "#b7791f"}`, padding: "2px 10px", margin: "8px 0" }}>
        <div><span className={`tag ${a.sev === "erro" ? "r" : "y"}`}>{a.sev === "erro" ? "Erro" : "Aviso"}</span> <b>{a.titulo}</b></div>
        <p className="m" style={{ margin: "4px 0" }}>{a.detalhe}</p>
        <p className="m" style={{ margin: "2px 0" }}>{a.onde}</p>
      </div>
    ))}
  </div>;
}
