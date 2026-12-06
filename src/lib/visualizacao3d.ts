// Modo 3D do Projetista leitor — compatibilidade.
//
// A cena de caixas esquemáticas (caixas3D/cena3D) foi substituída pela
// montagem fiel do móvel em src/lib/montagem3d.ts (carcaça, portas com
// puxadores, prateleiras, fundo, texturas de madeira a partir do nome do
// material). Este arquivo só re-exporta a API nova, para os imports
// antigos continuarem funcionando — o componente usa montagem3d.ts
// diretamente.
export {
  montarMoveis, classificarPeca, paletaDeMaterial, corPorMaterial,
  enquadrarCamera, PROFUNDIDADE_ILUSTRATIVA_MM,
  type Painel3D, type Puxador3D, type ModuloMontado, type MontagemAmbiente,
  type FerragemArquivo, type PapelPeca, type PaletaMadeira,
} from "./montagem3d";
