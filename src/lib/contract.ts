import { brl } from "./pricing";
// Modelo inicial. Revise com um advogado antes de usar com clientes.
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
