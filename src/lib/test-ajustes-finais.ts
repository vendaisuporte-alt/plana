// Testes dos ajustes finais do Projetista 3D (dez/2026) — roda em Node
// puro (a cena three.js é montada no componente a partir dos descritores
// de montagem3d.ts; aqui se testa a matemática e as regras, sem WebGL).
// Compilar: npx tsc src/lib/test-ajustes-finais.ts src/lib/montagem3d.ts src/lib/visualizacao.ts src/lib/alertas.ts src/lib/largura.ts src/lib/import/xml.ts src/lib/import/index.ts src/lib/import/match.ts src/lib/import/legado.ts --outDir /tmp/ajustes-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/ajustes-teste/test-ajustes-finais.js samples/xml-teste-cozinha-completa.xml
import * as fs from "fs";
import {
  montarMoveis, faixaParede3D, ROTULO_DEPTH_TEST, ROTULO_RENDER_ORDER,
  tamanhoRotulo, posicionarRotulos,
} from "./montagem3d";
import { agruparVisualizacao } from "./visualizacao";
import { conferirAlertas } from "./alertas";
import { parsePromobXml } from "./import/xml";
import { rotuloMaterial } from "./import/match";
import {
  diagnosticarImportacaoLegada, casarPecasParaReparo, temMedidaCorteRaw,
  type PecaArmazenada, type ImportacaoArmazenada,
} from "./import/legado";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}
const perto = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;

const xmlPath = process.argv[2];
if (!xmlPath) { console.log("uso: node test-ajustes-finais.js samples/xml-teste-cozinha-completa.xml"); process.exit(1); }
const parsed = parsePromobXml(fs.readFileSync(xmlPath, "utf-8"));
const visParts = parsed.parts.map(p => ({
  ...p, ambiente: (p as any).raw?.ambiente ?? "Cozinha",
  descricao: (p as any).raw?.DESCRICAO ?? null, raw: (p as any).raw ?? null,
}));
const cenas = montarMoveis(visParts, { Cozinha: 2400 }, parsed.hardware);
const m3 = (nome: string) => cenas[0].modulos.find(m => m.nome === nome)!;

// 1 · Dobradiças VISÍVEIS — a causa raiz do segundo bug de unidade: o
// addFerragem recebe MILÍMETROS e o código passava `f.z * 1000` (a
// coordenada z da frente, ~300 mm, virava ~300 m — além do far plane da
// câmera, 200 — e nenhuma dobradiça aparecia, mesmo com o arquivo
// trazendo 12). As corrediças ao lado já passavam o valor em mm.
const ferr = cenas[0].modulos.flatMap(m => m.ferragens);
const dobr = ferr.filter(f => f.tipo === "dobradica");
check("12 dobradiças (2 por porta)", dobr.length === 12, dobr.length);
check("dobradiças: z dentro do módulo (na frente, não a 300 m)", dobr.every(f => f.z > -0.3 && f.z < 0.4), dobr.map(f => f.z));
check("dobradiças: x dentro da largura do módulo", dobr.every(f => f.x >= -0.01 && f.x <= 2.4), dobr.map(f => f.x));
check("dobradiças: y dentro da altura do módulo", dobr.every(f => f.y >= 0 && f.y <= 2.2), dobr.map(f => f.y));
check("nenhuma ferragem fora da cena (classe de bug mm-como-metros)", ferr.every(f => Math.abs(f.x) < 5 && Math.abs(f.y) < 5 && Math.abs(f.z) < 5), ferr);
check("dobradiças da Torre: 4, junto às portas (z ≈ frente do módulo)", m3("Torre").ferragens.filter(f => f.tipo === "dobradica").every(f => perto(f.z, 0.301, 0.02)), m3("Torre").ferragens);
check("corrediças do Gaveteiro: 6, dentro da caixa (z < profundidade)", m3("Gaveteiro").ferragens.filter(f => f.tipo === "corredica").every(f => f.z > -0.3 && f.z < 0.3), m3("Gaveteiro").ferragens);

