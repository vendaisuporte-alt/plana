// Textura procedural de madeira para o 3D do Projetista leitor —
// desenhada num canvas do navegador, a partir da paleta do nome do
// material (src/lib/montagem3d.ts). O arquivo nunca traz a textura exata,
// então a textura é uma aproximação do nome do material e a tela declara
// isso. O desenho é determinístico (seed a partir do nome), para a mesma
// peça não mudar de textura a cada render.
import * as THREE from "three";
import type { PaletaMadeira } from "./montagem3d";

/** Hash simples do nome → seed estável da textura. */
export function seedDoNome(nome: string): number {
  let h = 2166136261;
  for (let i = 0; i < nome.length; i++) { h ^= nome.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Pseudo-aleatório determinístico (mulberry32).
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Desenha os veios da madeira num contexto 2D (função pura dado o ctx). */
export function desenharVeios(ctx: CanvasRenderingContext2D, w: number, h: number, paleta: PaletaMadeira, seed = 7): void {
  const r = rng(seed);
  ctx.fillStyle = paleta.base;
  ctx.fillRect(0, 0, w, h);
  // Veios verticais (direção da fibra), com leve ondulação. O veio precisa
  // aparecer mesmo de longe (o móvel é visto a ~5 m no enquadramento
  // inicial): os veios marcados têm alfa maior que antes, para a textura
  // não virar um tom liso na tela.
  for (let i = 0; i < 90; i++) {
    const x0 = r() * w;
    const escuro = r() > 0.45;
    ctx.strokeStyle = escuro ? paleta.escuro : paleta.claro;
    ctx.globalAlpha = 0.08 + r() * 0.16;
    ctx.lineWidth = 0.6 + r() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x0, -10);
    const c1 = (r() - 0.5) * 16, c2 = (r() - 0.5) * 16;
    ctx.bezierCurveTo(x0 + c1, h * 0.33, x0 + c2, h * 0.66, x0 + (r() - 0.5) * 8, h + 10);
    ctx.stroke();
  }
  // Alguns veios mais marcados, espaçados.
  for (let i = 0; i < 7; i++) {
    const x0 = r() * w;
    ctx.strokeStyle = paleta.veio;
    ctx.globalAlpha = 0.24 + r() * 0.18;
    ctx.lineWidth = 1.5 + r() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x0, -10);
    ctx.bezierCurveTo(x0 + 6, h * 0.3, x0 - 6, h * 0.7, x0 + 3, h + 10);
    ctx.stroke();
  }
  // Manchas claras suaves (variação do tom).
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = paleta.claro;
    ctx.globalAlpha = 0.06 + r() * 0.07;
    const bw = 20 + r() * 60;
    ctx.fillRect(r() * w, 0, bw, h);
  }
  ctx.globalAlpha = 1;
}

/** Cria a textura de madeira de um material (canvas 256×256). */
export function criarTexturaMadeira(paleta: PaletaMadeira, seed = 7): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 256;
  const ctx = cv.getContext("2d");
  if (ctx) desenharVeios(ctx, 256, 256, paleta, seed);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
