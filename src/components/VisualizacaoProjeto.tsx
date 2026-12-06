"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { agruparVisualizacao, layoutElevacao, layoutBlocos, viewBoxSvg, escalaParaContainer, fmtM, resumoPecas, type VisPart } from "@/lib/visualizacao";
import type { FerragemArquivo } from "@/lib/montagem3d";

// Visualização do projeto importado (Projetista leitor): desenho
// esquemático a partir das peças que vieram do arquivo exportado —
// elevação 2D por ambiente, vista em blocos 3D e modo 3D (orbitar/zoom),
// que MONTA o móvel: carcaça, portas com puxadores, prateleiras, caixas
// de gaveta, dobradiças e corrediças, com as medidas reais do arquivo e
// texturas a partir do nome do material. O aéreo fica suspenso acima do
// balcão na elevação e no 3D (a altura de instalação é estimada — o
// arquivo não informa). O arquivo não traz o modelo 3D nem a cor exata —
// o 3D é uma montagem fiel a partir dos dados do arquivo, e a tela diz
// isso. A largura do módulo é estimada pela moda das peças (a mesma
// regra dos alertas), a altura é a maior peça do módulo e a profundidade
// vem da lateral do arquivo (sem lateral, é ilustrativa).
//
// Tela estreita: os SVGs usam viewBox e ocupam 100% da largura do
// cartão (limitados à largura natural), então o desenho inteiro sempre
// cabe na tela e escala junto — antes, a largura fixa de 760 px dentro
// de um contêiner com rolagem fazia só um pedaço aparecer em janela
// estreita (um retângulo sólido, sem divisões ou rótulos).

const Visualizacao3D = dynamic(() => import("./Visualizacao3D"), {
  ssr: false,
  loading: () => <p className="m">Carregando o 3D…</p>,
});