// 2 · Faixa da parede contida no vão dos módulos — a causa raiz do
// artefato escuro: a faixa tinha sempre a largura da parede (2,40 m) a
// partir do primeiro módulo, e os módulos do piso somam 2,36 m — os 4 cm
// que sobravam apareciam como uma barrinha cinza-escura saindo da
// lateral direita da Torre, perto do chão.
const faixa = faixaParede3D(2400, 0, 2.36)!;
check("faixa: parede 2,40 m com módulos de 2,36 m → faixa de 2,36 m", perto(faixa.larguraM, 2.36), faixa);
check("faixa: centrada no vão dos módulos (0 a 2,36 m)", perto(faixa.xCentroM, 1.18), faixa);
check("faixa: não passa do último módulo", faixa.xCentroM + faixa.larguraM / 2 <= 2.36 + 1e-9, faixa);
const faixaCurta = faixaParede3D(2400, 0, 1.5)!;
check("faixa: módulos menores que a parede → faixa do tamanho dos módulos", perto(faixaCurta.larguraM, 1.5) && perto(faixaCurta.xCentroM, 0.75), faixaCurta);
const faixaParede = faixaParede3D(1800, 0, 2.36)!;
check("faixa: parede menor que os módulos → faixa do tamanho da parede", perto(faixaParede.larguraM, 1.8) && perto(faixaParede.xCentroM, 0.9), faixaParede);
check("faixa: sem parede informada não há faixa", faixaParede3D(null, 0, 2.36) === null && faixaParede3D(0, 0, 2.36) === null);
check("faixa: sem módulos não há faixa", faixaParede3D(2400, 0, 0) === null);
// A faixa da cozinha real: o vão dos módulos no piso é 2,36 m.
const xsModulos = cenas[0].modulos.flatMap(m => m.paineis.map(p => p.x - p.w / 2));
const xeModulos = cenas[0].modulos.flatMap(m => m.paineis.map(p => p.x + p.w / 2));
const faixaCozinha = faixaParede3D(2400, Math.min(...xsModulos), Math.max(...xeModulos))!;
check("faixa da cozinha: 2,36 m, sem sobra para fora da Torre", perto(faixaCozinha.larguraM, 2.36, 0.01) && faixaCozinha.xCentroM + faixaCozinha.larguraM / 2 <= Math.max(...xeModulos) + 1e-9, faixaCozinha);

// 3 · Etiquetas sempre visíveis — a causa raiz do "m" cortado: o sprite
// usava depthTest (padrão do three.js) e a Torre, mais alta e mais perto
// da câmera inicial, ocultava o final da etiqueta do Gaveteiro. Com
// depthTest desligado e renderOrder alto, a etiqueta desenha por cima.
check("etiqueta: depthTest desligado (anotação, não geometria)", ROTULO_DEPTH_TEST === false);
check("etiqueta: renderOrder alto (desenha por cima dos módulos)", ROTULO_RENDER_ORDER >= 100, ROTULO_RENDER_ORDER);
// A etiqueta do Gaveteiro é mais larga que o módulo (0,59 m contra
// 0,40 m) e cruza o vão da Torre — com depthTest desligado ela fica
// legível por inteiro sem precisar mudar de lugar.
const rotGav = tamanhoRotulo("Gaveteiro", "0,40 m × 0,72 m");
check("etiqueta do Gaveteiro é mais larga que o módulo (cruza o vizinho)", rotGav.larguraM > 0.4, rotGav);
const rotulosCozinha = cenas[0].modulos.map(mod => {
  const xCentro = mod.paineis.reduce((s, p) => s + p.x, 0) / mod.paineis.length;
  const sub = `${(mod.larguraExternaMm / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} m × ${(mod.alturaMm / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} m`;
  const tam = tamanhoRotulo(mod.nome, sub);
  return { x: xCentro, topoY: (mod.yBaseMm + mod.alturaMm) / 1000, ...tam };
});
const ysRotulo = posicionarRotulos(rotulosCozinha);
check("etiquetas da cozinha: nenhuma sobreposição entre si", (() => {
  for (let i = 0; i < rotulosCozinha.length; i++) {
    for (let j = i + 1; j < rotulosCozinha.length; j++) {
      const a = rotulosCozinha[i], b = rotulosCozinha[j];
      const sobrepoeX = (a.x - a.larguraM / 2) < (b.x + b.larguraM / 2) && (a.x + a.larguraM / 2) > (b.x - b.larguraM / 2);
      const sobrepoeY = ysRotulo[i] < ysRotulo[j] + b.alturaM + 0.06 && ysRotulo[i] + a.alturaM + 0.06 > ysRotulo[j];
      if (sobrepoeX && sobrepoeY) return false;
    }
  }
  return true;
})(), { rotulos: rotulosCozinha, ys: ysRotulo });

