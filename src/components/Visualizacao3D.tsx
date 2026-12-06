"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  montarMoveis, enquadrarCamera, paletaDeMaterial,
  type FerragemArquivo, type Painel3D,
} from "@/lib/montagem3d";
import { criarTexturaMadeira, seedDoNome } from "@/lib/texturas";
import { fmtM, resumoPecas, type VisPart } from "@/lib/visualizacao";

// Modo 3D do Projetista leitor — só visualização: orbitar, girar e zoom.
// Sem editar, sem mover peças, sem criar projeto. O three.js só é
// carregado quando o usuário abre esta vista (import dinâmico em
// VisualizacaoProjeto), para não pesar as outras telas.
//
// O que o 3D mostra agora: o móvel MONTADO a partir das peças do arquivo
// — carcaça (laterais, tampo, base, fundo), portas e frentes de gaveta
// com puxadores, prateleiras — com as medidas reais do arquivo. As cores
// e texturas são aproximações do nome do material (o arquivo traz o nome,
// não a cor exata) e a fita de borda é um tom mais escuro da mesma cor,
// nas faces estreitas do painel. A profundidade vem da lateral do
// arquivo; sem lateral, é ilustrativa (0,60 m) e a tela diz isso.
// A câmera enquadra o móvel inteiro ao abrir (antes começava perto demais
// e o módulo ficava cortado). Módulo que excede a parede fica em vermelho.

function rotuloSprite(texto: string, sub: string): THREE.Sprite {
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d")!;
  const fs1 = 44, fs2 = 34;
  ctx.font = `600 ${fs1}px Inter, system-ui, sans-serif`;
  const w1 = ctx.measureText(texto).width;
  ctx.font = `${fs2}px Inter, system-ui, sans-serif`;
  const w2 = ctx.measureText(sub).width;
  cv.width = Math.ceil(Math.max(w1, w2)) + 48;
  cv.height = fs1 + fs2 + 44;
  const c = cv.getContext("2d")!;
  c.fillStyle = "rgba(255,255,255,0.92)";
  const r = 18;
  c.beginPath();
  c.roundRect(0, 0, cv.width, cv.height, r);
  c.fill();
  c.fillStyle = "#0f172a";
  c.font = `600 ${fs1}px Inter, system-ui, sans-serif`;
  c.textBaseline = "top";
  c.fillText(texto, 24, 14);
  c.fillStyle = "#6b7280";
  c.font = `${fs2}px Inter, system-ui, sans-serif`;
  c.fillText(sub, 24, 14 + fs1 + 8);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  const escala = 0.0022;
  sp.scale.set(cv.width * escala, cv.height * escala, 1);
  return sp;
}

// Materiais de um painel: textura de madeira nas faces grandes (eixo
// fino) e cor sólida da fita de borda nas faces estreitas.
function materiaisPainel(
  painel: Painel3D, excedeParede: boolean,
  texturas: Map<string, THREE.CanvasTexture>, descartaveis: { dispose(): void }[],
): THREE.Material[] {
  if (excedeParede) {
    const mat = new THREE.MeshStandardMaterial({ color: "#b3392b", roughness: 0.65, metalness: 0.05 });
    descartaveis.push(mat);
    return [mat, mat, mat, mat, mat, mat];
  }
  const paleta = paletaDeMaterial(painel.material);
  const chave = painel.material ?? "";
  let tex = texturas.get(chave);
  if (!tex) {
    tex = criarTexturaMadeira(paleta, seedDoNome(chave || painel.nome));
    texturas.set(chave, tex);
    descartaveis.push(tex);
  }
  // A textura se repete conforme o tamanho do painel, para o veio não
  // esticar num painel grande nem sumir num pequeno.
  const rep = tex.clone();
  rep.repeat.set(Math.min(4, Math.max(1, Math.round(Math.max(painel.w, painel.h)))), Math.min(4, Math.max(1, Math.round(Math.max(painel.w, painel.h)))));
  rep.needsUpdate = true;
  const madeira = new THREE.MeshStandardMaterial({ map: rep, roughness: paleta.rugosidade, metalness: 0.02 });
  const fita = new THREE.MeshStandardMaterial({ color: paleta.fita, roughness: 0.7, metalness: 0.02 });
  descartaveis.push(madeira, fita, rep);
  // Ordem do BoxGeometry: [+x, -x, +y, -y, +z, -z].
  const grande = madeira, borda = fita;
  if (painel.eixoFino === "x") return [grande, grande, borda, borda, borda, borda];
  if (painel.eixoFino === "y") return [borda, borda, grande, grande, borda, borda];
  return [borda, borda, borda, borda, grande, grande];
}

