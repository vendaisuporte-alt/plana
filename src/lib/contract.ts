import { brl } from "./pricing";
// Modelo inicial. Revise com um advogado antes de usar com clientes.

// Marcadores do modelo de contrato enviado pela empresa (Configurações).
// O caminho principal é a substituição direta: sem IA, sem surpresa — o que
// está escrito no modelo sai no contrato, só com os dados trocados. A IA
// (Groq, rota /api/ai/mapear-contrato) só ajuda a mapear um modelo em
// linguagem livre para estes marcadores, quando o usuário pede.
export const CONTRACT_FIELDS: { key: string; label: string }[] = [
  { key: "empresa_nome", label: "Nome da empresa (nome fantasia)" },
  { key: "empresa_razao_social", label: "Razão social da empresa" },
  { key: "empresa_cnpj", label: "CNPJ da empresa" },
  { key: "empresa_endereco", label: "Endereço da empresa" },
  { key: "empresa_telefone", label: "Telefone da empresa" },
  { key: "empresa_email", label: "E-mail da empresa" },
  { key: "cliente_nome", label: "Nome do cliente" },
  { key: "cliente_doc", label: "CPF/CNPJ do cliente" },
  { key: "cliente_endereco", label: "Endereço do cliente" },
  { key: "cliente_cidade", label: "Cidade do cliente" },
  { key: "cliente_telefone", label: "Telefone do cliente" },
  { key: "cliente_email", label: "E-mail do cliente" },
  { key: "projeto_titulo", label: "Título do projeto" },
  { key: "valor", label: "Valor total do projeto" },
  { key: "entrada", label: "Valor da entrada (sinal)" },
  { key: "parcelas", label: "Valor de cada parcela" },
  { key: "prazo_dias", label: "Prazo em dias úteis" },
  { key: "itens", label: "Lista de ambientes e valores do projeto" },
  { key: "data_hoje", label: "Data de hoje" },
];
export type ContractData = Record<string, string | number>;
export function renderContractTemplate(body: string, d: ContractData): string {
  let out = body;
  for (const [k, v] of Object.entries(d)) out = out.split(`{{${k}}}`).join(String(v ?? ""));
  return out;
}
export function contractText(o: { org: string; cliente: string; title: string; rows: { n: string; ml: number; price: number }[]; total: number; dias: number }) {
  const L = o.rows.map(r => `- ${r.n} (${r.ml} m lineares): ${brl(r.price)}`).join("\n");
  return `CONTRATO DE FABRICAÇÃO E INSTALAÇÃO DE MÓVEIS PLANEJADOS

CONTRATADA: ${o.org}
CONTRATANTE: ${o.cliente}

1. OBJETO
Fabricação, entrega e instalação dos móveis do projeto "${o.title}", conforme proposta aprovada:
${L}

2. VALOR E PAGAMENTO
Total de ${brl(o.total)}: entrada de ${brl(o.total / 2)} e saldo em 4 parcelas mensais de ${brl(o.total / 8)}.

3. PRAZO
${o.dias} dias úteis, contados da última destas condições: (a) aprovação do projeto, (b) medição técnica validada, (c) pagamento da entrada. Obra civil incompleta ou impedimento de acesso suspende a contagem.

4. MEDIÇÃO E PROJETO
A medição técnica é feita pela CONTRATADA e registrada com fotos. O projeto aprovado pelo CONTRATANTE é a referência para a fabricação.

5. ALTERAÇÕES
Qualquer mudança depois da aprovação do projeto é feita por aditivo, com valor e prazo aprovados pelo CONTRATANTE antes da execução.

6. ENTREGA E MONTAGEM
Data e turno combinados com antecedência. É necessário um responsável no local durante a montagem.

7. ACEITE
Ao final, as partes assinam termo de aceite, com fotos e eventuais pendências e prazo para correção.

8. GARANTIA
[definir prazo de garantia contra defeitos de fabricação e instalação]

9. RESCISÃO E MULTA
[definir com seu advogado]
`;
}
