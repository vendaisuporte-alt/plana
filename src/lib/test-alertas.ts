// Teste das regras de alertas (src/lib/alertas.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/alertas.ts src/lib/largura.ts --outDir /tmp/alertas-teste --module commonjs --target es2020
// Rodar: node /tmp/alertas-teste/test-alertas.js
import { conferirAlertas } from "./alertas";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}
const tipos = (a: ReturnType<typeof conferirAlertas>) => a.map(x => x.tipo);
const porTipo = (a: ReturnType<typeof conferirAlertas>, t: string) => a.filter(x => x.tipo === t);

// 1 · Exemplo da tarefa: módulo 2,60 m vs parede 2,40 m — faltam 20 cm.
{
  // Módulo "Balcão" 2600 de largura: fundo e prateleira de 2596 mm.
  const parts = [
    { name: "Fundo 6 mm", module: "Balcão", material: "MDF", thickness_mm: 6, length_mm: 2596, width_mm: 716, qty: 1, ambiente: "Cozinha" },
    { name: "Prateleira", module: "Balcão", material: "MDF", thickness_mm: 15, length_mm: 2596, width_mm: 580, qty: 1, ambiente: "Cozinha" },
  ];
  const a = conferirAlertas({ parts, paredesMm: { Cozinha: 2400 } });
  const al = porTipo(a, "modulo-parede");
  check("modulo 2,60 vs parede 2,40 gera alerta", al.length === 1, a);
  check("detalhe diz quanto falta (20 cm)", al[0]?.detalhe.includes("0,20 m") && al[0]?.detalhe.includes("2,60 m") && al[0]?.detalhe.includes("2,40 m"), al[0]?.detalhe);
  check("severidade erro", al[0]?.sev === "erro");
}

// 2 · Módulo cabe: sem alerta de parede.
{
  const parts = [
    { name: "Fundo 6 mm", module: "Balcão", material: "MDF", thickness_mm: 6, length_mm: 596, width_mm: 716, qty: 1, ambiente: "Cozinha" },
    { name: "Porta", module: "Balcão", material: "MDF", thickness_mm: 15, length_mm: 597, width_mm: 697, qty: 1, ambiente: "Cozinha" },
  ];
  const a = conferirAlertas({ parts, paredesMm: { Cozinha: 2400 } });
  check("modulo que cabe nao gera alerta de parede", porTipo(a, "modulo-parede").length === 0, a);
}

// 3 · Sem largura da parede: vira medida-faltando, nunca inventa valor.
{
  const parts = [
    { name: "Fundo 6 mm", module: "Balcão", material: "MDF", thickness_mm: 6, length_mm: 596, width_mm: 716, qty: 1, ambiente: "Cozinha" },
  ];
  const a = conferirAlertas({ parts });
  check("sem parede informada: medida-faltando, nao modulo-parede",
    porTipo(a, "medida-faltando").length === 1 && porTipo(a, "modulo-parede").length === 0, a);
}

// 4 · Soma dos módulos maior que a parede.
{
  const mk = (mod: string) => ([
    { name: "Fundo 6 mm", module: mod, material: "MDF", thickness_mm: 6, length_mm: 1200, width_mm: 716, qty: 1, ambiente: "Cozinha" },
    { name: "Prateleira", module: mod, material: "MDF", thickness_mm: 15, length_mm: 1200, width_mm: 580, qty: 1, ambiente: "Cozinha" },
  ]);
  const a = conferirAlertas({ parts: [...mk("Balcão 1"), ...mk("Balcão 2")], paredesMm: { Cozinha: 2000 } });
  const al = porTipo(a, "modulo-parede");
  check("soma 2,40 m vs parede 2,00 m gera alerta de soma", al.some(x => x.detalhe.includes("somam 2,40 m")), al);
  check("soma diz quanto falta (40 cm)", al.some(x => x.detalhe.includes("0,40 m")), al);
}

// 5 · Peça maior que a chapa (2,90 m > 2,75 m).
{
  const parts = [
    { name: "Painel", module: "Painel TV", material: "MDF", thickness_mm: 15, length_mm: 2900, width_mm: 600, qty: 1, ambiente: "Sala" },
  ];
  const a = conferirAlertas({ parts, paredesMm: { Sala: 4000 } });
  const al = porTipo(a, "peca-maior");
  check("peca 2,90 m gera peca-maior", al.length === 1, a);
  check("detalhe diz excede 15 cm", al[0]?.detalhe.includes("0,15 m"), al[0]?.detalhe);
}

// 6 · Peça sem medida.
{
  const parts = [
    { name: "Prateleira", module: "Balcão", material: "MDF", thickness_mm: 15, length_mm: 0, width_mm: 500, qty: 1, ambiente: "Cozinha" },
  ];
  const a = conferirAlertas({ parts });
  check("peca sem medida gera medida-faltando erro", porTipo(a, "medida-faltando").some(x => x.sev === "erro"), a);
}

