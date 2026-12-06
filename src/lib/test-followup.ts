// Teste do follow-up de propostas paradas + mensagens prontas
// (src/lib/followup.ts) — roda em Node puro.
// Compilar: npx tsc src/lib/prazos.ts src/lib/gestao.ts src/lib/followup.ts src/lib/test-followup.ts --outDir /tmp/followup-teste --module commonjs --target es2020 --skipLibCheck
// Rodar: node /tmp/followup-teste/test-followup.js
import {
  ESTAGIOS_FOLLOWUP, KIND_FOLLOWUP, KIND_FOLLOWUP_RESPOSTA,
  diasEntreDatas, somarDias, diaLocal, rotuloFollowup, rotuloProjeto, primeiroNome,
  canalDoRegistro,
  ultimasPropostasEnviadas, contatosDoProjeto, clienteRespondeu,
  estadoFollowup, textoFollowup, lembretesFollowup,
  mensagemFollowup, normalizarTelefone, linkWhatsApp, textoRegistroContato,
  type FollowupQuote, type FollowupContato,
} from "./followup";

let ok = 0, fail = 0;
function check(nome: string, cond: boolean, extra?: unknown) {
  if (cond) { ok++; console.log("ok -", nome); }
  else { fail++; console.log("FALHOU -", nome, extra ?? ""); }
}

// "Hoje" fixo nos testes: 06/12/2026.
const HOJE = "2026-12-06";

const q = (over: Partial<FollowupQuote> = {}): FollowupQuote => ({
  id: "q1", project_id: "p1",
  status: "enviada", version: 1, created_at: "2026-12-01T10:00:00.000Z", total: 20000,
  project: { name: "Cozinha Planejada", title: "Cozinha" }, ...over,
});
const c = (over: Partial<FollowupContato> = {}): FollowupContato => ({
  project_id: "p1", kind: KIND_FOLLOWUP, created_at: "2026-12-03T10:00:00.000Z", ...over,
});
/** "R$ 20.422,00" do brl2 usa espaço inquebrável após o R$ — normaliza
 *  para comparar nos testes. */
const norm = (s: string) => s.replace(/\u00a0/g, " ");

// 1 · Datas: dias corridos e soma.
{
  check("diasEntreDatas 01->06 = 5", diasEntreDatas("2026-12-01", "2026-12-06") === 5);
  check("diasEntreDatas igual = 0", diasEntreDatas("2026-12-06", "2026-12-06") === 0);
  check("diasEntreDatas atravessa mês", diasEntreDatas("2026-11-28", "2026-12-06") === 8);
  check("somarDias 01+3 = 04", somarDias("2026-12-01", 3) === "2026-12-04");
  check("somarDias atravessa mês", somarDias("2026-12-29", 3) === "2027-01-01");
  check("diaLocal do ISO em UTC vira o dia local", diaLocal("2026-12-01T23:30:00.000Z") === "2026-12-01", diaLocal("2026-12-01T23:30:00.000Z"));
  check("diaLocal vazio = ''", diaLocal(null) === "");
  check("estágios são 3, 7 e 15 dias", ESTAGIOS_FOLLOWUP.map(e => e.dias).join(",") === "3,7,15");
}

// 2 · Bordas do estágio: 2/3/6/7/14/15/16 dias desde o envio, sem contato.
{
  const em = (dias: number) => q({ created_at: `${somarDias(HOJE, -dias)}T10:00:00.000Z` });
  // Enviada há 2 dias: aguardando, 1º contato em 1 dia (04/12 + 3 = 07/12... envio 04/12).
  const e2 = estadoFollowup({ quote: em(2), contatos: [], hoje: HOJE });
  check("2 dias: aguardando, 1º contato", e2.estado === "aguardando" && e2.ordem === 1, e2);
  check("2 dias: próxima data = envio + 3", e2.estado !== "sem-proposta" && e2.estado !== "respondido" && e2.proximaData === "2026-12-07", e2);
  const e3 = estadoFollowup({ quote: em(3), contatos: [], hoje: HOJE });
  check("3 dias: devido, 1º contato", e3.estado === "devido" && e3.ordem === 1, e3);
  const e6 = estadoFollowup({ quote: em(6), contatos: [], hoje: HOJE });
  check("6 dias: devido, ainda 1º contato", e6.estado === "devido" && e6.ordem === 1, e6);
  const e7 = estadoFollowup({ quote: em(7), contatos: [], hoje: HOJE });
  check("7 dias sem contato: devido, ainda 1º contato (não pula estágio sozinho)", e7.estado === "devido" && e7.ordem === 1, e7);
  const e15 = estadoFollowup({ quote: em(15), contatos: [], hoje: HOJE });
  check("15 dias: devido, 1º contato, parada de 15 dias", e15.estado === "devido" && e15.diasParada === 15, e15);
  const e16 = estadoFollowup({ quote: em(16), contatos: [], hoje: HOJE });
  check("16 dias: devido, parada de 16 dias", e16.estado === "devido" && e16.diasParada === 16, e16);
}

