"use client";
import { useMemo, useState } from "react";
import { agruparVisualizacao, layoutElevacao, layoutBlocos, fmtM, type VisPart } from "@/lib/visualizacao";

// Visualização do projeto importado (Projetista leitor): desenho
// esquemático a partir das peças que vieram do arquivo exportado —
// elevação 2D por ambiente e vista em blocos 3D. Não é projeto executivo
// e não inventa medida: a largura do módulo é estimada pela moda das
// peças (a mesma regra dos alertas), a altura é a maior peça do módulo e
// a profundidade do 3D é só visual, porque o arquivo não informa a
// profundidade real do móvel.

export default function VisualizacaoProjeto({ parts, paredes }: { parts: VisPart[]; paredes: Record<string, number> }) {
  const [vista, setVista] = useState<"elevacao" | "blocos">("elevacao");
  const ambientes = useMemo(() => agruparVisualizacao(parts), [parts]);
  if (!ambientes.length) return <p className="m">Nenhuma peça importada ainda — a visualização aparece quando o projeto chega do Promob, SketchUp ou outra ferramenta (aba Importar projeto).</p>;
  const semDesenho = ambientes.every(a => a.modulos.every(m => !(m.larguraMm > 0 && m.alturaMm > 0)));
  return <div>
    <p className="m">Desenho esquemático a partir das medidas do arquivo importado — não é projeto executivo. A largura do módulo é estimada pelas peças (a mesma regra dos alertas) e a profundidade do 3D é ilustrativa: o arquivo não informa a profundidade real.</p>
    <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
      <button className={vista === "elevacao" ? "btn" : "btn s"} onClick={() => setVista("elevacao")} aria-pressed={vista === "elevacao"}>Elevação 2D</button>
      <button className={vista === "blocos" ? "btn" : "btn s"} onClick={() => setVista("blocos")} aria-pressed={vista === "blocos"}>Blocos 3D</button>
    </div>
    {semDesenho && <p className="m">As peças importadas não têm medida suficiente para desenhar — confira o arquivo importado.</p>}
    {ambientes.map(amb => {
      const parede = paredes[amb.ambiente] ?? null;
      const elev = layoutElevacao(amb, parede);
      const blocos = layoutBlocos(amb);
      const semMedida = amb.modulos.filter(m => m.semMedida);
      return <div key={amb.ambiente} style={{ marginBottom: 18 }}>
        <div className="lbl">{amb.ambiente} · {amb.modulos.length} {amb.modulos.length === 1 ? "módulo" : "módulos"} · {fmtM(amb.totalMm)} no total{parede ? ` · parede ${fmtM(parede)}` : ""}</div>
        {parede && amb.totalMm > parede && <p className="m" style={{ color: "var(--bad)" }}>Os módulos somam {fmtM(amb.totalMm)} e a parede tem {fmtM(parede)} — faltam {fmtM(amb.totalMm - parede)}.</p>}
        {semMedida.length > 0 && <p className="m">Sem medida para desenhar: {semMedida.map(m => m.nome).join(", ")}.</p>}
        {vista === "elevacao" ? (
          <div className="sc"><svg width={elev.width} height={elev.height + (elev.paredePx ? 26 : 0)} role="img" aria-label={`Elevação dos módulos da ${amb.ambiente}`}>
            {elev.modulos.map(m => (
              <g key={m.nome}>
                <rect x={m.x} y={m.y} width={m.w} height={m.h} fill={m.excedeParede ? "var(--bad)" : "var(--acc)"} fillOpacity={0.18} stroke={m.excedeParede ? "var(--bad)" : "var(--acc)"} strokeWidth={1.5} />
                <text x={m.x + m.w / 2} y={m.y + 16} textAnchor="middle" fontSize={11} fill="var(--fg)">{m.nome}</text>
                <text x={m.x + m.w / 2} y={m.y + 30} textAnchor="middle" fontSize={10} fill="var(--mut)">{fmtM(m.larguraMm)} × {fmtM(m.alturaMm)}</text>
                <text x={m.x + m.w / 2} y={m.y + 44} textAnchor="middle" fontSize={10} fill="var(--mut)">{m.pecas} {m.pecas === 1 ? "peça" : "peças"}</text>
              </g>
            ))}
            {elev.paredePx != null && <g>
              <line x1={0} y1={elev.height + 8} x2={elev.paredePx} y2={elev.height + 8} stroke="var(--mut)" strokeWidth={2} />
              <text x={Math.min(elev.paredePx, elev.width - 4)} y={elev.height + 22} textAnchor="end" fontSize={10} fill="var(--mut)">parede {fmtM(elev.paredeMm ?? 0)}</text>
            </g>}
          </svg></div>
        ) : (
          <div className="sc"><svg width={blocos.width} height={blocos.height} role="img" aria-label={`Vista em blocos dos módulos da ${amb.ambiente}`}>
            {blocos.caixas.map(c => (
              <g key={c.nome}>
                <polygon points={c.topo.map(p => p.join(",")).join(" ")} fill="var(--acc)" fillOpacity={0.35} stroke="var(--acc)" strokeWidth={1} />
                <polygon points={c.lado.map(p => p.join(",")).join(" ")} fill="var(--acc)" fillOpacity={0.12} stroke="var(--acc)" strokeWidth={1} />
                <polygon points={c.frente.map(p => p.join(",")).join(" ")} fill="var(--acc)" fillOpacity={0.18} stroke="var(--acc)" strokeWidth={1.5} />
                <text x={(c.frente[0][0] + c.frente[1][0]) / 2} y={c.frente[0][1] + 16} textAnchor="middle" fontSize={11} fill="var(--fg)">{c.nome}</text>
                <text x={(c.frente[0][0] + c.frente[1][0]) / 2} y={c.frente[0][1] + 30} textAnchor="middle" fontSize={10} fill="var(--mut)">{fmtM(c.larguraMm)} × {fmtM(c.alturaMm)}</text>
              </g>
            ))}
          </svg>
            <p className="m">Profundidade ilustrativa — o arquivo não informa a profundidade real do móvel.</p>
          </div>
        )}
        <p className="m">{amb.modulos.map(m => `${m.nome}: ${fmtM(m.larguraMm)} × ${fmtM(m.alturaMm)} · ${m.pecas} peças${m.materiais.length ? ` · ${m.materiais.join(", ")}` : ""}`).join(" | ")}</p>
      </div>;
    })}
  </div>;
}