// 7 · Ferragem: porta estreita, porta larga, gaveta rasa, aéreo fundo.
{
  const parts = [
    { name: "Porta", module: "M1", material: "MDF", thickness_mm: 15, length_mm: 180, width_mm: 700, qty: 1, ambiente: "Cozinha" },
    { name: "Porta", module: "M2", material: "MDF", thickness_mm: 15, length_mm: 720, width_mm: 700, qty: 1, ambiente: "Cozinha" },
    { name: "Lateral de gaveta", module: "M3", material: "MDF", thickness_mm: 15, length_mm: 380, width_mm: 120, qty: 2, ambiente: "Cozinha" },
    { name: "Lateral", module: "Aéreo 1", material: "MDF", thickness_mm: 15, length_mm: 720, width_mm: 450, qty: 2, ambiente: "Cozinha" },
  ];
  const a = conferirAlertas({ parts, paredesMm: { Cozinha: 5000 } });
  const f = porTipo(a, "ferragem");
  check("porta 180 mm: falta 70 mm p/ dobradica", f.some(x => x.detalhe.includes("70 mm")), f);
  check("porta 720 mm: pode empenar", f.some(x => x.titulo.includes("empenar")), f);
  check("gaveta 380 mm: faltam 70 mm p/ corredica", f.some(x => x.detalhe.includes("70 mm") && x.titulo.includes("Gaveta")), f);
  check("aereo 450 mm: fundo demais", f.some(x => x.titulo.includes("Aéreo")), f);
  check("4 alertas de ferragem", f.length === 4, f);
}

// 8 · Espessura incompatível com o material cadastrado.
{
  const parts = [
    { name: "Porta", module: "M1", material: "MDF BP Branco TX", thickness_mm: 15, length_mm: 597, width_mm: 697, qty: 1, ambiente: "Cozinha" },
  ];
  const a = conferirAlertas({ parts, paredesMm: { Cozinha: 5000 }, materiais: [{ name: "MDF BP Branco TX", thickness_mm: 18 }] });
  check("espessura 15 vs cadastro 18 gera alerta", porTipo(a, "ferragem").some(x => x.titulo.includes("Espessura")), a);
  const b = conferirAlertas({ parts, paredesMm: { Cozinha: 5000 }, materiais: [{ name: "MDF BP Branco TX", thickness_mm: 15 }] });
  check("espessura igual nao gera alerta", porTipo(b, "ferragem").length === 0, b);
}

// 9 · Custo acima do orçamento: R$ 10.000 vs R$ 9.000 — R$ 1.000 acima.
{
  const parts = [
    { name: "Porta", module: "M1", material: "MDF", thickness_mm: 15, length_mm: 597, width_mm: 697, qty: 1, ambiente: "Cozinha" },
  ];
  const a = conferirAlertas({ parts, paredesMm: { Cozinha: 5000 }, precoFinal: 10000, orcamento: 9000 });
  const al = porTipo(a, "custo-acima");
  check("preco acima do orcamento gera alerta", al.length === 1, a);
  const det = (al[0]?.detalhe ?? "").replace(/ /g, " ");
  check("detalhe traz os dois valores e a diferenca", det.includes("R$ 10.000,00") && det.includes("R$ 9.000,00") && det.includes("R$ 1.000,00"), al[0]?.detalhe);
  const b = conferirAlertas({ parts, paredesMm: { Cozinha: 5000 }, precoFinal: 8500, orcamento: 9000 });
  check("preco dentro do orcamento nao gera alerta", porTipo(b, "custo-acima").length === 0, b);
  const c = conferirAlertas({ parts, paredesMm: { Cozinha: 5000 }, precoFinal: 10000, orcamento: null });
  check("sem orcamento nao gera alerta (nao inventa teto)", porTipo(c, "custo-acima").length === 0, c);
}

// 10 · Medição não validada.
{
  const parts = [
    { name: "Porta", module: "M1", material: "MDF", thickness_mm: 15, length_mm: 597, width_mm: 697, qty: 1, ambiente: "Cozinha" },
  ];
  const a = conferirAlertas({ parts, paredesMm: { Cozinha: 5000 }, medicao: { validated: false, temMedidas: true } });
  check("medicao nao validada gera alerta", porTipo(a, "medida-faltando").some(x => x.titulo.includes("Medição")), a);
  const b = conferirAlertas({ parts, paredesMm: { Cozinha: 5000 }, medicao: { validated: true, temMedidas: true } });
  check("medicao validada nao gera alerta", porTipo(b, "medida-faltando").length === 0, b);
}

// 11 · Projeto limpo: nenhum alerta.
{
  const parts = [
    { name: "Fundo 6 mm", module: "Balcão", material: "MDF", thickness_mm: 6, length_mm: 596, width_mm: 716, qty: 1, ambiente: "Cozinha" },
    { name: "Porta", module: "Balcão", material: "MDF", thickness_mm: 15, length_mm: 597, width_mm: 697, qty: 1, ambiente: "Cozinha" },
  ];
  const a = conferirAlertas({ parts, paredesMm: { Cozinha: 2400 }, precoFinal: 8000, orcamento: 9000, medicao: { validated: true, temMedidas: true } });
  check("projeto limpo: zero alertas", a.length === 0, a);
}

// 12 · Erros antes dos avisos.
{
  const parts = [
    { name: "Porta", module: "M1", material: "MDF", thickness_mm: 15, length_mm: 180, width_mm: 700, qty: 1, ambiente: "Cozinha" },
    { name: "Painel", module: "M2", material: "MDF", thickness_mm: 15, length_mm: 2900, width_mm: 600, qty: 1, ambiente: "Cozinha" },
  ];
  const a = conferirAlertas({ parts, paredesMm: { Cozinha: 5000 } });
  check("erros antes dos avisos", a[0]?.sev === "erro" && a[a.length - 1]?.sev === "aviso", tipos(a));
}

console.log(`\n${ok} ok, ${fail} falhou(ram)`);
process.exit(fail ? 1 : 0);
