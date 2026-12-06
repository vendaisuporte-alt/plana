"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  montarMoveis, enquadrarCamera, paletaDeMaterial, posicionarRotulos,
  faixaParede3D, ROTULO_DEPTH_TEST, ROTULO_RENDER_ORDER,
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
// com puxadores, prateleiras, caixas de gaveta, dobradiças e corrediças —
// com as medidas reais do arquivo. As cores e texturas são aproximações
// do nome do material (o arquivo traz o nome, não a cor exata) e a fita
// de borda é um tom mais escuro da mesma cor, nas faces estreitas do
// painel. A profundidade vem da lateral do arquivo; sem lateral, é
// ilustrativa (0,60 m) e a tela diz isso. O aéreo fica suspenso acima do
// balcão (a altura de instalação é estimada — o arquivo não informa).
//
// Enquadramento (teste em produção de 6 dez 2026): o canvas exibia o
// dobro do tamanho do contêiner — o `renderer.setSize` era chamado sem
// atualizar o estilo, então o canvas aparecia no tamanho do backing
// store (largura × pixelRatio), cortado pelo `overflow: hidden` — e o
// móvel ficava cortado na borda inferior. Agora o tamanho do canvas
// acompanha o contêiner (o contêiner tem altura responsiva) e a câmera
// enquadra a ESFERA que envolve o móvel inteiro, em qualquer largura de
// tela. Botões "Ver inteiro" e de zoom, e o modo "Interior" (portas
// transparentes, frentes de gaveta escondidas) para ver prateleiras,
// caixas de gaveta, dobradiças e corrediças. Módulo que excede a parede
// fica em vermelho.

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
  // Etiqueta sempre visível: depthTest desligado e renderOrder alto —
  // a etiqueta é anotação e não pode ser ocultada por um módulo mais
  // alto que passe na frente dela (a Torre escondia o "m" final da
  // etiqueta do Gaveteiro no teste de 6 dez 2026). Ver
  // ROTULO_DEPTH_TEST / ROTULO_RENDER_ORDER em src/lib/montagem3d.ts.
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: ROTULO_DEPTH_TEST });
  const sp = new THREE.Sprite(mat);
  sp.renderOrder = ROTULO_RENDER_ORDER;
  const escala = 0.0022;
  sp.scale.set(cv.width * escala, cv.height * escala, 1);
  return sp;
}

// Materiais de um painel: textura de madeira nas faces grandes (eixo
// fino) e cor sólida da fita de borda nas faces estreitas.
function materiaisPainel(
  painel: Painel3D, excedeParede: boolean, interior: boolean,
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
  // Modo Interior: as PORTAS ficam quase transparentes, para ver
  // prateleiras, caixas, dobradiças e corrediças. As FRENTES DE GAVETA
  // somem por completo: a frente translúcida sobre a caixa de gaveta
  // do mesmo carvalho parecia opaca no teste de 6 dez 2026, e a caixa
  // não podia ser confirmada visualmente. (Só o contorno da frente
  // permanece, desenhado em desenharPainel.)
  if (interior && painel.papel === "frente_gaveta") {
    const invisivel = new THREE.MeshStandardMaterial({ visible: false });
    descartaveis.push(invisivel);
    return [invisivel, invisivel, invisivel, invisivel, invisivel, invisivel];
  }
  if (interior && painel.papel === "porta") {
    const vidro = new THREE.MeshStandardMaterial({ map: rep, roughness: paleta.rugosidade, metalness: 0.02, transparent: true, opacity: 0.1, depthWrite: false });
    descartaveis.push(vidro);
    return [vidro, vidro, vidro, vidro, vidro, vidro];
  }
  // Ordem do BoxGeometry: [+x, -x, +y, -y, +z, -z].
  const grande = madeira, borda = fita;
  if (painel.eixoFino === "x") return [grande, grande, borda, borda, borda, borda];
  if (painel.eixoFino === "y") return [borda, borda, grande, grande, borda, borda];
  return [borda, borda, borda, borda, grande, grande];
}