export default function VisualizacaoProjeto({ parts, paredes, hardware }: { parts: VisPart[]; paredes: Record<string, number>; hardware?: FerragemArquivo[] }) {
  const [vista, setVista] = useState<"elevacao" | "blocos" | "3d">("elevacao");
  const ambientes = useMemo(() => agruparVisualizacao(parts), [parts]);
  // Largura do cartão, para avisar quando o desenho está reduzido.
  const caixaRef = useRef<HTMLDivElement>(null);
  const [larguraCaixa, setLarguraCaixa] = useState(0);
  useEffect(() => {
    const el = caixaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLarguraCaixa(el.clientWidth));
    ro.observe(el);
    setLarguraCaixa(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  if (!ambientes.length) return <p className="m">Nenhuma peça importada ainda — a visualização aparece quando o projeto chega do Promob, SketchUp ou outra ferramenta (aba Importar projeto).</p>;
  const semDesenho = ambientes.every(a => a.modulos.every(m => !(m.larguraMm > 0 && m.alturaMm > 0)));
  const escala = escalaParaContainer(larguraCaixa, 760);
  const resumo = resumoPecas(parts);
  return <div ref={caixaRef}>
    <p className="m">O 3D monta o móvel a partir das peças do arquivo — carcaça, portas com puxadores, prateleiras, caixas de gaveta, dobradiças e corrediças — com as medidas reais. O aéreo fica suspenso acima do balcão (a altura de instalação, 1,45 m, é uma estimativa: o arquivo não informa a altura). As cores e texturas são aproximações do nome do material: o arquivo traz lista de peças, não o modelo 3D nem a cor exata. A largura do módulo é a mesma em todas as vistas e nos alertas (regra única: peças horizontais + espessura das laterais); a profundidade vem da lateral do arquivo (sem lateral, é ilustrativa).</p>
    <p className="m">{resumo.texto} no arquivo.</p>
    <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
      <button className={vista === "elevacao" ? "btn" : "btn s"} onClick={() => setVista("elevacao")} aria-pressed={vista === "elevacao"}>Elevação 2D</button>
      <button className={vista === "blocos" ? "btn" : "btn s"} onClick={() => setVista("blocos")} aria-pressed={vista === "blocos"}>Blocos 3D</button>
      <button className={vista === "3d" ? "btn" : "btn s"} onClick={() => setVista("3d")} aria-pressed={vista === "3d"}>3D</button>
    </div>
    {vista === "3d" ? (
      <Visualizacao3D parts={parts} paredes={paredes} hardware={hardware} />
    ) : (<>
    {escala < 0.7 && <p className="m">Desenho reduzido para caber na tela — as medidas de cada módulo estão no resumo abaixo.</p>}
    {semDesenho && <p className="m">As peças importadas não têm medida suficiente para desenhar — confira o arquivo importado.</p>}
    {ambientes.map(amb => {
      const parede = paredes[amb.ambiente] ?? null;
      const elev = layoutElevacao(amb, parede);
      const blocos = layoutBlocos(amb);
      const semMedida = amb.modulos.filter(m => m.semMedida);
      const alturaElev = elev.height + (elev.paredePx ? 26 : 0);
      return <div key={amb.ambiente} style={{ marginBottom: 18 }}>
        <div className="lbl">{amb.ambiente} · {amb.modulos.length} {amb.modulos.length === 1 ? "módulo" : "módulos"} · {fmtM(amb.totalMm)} no total{parede ? ` · parede ${fmtM(parede)}` : ""}</div>
        {parede && amb.totalMm > parede && <p className="m" style={{ color: "var(--bad)" }}>Os módulos somam {fmtM(amb.totalMm)} e a parede tem {fmtM(parede)} — faltam {fmtM(amb.totalMm - parede)}.</p>}
        {semMedida.length > 0 && <p className="m">Sem medida para desenhar: {semMedida.map(m => m.nome).join(", ")}.</p>}
        {vista === "elevacao" ? (
          <div className="sc"><svg viewBox={viewBoxSvg(elev.width, alturaElev)} width="100%" style={{ maxWidth: elev.width, height: "auto", display: "block" }} role="img" aria-label={`Elevação dos módulos da ${amb.ambiente}`}>
            {elev.modulos.map(m => (
              <g key={m.nome}>
                <rect x={m.x} y={m.y} width={m.w} height={m.h} fill={m.excedeParede ? "var(--bad)" : "var(--acc)"} fillOpacity={0.18} stroke={m.excedeParede ? "var(--bad)" : "var(--acc)"} strokeWidth={1.5} />
                <text x={m.x + m.w / 2} y={m.y + 17} textAnchor="middle" fontSize={12} fill="var(--fg)">{m.nome}</text>
                <text x={m.x + m.w / 2} y={m.y + 32} textAnchor="middle" fontSize={11} fill="var(--mut)">{fmtM(m.larguraMm)} × {fmtM(m.alturaMm)}</text>
                <text x={m.x + m.w / 2} y={m.y + 47} textAnchor="middle" fontSize={11} fill="var(--mut)">{m.tipos} tipos · {m.pecas} peças</text>
              </g>
            ))}
            {elev.paredePx != null && <g>
              <line x1={0} y1={elev.height + 8} x2={elev.paredePx} y2={elev.height + 8} stroke="var(--mut)" strokeWidth={2} />
              <text x={Math.min(elev.paredePx, elev.width - 4)} y={elev.height + 22} textAnchor="end" fontSize={11} fill="var(--mut)">parede {fmtM(elev.paredeMm ?? 0)}</text>
            </g>}
          </svg></div>
        ) : (
          <div className="sc"><svg viewBox={viewBoxSvg(blocos.width, blocos.height)} width="100%" style={{ maxWidth: blocos.width, height: "auto", display: "block" }} role="img" aria-label={`Vista em blocos dos módulos da ${amb.ambiente}`}>
            {blocos.caixas.map(c => (
              <g key={c.nome}>
                <polygon points={c.topo.map(p => p.join(",")).join(" ")} fill="var(--acc)" fillOpacity={0.35} stroke="var(--acc)" strokeWidth={1} />
                <polygon points={c.lado.map(p => p.join(",")).join(" ")} fill="var(--acc)" fillOpacity={0.12} stroke="var(--acc)" strokeWidth={1} />
                <polygon points={c.frente.map(p => p.join(",")).join(" ")} fill="var(--acc)" fillOpacity={0.18} stroke="var(--acc)" strokeWidth={1.5} />
                <text x={(c.frente[0][0] + c.frente[1][0]) / 2} y={c.frente[0][1] + 17} textAnchor="middle" fontSize={12} fill="var(--fg)">{c.nome}</text>
                <text x={(c.frente[0][0] + c.frente[1][0]) / 2} y={c.frente[0][1] + 32} textAnchor="middle" fontSize={11} fill="var(--mut)">{fmtM(c.larguraMm)} × {fmtM(c.alturaMm)}</text>
              </g>
            ))}
          </svg>
            <p className="m">Profundidade ilustrativa — o arquivo não informa a profundidade real do móvel.</p>
          </div>
        )}
        <p className="m">{amb.modulos.map(m => `${m.nome}: ${fmtM(m.larguraMm)} × ${fmtM(m.alturaMm)} · ${m.tipos} tipos · ${m.pecas} peças${m.materiais.length ? ` · ${m.materiais.join(", ")}` : ""}`).join(" | ")}</p>
      </div>;
    })}
    </>)}
  </div>;
}