// 3 · Proposta aceita, recusada ou com nova versão não é parada.
{
  const aceita = estadoFollowup({ quote: q({ status: "aprovada" }), contatos: [], hoje: HOJE });
  check("aprovada: lembretesFollowup não inclui", lembretesFollowup({ quotes: [q({ status: "aprovada" })], contatos: [], hoje: HOJE }).length === 0, aceita);
  check("recusada: não inclui", lembretesFollowup({ quotes: [q({ status: "recusada" })], contatos: [], hoje: HOJE }).length === 0);
  // Versão antiga 'enviada' + versão nova 'aprovada' no mesmo projeto: não é parada.
  const duas = ultimasPropostasEnviadas([
    q({ id: "v1", version: 1, status: "enviada" }),
    q({ id: "v2", version: 2, status: "aprovada" }),
  ]);
  check("nova versão aprovada anula a antiga enviada", duas.length === 0, duas);
  // Versão nova 'enviada' substitui a antiga: vale a data da nova.
  const duas2 = ultimasPropostasEnviadas([
    q({ id: "v1", version: 1, status: "enviada", created_at: "2026-11-20T10:00:00.000Z" }),
    q({ id: "v2", version: 2, status: "enviada", created_at: "2026-12-05T10:00:00.000Z" }),
  ]);
  check("nova versão enviada vale (1 item, v2)", duas2.length === 1 && duas2[0].id === "v2", duas2);
  // Sem data de envio: sem-proposta, sem lembrete inventado.
  const semData = estadoFollowup({ quote: q({ created_at: null }), contatos: [], hoje: HOJE });
  check("sem created_at: sem-proposta", semData.estado === "sem-proposta", semData);
  check("sem created_at: sem lembrete", lembretesFollowup({ quotes: [q({ created_at: null })], contatos: [], hoje: HOJE }).length === 0);
}