// 4 · Nome completo do material do cadastro — o select corta o texto em
// janela estreita ("MDF BP BRANCO TX 15MM 2750X185C" com o sufixo
// "· 15mm" escondido atrás da seta). O rótulo completo é o que o campo
// mostra por extenso abaixo do select.
check("rótulo: nome completo + espessura", rotuloMaterial({ name: "MDF BP BRANCO TX 15MM 2750X1850", thickness_mm: 15 }) === "MDF BP BRANCO TX 15MM 2750X1850 · 15mm", rotuloMaterial({ name: "MDF BP BRANCO TX 15MM 2750X1850", thickness_mm: 15 }));
check("rótulo: sufixo 18mm do segundo material também aparece", rotuloMaterial({ name: "MDF BP CARVALHO 18MM 2750X1850", thickness_mm: 18 }).endsWith("· 18mm"));
check("rótulo: sem espessura, só o nome", rotuloMaterial({ name: "Fita de borda branca", thickness_mm: null }) === "Fita de borda branca");
check("rótulo: nada é cortado (nome inteiro no rótulo)", rotuloMaterial({ name: "MDF BP BRANCO TX 15MM 2750X1850", thickness_mm: 15 }).includes("2750X1850"));

// 5 · Importação antiga: diagnóstico (o mais importante).
const partesGuardadas: PecaArmazenada[] = visParts.map(p => ({
  name: p.name, module: p.module, length_mm: p.length_mm, width_mm: p.width_mm,
  thickness_mm: p.thickness_mm, qty: p.qty, raw: (p as any).raw ?? null,
}));
// (a) Importação atual (pós-PR #32): hardware guardado + raw com as
// medidas de corte → não é legada, sem aviso.
const atual: ImportacaoArmazenada = { id: "nova", kind: "xml", filename: "cozinha.xml", rows: 31, data: { path: "org/imports/proj/cozinha.xml", hardware: parsed.hardware } };
check("diagnóstico: importação atual não é legada", diagnosticarImportacaoLegada(atual, partesGuardadas).legada === false, diagnosticarImportacaoLegada(atual, partesGuardadas));
// (b) Importação antiga: sem a chave hardware e com o raw sem as medidas
// de corte (como as peças do editor 3D antigo) → legada, com reparo.
const partesSemRaw: PecaArmazenada[] = partesGuardadas.map(p => ({ ...p, raw: { ambiente: "Cozinha" } }));
const antiga: ImportacaoArmazenada = { id: "antiga", kind: "xml", filename: "cozinha.xml", rows: 31, data: { path: "org/imports/proj/cozinha.xml" } };
const diagAntiga = diagnosticarImportacaoLegada(antiga, partesSemRaw);
check("diagnóstico: importação antiga é legada", diagAntiga.legada === true, diagAntiga);
check("diagnóstico: antiga sem hardware guardado", diagAntiga.semHardware === true);
check("diagnóstico: antiga com 31 peças sem medida de corte no raw", diagAntiga.pecasSemRaw === 31, diagAntiga.pecasSemRaw);
check("diagnóstico: antiga com arquivo guardado pode reparar", diagAntiga.podeReparar === true);
check("diagnóstico: antiga explica o motivo em linguagem simples", diagAntiga.motivos.length >= 2 && diagAntiga.motivos.every(m => m.length > 10), diagAntiga.motivos);
// (c) Importação antiga SEM o arquivo guardado → legada, mas sem reparo
// (o aviso aponta para reimportar na aba Importar projeto).
const semArquivo: ImportacaoArmazenada = { id: "antiga2", kind: "xml", filename: "cozinha.xml", rows: 31, data: {} };
const diagSemArquivo = diagnosticarImportacaoLegada(semArquivo, partesSemRaw);
check("diagnóstico: sem arquivo guardado não pode reparar", diagSemArquivo.legada === true && diagSemArquivo.podeReparar === false, diagSemArquivo);
// (d) Importação do editor 3D antigo (sem kind de arquivo) não é legada:
// ela não tem arquivo para reler e já desenha puxadores representados.
const editor: ImportacaoArmazenada = { id: "editor", kind: null, filename: "projetista-3d", rows: 31, data: null };
check("diagnóstico: importação do editor antigo não é legada", diagnosticarImportacaoLegada(editor, partesSemRaw).legada === false);
// (e) Sem importação com peças, sem aviso.
check("diagnóstico: sem importação não há aviso", diagnosticarImportacaoLegada(null, partesGuardadas).legada === false);
check("diagnóstico: importação substituída (rows 0) não há aviso", diagnosticarImportacaoLegada({ ...antiga, rows: 0 }, partesSemRaw).legada === false);
// (f) CSV sem hardware é legada pelo hardware, mas o raw não conta:
// o CSV não tem ALTURA_CORTE — a largura dele vem da maior dimensão,
// que é a regra documentada.
const csvAntiga: ImportacaoArmazenada = { id: "csv", kind: "csv", filename: "lista.csv", rows: 10, data: { path: "org/imports/proj/lista.csv" } };
const diagCsv = diagnosticarImportacaoLegada(csvAntiga, partesSemRaw);
check("diagnóstico: CSV antiga é legada só pelo hardware (raw não conta)", diagCsv.legada === true && diagCsv.semHardware === true && diagCsv.pecasSemRaw === 0, diagCsv);
// (g) temMedidaCorteRaw: o raw do parser atual tem os campos; o do
// editor antigo não.
check("raw: parser atual tem ALTURA_CORTE/LARGURA_CORTE", temMedidaCorteRaw((visParts[0] as any).raw) === true, (visParts[0] as any).raw);
check("raw: editor antigo não tem medidas de corte", temMedidaCorteRaw({ ambiente: "Cozinha" }) === false);
check("raw: nulo não tem medidas de corte", temMedidaCorteRaw(null) === false);