export default function Visualizacao3D({ parts, paredes, hardware }: { parts: VisPart[]; paredes: Record<string, number>; hardware?: FerragemArquivo[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [erro, setErro] = useState("");
  const montagem = useMemo(() => montarMoveis(parts, paredes, hardware), [parts, paredes, hardware]);
  const totalModulos = montagem.reduce((s, c) => s + c.modulos.length, 0);
  const semDesenho = montagem.flatMap(c => c.semDesenho);
  const totalPecas = useMemo(() => resumoPecas(parts), [parts]);
  // Ferragens do arquivo que não são puxador (dobradiças, corrediças…):
  // não viram geometria, mas a legenda mostra.
  const outrasFerragens = (hardware ?? []).filter(h => !/puxador/i.test(h.name));

  useEffect(() => {
    const el = ref.current;
    if (!el || !totalModulos) return;
    let renderer: THREE.WebGLRenderer | null = null;
    let raf = 0;
    let ro: ResizeObserver | null = null;
    let controls: OrbitControls | null = null;
    const descartaveis: { dispose(): void }[] = [];
    const texturas = new Map<string, THREE.CanvasTexture>();
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setErro("O 3D não abriu neste navegador — use a elevação 2D ou os blocos.");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    descartaveis.push(renderer);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf5f5f7);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const sol = new THREE.DirectionalLight(0xffffff, 1.6);
    sol.position.set(4, 7, 5);
    sol.castShadow = true;
    sol.shadow.mapSize.set(2048, 2048);
    scene.add(sol);

    // Chão + grade de referência (1 m por quadrado maior).
    const chao = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.ShadowMaterial({ opacity: 0.18 })
    );
    chao.rotation.x = -Math.PI / 2;
    chao.receiveShadow = true;
    scene.add(chao);
    const grade = new THREE.GridHelper(20, 20, 0xd4d4d8, 0xe4e4e7);
    grade.position.y = 0.001;
    scene.add(grade);

    const grupo = new THREE.Group();
    scene.add(grupo);
    // Material do puxador (metal): um só para todos.
    const metal = new THREE.MeshStandardMaterial({ color: 0xc8c9cc, roughness: 0.35, metalness: 0.85 });
    descartaveis.push(metal);
    let minX = Infinity, maxX = -Infinity, maxH = 0, maxD = 0.6;
    for (const cena of montagem) {
      for (const mod of cena.modulos) {
        for (const pn of mod.paineis) {
          const geo = new THREE.BoxGeometry(pn.w, pn.h, pn.d);
          const box = new THREE.Mesh(geo, materiaisPainel(pn, mod.excedeParede, texturas, descartaveis));
          box.position.set(pn.x, pn.y, pn.z);
          box.castShadow = true;
          box.receiveShadow = true;
          grupo.add(box);
          const arestas = new THREE.LineSegments(
            new THREE.EdgesGeometry(geo),
            new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.25 })
          );
          arestas.position.copy(box.position);
          grupo.add(arestas);
          descartaveis.push(geo, arestas.geometry, arestas.material);
          minX = Math.min(minX, pn.x - pn.w / 2);
          maxX = Math.max(maxX, pn.x + pn.w / 2);
          maxH = Math.max(maxH, pn.y + pn.h / 2);
          maxD = Math.max(maxD, pn.d);
        }
        // Puxadores: barra + dois pés até a frente do painel.
        for (const px of mod.puxadores) {
          const comp = px.comprimentoMm / 1000;
          const barra = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, comp, 12), metal);
          if (px.orientacao === "horizontal") barra.rotation.z = Math.PI / 2;
          barra.position.set(px.x, px.y, px.z);
          barra.castShadow = true;
          grupo.add(barra);
          descartaveis.push(barra.geometry);
          for (const s of [-1, 1]) {
            const pe = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.022, 8), metal);
            pe.rotation.x = Math.PI / 2;
            const ao = px.orientacao === "horizontal" ? { x: px.x + s * (comp / 2 - 0.01), y: px.y } : { x: px.x, y: px.y + s * (comp / 2 - 0.01) };
            pe.position.set(ao.x, ao.y, px.z - 0.011);
            grupo.add(pe);
            descartaveis.push(pe.geometry);
          }
        }
        const rotulo = rotuloSprite(mod.nome, `${fmtM(mod.larguraExternaMm)} × ${fmtM(mod.alturaMm)} · ${mod.tipos} tipos · ${mod.pecas} peças`);
        const xCentro = mod.paineis.length ? mod.paineis.reduce((s, p) => s + p.x, 0) / mod.paineis.length : 0;
        rotulo.position.set(xCentro, mod.alturaMm / 1000 + 0.28, mod.profundidadeMm / 1000 / 2 + 0.02);
        grupo.add(rotulo);
        descartaveis.push(rotulo.material);
      }
      // Linha da parede, quando informada: o trecho da parede atrás dos módulos.
      if (cena.paredeMm != null && cena.paredeMm > 0 && cena.modulos.length) {
        const paredeM = cena.paredeMm / 1000;
        const x0 = Math.min(...cena.modulos.flatMap(m => m.paineis.map(p => p.x - p.w / 2)));
        const geoParede = new THREE.BoxGeometry(paredeM, 0.03, 0.03);
        const parede = new THREE.Mesh(geoParede, new THREE.MeshStandardMaterial({ color: 0x6b7280 }));
        parede.position.set(x0 + paredeM / 2, 0.02, -maxD / 2 - 0.15);
        grupo.add(parede);
        descartaveis.push(geoParede, parede.material as THREE.Material);
      }
    }
    // Enquadramento: a câmera começa com o móvel INTEIRO na tela (antes
    // começava perto demais e o módulo ficava cortado nas bordas).
    const larguraTotal = Math.max(1, maxX - minX);
    const centroX = (minX + maxX) / 2;
    const aspecto = Math.max(0.5, (el.clientWidth || 800) / (el.clientHeight || 420));
    const { distancia, alvoY } = enquadrarCamera(larguraTotal, maxH, maxD, 45, aspecto);
    const alvo = new THREE.Vector3(centroX, alvoY, 0);
    const dir = new THREE.Vector3(0.55, 0.42, 0.8).normalize();
    camera.position.copy(alvo).addScaledVector(dir, distancia);
    camera.lookAt(alvo);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(alvo);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.8;
    controls.maxDistance = 30;
    controls.maxPolarAngle = Math.PI * 0.55;
    controls.update();

    const redimensionar = () => {
      if (!el || !renderer) return;
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    redimensionar();
    ro = new ResizeObserver(redimensionar);
    ro.observe(el);
    const animar = () => {
      raf = requestAnimationFrame(animar);
      controls?.update();
      renderer?.render(scene, camera);
    };
    animar();

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      controls?.dispose();
      descartaveis.forEach(d => { try { d.dispose(); } catch { /* já descartado */ } });
      if (renderer) {
        renderer.forceContextLoss();
        renderer.domElement.remove();
      }
    };
  }, [montagem, totalModulos]);

  if (!totalModulos) return <p className="m">Nenhuma peça importada com medida para desenhar em 3D — confira o arquivo importado.</p>;
  if (erro) return <p className="m">{erro}</p>;
  return <div>
    <div ref={ref} style={{ width: "100%", height: 420, borderRadius: 12, overflow: "hidden", background: "#f5f5f7", touchAction: "none" }} aria-label="Visualização 3D do móvel importado" />
    <p className="m" style={{ marginTop: 8 }}>Arraste para girar · role (ou pinça) para zoom · botão direito para mover. O 3D monta o móvel a partir das peças do arquivo — carcaça, portas com puxadores, prateleiras e fundo. As cores e texturas são aproximações do nome do material: o arquivo traz o nome, não a cor exata. Módulo que excede a parede fica em vermelho.</p>
    <p className="m">{totalPecas.texto} no arquivo · {totalModulos} {totalModulos === 1 ? "módulo" : "módulos"} desenhados.</p>
    {outrasFerragens.length > 0 && <p className="m">Ferragens do arquivo: {outrasFerragens.map(f => `${f.qty}× ${f.name}`).join(", ")}.</p>}
    {montagem.map(cena => cena.modulos.map(mod => (
      <div key={`${cena.ambiente}-${mod.nome}`} style={{ marginTop: 10 }}>
        <div className="lbl">{mod.nome} · {cena.ambiente}</div>
        {mod.notas.map((n, i) => <p key={i} className="m" style={{ margin: "2px 0" }}>· {n}</p>)}
        {mod.semPosicao.length > 0 && <p className="m" style={{ margin: "2px 0" }}>Sem posição no desenho: {mod.semPosicao.map(s => `${s.nome} (${s.motivo})`).join("; ")}.</p>}
      </div>
    )))}
    {semDesenho.length > 0 && <p className="m">Sem medida para desenhar em 3D: {semDesenho.join(", ")}.</p>}
  </div>;
}