// 4 · Contato registrado reinicia a contagem a partir dele.
{
  // Enviada 01/12, 1º contato feito em 03/12. Hoje 06/12: 3 dias desde o
  // contato — 2º contato devido (limite do 2º estágio = 7? não: a
  // referência é o contato e o 2º estágio vence 7 dias após ele).
  const e = estadoFollowup({
    quote: q({ created_at: "2026-12-01T10:00:00.000Z" }),
    contatos: [c({ project_id: "p1", created_at: "2026-12-03T10:00:00.000Z" })],
    hoje: HOJE,
  });
  check("após 1 contato: próximo é o 2º", e.estado !== "sem-proposta" && e.estado !== "respondido" && e.ordem === 2, e);
  check("após 1 contato: referência é o contato (03/12), próxima = 10/12", e.estado !== "sem-proposta" && e.estado !== "respondido" && e.proximaData === "2026-12-10", e);
  check("após 1 contato: aguardando (3 dias < 7)", e.estado === "aguardando", e);
  check("após 1 contato: parada continua contando do envio (5 dias)", e.estado !== "sem-proposta" && e.estado !== "respondido" && e.diasParada === 5, e);
  // 7 dias após o contato: 2º contato devido.
  const e2 = estadoFollowup({
    quote: q({ created_at: "2026-12-01T10:00:00.000Z" }),
    contatos: [c({ project_id: "p1", created_at: "2026-12-03T10:00:00.000Z" })],
    hoje: "2026-12-10",
  });
  check("7 dias após o 1º contato: 2º devido", e2.estado === "devido" && e2.ordem === 2, e2);
  // 2 contatos feitos: próximo é o 3º, 15 dias após o último.
  const e3 = estadoFollowup({
    quote: q({ created_at: "2026-12-01T10:00:00.000Z" }),
    contatos: [
      c({ project_id: "p1", created_at: "2026-12-03T10:00:00.000Z" }),
      c({ project_id: "p1", created_at: "2026-12-10T10:00:00.000Z" }),
    ],
    hoje: "2026-12-12",
  });
  check("após 2 contatos: próximo é o 3º, em 25/12", e3.estado !== "sem-proposta" && e3.estado !== "respondido" && e3.ordem === 3 && e3.proximaData === "2026-12-25", e3);
  // 3 contatos feitos: continua 3º, 15 dias após o último (reforço).
  const e4 = estadoFollowup({
    quote: q({ created_at: "2026-12-01T10:00:00.000Z" }),
    contatos: [
      c({ project_id: "p1", created_at: "2026-12-03T10:00:00.000Z" }),
      c({ project_id: "p1", created_at: "2026-12-10T10:00:00.000Z" }),
      c({ project_id: "p1", created_at: "2026-12-25T10:00:00.000Z" }),
    ],
    hoje: "2027-01-09",
  });
  check("após 3 contatos: 3º devido de novo após 15 dias", e4.estado === "devido" && e4.ordem === 3, e4);
}

// 5 · Cliente respondeu: o follow-up para.
{
  const contatos = [
    c({ project_id: "p1", created_at: "2026-12-03T10:00:00.000Z" }),
    { project_id: "p1", kind: KIND_FOLLOWUP_RESPOSTA, created_at: "2026-12-04T10:00:00.000Z" },
  ];
  check("clienteRespondeu detecta a resposta", clienteRespondeu(contatos));
  const e = estadoFollowup({ quote: q({}), contatos, hoje: HOJE });
  check("respondeu: estado respondido", e.estado === "respondido", e);
  check("respondeu: sem lembrete no Hoje", lembretesFollowup({ quotes: [q({})], contatos, hoje: HOJE }).length === 0);
  check("resposta de outro projeto não para este", !clienteRespondeu(contatosDoProjeto(contatos, "outro")));
  check("contatosDoProjeto filtra por projeto e ordena", contatosDoProjeto(contatos, "p1").length === 2);
}

// 6 · Lembretes do Hoje: só os devidos, com rótulo e link da aba Orçamento.
{
  const lista = lembretesFollowup({
    quotes: [
      q({ id: "a", project_id: "p1", created_at: "2026-12-01T10:00:00.000Z" }),
      q({ id: "b", project_id: "p2", created_at: "2026-12-05T10:00:00.000Z", project: { name: "Quarto", title: "Quarto" } }),
    ],
    contatos: [],
    hoje: HOJE,
  });
  check("só a parada há 5 dias entra (a de 1 dia aguarda)", lista.length === 1 && lista[0].id === "followup-p1", lista);
  check("título traz dias e projeto", lista[0]?.titulo.includes("5 dias") && lista[0]?.titulo.includes("Cozinha Planejada"), lista[0]);
  check("detalhe diz 1º contato e nenhum contato registrado", lista[0]?.detalhe.includes("1º contato") && lista[0]?.detalhe.includes("nenhum contato registrado"), lista[0]);
  check("link abre a aba Orçamento do projeto", lista[0]?.href === "/app/projetos/p1?aba=orcamento", lista[0]);
  // Texto do lembrete que aguarda: próximo contato com data.
  const e = estadoFollowup({ quote: q({ created_at: "2026-12-05T10:00:00.000Z" }), contatos: [], hoje: HOJE });
  const t = e.estado === "aguardando" ? textoFollowup(e, "Quarto") : null;
  check("aguardando: texto com a data do próximo contato", t?.detalhe.includes("08/12/2026") ?? false, t);
}