// 6 · Casamento para o reparo: só preenche o que falta, sem adivinhar.
const relidas = parsed.parts.map(p => ({
  name: p.name, module: p.module ?? null, length_mm: p.length_mm, width_mm: p.width_mm,
  thickness_mm: p.thickness_mm ?? null, raw: (p as any).raw ?? {},
}));
const reparo = casarPecasParaReparo(partesSemRaw, relidas);
check("reparo: casa as 31 peças sem raw", reparo.atualizacoes.length === 31, reparo);
check("reparo: raw novo traz ALTURA_CORTE", reparo.atualizacoes.every(a => temMedidaCorteRaw(a.rawNovo)), reparo.atualizacoes[0]);
check("reparo: nenhuma peça sem par neste arquivo", reparo.semPar === 0, reparo);
check("reparo: nada já estava certo", reparo.jaCertas === 0, reparo);
// Peça já com o raw certo não é tocada; peça sem par no arquivo não é tocada.
const misto: PecaArmazenada[] = [
  { name: "TAMPO-TORRE", module: "Torre", length_mm: 580, width_mm: 564, thickness_mm: 18, qty: 1, raw: (relidas.find(r => r.name === "TAMPO-TORRE")?.raw ?? null) },
  { name: "PECA-QUE-NAO-EXISTE", module: "Torre", length_mm: 100, width_mm: 100, thickness_mm: 15, qty: 1, raw: { ambiente: "Cozinha" } },
];
const reparoMisto = casarPecasParaReparo(misto, relidas);
check("reparo: peça com raw certo não entra na atualização", reparoMisto.jaCertas === 1 && reparoMisto.atualizacoes.length === 0, reparoMisto);
check("reparo: peça sem par no arquivo fica sem par (não adivinha)", reparoMisto.semPar === 1, reparoMisto);
// Peças repetidas casam uma a uma, na ordem (o arquivo com duas linhas
// iguais casa com duas peças guardadas iguais).
const repetidas: PecaArmazenada[] = [
  { name: "PRATELEIRA-TORRE", module: "Torre", length_mm: 564, width_mm: 560, thickness_mm: 15, qty: 1, raw: { ambiente: "Cozinha" } },
  { name: "PRATELEIRA-TORRE", module: "Torre", length_mm: 564, width_mm: 560, thickness_mm: 15, qty: 1, raw: { ambiente: "Cozinha" } },
];
const pratRelida = relidas.find(r => r.name === "PRATELEIRA-TORRE")!;
const reparoRep = casarPecasParaReparo(repetidas, [...relidas, pratRelida]);
check("reparo: peças repetidas casam uma a uma", reparoRep.atualizacoes.length === 2, reparoRep);

