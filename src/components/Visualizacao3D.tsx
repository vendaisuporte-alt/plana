"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { cena3D, PROFUNDIDADE_ILUSTRATIVA_MM } from "@/lib/visualizacao3d";
import { fmtM, type VisPart } from "@/lib/visualizacao";

// Modo 3D do Projetista leitor — só visualização: orbitar, girar e zoom.
// Sem editar, sem mover peças, sem criar projeto. O three.js só é
// carregado quando o usuário abre esta vista (import dinâmico em
// VisualizacaoProjeto), para não pesar as outras telas.
//
// O que o 3D mostra: cada módulo é uma caixa com a largura estimada pelas
// peças e a altura da maior peça — as duas medidas reais do arquivo. A
// profundidade é fixa e ilustrativa (0,60 m) e a cor é por família de
// acabamento (também ilustrativa): o arquivo traz o nome do material, não
// a cor nem a profundidade real. Peça sem medida não renderiza.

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

export default function Visualizacao3D({ parts, paredes }: { parts: VisPart[]; paredes: Record<string, number> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [erro, setErro] = useState("");
  const cenas = useMemo(() => cena3D(parts, paredes), [parts, paredes]);
  const totalCaixas = cenas.reduce((s, c) => s + c.caixas.length, 0);
  const semDesenho = cenas.flatMap(c => c.semDesenho);

  useEffect(() => {
    const el = ref.current;
    if (!el || !totalCaixas) return;
    let renderer: THREE.WebGLRenderer | null = null;
    let raf = 0;
    let ro: ResizeObserver | null = null;
    let controls: OrbitControls | null = null;
    const descartaveis: { dispose(): void }[] = [];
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
    let minX = Infinity, maxX = -Infinity, maxH = 0;
    for (const cena of cenas) {
      for (const cx of cena.caixas) {
        const geo = new THREE.BoxGeometry(cx.w, cx.h, cx.d);
        const mat = new THREE.MeshStandardMaterial({ color: cx.cor, roughness: 0.65, metalness: 0.05 });
        const box = new THREE.Mesh(geo, mat);
        box.position.set(cx.x, cx.y, cx.z);
        box.castShadow = true;
        box.receiveShadow = true;
        grupo.add(box);
        const arestas = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo),
          new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.45 })
        );
        arestas.position.copy(box.position);
        grupo.add(arestas);
        const rotulo = rotuloSprite(cx.nome, `${fmtM(cx.larguraMm)} × ${fmtM(cx.alturaMm)} · ${cx.pecas} ${cx.pecas === 1 ? "peça" : "peças"}`);
        rotulo.position.set(cx.x, cx.h + 0.28, cx.d / 2 + 0.02);
        grupo.add(rotulo);
        descartaveis.push(geo, mat, arestas.geometry, arestas.material, rotulo.material);
        minX = Math.min(minX, cx.x - cx.w / 2);
        maxX = Math.max(maxX, cx.x + cx.w / 2);
        maxH = Math.max(maxH, cx.h);
      }
      // Linha da parede, quando informada: o trecho da parede atrás dos módulos.
      if (cena.paredeMm != null && cena.paredeMm > 0 && cena.caixas.length) {
        const paredeM = cena.paredeMm / 1000;
        const x0 = cena.caixas[0].x - cena.caixas[0].w / 2;
        const geoParede = new THREE.BoxGeometry(paredeM, 0.03, 0.03);
        const parede = new THREE.Mesh(geoParede, new THREE.MeshStandardMaterial({ color: 0x6b7280 }));
        parede.position.set(x0 + paredeM / 2, 0.02, -PROFUNDIDADE_ILUSTRATIVA_MM / 1000 / 2 - 0.15);
        grupo.add(parede);
        descartaveis.push(geoParede, parede.material as THREE.Material);
      }
    }
    const centroX = (minX + maxX) / 2;
    const larguraTotal = Math.max(1, maxX - minX);
    const alvo = new THREE.Vector3(centroX, Math.max(0.6, maxH / 2), 0);
    const dist = Math.max(larguraTotal * 1.15, maxH * 1.6, 2.2);
    camera.position.set(centroX + dist * 0.55, maxH * 0.75 + 1.1, dist * 0.85);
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
  }, [cenas, totalCaixas]);

  if (!totalCaixas) return <p className="m">Nenhuma peça importada com medida para desenhar em 3D — confira o arquivo importado.</p>;
  if (erro) return <p className="m">{erro}</p>;
  return <div>
    <div ref={ref} style={{ width: "100%", height: 420, borderRadius: 12, overflow: "hidden", background: "#f5f5f7", touchAction: "none" }} aria-label="Visualização 3D do móvel importado" />
    <p className="m" style={{ marginTop: 8 }}>Arraste para girar · role (ou pinça) para zoom · botão direito para mover. Profundidade ilustrativa ({fmtM(PROFUNDIDADE_ILUSTRATIVA_MM)}) e cores por família de acabamento — o arquivo não informa a profundidade real nem a cor. Módulo que excede a parede fica em vermelho.</p>
    {semDesenho.length > 0 && <p className="m">Sem medida para desenhar em 3D: {semDesenho.join(", ")}.</p>}
  </div>;
}