// 7 · Mensagens prontas: placeholders e estágios.
{
  const m1 = mensagemFollowup(1, { cliente: "Tainá Silva", projeto: "Cozinha Planejada — Cozinha", valor: 20422 });
  check("1º: primeiro nome, projeto e valor em R$", m1.startsWith("Olá, Tainá!") && m1.includes("Cozinha Planejada — Cozinha") && norm(m1).includes("R$ 20.422,00"), m1);
  check("1º: sem placeholder sobrando", !m1.includes("{") && !m1.includes("}"), m1);
  const m2 = mensagemFollowup(2, { cliente: "Patrick Morais", projeto: "Quarto", valor: "4417" });
  check("2º: texto diferente do 1º e com valor", m2 !== m1 && norm(m2).includes("R$ 4.417,00"), m2);
  const m3 = mensagemFollowup(3, { cliente: "Ana", projeto: "Sala", valor: 1000 });
  check("3º: texto diferente do 2º", m3 !== m2, m3);
  check("sem cliente: 'Olá!' sem nome duplicado", mensagemFollowup(1, { cliente: "", projeto: "Sala", valor: 100 }).startsWith("Olá! Passando"), mensagemFollowup(1, { cliente: "", projeto: "Sala", valor: 100 }));
  check("primeiroNome pega só o primeiro", primeiroNome("Maria da Silva") === "Maria");
  check("rotuloFollowup nome + ambiente", rotuloFollowup({ name: "Cozinha Planejada", title: "Cozinha" }) === "Cozinha Planejada — Cozinha");
  check("rotuloFollowup sem nome: só ambiente", rotuloFollowup({ title: "Cozinha" }) === "Cozinha");
}

// 8 · WhatsApp: telefone, link codificado, sem telefone não há opção.
{
  check("normaliza (11) 99999-0000 -> 55...", normalizarTelefone("(11) 99999-0000") === "5511999990000");
  check("normaliza com DDI mantido", normalizarTelefone("+55 11 99999-0000") === "5511999990000");
  check("sem telefone -> ''", normalizarTelefone(null) === "" && normalizarTelefone("") === "");
  const link = linkWhatsApp("(11) 99999-0000", "Olá, Tainá! Tudo bem?");
  check("link wa.me com número e texto codificado", link === "https://wa.me/5511999990000?text=Ol%C3%A1%2C%20Tain%C3%A1!%20Tudo%20bem%3F", link);
  check("sem telefone: link null (WhatsApp não aparece)", linkWhatsApp(null, "oi") === null && linkWhatsApp("", "oi") === null);
  check("acentos e & codificados no link", (linkWhatsApp("11999990000", "a & b?") ?? "").includes("a%20%26%20b%3F"));
}

// 9 · Texto do registro do contato.
{
  const r = textoRegistroContato({ ordem: 2, canal: "WhatsApp", texto: "Olá, Tainá!" });
  check("registro traz estágio, canal e texto", r === "Follow-up 2º contato (WhatsApp): Olá, Tainá!", r);
}