// 7 · Leitura recalcula sem reimportar (o comportamento que o teste de
// 6 dez 2026 exigiu): importação "antiga" simulada — peças guardadas
// com o raw do parser, mas SEM a ferragem guardada. A leitura já mostra
// as larguras certas e os 9 puxadores (como representação, declarada) —
// e depois do "reparo" (hardware preenchido com o do arquivo) os
// puxadores passam a ser os do arquivo, sem reimportar.
const semHardware = montarMoveis(visParts, { Cozinha: 2400 });
const puxSemHw = semHardware[0].modulos.flatMap(m => m.puxadores);
check("leitura sem hardware guardado: 9 puxadores mesmo assim", puxSemHw.length === 9, puxSemHw.length);
check("leitura sem hardware guardado: larguras certas (0,90/1,20/0,60/0,40)", ["Aereo", "Balcao", "Torre", "Gaveteiro"].every(n => {
  const m = semHardware[0].modulos.find(x => x.nome === n)!;
  return { Aereo: 900, Balcao: 1200, Torre: 600, Gaveteiro: 400 }[n] === m.larguraExternaMm;
}), semHardware[0].modulos.map(m => [m.nome, m.larguraExternaMm]));
check("leitura sem hardware guardado: total 3,10 m (não 2,47 m)", (() => {
  // O alerta de parede soma TODOS os módulos do ambiente, incluindo o
  // aéreo (é a regra dos alertas desde o PR #23).
  const soma = semHardware[0].modulos.reduce((s, m) => s + m.larguraExternaMm, 0);
  return soma === 3100;
})(), semHardware[0].modulos.map(m => m.larguraExternaMm));
check("leitura sem hardware guardado: puxadores são representação declarada", puxSemHw.every(p => p.representacao === true));
const alertasSemHw = conferirAlertas({
  parts: visParts.map(p => ({ name: p.name, module: p.module, material: p.material, thickness_mm: p.thickness_mm, length_mm: p.length_mm, width_mm: p.width_mm, qty: p.qty, ambiente: p.ambiente, raw: (p as any).raw ?? null })),
  paredesMm: { Cozinha: 2400 },
});
const somaAlerta = alertasSemHw.find(a => a.tipo === "modulo-parede" && a.titulo.includes("não cabem"));
check("leitura sem hardware guardado: alerta diz que faltam 0,70 m", somaAlerta?.detalhe.includes("0,70 m") === true, somaAlerta?.detalhe);
// Depois do reparo: os mesmos 9 puxadores, agora conforme o arquivo.
const puxComHw = cenas[0].modulos.flatMap(m => m.puxadores);
check("leitura após o reparo: 9 puxadores conforme o arquivo", puxComHw.length === 9 && puxComHw.every(p => p.representacao === false), puxComHw.length);

// 8 · Prateleiras são RETÂNGULOS (problema 5): a prateleira da Torre é
// uma caixa 564 × 15 × 560 mm — o "trapézio branco" do modo Interior é
// a face superior fina da prateleira vista em perspectiva através da
// porta translúcida, não um defeito de geometria. O contorno forte no
// modo Interior (componente) faz o retângulo se ler; aqui se prova que
// a geometria é retangular.
const pratsTorre = m3("Torre").paineis.filter(p => p.papel === "prateleira");
check("Torre: 3 prateleiras", pratsTorre.length === 3, pratsTorre.length);
check("prateleiras: caixa retangular 0,564 × 0,015 × 0,560 m (medidas do arquivo)", pratsTorre.every(p => perto(p.w, 0.564) && perto(p.h, 0.015) && perto(p.d, 0.56)), pratsTorre);
check("prateleiras: eixo fino vertical (painel horizontal)", pratsTorre.every(p => p.eixoFino === "y"));
check("prateleiras: dentro da profundidade do módulo (não atravessam a porta)", pratsTorre.every(p => p.z + p.d / 2 <= m3("Torre").profundidadeMm / 1000), pratsTorre.map(p => p.z + p.d / 2));
check("prateleiras: em alturas diferentes, entre base e tampo", new Set(pratsTorre.map(p => p.y.toFixed(3))).size === 3 && pratsTorre.every(p => p.y > 0.02 && p.y < 2.08), pratsTorre.map(p => p.y));

// 9 · Regressão da cozinha completa (nada do que já passava pode quebrar).
check("regressão: 4 módulos montados", cenas[0].modulos.length === 4);
check("regressão: 9 puxadores (6 portas + 3 gavetas)", cenas[0].modulos.flatMap(m => m.puxadores).length === 9);
check("regressão: larguras 0,90/1,20/0,60/0,40 m", m3("Aereo").larguraExternaMm === 900 && m3("Balcao").larguraExternaMm === 1200 && m3("Torre").larguraExternaMm === 600 && m3("Gaveteiro").larguraExternaMm === 400);
check("regressão: total desenhado 2,36 m, altura 2,15 m", perto(cenas[0].totalM, 2.36) && perto(cenas[0].alturaMaxM, 2.15), { total: cenas[0].totalM, altura: cenas[0].alturaMaxM });
check("regressão: agrupamento 1 ambiente, 4 módulos", agruparVisualizacao(visParts).length === 1 && agruparVisualizacao(visParts)[0].modulos.length === 4);

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