export default function Visualizacao3D({ parts, paredes, hardware }: { parts: VisPart[]; paredes: Record<string, number>; hardware?: FerragemArquivo[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [erro, setErro] = useState("");
  const [interior, setInterior] = useState(false);
  const acoesRef = useRef<{ centralizar: () => void; zoom: (f: number) => void } | null>(null);
  const montagem = useMemo(() => montarMoveis(parts, paredes, hardware), [parts, paredes, hardware]);
  const totalModulos = montagem.reduce((s, c) => s + c.modulos.length, 0);
  const semDesenho = montagem.flatMap(c => c.semDesenho);
  const totalPecas = useMemo(() => resumoPecas(parts), [parts]);
  // Ferragens do arquivo que não são puxador (dobradiças, corrediças…):
  // as que viram geometria estão em mod.ferragens; o resto vai para a
  // legenda (ex.: minifix, parafuso).
  const outrasFerragens = (hardware ?? []).filter(h => !/puxador/i.test(h.name) && !/dobradic/i.test(h.name) && !/corredic/i.test(h.name));

  useEffect(() => {
    const el = ref.current;
    if (!el || !totalModulos) return;
    let renderer: THREE.WebGLRenderer | null = null;
    let raf = 0;
    let ro: ResizeObserver | null = null;
    let controls: OrbitControls | null = null;
    let interagiu = false;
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
    // Puxador escuro e grosso: a barra clara e fina (6 mm, cinza claro)
    // sumia a ~4 m de distância (1,6 px na tela) — o print do teste
    // mostrava só as placas, sem puxador visível. Preto fosco, 10 mm de
    // raio, contrasta com a madeira clara e com o carvalho.
    const metalPuxador = new THREE.MeshStandardMaterial({ color: 0x2e3236, roughness: 0.4, metalness: 0.7 });
    descartaveis.push(metalPuxador);
    // Dobradiças e corrediças: aço claro, para contrastar com a madeira.
    const metalFerragem = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.85 });
    descartaveis.push(metalFerragem);
    // Plano escuro atrás das frentes: o vão de 2 mm entre porta e gaveta
    // não se via a olho nu — atrás dele aparecia a madeira clara. O plano
    // escuro (1 mm atrás da face traseira das frentes) faz o vão ler como
    // uma linha escura, separando porta, gaveta e lateral.
    const sombraVao = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9, metalness: 0 });
    descartaveis.push(sombraVao);
    let minX = Infinity, maxX = -Infinity, maxH = 0, maxD = 0.6;
    for (const cena of montagem) {
      // Etiquetas da cena: primeiro são criadas todas, depois
      // posicionarRotulos empilha as que se cruzariam em x — antes, a
      // etiqueta do Aéreo era coberta pela da Torre e a do Balcão pela
      // do Gaveteiro, com o texto cortado.
      const rotulosPendentes: { rotulo: THREE.Sprite; x: number; topoY: number; larguraM: number; alturaM: number; z: number }[] = [];
      for (const mod of cena.modulos) {
        const desenharPainel = (pn: Painel3D) => {
          const geo = new THREE.BoxGeometry(pn.w, pn.h, pn.d);
          const box = new THREE.Mesh(geo, materiaisPainel(pn, mod.excedeParede, interior, texturas, descartaveis));
          box.position.set(pn.x, pn.y, pn.z);
          box.castShadow = true;
          box.receiveShadow = true;
          grupo.add(box);
          // Frentes (porta/gaveta) com contorno mais forte: a borda fina
          // (0,25) não separava a porta da lateral na tela.
          const ehFrente = pn.papel === "porta" || pn.papel === "frente_gaveta";
          // Prateleira no modo Interior: contorno bem mais forte. A
          // prateleira é uma caixa retangular (ver teste em
          // test-ajustes-finais.ts) — o "trapézio branco" do teste de
          // 6 dez 2026 é a face superior fina da prateleira vista em
          // perspectiva através da porta translúcida, não um defeito de
          // geometria. Com o contorno forte, o retângulo se lê mesmo
          // através da porta.
          const opacidadeAresta = interior && pn.papel === "prateleira" ? 0.9 : ehFrente ? 0.55 : 0.25;
          const arestas = new THREE.LineSegments(
            new THREE.EdgesGeometry(geo),
            new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: opacidadeAresta })
          );
          arestas.position.copy(box.position);
          grupo.add(arestas);
          descartaveis.push(geo, arestas.geometry, arestas.material);
          minX = Math.min(minX, pn.x - pn.w / 2);
          maxX = Math.max(maxX, pn.x + pn.w / 2);
          maxH = Math.max(maxH, pn.y + pn.h / 2);
          maxD = Math.max(maxD, pn.d);
        };
        for (const pn of mod.paineis) desenharPainel(pn);
        for (const pn of mod.caixasGaveta) desenharPainel(pn);
        // Plano escuro atrás das frentes (só no modo fechado: no modo
        // Interior ele taparia a vista de dentro).
        if (!interior) {
          const frentes = mod.paineis.filter(p => p.papel === "porta" || p.papel === "frente_gaveta");
          if (frentes.length) {
            const x0 = Math.min(...frentes.map(p => p.x - p.w / 2));
            const x1 = Math.max(...frentes.map(p => p.x + p.w / 2));
            const y0 = Math.min(...frentes.map(p => p.y - p.h / 2));
            const y1 = Math.max(...frentes.map(p => p.y + p.h / 2));
            const zFrente = mod.profundidadeMm / 1000 / 2;
            const plano = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.001), sombraVao);
            plano.position.set((x0 + x1) / 2, (y0 + y1) / 2, zFrente + 0.0005);
            grupo.add(plano);
            descartaveis.push(plano.geometry);
          }
        }
        // Puxadores: barra + dois pés até a frente do painel.
        for (const px of mod.puxadores) {
          const comp = px.comprimentoMm / 1000;
          const barra = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, comp, 12), metalPuxador);
          if (px.orientacao === "horizontal") barra.rotation.z = Math.PI / 2;
          barra.position.set(px.x, px.y, px.z);
          barra.castShadow = true;
          grupo.add(barra);
          descartaveis.push(barra.geometry);
          for (const s of [-1, 1]) {
            const pe = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.022, 8), metalPuxador);
            pe.rotation.x = Math.PI / 2;
            const ao = px.orientacao === "horizontal" ? { x: px.x + s * (comp / 2 - 0.01), y: px.y } : { x: px.x, y: px.y + s * (comp / 2 - 0.01) };
            pe.position.set(ao.x, ao.y, px.z - 0.011);
            grupo.add(pe);
            descartaveis.push(pe.geometry);
          }
        }
        // Dobradiças e corrediças do arquivo, como caixas de metal.
        for (const fg of mod.ferragens) {
          const geo = new THREE.BoxGeometry(fg.w, fg.h, fg.d);
          const box = new THREE.Mesh(geo, metalFerragem);
          box.position.set(fg.x, fg.y, fg.z);
          box.castShadow = true;
          grupo.add(box);
          descartaveis.push(geo);
        }
        // Etiqueta curta (só as medidas — o nº de tipos e peças já está
        // nas notas abaixo do 3D): o subtítulo longo ("0,90 m × 0,70 m
        // · 7 tipos · 7 peças" ≈ 1 m) fazia as etiquetas se sobreporem.
        // O tamanho real do sprite (escala medida) é o que alimenta o
        // posicionamento, sem sobreposição.
        const rotulo = rotuloSprite(mod.nome, `${fmtM(mod.larguraExternaMm)} × ${fmtM(mod.alturaMm)}`);
        const xCentro = mod.paineis.length ? mod.paineis.reduce((s, p) => s + p.x, 0) / mod.paineis.length : 0;
        rotulosPendentes.push({ rotulo, x: xCentro, topoY: (mod.yBaseMm + mod.alturaMm) / 1000, larguraM: rotulo.scale.x, alturaM: rotulo.scale.y, z: mod.profundidadeMm / 1000 / 2 + 0.02 });
        descartaveis.push(rotulo.material);
      }
      const ysRotulo = posicionarRotulos(rotulosPendentes.map(r => ({ x: r.x, topoY: r.topoY, larguraM: r.larguraM, alturaM: r.alturaM })));
      rotulosPendentes.forEach((r, i) => {
        r.rotulo.position.set(r.x, ysRotulo[i] + r.alturaM / 2, r.z);
        grupo.add(r.rotulo);
      });
      // Linha da parede, quando informada: uma FAIXA PLANA sobre o piso
      // (4 mm de altura), atrás dos módulos, CONTIDA no vão ocupado
      // pelos módulos (faixaParede3D) — antes ela tinha sempre a largura
      // da parede a partir do primeiro módulo e os centímetros que
      // sobravam apareciam como uma barrinha escura saindo da lateral
      // da Torre, perto do chão (teste de 6 dez 2026).
      const xsFaixa = cena.modulos.flatMap(m => m.paineis.map(p => p.x - p.w / 2));
      const xeFaixa = cena.modulos.flatMap(m => m.paineis.map(p => p.x + p.w / 2));
      const faixa = faixaParede3D(cena.paredeMm, Math.min(...xsFaixa), Math.max(...xeFaixa));
      if (faixa) {
        const geoParede = new THREE.BoxGeometry(faixa.larguraM, 0.004, 0.06);
        const parede = new THREE.Mesh(geoParede, new THREE.MeshStandardMaterial({ color: 0x6b7280 }));
        parede.position.set(faixa.xCentroM, 0.002, -maxD / 2 - 0.15);
        grupo.add(parede);
        descartaveis.push(geoParede, parede.material as THREE.Material);
      }
    }
    // Enquadramento: a câmera começa com o móvel INTEIRO na tela. A
    // distância vem da esfera que envolve o móvel (ver enquadrarCamera)
    // e do aspecto REAL do contêiner — antes, o aspecto usado era o do
    // contêiner, mas o canvas exibia o dobro do tamanho (o setSize não
    // atualizava o estilo), então o móvel ficava cortado.
    const larguraTotal = Math.max(1, maxX - minX);
    const centroX = (minX + maxX) / 2;
    const alvo = new THREE.Vector3(centroX, 0.9, 0);
    const dir = new THREE.Vector3(0.55, 0.42, 0.8).normalize();
    const enquadrar = () => {
      const w = el.clientWidth || 800, h = el.clientHeight || 420;
      const aspecto = Math.max(0.5, w / h);
      const { distancia, alvoY } = enquadrarCamera(larguraTotal, maxH, maxD, 45, aspecto);
      alvo.set(centroX, alvoY, 0);
      camera.position.copy(alvo).addScaledVector(dir, distancia);
      camera.lookAt(alvo);
      if (controls) { controls.target.copy(alvo); controls.update(); }
    };

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.8;
    controls.maxDistance = 30;
    controls.maxPolarAngle = Math.PI * 0.55;
    controls.addEventListener("start", () => { interagiu = true; });
    enquadrar();
    controls.update();

    // Ações dos botões (centralizar / zoom): guardadas no ref para os
    // botões fora do efeito usarem.
    acoesRef.current = {
      centralizar: () => { interagiu = false; enquadrar(); },
      zoom: (f: number) => {
        const v = camera.position.clone().sub(controls!.target).multiplyScalar(f);
        const d = v.length();
        if (d < 0.8 || d > 30) return;
        camera.position.copy(controls!.target).add(v);
        controls!.update();
      },
    };

    const redimensionar = () => {
      if (!el || !renderer) return;
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      // O canvas precisa acompanhar o contêiner em CSS também: com
      // updateStyle=false ele exibia o tamanho do backing store
      // (largura × pixelRatio) e ficava cortado pelo overflow.
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // Sem interação do usuário, reenquadra para o móvel continuar
      // inteiro (ex.: girar o celular muda o aspecto).
      if (!interagiu) enquadrar();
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
      acoesRef.current = null;
      descartaveis.forEach(d => { try { d.dispose(); } catch { /* já descartado */ } });
      if (renderer) {
        renderer.forceContextLoss();
        renderer.domElement.remove();
      }
    };
  }, [montagem, totalModulos, interior]);

  if (!totalModulos) return <p className="m">Nenhuma peça importada com medida para desenhar em 3D — confira o arquivo importado.</p>;
  if (erro) return <p className="m">{erro}</p>;
  return <div>
    <div ref={ref} style={{ width: "100%", height: "clamp(320px, 52vw, 480px)", borderRadius: 12, overflow: "hidden", background: "#f5f5f7", touchAction: "none" }} aria-label="Visualização 3D do móvel importado" />
    <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
      <button className="s" onClick={() => acoesRef.current?.centralizar()}>Ver inteiro</button>
      <button className="s" onClick={() => acoesRef.current?.zoom(0.8)} aria-label="Aproximar">＋</button>
      <button className="s" onClick={() => acoesRef.current?.zoom(1.25)} aria-label="Afastar">－</button>
      <button className={interior ? "btn" : "btn s"} onClick={() => setInterior(v => !v)} aria-pressed={interior}>Interior</button>
    </div>
    <p className="m" style={{ marginTop: 8 }}>Arraste para girar · role (ou pinça) para zoom · botão direito para mover. O 3D monta o móvel a partir das peças do arquivo — carcaça, portas com puxadores, prateleiras, caixas de gaveta, dobradiças e corrediças. O modo Interior deixa as portas transparentes e esconde as frentes de gaveta para ver o que tem dentro. As cores e texturas são aproximações do nome do material: o arquivo traz o nome, não a cor exata. Módulo que excede a parede fica em vermelho.</p>
    <p className="m">{totalPecas.texto} no arquivo · {totalModulos} {totalModulos === 1 ? "módulo" : "módulos"} desenhados.</p>
    {outrasFerragens.length > 0 && <p className="m">Ferragens do arquivo sem desenho: {outrasFerragens.map(f => `${f.qty}× ${f.name}`).join(", ")}.</p>}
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