// 10 · Correções dos achados do teste de produção de 6 dez 2026.
{
  // Cenário real do teste: proposta v2 do projeto de teste enviada em
  // 06/12/2026 (meio-dia, para o dia local não depender do fuso), 1º
  // contato (Cópia) às 12:05 e "Cliente respondeu" às 12:06. Hoje 06/12.
  const v2 = q({ id: "v2", version: 2, created_at: "2026-12-06T12:00:00.000Z" });
  const reais = [
    c({ kind: KIND_FOLLOWUP, body: "Follow-up 1º contato (Cópia): Olá, Cliente! ...", created_at: "2026-12-06T12:05:00.000Z" }),
    c({ kind: KIND_FOLLOWUP_RESPOSTA, body: "Cliente respondeu à proposta.", created_at: "2026-12-06T12:06:00.000Z" }),
  ];
  const e = estadoFollowup({ quote: v2, contatos: reais, hoje: HOJE });
  check("achado 1: resposta após o envio encerra o follow-up", e.estado === "respondido", e);
  check("achado 1: respondidoEm é o dia da resposta", e.estado === "respondido" && e.respondidoEm === "2026-12-06", e);
  check("achado 1: sem lembrete no Hoje após a resposta", lembretesFollowup({ quotes: [v2], contatos: reais, hoje: HOJE }).length === 0);
  // Sem a resposta, o mesmo cenário mostra o contato no subtítulo.
  const soContato = estadoFollowup({ quote: v2, contatos: [reais[0]], hoje: HOJE });
  check("achado 2: 1 contato registrado conta (feitos = 1)", soContato.estado !== "sem-proposta" && soContato.estado !== "respondido" && soContato.feitos === 1, soContato);
  const t = soContato.estado === "aguardando" ? textoFollowup(soContato, "Cozinha Planejada — Teste — Cozinha") : null;
  check("achado 2: subtítulo mostra o último contato com o canal", t?.detalhe.includes("último contato em 06/12/2026 (Cópia)") ?? false, t);
  check("achado 2: subtítulo não diz 'nenhum contato registrado' quando há contato", !(t?.detalhe.includes("nenhum contato registrado") ?? true), t);
  check("achado 2: subtítulo e histórico usam a mesma fonte (contatos do projeto)", soContato.estado !== "sem-proposta" && soContato.estado !== "respondido" && soContato.ultimoContato === "2026-12-06" && soContato.ultimoCanal === "Cópia", soContato);
  // Canal lido do corpo do registro.
  check("canalDoRegistro lê WhatsApp", canalDoRegistro("Follow-up 2º contato (WhatsApp): oi") === "WhatsApp");
  check("canalDoRegistro lê Cópia", canalDoRegistro("Follow-up 1º contato (Cópia): oi") === "Cópia");
  check("canalDoRegistro: corpo livre não inventa canal", canalDoRegistro("Liguei para o cliente") === null && canalDoRegistro(null) === null);
  // Regressão do bug de produção: proposta SEM project_id (a consulta de
  // Project.tsx não o trazia) não pode responder "aguardando" com
  // "nenhum contato registrado" — sem project_id, sem estado.
  const semPid = estadoFollowup({ quote: q({ project_id: undefined as unknown as string }), contatos: reais, hoje: HOJE });
  check("regressão: sem project_id, sem-proposta (nunca um estado errado)", semPid.estado === "sem-proposta", semPid);
  // Contatos de versão anterior não valem para a versão nova: resposta
  // e contato registrados ANTES do envio não encerram nem contam.
  const antes = [
    c({ kind: KIND_FOLLOWUP, body: "Follow-up 1º contato (Cópia): oi", created_at: "2026-12-03T12:00:00.000Z" }),
    c({ kind: KIND_FOLLOWUP_RESPOSTA, body: "Cliente respondeu à proposta.", created_at: "2026-12-04T12:00:00.000Z" }),
  ];
  const nova = estadoFollowup({ quote: v2, contatos: antes, hoje: HOJE });
  check("resposta anterior ao envio não encerra a versão nova", nova.estado === "aguardando", nova);
  check("contato anterior ao envio não conta (feitos = 0)", nova.estado !== "sem-proposta" && nova.estado !== "respondido" && nova.feitos === 0, nova);
  // Achado 4: um rótulo só — rotuloProjeto e rotuloFollowup são a mesma
  // função em todos os casos (nome + ambiente, só ambiente, nenhum).
  check("achado 4: rótulo único nome + ambiente", rotuloProjeto({ name: "Cozinha Planejada — Teste", title: "Cozinha" }) === rotuloFollowup({ name: "Cozinha Planejada — Teste", title: "Cozinha" }));
  check("achado 4: rótulo único só ambiente (projeto sem nome)", rotuloProjeto({ name: null, title: "Móvel da Sala" }) === "Móvel da Sala" && rotuloFollowup({ name: null, title: "Móvel da Sala" }) === "Móvel da Sala");
  check("achado 4: rótulo único sem nome nem ambiente", rotuloProjeto({ name: null, title: null }) === "Projeto");
  // Achado 3: o link continua sendo wa.me (a abertura em nova aba é o
  // <a target="_blank"> no componente — o link em si não muda).
  check("achado 3: link continua wa.me com texto codificado", (linkWhatsApp("(11) 99999-0000", "Olá!") ?? "").startsWith("https://wa.me/5511999990000?text="));
}

console.log(`\n${ok} ok, ${fail} falhas`);
if (fail) process.exit(1);
