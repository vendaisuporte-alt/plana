export default {
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  // pdf-parse (leitura de NF) não pode ir para o bundle: fica como módulo
  // externo do servidor, carregado por import dinâmico na rota /api/nf/ler.
  serverExternalPackages: ["pdf-parse"],
};
