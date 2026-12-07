export default {
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  // /app/financeiro não existe (a rota é /app/gestao/financeiro) e
  // devolvia 404: quem tem o endereço antigo (ou digita de cabeça)
  // cai no Financeiro certo, em vez da página não encontrada.
  async redirects() {
    return [{ source: "/app/financeiro", destination: "/app/gestao/financeiro", permanent: false }];
  },
  // pdf-parse (leitura de NF) não pode ir para o bundle: fica como módulo
  // externo do servidor, carregado por import dinâmico na rota /api/nf/ler.
  serverExternalPackages: ["pdf-parse"],
};
